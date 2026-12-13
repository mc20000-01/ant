/* net.js - network helpers for antknl.
 *
 * The kernel's `browse` builtin needs the *text* of a page, not pixels, so this
 * extension fetches a URL, lets the page's own CSS and JavaScript run in a
 * throwaway sandboxed frame, and then reduces the rendered DOM to something a
 * 38-column console can show: tags gone, styles applied, scripts run, and each
 * link left in place as its visible text plus a [n] marker. A page that never
 * answers (or has no readable text) falls back to the static HTML pass.
 *
 * `imageCells` is the one block that does return pixels: it draws the URL into
 * a small canvas and hands the kernel one hex colour per pen cell, so the draw
 * sprite can paint an SVG (or PNG/JPEG) with the pen.
 *
 * It must run unsandboxed because a sandboxed extension cannot fetch arbitrary
 * origins, and antknl embeds it as a data URL so nothing has to be hosted.
 * Like keylog, it installs itself once per page even if the project reloads.
 */
(function (Scratch) {
  'use strict';

  if (!Scratch.extensions.unsandboxed) {
    throw new Error('net must run unsandboxed: it fetches pages for browse.');
  }
  if (window.__antknlNet) return;
  window.__antknlNet = true;

  const MAX_TEXT = 120000;
  /* Many sites do not send CORS headers, so a direct fetch from the editor is
     refused before a byte arrives. The project ships a local read proxy; when
     the direct fetch fails, retry through it. The proxy answers with CORS and
     private-network permission headers, and the README explains starting it. */
  let PROXY = 'http://127.0.0.1:8787/';
  let BRIDGE = 'http://127.0.0.1:3050';
  /* A page gets at most this many inline previews; the rest keep their alt
     text but cost no extra image fetch. */
  const MAX_IMAGES = 3;
  /* A pathological page should not be copied into srcdoc forever; the static
     pass still sees the whole document if rendering is skipped. */
  const MAX_HTML = 1500000;

  /* Rendered-page jobs, keyed by the random token the sandboxed frame sends
     back. The frame cannot touch the editor, so postMessage is the only bridge. */
  const renderJobs = new Map();
  let renderSeq = 0;

  /* Decoded pictures, keyed by URL. An inline image asks for its natural size
     first (to pick a raster density that does not upscale it) and then for the
     cells, so both calls must share one fetch and one decode. */
  const imageCache = new Map();
  const IMAGE_CACHE_MAX = 24;

  /* 256 pre-padded hex bytes. Rasterising a picture asks for one #rrggbb per
     pen cell, which can be tens of thousands of times; a lookup beats
     padding and slicing a fresh string every pixel. */
  const HEX2 = new Array(256);
  for (let i = 0; i < 256; i += 1) HEX2[i] = (i < 16 ? '0' : '') + i.toString(16);

  window.addEventListener('message', event => {
    const data = event.data;
    if (!data || data.antknl !== 'antknl-page' || typeof data.token !== 'string') return;
    const job = renderJobs.get(data.token);
    if (!job) return;
    renderJobs.delete(data.token);
    clearTimeout(job.timer);
    if (job.frame.parentNode) job.frame.parentNode.removeChild(job.frame);
    if (data.ok && data.page) job.resolve(data.page);
    else job.reject(new Error(data.error || 'page render failed'));
  });

  class Net {
    getInfo () {
      return {
        id: 'net',
        name: 'antknl net',
        color1: '#3b6f8f',
        color2: '#2f5a74',
        blocks: [
          {
            opcode: 'pageText',
            blockType: Scratch.BlockType.REPORTER,
            text: 'readable text of page [URL]',
            arguments: {
              URL: { type: Scratch.ArgumentType.STRING, defaultValue: 'https://example.com/' }
            }
          },
          {
            opcode: 'title',
            blockType: Scratch.BlockType.REPORTER,
            text: 'title of page [URL]',
            arguments: {
              URL: { type: Scratch.ArgumentType.STRING, defaultValue: 'https://example.com/' }
            }
          },
          {
            opcode: 'fetchText',
            blockType: Scratch.BlockType.REPORTER,
            text: 'raw text of [URL]',
            arguments: {
              URL: { type: Scratch.ArgumentType.STRING, defaultValue: 'https://example.com/' }
            }
          },
          {
            opcode: 'imageCells',
            blockType: Scratch.BlockType.REPORTER,
            text: 'page [URL] as [COLS] x [ROWS] pen cells ([CELLW]x[CELLH] cell, max [CAP])',
            arguments: {
              URL: { type: Scratch.ArgumentType.STRING, defaultValue: 'https://example.com/logo.svg' },
              COLS: { type: Scratch.ArgumentType.NUMBER, defaultValue: 76 },
              ROWS: { type: Scratch.ArgumentType.NUMBER, defaultValue: 38 },
              CELLW: { type: Scratch.ArgumentType.NUMBER, defaultValue: 1 },
              CELLH: { type: Scratch.ArgumentType.NUMBER, defaultValue: 1 },
              CAP: { type: Scratch.ArgumentType.NUMBER, defaultValue: 152 }
            }
          },
          {
            opcode: 'imageSize',
            blockType: Scratch.BlockType.REPORTER,
            text: 'natural size of image [URL]',
            arguments: {
              URL: { type: Scratch.ArgumentType.STRING, defaultValue: 'https://example.com/logo.svg' }
            }
          },
          {
            opcode: 'page',
            blockType: Scratch.BlockType.REPORTER,
            text: 'read page [URL] as title|text|links',
            arguments: {
              URL: { type: Scratch.ArgumentType.STRING, defaultValue: 'https://example.com/' }
            }
          },
          {
            opcode: 'pageLinks',
            blockType: Scratch.BlockType.REPORTER,
            text: 'links of page [URL]',
            arguments: {
              URL: { type: Scratch.ArgumentType.STRING, defaultValue: 'https://example.com/' }
            }
          },
          {
            opcode: 'status',
            blockType: Scratch.BlockType.REPORTER,
            text: 'status of [URL]',
            arguments: {
              URL: { type: Scratch.ArgumentType.STRING, defaultValue: 'https://example.com/' }
            }
          },
          {
            opcode: 'bridgeHealth',
            blockType: Scratch.BlockType.REPORTER,
            text: 'terminal bridge health',
            arguments: {}
          },
          {
            opcode: 'bridgeRun',
            blockType: Scratch.BlockType.REPORTER,
            text: 'run on the terminal bridge [CMD]',
            arguments: {
              CMD: { type: Scratch.ArgumentType.STRING, defaultValue: 'uname -a' }
            }
          },
          {
            opcode: 'configure',
            blockType: Scratch.BlockType.COMMAND,
            text: 'configure proxy [PROXY] bridge [BRIDGE]',
            arguments: {
              PROXY: { type: Scratch.ArgumentType.STRING, defaultValue: 'http://127.0.0.1:8787/' },
              BRIDGE: { type: Scratch.ArgumentType.STRING, defaultValue: 'http://127.0.0.1:3050' }
            }
          }
        ]
      };
    }

    async get (url) {
      const target = String(url || '').trim();
      if (!target) throw new Error('no URL');
      try {
        const res = await fetch(target, { mode: 'cors', redirect: 'follow' });
        const body = await res.text();
        return { res, body };
      } catch (direct) {
        if (!/^https?:\/\//i.test(target) || (PROXY && target.indexOf(PROXY) === 0)) throw direct;
        try {
          const res = await fetch((PROXY || '') + target, { mode: 'cors', redirect: 'follow' });
          const body = await res.text();
          return { res, body };
        } catch (proxied) {
          throw direct;
        }
      }
    }

    async fetchText (args) {
      try {
        const { body } = await this.get(args && args.URL);
        return body.slice(0, MAX_TEXT);
      } catch (e) {
        return 'net: ' + e.message;
      }
    }

    /* Fetch one picture as a blob. Direct first, then the local proxy for a
       CORS/network failure (an HTTP 4xx/5xx is not retried: the proxy would
       get the same answer). decodeImage used to fetch directly, so a
       hosted-only picture that needed the proxy could never render. */
    async getBlob (url) {
      const target = String(url || '').trim();
      if (!target) throw new Error('no URL');
      const okRes = res => {
        if (!res.ok) throw new Error('HTTP ' + res.status);
        return res.blob();
      };
      try {
        const res = await fetch(target, { mode: 'cors', redirect: 'follow' });
        return await okRes(res);
      } catch (direct) {
        if (/^HTTP /.test(direct && direct.message ? direct.message : '')) throw direct;
        if (!/^https?:\/\//i.test(target) || (PROXY && target.indexOf(PROXY) === 0)) throw direct;
        const res = await fetch((PROXY || '') + target, { mode: 'cors', redirect: 'follow' });
        return await okRes(res);
      }
    }

    async pageText (args) {
      try {
        const { res, body } = await this.get(args && args.URL);
        if (!res.ok) return 'net: HTTP ' + res.status;
        return reduce(body);
      } catch (e) {
        return 'net: ' + e.message;
      }
    }

    /* Natural size of a picture, `WxH`, for the kernel's density cap: a small
       icon should not be resampled up to 20x20 pen cells per character. */
    async imageSize (args) {
      try {
        const pic = await this.decodeImage(args && args.URL);
        return pic.iw + 'x' + pic.ih;
      } catch (e) {
        return 'net: ' + (e && e.message ? e.message : e);
      }
    }

    /* Fetch and decode a picture once; callers share the promise. */
    async decodeImage (url) {
      const target = String(url || '').trim();
      if (!target) throw new Error('no URL');
      const hit = imageCache.get(target);
      if (hit) return hit;
      const job = (async () => {
        const blob = await this.getBlob(target);
        let img = null;
        try {
          img = await loadImage(blob);
        } catch (e) {
          const text = await blob.text().catch(() => '');
          if (!/<svg[\s>]/i.test(text)) throw e;
          img = await svgToBmp(text);
        }
        return {
          img,
          iw: img.width || img.naturalWidth || 300,
          ih: img.height || img.naturalHeight || 150
        };
      })();
      imageCache.set(target, job);
      if (imageCache.size > IMAGE_CACHE_MAX) {
        imageCache.delete(imageCache.keys().next().value);
      }
      try {
        return await job;
      } catch (e) {
        imageCache.delete(target);
        throw e;
      }
    }

    /* Rasterise an image URL into pen cells. Everything the browser can decode
       works, but the intended case is an SVG: vector marks stay crisp at the
       console's resolution. COLS = 0 means "pick the width from the picture's
       aspect ratio": ROWS raster rows stay fixed and CELLW/CELLH are the
       console cell's pixel size, so the result keeps its proportions at any
       font size. CAP limits the width. An SVG the browser refuses to decode is
       converted to BMP first (canvg + a tiny BMP writer, see svgToBmp).
       Each row is comma-separated #rrggbb cells; the kernel splits on newline
       then comma, so no marker char can collide. */
    async imageCells (args) {
      try {
        const rows = clamp(Math.round(Number(args && args.ROWS) || 38), 4, 512);
        const cellW = Math.max(1, Number(args && args.CELLW) || 1);
        const cellH = Math.max(1, Number(args && args.CELLH) || 1);
        /* 20 pen cells per character cell (the sharpest `cfg image` step)
           needs a wide cap on a 92-column grid. */
        const cap = clamp(Math.round(Number(args && args.CAP) || 152), 8, 4096);
        const fixed = Math.round(Number(args && args.COLS) || 0);
        const pic = await this.decodeImage(args && args.URL);
        const img = pic.img;
        const iw = pic.iw;
        const ih = pic.ih;
        let cols = fixed > 0 ? clamp(fixed, 8, 4096) : 0;
        if (cols == 0) {
          /* Width in cells = rows x aspect x (cell height / cell width); ROWS
             is the whole image-line height, so the result stays proportional
             at every density. */
          cols = Math.round(rows * (iw / ih) * (cellH / cellW));
          cols = clamp(cols, 8, cap);
          if (cols % 2 == 1) { cols -= 1; }
          if (cols < 8) { cols = 8; }
        }
        const canvas = document.createElement('canvas');
        canvas.width = cols;
        canvas.height = rows;
        /* willReadFrequently keeps the canvas on the CPU: getImageData is the
           whole cost here, and a GPU-backed canvas has to read the pixels back
           first. Smoothing high gives the downscale a proper filter instead of
           nearest-neighbour, so a small raster still looks like the picture. */
        const ctx = canvas.getContext('2d', { willReadFrequently: true });
        if (!ctx) return 'net: no 2d canvas';
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = 'high';
        /* A transparent SVG sits on black, matching the console. */
        ctx.fillStyle = '#000000';
        ctx.fillRect(0, 0, cols, rows);
        const scale = Math.min(cols / iw, rows / ih);
        const dw = Math.max(1, Math.round(iw * scale));
        const dh = Math.max(1, Math.round(ih * scale));
        ctx.drawImage(img, Math.floor((cols - dw) / 2), Math.floor((rows - dh) / 2), dw, dh);
        const px = ctx.getImageData(0, 0, cols, rows).data;
        const out = [];
        let y = 0;
        while (y < rows) {
          const line = new Array(cols);
          let x = 0;
          while (x < cols) {
            const i = (y * cols + x) * 4;
            line[x] = '#' + HEX2[px[i]] + HEX2[px[i + 1]] + HEX2[px[i + 2]];
            x += 1;
          }
          out.push(line.join(','));
          y += 1;
        }
        return out.join('\n');
      } catch (e) {
        return 'net: ' + (e && e.message ? e.message : e);
      }
    }

    /* Title, readable text, links, fg|bg colours and image list. The page is
       first loaded into an offscreen sandboxed frame so its CSS and JavaScript
       run in document order; the rendered DOM is then walked for prose. If the
       frame times out or produces nothing, the static reduce() pass is used. */
    async page (args) {
      try {
        const url = String((args && args.URL) || '').trim();
        const { res, body } = await this.get(url);
        if (!res.ok) return 'net: HTTP ' + res.status;
        const SEP = '[[ANTKNL]]';
        let rendered = null;
        try {
          rendered = await renderPage(url, body.length > MAX_HTML ? body.slice(0, MAX_HTML) : body);
        } catch (e) { rendered = null; }
        if (rendered && (String(rendered.text || '').trim() || String(rendered.links || '') || String(rendered.images || ''))) {
          /* Computed colours are only trusted when the page actually paints a
             background; otherwise a browser-default black would repaint the
             whole console on a dark theme. */
          const bg = this.cssColor(rendered.bg);
          const fg = this.cssColor(rendered.fg);
          const colors = bg ? fg + '|' + bg : '|';
          let title = String(rendered.title || '');
          if (!title) {
            const match = /<title[^>]*>([\s\S]*?)<\/title>/i.exec(body);
            if (match) title = decode(match[1]).replace(/\s+/g, ' ').trim();
          }
          return title.split('[[ANTKNL]]').join(' ') + SEP + rendered.text + SEP +
            rendered.links + SEP + colors + SEP + rendered.images;
        }
        const page = await this.parse(url, body);
        return page.title + SEP + page.text + SEP + page.links + SEP + page.colors + SEP + page.images;
      } catch (e) {
        return 'net: ' + e.message;
      }
    }

    cssColor (value) {
      const v = String(value || '').trim().toLowerCase();
      if (/^#[0-9a-f]{6}$/.test(v)) return v;
      if (/^#[0-9a-f]{3}$/.test(v)) return '#' + v[1] + v[1] + v[2] + v[2] + v[3] + v[3];
      const m = v.match(/^rgba?\(\s*(\d+)[,\s]+(\d+)[,\s]+(\d+)(?:[,\s/]+([\d.]+))?/);
      if (m && (m[4] === undefined || Number(m[4]) > 0)) {
        return '#' + [m[1], m[2], m[3]]
          .map(n => ('0' + Math.min(255, Number(n)).toString(16)).slice(-2))
          .join('');
      }
      const named = { white: '#ffffff', black: '#000000', yellow: '#ffff00', red: '#ff0000' };
      return named[v] || '';
    }

    decls (css) {
      const out = {};
      String(css || '').replace(/([a-zA-Z-]+)\s*:\s*([^;}]+)/g, (all, key, val) => {
        out[key.toLowerCase()] = val.trim();
        return '';
      });
      return out;
    }

    bodyDecls (css) {
      const text = String(css || '');
      let out = {};
      for (const tag of ['body', 'html']) {
        const m = text.match(new RegExp(tag + '[^{]*\\{([^}]*)\\}', 'i'));
        if (m) out = Object.assign(out, this.decls(m[1]));
      }
      return out;
    }

    async readCss (url, doc) {
      let css = '';
      for (const style of doc.querySelectorAll('style')) css += (style.textContent || '') + '\n';
      const links = Array.from(doc.querySelectorAll('link[href]'))
        .filter(l => /stylesheet/i.test(l.getAttribute('rel') || ''))
        .slice(0, 2);
      for (const link of links) {
        try {
          const href = new URL(link.getAttribute('href'), url).href;
          const res = await fetch(href);
          if (res.ok) css += await res.text();
        } catch (e) { /* stylesheet blocked or gone */ }
      }
      return css;
    }

    async parse (url, body) {
      const doc = new DOMParser().parseFromString(body, 'text/html');
      const titleEl = doc.querySelector('title');
      const title = titleEl ? decode(titleEl.textContent || '').replace(/\s+/g, ' ').trim() : '';
      /* Replace each image with its alt text plus a placeholder the kernel
         turns into a pen preview on its own rows. A linked image keeps the
         placeholder after its anchor, so the [n] marker stays on the alt
         text where the link is. */
      const images = [];
      const imageSeen = new Set();
      for (const img of Array.from(doc.querySelectorAll('img[src]'))) {
        let src = img.getAttribute('src') || '';
        const alt = (img.getAttribute('alt') || '').replace(/\s+/g, ' ').trim();
        const label = alt || 'image';
        const anchor = img.closest('a[href]');
        if (!src || src.startsWith('data:')) {
          img.replaceWith(doc.createTextNode(label));
          continue;
        }
        try { src = new URL(src, url).href; } catch (e) {
          img.replaceWith(doc.createTextNode(label));
          continue;
        }
        if (imageSeen.has(src) || images.length >= MAX_IMAGES) {
          img.replaceWith(doc.createTextNode(label));
          continue;
        }
        imageSeen.add(src);
        images.push(src + '|' + label);
        const slot = images.length;
        if (anchor) {
          img.replaceWith(doc.createTextNode(label));
          const holder = doc.createTextNode('\n[[IMG:' + slot + ']]\n');
          if (anchor.parentNode) anchor.parentNode.insertBefore(holder, anchor.nextSibling);
        } else {
          img.replaceWith(doc.createTextNode(label + '\n[[IMG:' + slot + ']]\n'));
        }
      }
      const links = [];
      const seen = new Set();
      /* href -> { n, label }, so duplicate anchors share one link and every
         anchor gets its number in the prose at the place it actually sits. */
      const byHref = new Map();
      for (const a of doc.querySelectorAll('a[href]')) {
        let href = a.getAttribute('href') || '';
        if (!href || href.startsWith('javascript:') || href.startsWith('#')) continue;
        try { href = new URL(href, url).href; } catch (e) { continue; }
        if (seen.has(href)) continue;
        seen.add(href);
        const text = anchorText(a);
        links.push(href + '|' + (text || href));
        byHref.set(href, { n: links.length, label: text || href });
        if (links.length >= 60) break;
      }
      /* Put [n] after each anchor's visible text. An image-only anchor has no
         text, so it shows its alt text - or the word "image" - and that is
         what the marker follows. */
      for (const a of doc.querySelectorAll('a[href]')) {
        let href = a.getAttribute('href') || '';
        if (!href || href.startsWith('javascript:') || href.startsWith('#')) continue;
        try { href = new URL(href, url).href; } catch (e) { continue; }
        const hit = byHref.get(href);
        if (!hit) continue;
        if (!(a.textContent || '').trim()) { a.textContent = hit.label; }
        a.appendChild(doc.createTextNode(' [' + hit.n + ']'));
      }
      /* Page colours: inline style on <body>, its bgcolor/text attributes, then
         html/body rules from <style> and any linked stylesheet. */
      let fg = '';
      let bg = '';
      const bodyEl = doc.querySelector('body');
      if (bodyEl) {
        const inline = this.decls(bodyEl.getAttribute('style') || '');
        if (inline.color) fg = this.cssColor(inline.color);
        if (inline['background-color']) bg = this.cssColor(inline['background-color']);
        if (!bg && inline.background) bg = this.cssColor(inline.background);
        const bgAttr = bodyEl.getAttribute('bgcolor');
        if (!bg && bgAttr) bg = this.cssColor(bgAttr);
        const fgAttr = bodyEl.getAttribute('text');
        if (!fg && fgAttr) fg = this.cssColor(fgAttr);
      }
      const css = await this.readCss(url, doc);
      const rule = this.bodyDecls(css);
      if (!fg && rule.color) fg = this.cssColor(rule.color);
      if (!bg && rule['background-color']) bg = this.cssColor(rule['background-color']);
      if (!bg && rule.background) bg = this.cssColor(rule.background);
      const text = reduce(doc.body ? doc.body.innerHTML : body);
      return {
        title: title.split('[[ANTKNL]]').join(' '),
        text: text.split('[[ANTKNL]]').join(' '),
        links: links.join('\n'),
        colors: fg + '|' + bg,
        images: images.join('\n')
      };
    }

    /* One link per line: absolute href, a pipe, the visible text. Pipes in the
       text are escaped so the kernel can split on the first one only. */
    async pageLinks (args) {
      try {
        const url = String((args && args.URL) || '').trim();
        const { body } = await this.get(url);
        const doc = new DOMParser().parseFromString(body, 'text/html');
        const seen = new Set();
        const lines = [];
        for (const a of doc.querySelectorAll('a[href]')) {
          let href = a.getAttribute('href') || '';
          if (!href || href.startsWith('javascript:') || href.startsWith('#')) continue;
          try { href = new URL(href, url).href; } catch (e) { continue; }
          if (seen.has(href)) continue;
          seen.add(href);
          const text = anchorText(a);
          lines.push(href + '|' + (text || href));
          if (lines.length >= 60) break;
        }
        return lines.join('\n');
      } catch (e) {
        return '';
      }
    }

    async title (args) {
      try {
        const { body } = await this.get(args && args.URL);
        const match = /<title[^>]*>([\s\S]*?)<\/title>/i.exec(body);
        return match ? decode(match[1]).trim() : '';
      } catch (e) {
        return '';
      }
    }

    async status (args) {
      try {
        const { res } = await this.get(args && args.URL);
        return res.status;
      } catch (e) {
        return 0;
      }
    }

    /* The Terminal extension posts through Scratch.fetch, which refuses a
       loopback URL even though the page can reach it. These two blocks use
       the page's own fetch (the same one browse uses) so `term` works. */
    async bridgeHealth () {
      try {
        const res = await fetch(BRIDGE + '/health', { cache: 'no-store' });
        const body = await res.text();
        return res.ok ? body : 'net: HTTP ' + res.status;
      } catch (e) {
        return 'net: ' + (e && e.message ? e.message : e);
      }
    }

    configure (args) {
      const p = String((args && args.PROXY) || '').trim();
      const b = String((args && args.BRIDGE) || '').trim();
      if (p) PROXY = p;
      if (b) BRIDGE = b;
    }

    async bridgeRun (args) {
      const command = String((args && args.CMD) || '');
      if (!command.trim()) return 'code|1|empty command\n';
      try {
        const res = await fetch(BRIDGE + '/run', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ command })
        });
        const text = await res.text();
        let data = null;
        try { data = JSON.parse(text); } catch (e) { data = { stdout: text }; }
        const code = typeof data.returncode === 'number' ? data.returncode : (res.ok ? 0 : 1);
        const err = String(data.error || data.stderr || '').replace(/[\r\n|]+/g, ' ').slice(0, 300);
        return 'code|' + code + '|' + err + '\n' + String(data.stdout || '');
      } catch (e) {
        return 'code|-1|' + String(e && e.message ? e.message : e).replace(/[\r\n|]+/g, ' ') + '\n';
      }
    }
  }

  /* Load fetched HTML in an offscreen frame with scripts enabled and no
     same-origin access, so CSS and JavaScript run in document order and the
     frame can only talk back through postMessage. */
  function renderPage (url, html) {
    return new Promise((resolve, reject) => {
      const token = 'antknl' + (++renderSeq) + '_' + Math.random().toString(36).slice(2);
      const frame = document.createElement('iframe');
      frame.setAttribute('sandbox', 'allow-scripts');
      frame.setAttribute('aria-hidden', 'true');
      frame.setAttribute('tabindex', '-1');
      frame.style.cssText = 'position:fixed;left:-20000px;top:0;width:1024px;height:768px;border:0;opacity:0;pointer-events:none;';
      const timer = setTimeout(() => {
        if (!renderJobs.has(token)) return;
        renderJobs.delete(token);
        if (frame.parentNode) frame.parentNode.removeChild(frame);
        reject(new Error('page render timed out'));
      }, 6000);
      renderJobs.set(token, { frame, timer, resolve, reject });
      frame.srcdoc = instrument(html, url, token);
      (document.body || document.documentElement).appendChild(frame);
    });
  }

  /* Keep the page's head, but pin relative URLs to the fetched page and take
     out CSP/refresh metas that would block the renderer or navigate the frame.
     The snapshot script sits at the end of body, after the page's own scripts. */
  function instrument (html, url, token) {
    let out = String(html || '');
    out = out.replace(/<base\b[^>]*>/gi, '');
    out = out.replace(/<meta\b[^>]*http-equiv\s*=\s*["']?\s*(content-security-policy|refresh)\b[^>]*>/gi, '');
    const base = '<base href="' + String(url)
      .replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;') + '">';
    if (/<head\b[^>]*>/i.test(out)) {
      out = out.replace(/<head\b[^>]*>/i, m => m + base);
    } else if (/<html\b[^>]*>/i.test(out)) {
      out = out.replace(/<html\b[^>]*>/i, m => m + base);
    } else {
      const doctype = /<!doctype[^>]*>/i.exec(out);
      if (doctype) {
        const at = doctype.index + doctype[0].length;
        out = out.slice(0, at) + base + out.slice(at);
      } else {
        out = base + out;
      }
    }
    const boot = '<script>(' + pageBoot.toString() + ')(' + JSON.stringify(token) + ');</script>';
    if (/<\/body\s*>/i.test(out)) return out.replace(/<\/body\s*>/i, boot + '</body>');
    return out + boot;
  }

  /* Runs inside the sandboxed frame. It waits for the parser's scripts and a
     short quiet period, then walks the rendered DOM: prose stays in reading
     order, links keep their [n] where they sit, images become [[IMG:n]]
     placeholders, and hidden/CSS-only nodes are skipped. */
  function pageBoot (token) {
    'use strict';
    const MAX_LINKS = 60;
    const MAX_IMAGES = 3;
    const MAX_TEXT = 120000;
    const MAX_NODES = 12000;
    const BLOCKS = /^(ADDRESS|ARTICLE|ASIDE|BLOCKQUOTE|DD|DIV|DL|DT|FIELDSET|FIGCAPTION|FIGURE|FOOTER|FORM|H[1-6]|HEADER|HR|LI|MAIN|NAV|OL|P|PRE|SECTION|TABLE|TBODY|TD|TFOOT|TH|THEAD|TR|UL)$/;
    const SKIPS = /^(SCRIPT|STYLE|NOSCRIPT|TEMPLATE|HEAD|META|LINK|TITLE|SVG)$/;

    function clean (value) {
      return String(value == null ? '' : value).replace(/\s+/g, ' ').trim();
    }

    function absolute (value) {
      try { return new URL(value, document.baseURI).href; } catch (e) { return ''; }
    }

    function send (data) {
      data.antknl = 'antknl-page';
      data.token = token;
      try { parent.postMessage(data, '*'); } catch (e) { /* frame already gone */ }
    }

    function snapshot () {
      const links = [];
      const images = [];
      const byHref = Object.create(null);
      let out = '';
      let nodes = 0;

      function add (text) {
        if (!text) return;
        out += text;
        if (out.length > MAX_TEXT * 2) out = out.slice(0, MAX_TEXT * 2);
      }

      function newline () {
        if (out && out.charAt(out.length - 1) !== '\n') out += '\n';
      }

      function hidden (el) {
        try {
          const cs = getComputedStyle(el);
          return cs.display === 'none' || cs.visibility === 'hidden';
        } catch (e) { return false; }
      }

      function label (a) {
        let text = clean(a.textContent);
        if (text) return text;
        const img = a.querySelector('img');
        if (img) {
          text = clean(img.getAttribute('alt'));
          if (text) return text;
        }
        return clean(a.getAttribute('aria-label')) || clean(a.getAttribute('title')) || 'image';
      }

      function linkIndex (a) {
        let href = a.getAttribute('href') || '';
        if (!href || href.charAt(0) === '#' || /^javascript:/i.test(href)) return 0;
        href = absolute(href);
        if (!href) return 0;
        if (byHref[href]) return byHref[href];
        if (links.length >= MAX_LINKS) return 0;
        byHref[href] = links.length + 1;
        links.push(href + '|' + label(a).replace(/\|/g, '%7C'));
        return byHref[href];
      }

      function addImage (el) {
        let src = el.currentSrc || el.getAttribute('src') || '';
        const alt = clean(el.getAttribute('alt')) || 'image';
        if (!src || /^data:/i.test(src) || images.length >= MAX_IMAGES) { add(alt); return; }
        src = absolute(src);
        if (!src) { add(alt); return; }
        for (const line of images) {
          if (line.slice(0, line.indexOf('|')) === src) { add(alt); return; }
        }
        images.push(src + '|' + alt.replace(/\|/g, '%7C'));
        add(alt + '\n[[IMG:' + images.length + ']]\n');
      }

      function walk (node) {
        if (!node || nodes > MAX_NODES) return;
        if (node.nodeType === 3) {
          add(String(node.nodeValue).replace(/\s+/g, ' '));
          return;
        }
        if (node.nodeType !== 1) return;
        nodes += 1;
        const el = node;
        const tag = el.tagName;
        if (SKIPS.test(tag) || hidden(el)) return;
        if (tag === 'BR' || tag === 'HR') { newline(); return; }
        if (tag === 'IMG') { addImage(el); return; }
        const block = BLOCKS.test(tag);
        if (block) newline();
        if (tag === 'A') {
          const n = linkIndex(el);
          for (let c = el.firstChild; c; c = c.nextSibling) walk(c);
          if (n) add('[' + n + ']');
        } else if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || tag === 'BUTTON') {
          const value = clean(el.value || el.getAttribute('aria-label') ||
            el.getAttribute('placeholder') || el.textContent);
          if (value) add(value);
        } else {
          for (let c = el.firstChild; c; c = c.nextSibling) walk(c);
        }
        if (block) newline();
      }

      try { if (document.body) walk(document.body); } catch (e) { /* partial tree */ }
      let text = out.replace(/[ \t\f\v\u00a0]+/g, ' ')
        .replace(/ *\n */g, '\n').replace(/\n{3,}/g, '\n\n').trim();
      if (text.length > MAX_TEXT) text = text.slice(0, MAX_TEXT);

      let fg = '';
      let bg = '';
      try {
        const bodyStyle = getComputedStyle(document.body || document.documentElement);
        fg = bodyStyle.color || '';
        bg = bodyStyle.backgroundColor || '';
        if (!bg || bg === 'transparent' || bg === 'rgba(0, 0, 0, 0)') {
          const rootStyle = getComputedStyle(document.documentElement);
          bg = rootStyle.backgroundColor || '';
          if (!fg) fg = rootStyle.color || '';
        }
      } catch (e) { /* no layout */ }

      send({ ok: true, page: {
        title: clean(document.title).split('[[ANTKNL]]').join(' '),
        text: text.split('[[ANTKNL]]').join(' '),
        links: links.join('\n').split('[[ANTKNL]]').join(' '),
        images: images.join('\n').split('[[ANTKNL]]').join(' '),
        fg: fg,
        bg: bg
      } });
    }

    function settle () {
      let last = Date.now();
      const start = Date.now();
      let observer = null;
      try {
        observer = new MutationObserver(() => { last = Date.now(); });
        observer.observe(document.documentElement, {
          subtree: true, childList: true, characterData: true
        });
      } catch (e) { /* no observer, fixed wait */ }
      (function check () {
        if (Date.now() - last >= 350 || Date.now() - start >= 3000) {
          if (observer) { try { observer.disconnect(); } catch (e) { /* gone */ } }
          try { snapshot(); } catch (e) { send({ ok: false, error: String(e) }); }
        } else {
          setTimeout(check, 100);
        }
      })();
    }

    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', settle);
    } else {
      settle();
    }
  }

  /* HTML to console text: drop the parts that are not prose, keep block breaks
     so headings and list items still start on their own line. */
  function reduce (html) {
    let text = String(html);
    text = text.replace(/<!--[\s\S]*?-->/g, ' ');
    text = text.replace(/<(script|style|noscript|svg|template|head)\b[\s\S]*?<\/\1>/gi, ' ');
    text = text.replace(/<br\s*\/?>/gi, '\n');
    text = text.replace(/<\/(p|div|li|tr|h[1-6]|section|article|header|footer|pre|blockquote)>/gi, '\n');
    text = text.replace(/<li[^>]*>/gi, ' - ');
    text = text.replace(/<[^>]+>/g, ' ');
    text = decode(text);
    text = text.replace(/\r/g, '');
    text = text.replace(/[ \t\f\v\u00a0]+/g, ' ');
    text = text.replace(/ *\n */g, '\n');
    text = text.replace(/\n{3,}/g, '\n\n');
    return text.trim().slice(0, MAX_TEXT);
  }

  /* Visible text of an anchor. An <a> wrapped around only an <img> has none,
     so fall back to the image's alt text and then to "image". */
  function anchorText (a) {
    let text = (a.textContent || '').replace(/\s+/g, ' ').trim();
    if (!text) {
      const img = a.querySelector('img');
      const alt = img ? (img.getAttribute('alt') || '').replace(/\s+/g, ' ').trim() : '';
      text = alt || 'image';
    }
    return text.replace(/\|/g, '%7C');
  }

  function clamp (n, lo, hi) {
    return Math.max(lo, Math.min(hi, n));
  }

  /* SVG to BMP, for the rare SVG the browser's own decoder refuses. canvg
     (MIT, https://canvg.js.org) is imported on demand from a CDN and draws the
     vector into a canvas; bmpBlob() writes those pixels as a 24-bit BMP, which
     Image always decodes. Keeping the conversion inside the extension means a
     page never needs a second request or an external converter service. */
  async function svgToBmp (text) {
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
    ctx.fillRect(0, 0, box.w, box.h);
    const view = Canvg.fromString(ctx, text, { ignoreDimensions: true });
    await view.render();
    if (!canvas.width || !canvas.height) throw new Error('svg: empty canvas');
    return loadImage(bmpBlob(ctx.getImageData(0, 0, canvas.width, canvas.height)));
  }

  /* Width and height from an <svg> tag (attributes first, then viewBox). */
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
      w: clamp(Math.round(w || 300), 8, 2048),
      h: clamp(Math.round(h || 150), 8, 2048)
    };
  }

  /* Encode RGBA pixels as a bottom-up 32-bit BMP. A 32-bit row is exactly
     width x 4 bytes, so there is no padding and no stride to misalign; this
     matches the img2bmp encoder. */
  function bmpBlob (image) {
    const w = image.width;
    const h = image.height;
    const data = image.data;
    const pixels = w * h * 4;
    const buf = new Uint8Array(54 + pixels);
    const dv = new DataView(buf.buffer);
    buf[0] = 0x42;
    buf[1] = 0x4d;
    dv.setUint32(2, buf.length, true);
    dv.setUint32(10, 54, true);
    dv.setUint32(14, 40, true);
    dv.setInt32(18, w, true);
    dv.setInt32(22, h, true);
    dv.setUint16(26, 1, true);
    dv.setUint16(28, 32, true);
    dv.setUint32(34, pixels, true);
    dv.setInt32(38, 2835, true);
    dv.setInt32(42, 2835, true);
    let y = 0;
    while (y < h) {
      const src = (h - 1 - y) * w * 4;
      let dst = 54 + y * w * 4;
      let x = 0;
      while (x < w) {
        const i = src + x * 4;
        buf[dst] = data[i + 2];
        buf[dst + 1] = data[i + 1];
        buf[dst + 2] = data[i];
        buf[dst + 3] = 255;
        dst += 4;
        x += 1;
      }
      y += 1;
    }
    return new Blob([buf], { type: 'image/bmp' });
  }

  /* Load a fetched blob as a decoded image. The object URL is same-origin, so
     the canvas stays readable. */
  function loadImage (blob) {
    return new Promise((resolve, reject) => {
      const url = URL.createObjectURL(blob);
      const img = new Image();
      img.onload = () => { URL.revokeObjectURL(url); resolve(img); };
      img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('image decode failed')); };
      img.src = url;
    });
  }

  const ENTITIES = {
    amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', mdash: '-',
    ndash: '-', hellip: '...', rsquo: "'", lsquo: "'", rdquo: '"', ldquo: '"'
  };

  function decode (text) {
    return String(text).replace(/&(#x?[0-9a-f]+|[a-z]+);/gi, (whole, name) => {
      if (name[0] === '#') {
        const code = name[1] === 'x' || name[1] === 'X'
          ? parseInt(name.slice(2), 16)
          : parseInt(name.slice(1), 10);
        return Number.isFinite(code) && code > 0 && code < 0x110000
          ? String.fromCodePoint(code)
          : whole;
      }
      const key = name.toLowerCase();
      return key in ENTITIES ? ENTITIES[key] : whole;
    });
  }

  Scratch.extensions.register(new Net());
})(Scratch);
