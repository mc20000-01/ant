/* img2bmp.js - turn any image the browser can decode into a BMP data URL.

   This is the project's own converter extension, embedded in the packed
   project as a data URL (see `use "img2bmp" from "extensions/img2bmp.js";` in
   the stage). It handles every format a browser decodes in an <img> - PNG,
   JPEG, GIF (first frame), WebP, AVIF, BMP, ICO - plus SVG, which is rendered
   by the browser when possible and by canvg (loaded on demand from a CDN) when
   it is not. The pixels are then written as a 24-bit BMP and returned as
   `data:image/bmp;base64,...`, so the result can be fed straight back into
   `img`, a download, or another extension.

   Blocks:
     BMP of [URL] at [WIDTH] x [HEIGHT] (0 keeps size)
     BMP of [URL]
*/
(function (Scratch) {
  'use strict';

  if (!Scratch.extensions.unsandboxed) {
    throw new Error('img2bmp must run unsandboxed (it fetches images)');
  }

  const MAX_SIDE = 2048;
  const DEFAULT_SIDE = 512;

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
            text: 'BMP of [URL] at [WIDTH] x [HEIGHT] (0 keeps size)',
            arguments: {
              URL: { type: Scratch.ArgumentType.STRING, defaultValue: 'https://example.com/logo.svg' },
              WIDTH: { type: Scratch.ArgumentType.NUMBER, defaultValue: 0 },
              HEIGHT: { type: Scratch.ArgumentType.NUMBER, defaultValue: 0 }
            }
          },
          {
            opcode: 'toBmpNatural',
            blockType: Scratch.BlockType.REPORTER,
            text: 'BMP of [URL]',
            arguments: {
              URL: { type: Scratch.ArgumentType.STRING, defaultValue: 'https://example.com/logo.svg' }
            }
          }
        ]
      };
    }

    async toBmpNatural (args) {
      return this.toBmp({ URL: args.URL, WIDTH: 0, HEIGHT: 0 });
    }

    async toBmp (args) {
      try {
        const url = String((args && args.URL) || '').trim();
        if (!url) return 'img2bmp: no URL';
        const res = await fetch(url, { mode: 'cors', redirect: 'follow' });
        if (!res.ok) return 'img2bmp: HTTP ' + res.status;
        const blob = await res.blob();
        let img = null;
        try {
          img = await loadImage(blob);
        } catch (e) {
          const text = await blob.text().catch(() => '');
          if (!/<svg[\s>]/i.test(text)) throw e;
          img = await svgToImage(text);
        }
        const iw = img.width || img.naturalWidth || 300;
        const ih = img.height || img.naturalHeight || 150;
        let w = Math.round(Number(args && args.WIDTH) || 0);
        let h = Math.round(Number(args && args.HEIGHT) || 0);
        if (w <= 0 && h <= 0) {
          const fit = Math.min(1, DEFAULT_SIDE / Math.max(iw, ih));
          w = Math.round(iw * fit);
          h = Math.round(ih * fit);
        } else if (w <= 0) {
          w = Math.round(h * (iw / ih));
        } else if (h <= 0) {
          h = Math.round(w * (ih / iw));
        }
        w = clamp(w, 1, MAX_SIDE);
        h = clamp(h, 1, MAX_SIDE);
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx) return 'img2bmp: no 2d canvas';
        /* BMP here has no alpha channel, so transparency sits on black, the
           same rule the console uses. */
        ctx.fillStyle = '#000000';
        ctx.fillRect(0, 0, w, h);
        const scale = Math.min(w / iw, h / ih);
        const dw = Math.max(1, Math.round(iw * scale));
        const dh = Math.max(1, Math.round(ih * scale));
        ctx.drawImage(img, Math.floor((w - dw) / 2), Math.floor((h - dh) / 2), dw, dh);
        return dataUrl(bmpBytes(ctx.getImageData(0, 0, w, h)));
      } catch (e) {
        return 'img2bmp: ' + (e && e.message ? e.message : e);
      }
    }
  }

  function clamp (n, lo, hi) {
    return Math.max(lo, Math.min(hi, n));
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
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('svg: no 2d canvas');
    ctx.fillStyle = '#000000';
    ctx.fillRect(0, 0, box.w, box.h);
    const view = Canvg.fromString(ctx, text, { ignoreDimensions: true });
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

  /* RGBA pixels -> bottom-up 24-bit BMP. */
  function bmpBytes (image) {
    const w = image.width;
    const h = image.height;
    const data = image.data;
    const row = Math.ceil((w * 3) / 4) * 4;
    const size = 54 + row * h;
    const buf = new Uint8Array(size);
    const dv = new DataView(buf.buffer);
    buf[0] = 0x42;
    buf[1] = 0x4d;
    dv.setUint32(2, size, true);
    dv.setUint32(10, 54, true);
    dv.setUint32(14, 40, true);
    dv.setInt32(18, w, true);
    dv.setInt32(22, h, true);
    dv.setUint16(26, 1, true);
    dv.setUint16(28, 24, true);
    dv.setUint32(34, row * h, true);
    let y = 0;
    while (y < h) {
      const src = (h - 1 - y) * w * 4;
      let dst = 54 + y * row;
      let x = 0;
      while (x < w) {
        const i = src + x * 4;
        buf[dst] = data[i + 2];
        buf[dst + 1] = data[i + 1];
        buf[dst + 2] = data[i];
        dst += 3;
        x += 1;
      }
      y += 1;
    }
    return buf;
  }

  function dataUrl (bytes) {
    let bin = '';
    const chunk = 0x8000;
    let i = 0;
    while (i < bytes.length) {
      bin += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
      i += chunk;
    }
    return 'data:image/bmp;base64,' + btoa(bin);
  }

  Scratch.extensions.register(new Img2Bmp());
})(Scratch);
