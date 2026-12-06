/* img2bmp.js - turn any image the browser can decode into a BMP data URL.

   This is the project's own converter extension, embedded in the packed
   project as a data URL (see `use "img2bmp" from "extensions/img2bmp.js";` in
   the stage). It handles every format a browser decodes in an <img> - PNG,
   JPEG, GIF, WebP, AVIF, BMP, ICO - plus SVG, which is rendered by the browser
   when possible and by canvg (loaded on demand from a CDN) when it is not.

   Sizing: WIDTH/HEIGHT are maxima, not a box. The picture is scaled down to
   fit inside them, keeps its aspect ratio, and is never upscaled. With both 0
   it fits in 512x512. Pixels are written as 32-bit BGRA; the ALPHA menu picks
   opaque-on-black (the default) or keeps the source alpha, and a 32-bit row
   has no padding to get wrong.

   GIFs: an animated GIF is decoded frame by frame with gifuct-js (loaded on
   demand), composited with each frame's disposal method, and every frame is
   scaled and stacked into one tall BMP. "BMP strip of ..." returns that image
   plus the frame geometry and per-frame delays as JSON, so a player can slice
   the strip and time the frames:

     {"bmp":"data:image/bmp;base64,...","width":512,"height":2048,
      "frameWidth":512,"frameHeight":256,"frames":8,"dropped":0,
      "delays":[100,100,80,...]}

   Blocks:
          BMP of [URL] at max [WIDTH] x [HEIGHT] [ALPHA]       first frame
     BMP of [URL]                                        first frame, opaque
     BMP strip of [URL] ... [ALPHA]                       all frames + timing
*/
(function (Scratch) {
  'use strict';

  if (!Scratch.extensions.unsandboxed) {
    throw new Error('img2bmp must run unsandboxed (it fetches images)');
  }

  const MAX_SIDE = 2048;
  const DEFAULT_SIDE = 512;
  /* A Scratch string can hold a lot, but a sprite sheet should stay small
     enough to move around: about 4 megapixels and 8k rows. */
  const MAX_STRIP_PX = 4000000;
  const MAX_STRIP_FRAMES = 256;
  const MAX_STRIP_H = 8192;

  class Img2Bmp {
    getInfo () {
      return {
        id: 'img2bmp',
        name: 'img2bmp',
        color1: '#2f6b4f',
        color2: '#24543e',
        blocks: [
          {
            opcode: 'toBmp',
            blockType: Scratch.BlockType.REPORTER,
            text: 'BMP of [URL] at max [WIDTH] x [HEIGHT] (0 = 512) [ALPHA]',
            arguments: {
              URL: { type: Scratch.ArgumentType.STRING, defaultValue: 'https://example.com/logo.svg' },
              WIDTH: { type: Scratch.ArgumentType.NUMBER, defaultValue: 0 },
              HEIGHT: { type: Scratch.ArgumentType.NUMBER, defaultValue: 0 },
              ALPHA: { type: Scratch.ArgumentType.STRING, menu: 'alpha', defaultValue: 'opaque' }
            }
          },
          {
            opcode: 'toBmpNatural',
            blockType: Scratch.BlockType.REPORTER,
            text: 'BMP of [URL]',
            arguments: {
              URL: { type: Scratch.ArgumentType.STRING, defaultValue: 'https://example.com/logo.svg' }
            }
          },
          {
            opcode: 'toBmpStrip',
            blockType: Scratch.BlockType.REPORTER,
            text: 'BMP strip of [URL] at [WIDTH] x [HEIGHT] with frame timings [ALPHA]',
            arguments: {
              URL: { type: Scratch.ArgumentType.STRING, defaultValue: 'https://example.com/anim.gif' },
              WIDTH: { type: Scratch.ArgumentType.NUMBER, defaultValue: 0 },
              HEIGHT: { type: Scratch.ArgumentType.NUMBER, defaultValue: 0 },
              ALPHA: { type: Scratch.ArgumentType.STRING, menu: 'alpha', defaultValue: 'opaque' }
            }
          }
        ],
        menus: {
          alpha: {
            acceptReporters: true,
            items: [
              { text: 'opaque', value: 'opaque' },
              { text: 'keep alpha', value: 'keep' }
            ]
          }
        }
      };
    }

    async toBmpNatural (args) {
      return this.toBmp({ URL: args.URL, WIDTH: 0, HEIGHT: 0, ALPHA: 'opaque' });
    }

    async toBmp (args) {
      try {
        const url = String((args && args.URL) || '').trim();
        if (!url) return 'img2bmp: no URL';
        const blob = await fetchBlob(url);
        const img = await decodeStill(blob);
        const iw = img.width || img.naturalWidth || 300;
        const ih = img.height || img.naturalHeight || 150;
        const size = fitSize(iw, ih, Number(args && args.WIDTH) || 0, Number(args && args.HEIGHT) || 0);
        return dataUrl(drawStill(img, size.w, size.h, keepAlpha(args)));
      } catch (e) {
        return 'img2bmp: ' + (e && e.message ? e.message : e);
      }
    }

    async toBmpStrip (args) {
      try {
        const url = String((args && args.URL) || '').trim();
        if (!url) return 'img2bmp: no URL';
        const blob = await fetchBlob(url);
        const gif = await decodeGif(blob);
        if (!gif) {
          /* A still image is a one-frame strip, so callers do not need a
             special case for PNG/JPEG. */
          const img = await decodeStill(blob);
          const iw = img.width || img.naturalWidth || 300;
          const ih = img.height || img.naturalHeight || 150;
          const size = fitSize(iw, ih, Number(args && args.WIDTH) || 0, Number(args && args.HEIGHT) || 0);
          const alpha = keepAlpha(args);
          return JSON.stringify({
            bmp: dataUrl(drawStill(img, size.w, size.h, alpha)),
            width: size.w,
            height: size.h,
            frameWidth: size.w,
            frameHeight: size.h,
            frames: 1,
            dropped: 0,
            delays: [0],
            alpha
          });
        }
        return this.gifStrip(gif, Number(args && args.WIDTH) || 0, Number(args && args.HEIGHT) || 0,
          keepAlpha(args));
      } catch (e) {
        return 'img2bmp: ' + (e && e.message ? e.message : e);
      }
    }

    /* Compose every GIF frame at its own size, then draw each composed frame
       into one vertical strip. The scale is chosen so the strip stays under
       MAX_STRIP_PX/MAX_STRIP_H, not just each frame. */
    gifStrip (gif, maxW, maxH, alpha) {
      const W = gif.width;
      const H = gif.height;
      const frames = gif.frames;
      if (!frames.length) return 'img2bmp: gif has no frames';
      const base = fitSize(W, H, maxW, maxH);
      let keep = Math.min(frames.length, MAX_STRIP_FRAMES);
      const maxByHeight = Math.max(1, Math.floor(MAX_STRIP_H / base.h));
      keep = Math.min(keep, maxByHeight);
      const maxByPixels = Math.max(1, Math.floor(MAX_STRIP_PX / (base.w * base.h)));
      keep = Math.min(keep, maxByPixels);

      const stage = document.createElement('canvas');
      stage.width = W;
      stage.height = H;
      const sctx = stage.getContext('2d', { willReadFrequently: true });
      const strip = document.createElement('canvas');
      strip.width = base.w;
      strip.height = base.h * keep;
      const dctx = strip.getContext('2d', { willReadFrequently: true });
      if (!sctx || !dctx) return 'img2bmp: no 2d canvas';
      dctx.imageSmoothingEnabled = true;
      dctx.imageSmoothingQuality = 'high';
      if (!alpha) {
        dctx.fillStyle = '#000000';
        dctx.fillRect(0, 0, strip.width, strip.height);
      }

      const delays = [];
      let saved = null;
      for (let i = 0; i < keep; i++) {
        const frame = frames[i];
        if (frame.disposalType === 3) saved = sctx.getImageData(0, 0, W, H);
        const patch = frame.patch;
        const dims = frame.dims;
        if (patch && dims && dims.width > 0 && dims.height > 0) {
          const pc = document.createElement('canvas');
          pc.width = dims.width;
          pc.height = dims.height;
          const pctx = pc.getContext('2d');
          pctx.putImageData(new ImageData(new Uint8ClampedArray(patch), dims.width, dims.height), 0, 0);
          sctx.drawImage(pc, dims.left, dims.top);
        }
        dctx.drawImage(stage, 0, 0, W, H, 0, i * base.h, base.w, base.h);
        delays.push(frame.delay && frame.delay > 0 ? Math.round(frame.delay) : 100);
        if (frame.disposalType === 2 && dims) {
          sctx.clearRect(dims.left, dims.top, dims.width, dims.height);
        } else if (frame.disposalType === 3 && saved) {
          sctx.putImageData(saved, 0, 0);
        }
      }
      return JSON.stringify({
        bmp: dataUrl(bmpBytes(dctx.getImageData(0, 0, strip.width, strip.height), alpha)),
        width: strip.width,
        height: strip.height,
        frameWidth: base.w,
        frameHeight: base.h,
        frames: keep,
        dropped: frames.length - keep,
        delays,
        alpha
      });
    }
  }

  /* ------------------------------------------------------------- utilities */

  function clamp (n, lo, hi) {
    return Math.max(lo, Math.min(hi, n));
  }

  const keepAlpha = (args) => String((args && args.ALPHA) || '').toLowerCase() === 'keep';

  async function fetchBlob (url) {
    const res = await fetch(url, { mode: 'cors', redirect: 'follow' });
    if (!res.ok) throw new Error('HTTP ' + res.status);
    return res.blob();
  }

  /* Maxima, defaulting to 512x512; scale down only, never up. */
  function fitSize (nw, nh, maxW, maxH) {
    const mw = maxW > 0 ? maxW : (maxH > 0 ? Infinity : DEFAULT_SIDE);
    const mh = maxH > 0 ? maxH : (maxW > 0 ? Infinity : DEFAULT_SIDE);
    const scale = Math.min(mw / nw, mh / nh, 1);
    return {
      w: clamp(Math.round(nw * scale), 1, MAX_SIDE),
      h: clamp(Math.round(nh * scale), 1, MAX_SIDE)
    };
  }

  function drawStill (img, w, h, alpha) {
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) throw new Error('no 2d canvas');
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    if (!alpha) {
      ctx.fillStyle = '#000000';
      ctx.fillRect(0, 0, w, h);
    }
    ctx.drawImage(img, 0, 0, w, h);
    return bmpBytes(ctx.getImageData(0, 0, w, h), alpha);
  }

  async function decodeStill (blob) {
    try {
      return await loadImage(blob);
    } catch (e) {
      const text = await blob.text().catch(() => '');
      if (!/<svg[\s>]/i.test(text)) throw e;
      return svgToImage(text);
    }
  }

  function loadImage (blob) {
    return new Promise((resolve, reject) => {
      const url = URL.createObjectURL(blob);
      const img = new Image();
      img.onload = () => { URL.revokeObjectURL(url); resolve(img); };
      img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('image decode failed')); };
      img.src = url;
    });
  }

  const isGif = (blob) => /gif/i.test(blob.type || '');

  /* gifuct-js is small and decodes to RGBA patches plus a delay in ms. It is
     loaded on demand, like canvg, so a still image never pays for it. */
  async function decodeGif (blob) {
    if (!isGif(blob)) return null;
    const mod = await Promise.race([
      import('https://cdn.jsdelivr.net/npm/gifuct-js@2.1.2/+esm'),
      new Promise((_, reject) => setTimeout(() => reject(new Error('gif decoder timeout')), 9000))
    ]);
    const parseGIF = mod.parseGIF;
    const decompressFrames = mod.decompressFrames;
    if (!parseGIF || !decompressFrames) throw new Error('gif decoder missing');
    const data = await blob.arrayBuffer();
    const gif = parseGIF(data);
    const frames = decompressFrames(gif, true);
    if (!frames.length) return null;
    return {
      width: (gif.lsd && gif.lsd.width) || frames[0].dims.width,
      height: (gif.lsd && gif.lsd.height) || frames[0].dims.height,
      frames
    };
  }

  /* The browser refused the SVG: canvg parses the vector and draws it on a
     canvas, then the canvas is wrapped as a BMP image. */
  async function svgToImage (text) {
    const mod = await Promise.race([
      import('https://cdn.jsdelivr.net/npm/canvg@4.0.3/+esm'),
      new Promise((_, reject) => setTimeout(() => reject(new Error('svg: converter timeout')), 9000))
    ]);
    const Canvg = mod.Canvg || (mod.default && (mod.default.Canvg || mod.default));
    if (!Canvg) throw new Error('svg: no converter');
    const box = svgBox(text);
    const canvas = document.createElement('canvas');
    canvas.width = box.w;
    canvas.height = box.h;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) throw new Error('svg: no 2d canvas');
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.fillStyle = '#000000';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    const view = Canvg.fromString(ctx, text, { ignoreAnimation: true, ignoreMouse: true });
    await view.render();
    if (!canvas.width || !canvas.height) throw new Error('svg: empty canvas');
    return loadImage(new Blob([bmpBytes(ctx.getImageData(0, 0, canvas.width, canvas.height))],
      { type: 'image/bmp' }));
  }

  function svgBox (text) {
    const tag = /<svg\b[^>]*>/i.exec(String(text || ''));
    const attrs = tag ? tag[0] : '';
    const attr = (name) => {
      const m = new RegExp("\\b" + name + "\\s*=\\s*[\"']([^\"']*)", 'i').exec(attrs);
      return m ? parseFloat(m[1]) : 0;
    };
    let w = attr('width');
    let h = attr('height');
    const vb = /viewBox\s*=\s*["']([^"']+)["']/i.exec(attrs);
    if ((!w || !h) && vb) {
      const p = vb[1].trim().split(/[\s,]+/).map(Number);
      if (p.length == 4) {
        if (!w) w = p[2];
        if (!h) h = p[3];
      }
    }
    return {
      w: clamp(Math.round(w || 300), 8, MAX_SIDE),
      h: clamp(Math.round(h || 150), 8, MAX_SIDE)
    };
  }

  /* Encode RGBA pixels as a bottom-up 32-bit BMP. A 32-bit row is exactly
     width x 4 bytes, so there is no padding and no stride to misalign.

     Opaque output uses a 40-byte BITMAPINFOHEADER with BI_RGB and alpha 255.
     Preserving alpha needs the alpha to survive decoding, so that mode writes
     a 108-byte BITMAPV4HEADER with BI_BITFIELDS and an explicit 0xFF000000
     alpha mask (verified: the browser then gives the transparent pixels a
     canvas alpha of 0). */
  function bmpBytes (image, alpha) {
    const w = image.width;
    const h = image.height;
    const data = image.data;
    const pixels = w * h * 4;
    const header = alpha ? 108 : 40;
    const off = 14 + header;
    const buf = new Uint8Array(off + pixels);
    const dv = new DataView(buf.buffer);
    buf[0] = 0x42;
    buf[1] = 0x4d;
    dv.setUint32(2, buf.length, true);
    dv.setUint32(10, off, true);
    dv.setUint32(14, header, true);
    dv.setInt32(18, w, true);
    dv.setInt32(22, h, true);
    dv.setUint16(26, 1, true);
    dv.setUint16(28, 32, true);
    dv.setUint32(30, alpha ? 3 : 0, true); /* BI_BITFIELDS / BI_RGB */
    dv.setUint32(34, pixels, true);
    dv.setInt32(38, 2835, true);
    dv.setInt32(42, 2835, true);
    if (alpha) {
      dv.setUint32(54, 0x00ff0000, true);
      dv.setUint32(58, 0x0000ff00, true);
      dv.setUint32(62, 0x000000ff, true);
      dv.setUint32(66, 0xff000000, true);
      dv.setUint32(70, 0x73524742, true); /* 'sRGB' */
    }
    let y = 0;
    while (y < h) {
      const src = (h - 1 - y) * w * 4;
      let dst = off + y * w * 4;
      let x = 0;
      while (x < w) {
        const i = src + x * 4;
        buf[dst] = data[i + 2];
        buf[dst + 1] = data[i + 1];
        buf[dst + 2] = data[i];
        buf[dst + 3] = alpha ? data[i + 3] : 255;
        dst += 4;
        x += 1;
      }
      y += 1;
    }
    return buf;
  }

  function dataUrl (bytes) {
    let bin = '';
    for (let i = 0; i < bytes.length; i += 0x8000) {
      bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
    }
    return 'data:image/bmp;base64,' + btoa(bin);
  }

  Scratch.extensions.register(new Img2Bmp());
})(Scratch);
