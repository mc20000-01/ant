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

    /* Title, readable text and links in one fetch, separated by a marker the
       kernel can split on: three requests per page was needless. */
    async page (args) {
      try {
        const url = String((args && args.URL) || '').trim();
        const { res, body } = await this.get(url);
        if (!res.ok) return 'net: HTTP ' + res.status;
        const page = this.parse(url, body);
        return page.title + '[[ANTKNL]]' + page.text + '[[ANTKNL]]' + page.links;
      } catch (e) {
        return 'net: ' + e.message;
      }
    }

    parse (url, body) {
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
      const text = reduce(body);
      return { title: title.split('[[ANTKNL]]').join(' '), text: text.split('[[ANTKNL]]').join(' '), links: links.join('\n') };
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
