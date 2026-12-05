/* net.js - network helpers for antknl.
 *
 * The kernel's `browse` builtin needs the *text* of a page, not pixels, so this
 * extension fetches a URL and reduces the HTML to something a 38-column console
 * can show: tags gone, scripts and styles removed, whitespace collapsed.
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
          }
        ]
      };
    }

    async get (url) {
      const target = String(url || '').trim();
      if (!target) throw new Error('no URL');
      const res = await fetch(target, { mode: 'cors', redirect: 'follow' });
      const body = await res.text();
      return { res, body };
    }

    async fetchText (args) {
      try {
        const { body } = await this.get(args && args.URL);
        return body.slice(0, MAX_TEXT);
      } catch (e) {
        return 'net: ' + e.message;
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

    /* Title, readable text, links and the page's own fg|bg colours, in one
       fetch plus at most two stylesheet fetches. The kernel splits on the
       marker, so one page costs one round trip for the HTML. */
    async page (args) {
      try {
        const url = String((args && args.URL) || '').trim();
        const { res, body } = await this.get(url);
        if (!res.ok) return 'net: HTTP ' + res.status;
        const page = await this.parse(url, body);
        const SEP = '[[ANTKNL]]';
        return page.title + SEP + page.text + SEP + page.links + SEP + page.colors;
      } catch (e) {
        return 'net: ' + e.message;
      }
    }

    cssColor (value) {
      const v = String(value || '').trim().toLowerCase();
      if (/^#[0-9a-f]{6}$/.test(v)) return v;
      if (/^#[0-9a-f]{3}$/.test(v)) return '#' + v[1] + v[1] + v[2] + v[2] + v[3] + v[3];
      const m = v.match(/^rgba?\(\s*(\d+)[,\s]+(\d+)[,\s]+(\d+)/);
      if (m) {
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
      const links = [];
      const seen = new Set();
      for (const a of doc.querySelectorAll('a[href]')) {
        let href = a.getAttribute('href') || '';
        if (!href || href.startsWith('javascript:') || href.startsWith('#')) continue;
        try { href = new URL(href, url).href; } catch (e) { continue; }
        if (seen.has(href)) continue;
        seen.add(href);
        const text = (a.textContent || '').replace(/\s+/g, ' ').trim().replace(/\|/g, '%7C');
        links.push(href + '|' + (text || href));
        if (links.length >= 60) break;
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
      const text = reduce(body);
      return {
        title: title.split('[[ANTKNL]]').join(' '),
        text: text.split('[[ANTKNL]]').join(' '),
        links: links.join('\n'),
        colors: fg + '|' + bg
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
          const text = (a.textContent || '').replace(/\s+/g, ' ').trim().replace(/\|/g, '%7C');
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
