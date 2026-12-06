/* jsrun.js - the shell's "js" command and its page widgets, without a
   marketplace dependency.

   Evaluation runs in the page's global scope (so document, Scratch.vm and the
   other extensions are visible) and awaits a returned promise, which is what
   makes `js (async () => { ... })()` behave. Console calls made by the code
   are captured by the `capture` block used by the shell.

   Dynamic content: addScript and addStyle run exactly once for the same
   id/code (a changed id is replaced), addScriptSrc/addStyleSrc wait for the
   external file to load, and scripts that append their own <link> or <script>
   tags work because they run unsandboxed on the real page.

   Widgets are small DOM controls over the page. Buttons and textboxes run a
   snippet with `value`, `event` and `key` in scope; textboxes can be left,
   centred or right aligned, and a key can be bound to a snippet. */

(function (Scratch) {
  'use strict';
  if (!Scratch.extensions.unsandboxed) {
    throw new Error('jsrun must run unsandboxed (it evaluates code in the page)');
  }

  const cast = Scratch.Cast;
  const MAX_LINES = 200;
  const LOAD_TIMEOUT = 20000;
  const ALIGN = ['left', 'center', 'right'];

  /* eval() is the right scope for page code but does not allow top-level
     await; a code string that needs it is re-run as an AsyncFunction body. */
  const AsyncFunction = Object.getPrototypeOf(async function () {}).constructor;
  const needsAsync = (e) => e instanceof SyntaxError &&
    /await is only valid|import declarations may only appear/i.test(String(e && e.message));

  async function runCode (code, wantValue) {
    try {
      return await (0, eval)(code);
    } catch (e) {
      if (!needsAsync(e)) throw e;
      if (wantValue) {
        try {
          return await new AsyncFunction('return (' + code + '\n)')();
        } catch (e2) { /* an await statement, not an expression */ }
      }
      return await new AsyncFunction(code)();
    }
  }

  const valueText = (value) => {
    if (value === undefined) return '';
    try {
      return typeof value === 'string' ? value : JSON.stringify(value);
    } catch (e) {
      return String(value);
    }
  };

  /* document.write after the page has loaded normally replaces the whole
     document, which in an editor means wiping it. Loaders still use it, so
     turn it into an append: scripts run, styles apply, and each stylesheet or
     style block is only added once. */
  function installWrite () {
    if (window.__jsrunWrite) return;
    window.__jsrunWrite = true;
    const nativeWrite = document.write;
    const nativeWriteln = document.writeln;
    const inject = (html) => {
      if (!html) return;
      const template = document.createElement('template');
      template.innerHTML = html;
      for (const node of Array.from(template.content.childNodes)) {
        if (node.nodeType === 1 && node.tagName === 'SCRIPT') {
          const tag = document.createElement('script');
          for (const attr of Array.from(node.attributes)) tag.setAttribute(attr.name, attr.value);
          tag.textContent = node.textContent;
          document.body.appendChild(tag);
        } else if (node.nodeType === 1 && node.tagName === 'LINK' &&
            /(^|\s)stylesheet(\s|$)/i.test(node.getAttribute('rel') || '')) {
          if (!hasStyleSheet(node.getAttribute('href'))) document.head.appendChild(node);
        } else if (node.nodeType === 1 && node.tagName === 'STYLE') {
          if (!hasStyleText(node.textContent)) document.head.appendChild(node);
        } else {
          document.body.appendChild(node);
        }
      }
    };
    document.write = function (...parts) {
      if (document.readyState === 'loading') return nativeWrite.apply(document, parts);
      inject(parts.join(''));
    };
    document.writeln = function (...parts) {
      if (document.readyState === 'loading') return nativeWriteln.apply(document, parts);
      inject(parts.join('') + '\n');
    };
  }

  function hasStyleText (css) {
    for (const tag of document.querySelectorAll('style')) {
      if (tag.textContent === css) return true;
    }
    return false;
  }

  function hasStyleSheet (href) {
    if (!href) return false;
    let wanted = href;
    try { wanted = new URL(href, location.href).href; } catch (e) { /* leave as is */ }
    for (const link of document.querySelectorAll('link[rel~="stylesheet"]')) {
      if (link.href === wanted) return true;
    }
    return false;
  }

  const isField = (el) => {
    const node = el && el.nodeType === 3 ? el.parentElement : el;
    if (!node || !node.tagName) return false;
    return node.tagName === 'INPUT' || node.tagName === 'TEXTAREA' ||
      node.tagName === 'SELECT' || node.isContentEditable === true;
  };

  class JsRun {
    constructor () {
      /* Code evaluated here runs in the page's global scope. The editor keeps
         vm on window, but Scratch itself is only a module binding, so make the
         same object reachable for eval and for scripts that expect it. */
      if (!window.Scratch) window.Scratch = Scratch;
      if (!window.vm && Scratch.vm) window.vm = Scratch.vm;
      window.jsrun = this;
      installWrite();
      this.align = 'left';
      this.keyBinds = new Map();
      this.styleSeq = 0;
      this.onKey = this.onKey.bind(this);
      window.addEventListener('keydown', this.onKey, true);
    }

    getInfo () {
      return {
        id: 'jsrun',
        name: 'JS',
        color1: '#5b6d7a',
        blocks: [
          {
            opcode: 'run',
            blockType: Scratch.BlockType.COMMAND,
            text: 'run javascript [CODE]',
            arguments: { CODE: { type: Scratch.ArgumentType.STRING, defaultValue: 'console.log(location.host)' } }
          },
          {
            opcode: 'evaluate',
            blockType: Scratch.BlockType.REPORTER,
            text: 'javascript [CODE]',
            arguments: { CODE: { type: Scratch.ArgumentType.STRING, defaultValue: 'location.host' } }
          },
          {
            opcode: 'capture',
            blockType: Scratch.BlockType.REPORTER,
            text: 'javascript [CODE] and get console',
            arguments: { CODE: { type: Scratch.ArgumentType.STRING, defaultValue: 'console.log(1 + 1)' } }
          },
          {
            opcode: 'addScript',
            blockType: Scratch.BlockType.COMMAND,
            text: 'add script [CODE] with id [ID]',
            arguments: {
              CODE: { type: Scratch.ArgumentType.STRING, defaultValue: '' },
              ID: { type: Scratch.ArgumentType.STRING, defaultValue: 'antknl-script' }
            }
          },
          {
            opcode: 'addScriptSrc',
            blockType: Scratch.BlockType.COMMAND,
            text: 'add script from [SRC] with id [ID] and wait',
            arguments: {
              SRC: { type: Scratch.ArgumentType.STRING, defaultValue: 'https://example.com/script.js' },
              ID: { type: Scratch.ArgumentType.STRING, defaultValue: 'antknl-script-src' }
            }
          },
          {
            opcode: 'addStyle',
            blockType: Scratch.BlockType.COMMAND,
            text: 'add style [CSS] with id [ID] once',
            arguments: {
              CSS: { type: Scratch.ArgumentType.STRING, defaultValue: '' },
              ID: { type: Scratch.ArgumentType.STRING, defaultValue: 'antknl-style' }
            }
          },
          {
            opcode: 'addStyleSrc',
            blockType: Scratch.BlockType.COMMAND,
            text: 'add stylesheet from [URL] with id [ID] and wait',
            arguments: {
              URL: { type: Scratch.ArgumentType.STRING, defaultValue: 'https://example.com/style.css' },
              ID: { type: Scratch.ArgumentType.STRING, defaultValue: 'antknl-style-src' }
            }
          },
          {
            opcode: 'removeTag',
            blockType: Scratch.BlockType.COMMAND,
            text: 'remove tag with id [ID]',
            arguments: { ID: { type: Scratch.ArgumentType.STRING, defaultValue: 'antknl-script' } }
          },
          {
            opcode: 'addButton',
            blockType: Scratch.BlockType.COMMAND,
            text: 'add button [TEXT] with id [ID] that runs [CODE]',
            arguments: {
              TEXT: { type: Scratch.ArgumentType.STRING, defaultValue: 'Run' },
              ID: { type: Scratch.ArgumentType.STRING, defaultValue: 'antknl-button' },
              CODE: { type: Scratch.ArgumentType.STRING, defaultValue: 'console.log("clicked")' }
            }
          },
          {
            opcode: 'addTextbox',
            blockType: Scratch.BlockType.COMMAND,
            text: 'add textbox [PLACEHOLDER] with id [ID] aligned [ALIGN] that runs [CODE] on Enter',
            arguments: {
              PLACEHOLDER: { type: Scratch.ArgumentType.STRING, defaultValue: 'Type here' },
              ID: { type: Scratch.ArgumentType.STRING, defaultValue: 'antknl-textbox' },
              ALIGN: { type: Scratch.ArgumentType.STRING, menu: 'align', defaultValue: 'left' },
              CODE: { type: Scratch.ArgumentType.STRING, defaultValue: 'console.log(value)' }
            }
          },
          {
            opcode: 'alignWidgets',
            blockType: Scratch.BlockType.COMMAND,
            text: 'align widgets [ALIGN]',
            arguments: {
              ALIGN: { type: Scratch.ArgumentType.STRING, menu: 'align', defaultValue: 'left' }
            }
          },
          {
            opcode: 'clearWidgets',
            blockType: Scratch.BlockType.COMMAND,
            text: 'clear widgets and key bindings'
          },
          {
            opcode: 'bindKey',
            blockType: Scratch.BlockType.COMMAND,
            text: 'when key [KEY] is pressed run [CODE]',
            arguments: {
              KEY: { type: Scratch.ArgumentType.STRING, defaultValue: 'F2' },
              CODE: { type: Scratch.ArgumentType.STRING, defaultValue: 'console.log("key")' }
            }
          },
          {
            opcode: 'unbindKey',
            blockType: Scratch.BlockType.COMMAND,
            text: 'stop key [KEY] binding',
            arguments: {
              KEY: { type: Scratch.ArgumentType.STRING, defaultValue: 'F2' }
            }
          }
        ],
        menus: {
          align: {
            acceptReporters: true,
            items: ALIGN
          }
        }
      };
    }

    /* Indirect eval: the code sees window and the active page, not this
       method's scope. A returned promise is awaited so async snippets and
       fetch/load chains finish before the block does. */
    async run (args) {
      try {
        await runCode(cast.toString(args.CODE));
      } catch (e) {
        console.error('js: ' + (e && e.message ? e.message : e));
      }
    }

    async evaluate (args) {
      try {
        return valueText(await runCode(cast.toString(args.CODE), true));
      } catch (e) {
        return 'js: ' + (e && e.message ? e.message : e);
      }
    }

    async capture (args) {
      const code = cast.toString(args.CODE);
      const saved = {};
      const lines = [];
      const record = (...parts) => {
        if (lines.length < MAX_LINES) lines.push(parts.map(valueText).join(' '));
      };
      for (const kind of ['log', 'info', 'warn', 'error', 'debug']) {
        saved[kind] = console[kind];
        console[kind] = record;
      }
      let result;
      try {
        result = await runCode(code, true);
      } catch (e) {
        lines.push('js: ' + (e && e.message ? e.message : e));
      } finally {
        for (const kind of Object.keys(saved)) console[kind] = saved[kind];
      }
      if (lines.length) return lines.join('\n');
      return valueText(result);
    }

    addScript (args) {
      this.scriptTag(cast.toString(args.CODE), cast.toString(args.ID));
    }

    async addScriptSrc (args) {
      const src = cast.toString(args.SRC).trim();
      const id = cast.toString(args.ID).trim();
      if (!src) return false;
      if (this.hasScriptSrc(src)) return true;
      const old = id ? document.getElementById(id) : null;
      if (old) old.remove();
      const tag = document.createElement('script');
      if (id) tag.id = id;
      tag.src = src;
      return this.waitFor(tag, 'script', src);
    }

    /* Replace a same-id tag only when its code changed; fill the new one
       *before* appending it, which is what makes the browser execute it. */
    scriptTag (code, id) {
      if (!document.body) return null;
      if (id) {
        const old = document.getElementById(id);
        if (old && old.tagName === 'SCRIPT' && old.textContent === code) return old;
        if (old) old.remove();
      } else {
        for (const tag of document.scripts) {
          if (!tag.src && tag.textContent === code) return tag;
        }
      }
      const tag = document.createElement('script');
      if (id) tag.id = id;
      tag.textContent = code;
      document.body.appendChild(tag);
      return tag;
    }

    /* One <style> per id and per exact CSS: calling this on every tick must
       not pile up copies or restart the page's CSS. */
    addStyle (args) {
      const id = cast.toString(args.ID).trim();
      const css = cast.toString(args.CSS);
      if (id) {
        const old = document.getElementById(id);
        if (old && old.tagName === 'STYLE') {
          if (old.textContent !== css) old.textContent = css;
          return true;
        }
        if (old) old.remove();
      } else if (hasStyleText(css)) {
        return true;
      }
      const tag = document.createElement('style');
      if (id) {
        tag.id = id;
      } else {
        this.styleSeq += 1;
        tag.id = 'jsrun-style-' + this.styleSeq;
      }
      tag.textContent = css;
      document.head.appendChild(tag);
      return true;
    }

    async addStyleSrc (args) {
      const href = cast.toString(args.URL).trim();
      const id = cast.toString(args.ID).trim();
      if (!href) return false;
      if (this.hasStyleSrc(href)) return true;
      const old = id ? document.getElementById(id) : null;
      if (old) old.remove();
      const link = document.createElement('link');
      link.rel = 'stylesheet';
      if (id) link.id = id;
      link.href = href;
      return this.waitFor(link, 'link', href);
    }

    removeTag (args) {
      const id = cast.toString(args.ID).trim();
      const tag = id ? document.getElementById(id) : null;
      if (tag) tag.remove();
    }

    /* ------------------------------------------------------------- widgets */

    widgets () {
      let bar = document.getElementById('antknl-widgets');
      if (!bar) {
        bar = document.createElement('div');
        bar.id = 'antknl-widgets';
        document.body.appendChild(bar);
      }
      this.styleBar(bar);
      return bar;
    }

    styleBar (bar) {
      let justify = 'flex-start';
      let left = '8px';
      let right = 'auto';
      let transform = 'none';
      if (this.align === 'center') {
        justify = 'center';
        left = '50%';
        transform = 'translateX(-50%)';
      } else if (this.align === 'right') {
        justify = 'flex-end';
        left = 'auto';
        right = '8px';
      }
      bar.style.cssText = 'position:fixed;left:' + left + ';right:' + right + ';bottom:8px;' +
        'transform:' + transform + ';z-index:99999;display:flex;gap:6px;align-items:center;' +
        'justify-content:' + justify + ';padding:6px;border-radius:6px;max-width:96vw;' +
        'overflow-x:auto;background:rgba(20,22,26,.85);font:12px/1.2 sans-serif;color:#eee;' +
        'text-align:' + this.align;
    }

    alignWidgets (args) {
      const align = cast.toString(args.ALIGN).toLowerCase();
      this.align = ALIGN.indexOf(align) >= 0 ? align : 'left';
      const bar = document.getElementById('antknl-widgets');
      if (!bar) return;
      this.styleBar(bar);
      for (const button of bar.querySelectorAll('button')) button.style.textAlign = this.align;
    }

    /* The snippet gets `value`, `event` and `key`, so one expression can use
       the textbox contents or the keyboard event without a lookup. */
    invoke (code, value, event, key) {
      try {
        const result = new Function('value', 'event', 'key', code)(value, event, key);
        if (result && typeof result.then === 'function') {
          result.catch((e) => console.error('jsrun widget: ' + (e && e.message ? e.message : e)));
        }
      } catch (e) {
        console.error('jsrun widget: ' + (e && e.message ? e.message : e));
      }
    }

    sameWidget (old, kind, text, code, align) {
      return old && old.dataset && old.dataset.jsrun === kind &&
        old.dataset.text === text && old.dataset.code === code &&
        (align === undefined || old.dataset.align === align);
    }

    addButton (args) {
      const id = cast.toString(args.ID).trim();
      const text = cast.toString(args.TEXT);
      const code = cast.toString(args.CODE);
      const old = id ? document.getElementById(id) : null;
      if (this.sameWidget(old, 'button', text, code)) return;
      if (old) old.remove();
      const button = document.createElement('button');
      if (id) button.id = id;
      button.type = 'button';
      button.textContent = text;
      button.dataset.jsrun = 'button';
      button.dataset.text = text;
      button.dataset.code = code;
      button.style.cssText = 'padding:4px 10px;border-radius:4px;border:1px solid #555;' +
        'background:#2c313a;color:#eee;cursor:pointer;text-align:' + this.align;
      button.addEventListener('click', (event) => {
        button.blur();
        this.invoke(code, '', event, keyName(event));
      });
      this.widgets().appendChild(button);
    }

    addTextbox (args) {
      const id = cast.toString(args.ID).trim();
      const placeholder = cast.toString(args.PLACEHOLDER);
      const code = cast.toString(args.CODE);
      let align = cast.toString(args.ALIGN).toLowerCase();
      if (ALIGN.indexOf(align) < 0) align = 'left';
      const old = id ? document.getElementById(id) : null;
      if (this.sameWidget(old, 'textbox', placeholder, code, align)) return;
      if (old) old.remove();
      const input = document.createElement('input');
      if (id) input.id = id;
      input.type = 'text';
      input.placeholder = placeholder;
      input.dataset.jsrun = 'textbox';
      input.dataset.text = placeholder;
      input.dataset.code = code;
      input.dataset.align = align;
      input.style.cssText = 'padding:4px 8px;border-radius:4px;border:1px solid #555;' +
        'background:#171a1f;color:#eee;text-align:' + align;
      input.addEventListener('keydown', (event) => {
        if (event.key === 'Enter') this.invoke(code, input.value, event, event.key);
      });
      this.widgets().appendChild(input);
    }

    clearWidgets () {
      const bar = document.getElementById('antknl-widgets');
      if (bar) bar.remove();
      this.keyBinds.clear();
    }

    /* ---------------------------------------------------------------- keys */

    bindKey (args) {
      const key = cast.toString(args.KEY).trim().toLowerCase();
      if (!key) return;
      this.keyBinds.set(key, cast.toString(args.CODE));
    }

    unbindKey (args) {
      this.keyBinds.delete(cast.toString(args.KEY).trim().toLowerCase());
    }

    onKey (event) {
      if (isField(event.target) || this.keyBinds.size === 0) return;
      const byKey = this.keyBinds.get(String(event.key).toLowerCase());
      const byCode = this.keyBinds.get(String(event.code).toLowerCase());
      const code = byKey !== undefined ? byKey : byCode;
      if (code === undefined) return;
      this.invoke(code, '', event, event.key);
    }

    /* ------------------------------------------------------------- helpers */

    hasScriptSrc (src) {
      const wanted = new URL(src, location.href).href;
      for (const tag of document.scripts) {
        if (tag.src === wanted) return true;
      }
      return false;
    }

    hasStyleSrc (href) {
      return hasStyleSheet(href);
    }

    /* Append a tag and resolve when the browser has run/applied it. A slow CDN
       must not hang the script forever, so the wait is capped. */
    waitFor (tag, kind, url) {
      return new Promise((resolve) => {
        let done = false;
        const finish = (ok, why) => {
          if (done) return;
          done = true;
          clearTimeout(timer);
          if (!ok) console.error('jsrun: ' + kind + ' ' + why + ': ' + url);
          resolve(ok);
        };
        const timer = setTimeout(() => finish(false, 'timed out'), LOAD_TIMEOUT);
        tag.addEventListener('load', () => finish(true, 'loaded'));
        tag.addEventListener('error', () => finish(false, 'failed'));
        if (kind === 'link') {
          document.head.appendChild(tag);
        } else {
          document.body.appendChild(tag);
        }
      });
    }
  }

  const keyName = (event) => (event && event.key ? event.key : '');

  Scratch.extensions.register(new JsRun());
})(Scratch);
