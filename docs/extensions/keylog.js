/* keylog.js - keyboard debug recorder for the Fractch terminal.
 *
 * The project types through Scratch's "key pressed?" block, which only fires
 * for keys the runtime has been taught. This extension sits on the real DOM
 * keyboard events instead, so the log shows what actually reached the page,
 * and next to each line the same state seen through Scratch: the VM's held
 * key list and what getKeyIsDown() answers for that very key. If the DOM sees
 * "a" but vm=[], the runtime is not getting keys at all (focus); if vm holds
 * "a" and getKeyIsDown is true while the terminal does not type, the bug is in
 * kbd_spec or the scan loop instead.
 *
 * It has to run unsandboxed (window + Scratch.vm), so MistWarp will ask you to
 * approve it once per project load. It is embedded in the .sb3 as a data URL,
 * so nothing has to be hosted.
 *
 * Press Ctrl+Shift+D at any moment to copy the log to the clipboard and save
 * it as kbd-debug.log. That runs off the DOM listener, so it keeps working
 * even when typing into the terminal does not.
 */
(function (Scratch) {
  'use strict';

  if (!Scratch.extensions.unsandboxed) {
    throw new Error('KeyLog must run unsandboxed: it listens for real keyboard events.');
  }

  /* Loading the project twice (or reloading without a full refresh) used to
     install a second keydown listener, and every key was queued twice. One
     listener per page is enough. */
  if (window.__antknlKeylog) return;
  window.__antknlKeylog = true;

  const MAX_LINES = 500;
  const FILE_NAME = 'kbd-debug.log';

  class KeyLog {
    constructor (runtime) {
      this.runtime = runtime;
      /* The project asks for the warp timer: a runaway "run without screen
         refresh" loop pauses instead of freezing the page. TurboWarp only
         enables it in the editor, and neither the project settings comment nor
         the Runtime Options extension can reach compiler options, so set it
         here - at project load, before the green flag compiles a script. */
      try {
        if (Scratch.vm && Scratch.vm.setCompilerOptions) {
          Scratch.vm.setCompilerOptions({ warpTimer: true });
        }
      } catch (e) { /* runtime without compiler options */ }
      this.lines = [];
      this.recording = true;
      this.autoCopy = false;
      this.events = 0;
      this.last = '';
      this.lastCode = '';
      this.onKeyDown = this.onKeyDown.bind(this);
      this.onKeyUp = this.onKeyUp.bind(this);
      this.onPaste = this.onPaste.bind(this);
      window.addEventListener('keydown', this.onKeyDown, true);
      window.addEventListener('keyup', this.onKeyUp, true);
      /* Ctrl+V: the terminal has no text field, so the browser's paste event is
         turned into ordinary key tokens here. */
      window.addEventListener('paste', this.onPaste, true);
      /* The top bar shows a clock and the battery; the battery API is async and
         only needs asking once, so cache the last answer and refresh it on the
         usual level events. */
      this.battery = '';
      this.watchBattery();
      this.setStageVar('kbd_ext', 1);
      this.add('keylog: listening on ' + location.host + ' (' + this.stamp() + ')');
    }

    stageLookup (name, type) {
      try {
        return Scratch.vm.runtime.getTargetForStage().lookupVariableByNameAndType(name, type);
      } catch (e) {
        return null;
      }
    }

    setStageVar (name, value) {
      const variable = this.stageLookup(name, '');
      if (variable) variable.value = value;
    }

    /* Hand a real key name to the project. Nothing here depends on Scratch's
       own key detection, and the project only reads a normal list, so a
       missing extension cannot break its scripts. */
    pushKey (key) {
      if (key === 'Shift' || key === 'Control' || key === 'Alt' || key === 'Meta' ||
          key === 'CapsLock' || key === 'Dead' || key === 'Unidentified') return;
      /* Never steal keys from a text field in the editor (renaming a sprite,
         typing in a prompt, and so on). */
      const focused = document.activeElement;
      if (focused && (focused.tagName === 'INPUT' || focused.tagName === 'TEXTAREA' ||
          focused.isContentEditable)) return;
      const queue = this.stageLookup('kbd_dom', 'list');
      if (!queue || !Array.isArray(queue.value)) return;
      queue.value.push(key);
      while (queue.value.length > 64) queue.value.shift();
      this.setStageVar('kbd_dom_ok', 1);
    }

    /* Paste needs no clipboard permission: the paste event carries the text.
       One item per character is exactly what the terminal's key scan reads,
       and a newline becomes Enter so a pasted command runs. */
    pasteText (text) {
      const body = String(text == null ? '' : text);
      if (!body) return 0;
      const queue = this.stageLookup('kbd_dom', 'list');
      if (!queue || !Array.isArray(queue.value)) return 0;
      let added = 0;
      for (const ch of body) {
        if (ch === '\r') continue;
        queue.value.push(ch === '\n' ? 'Enter' : ch);
        added += 1;
      }
      while (queue.value.length > 4096) queue.value.shift();
      this.setStageVar('kbd_dom_ok', 1);
      return added;
    }

    onPaste (e) {
      const focused = document.activeElement;
      if (focused && (focused.tagName === 'INPUT' || focused.tagName === 'TEXTAREA' ||
          focused.isContentEditable)) return;
      const data = e.clipboardData || window.clipboardData;
      if (!data) return;
      const text = data.getData('text/plain') || data.getData('Text');
      if (!text) return;
      e.preventDefault();
      const n = this.pasteText(text);
      if (n > 0) {
        this.events += 1;
        this.last = 'paste';
        this.add(this.stamp() + ' paste chars=' + n);
      }
    }

    stamp () {
      return (performance.now() / 1000).toFixed(2) + 's';
    }

    add (text) {
      this.lines.push(text);
      if (this.lines.length > MAX_LINES) this.lines.shift();
    }

    /* Stage variable by name, or "<missing>". */
    stageVar (name) {
      try {
        const stage = Scratch.vm.runtime.getTargetForStage();
        const variable = stage.lookupVariableByNameAndType(name, '');
        if (!variable) return '<missing>';
        const value = variable.value;
        return typeof value === 'string' ? JSON.stringify(value) : String(value);
      } catch (e) {
        return '<unreadable>';
      }
    }

    /* The VM's own keyboard state, for comparison with the DOM event. */
    vmHeld () {
      try {
        const held = Scratch.vm.runtime.ioDevices.keyboard._keysPressed;
        return Array.isArray(held) && held.length ? JSON.stringify(held) : '[]';
      } catch (e) {
        return '<unavailable>';
      }
    }

    queuedKeys () {
      const queue = this.stageLookup('kbd_dom', 'list');
      return queue && Array.isArray(queue.value) ? queue.value.length : '<missing>';
    }

    vmDown (key) {
      try {
        return String(Scratch.vm.runtime.ioDevices.keyboard.getKeyIsDown(key));
      } catch (e) {
        return '<unavailable>';
      }
    }

    onKeyDown (e) {
      if (e.ctrlKey && e.shiftKey && (e.code === 'KeyD' || e.key === 'D' || e.key === 'd')) {
        e.preventDefault();
        this.doDump();
        return;
      }
      if (!this.recording) return;
      this.last = String(e.key);
      /* e.repeat is the OS auto-repeat; queueing it as well as the first
         keydown is another source of doubled characters. */
      /* Ctrl+C copies, Ctrl+K interrupts. They are queued as two-character
         markers because the terminal reads the same queue as typed text. */
      const combo = e.ctrlKey && !e.altKey && !e.metaKey ? String(e.key).toLowerCase() : '';
      if (!e.repeat && (combo === 'c' || combo === 'k')) {
        this.pushKey('^' + combo.toUpperCase(), true);
        this.events += 1;
        this.lastCode = String(e.code || '');
        return;
      }
      if (!e.ctrlKey && !e.metaKey && !e.altKey && !e.repeat) this.pushKey(this.last);
      this.events += 1;
      this.lastCode = String(e.code || '');
      const mods = [
        e.ctrlKey && 'ctrl',
        e.shiftKey && 'shift',
        e.altKey && 'alt',
        e.metaKey && 'meta'
      ].filter(Boolean).join('+') || 'none';
      this.add(
        this.stamp() + ' down key=' + JSON.stringify(this.last) +
        ' code=' + JSON.stringify(this.lastCode) +
        ' keyCode=' + e.keyCode +
        ' repeat=' + e.repeat +
        ' mods=' + mods +
        ' vmHeld=' + this.vmHeld() +
        ' vmDown=' + this.vmDown(this.last)
      );
      if (this.autoCopy) this.writeClipboard(false);
    }

    onKeyUp (e) {
      if (!this.recording) return;
      this.add(this.stamp() + ' up   key=' + JSON.stringify(String(e.key)) + ' vmHeld=' + this.vmHeld());
    }

    text () {
      return this.lines.join('\n');
    }

    /* One line each for the variables the terminal actually uses. */
    snapshot () {
      const rows = [
        '--- fractch terminal state ---',
        'grid=' + this.stageVar('tty_cols') + 'x' + this.stageVar('tty_rows') +
          ' font_px=' + this.stageVar('t_px') +
          ' kb_want=' + this.stageVar('kb_want'),
        'kbd_line=' + this.stageVar('kbd_line') +
          ' kbd_hist_i=' + this.stageVar('kbd_hist_i'),
        'tty_dirty=' + this.stageVar('tty_dirty') +
          ' bar_dirty=' + this.stageVar('bar_dirty') +
          ' tty_scroll=' + this.stageVar('tty_scroll'),
        'kbd_ext=' + this.stageVar('kbd_ext') +
          ' kbd_dom_ok=' + this.stageVar('kbd_dom_ok') +
          ' kbd_dom_queued=' + this.queuedKeys(),
        'kbd_dbg=' + String(this.stageVar('kbd_dbg')).slice(0, 300),
        'vmHeld=' + this.vmHeld(),
        'vmDown(a)=' + this.vmDown('a') +
          ' vmDown(space)=' + this.vmDown('space') +
          ' vmDown(Enter)=' + this.vmDown('Enter'),
        '--- end ---'
      ];
      return rows.join('\n');
    }

    doDump () {
      const copied = this.writeClipboard(true);
      this.writeFile();
      this.add('keylog: dump written (clipboard ' + (copied ? 'ok' : 'blocked') + ')');
    }

    writeClipboard (withSnapshot) {
      const body = this.text() + (withSnapshot ? '\n' + this.snapshot() : '');
      try {
        if (navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(body).catch(() => {});
          return true;
        }
      } catch (e) { /* fall through */ }
      try {
        const area = document.createElement('textarea');
        area.value = body;
        area.style.position = 'fixed';
        area.style.top = '-1000px';
        document.body.appendChild(area);
        area.select();
        const ok = document.execCommand('copy');
        area.remove();
        return ok;
      } catch (e) {
        return false;
      }
    }

    writeClipboardRaw (text) {
      try {
        if (navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(text).catch(() => {});
          return true;
        }
      } catch (e) { /* fall through */ }
      try {
        const area = document.createElement('textarea');
        area.value = text;
        area.style.position = 'fixed';
        area.style.top = '-1000px';
        document.body.appendChild(area);
        area.select();
        const ok = document.execCommand('copy');
        area.remove();
        return ok;
      } catch (e) {
        return false;
      }
    }

    writeFileRaw (text, name) {
      try {
        const blob = new Blob([text], {type: 'text/plain'});
        const link = document.createElement('a');
        link.href = URL.createObjectURL(blob);
        link.download = name;
        document.body.appendChild(link);
        link.click();
        setTimeout(() => {
          URL.revokeObjectURL(link.href);
          link.remove();
        }, 1000);
        return true;
      } catch (e) {
        return false;
      }
    }

    writeFile (name) {
      const body = this.text() + '\n' + this.snapshot();
      try {
        window.localStorage.setItem('fractch-keylog', body);
      } catch (e) { /* private mode */ }
      try {
        const blob = new Blob([body], {type: 'text/plain'});
        const link = document.createElement('a');
        link.href = URL.createObjectURL(blob);
        link.download = name || FILE_NAME;
        document.body.appendChild(link);
        link.click();
        setTimeout(() => {
          URL.revokeObjectURL(link.href);
          link.remove();
        }, 1000);
        return true;
      } catch (e) {
        return false;
      }
    }

    getInfo () {
      return {
        id: 'keylog',
        name: 'KeyLog',
        color1: '#2f6f4f',
        color2: '#245840',
        blocks: [
          {
            opcode: 'dump',
            blockType: Scratch.BlockType.COMMAND,
            text: 'copy log to clipboard and save file'
          },
          {
            opcode: 'copy',
            blockType: Scratch.BlockType.COMMAND,
            text: 'copy log to clipboard'
          },
          {
            opcode: 'save',
            blockType: Scratch.BlockType.COMMAND,
            text: 'save log as [NAME]',
            arguments: {
              NAME: {type: Scratch.ArgumentType.STRING, defaultValue: FILE_NAME}
            }
          },
          {
            opcode: 'log',
            blockType: Scratch.BlockType.COMMAND,
            text: 'add line [TEXT]',
            arguments: {
              TEXT: {type: Scratch.ArgumentType.STRING, defaultValue: ''}
            }
          },
          {
            opcode: 'clear',
            blockType: Scratch.BlockType.COMMAND,
            text: 'clear log'
          },
          {
            opcode: 'record',
            blockType: Scratch.BlockType.COMMAND,
            text: 'record keys [ON]',
            arguments: {
              ON: {type: Scratch.ArgumentType.STRING, defaultValue: '1'}
            }
          },
          {
            opcode: 'autocopy',
            blockType: Scratch.BlockType.COMMAND,
            text: 'copy after every key [ON]',
            arguments: {
              ON: {type: Scratch.ArgumentType.STRING, defaultValue: '1'}
            }
          },
          {
            opcode: 'putText',
            blockType: Scratch.BlockType.COMMAND,
            text: 'copy text [TEXT]',
            arguments: {
              TEXT: {type: Scratch.ArgumentType.STRING, defaultValue: ''}
            }
          },
          {
            opcode: 'saveText',
            blockType: Scratch.BlockType.COMMAND,
            text: 'save text [TEXT] as [NAME]',
            arguments: {
              TEXT: {type: Scratch.ArgumentType.STRING, defaultValue: ''},
              NAME: {type: Scratch.ArgumentType.STRING, defaultValue: 'dbout.txt'}
            }
          },
          {
            opcode: 'frame',
            blockType: Scratch.BlockType.COMMAND,
            text: 'show page [URL] in a sandboxed frame',
            arguments: {
              URL: { type: Scratch.ArgumentType.STRING, defaultValue: 'https://example.com/' }
            }
          },
          {
            opcode: 'frameOff',
            blockType: Scratch.BlockType.COMMAND,
            text: 'close the page frame'
          },
          {
            opcode: 'saveStore',
            blockType: Scratch.BlockType.COMMAND,
            text: 'save [VALUE] to browser key [KEY]',
            arguments: {
              VALUE: { type: Scratch.ArgumentType.STRING, defaultValue: '' },
              KEY: { type: Scratch.ArgumentType.STRING, defaultValue: 'antknl' }
            }
          },
          {
            opcode: 'loadStore',
            blockType: Scratch.BlockType.REPORTER,
            text: 'browser key [KEY]',
            arguments: {
              KEY: { type: Scratch.ArgumentType.STRING, defaultValue: 'antknl' }
            }
          },
          {
            opcode: 'copyAnsi',
            blockType: Scratch.BlockType.COMMAND,
            text: 'copy [TEXT] as ANSI, palette [PALETTE]',
            arguments: {
              TEXT: { type: Scratch.ArgumentType.STRING, defaultValue: '' },
              PALETTE: { type: Scratch.ArgumentType.STRING, defaultValue: '[]' }
            }
          },
          {
            opcode: 'getText',
            blockType: Scratch.BlockType.REPORTER,
            text: 'whole log'
          },
          {
            opcode: 'lastKey',
            blockType: Scratch.BlockType.REPORTER,
            text: 'last key'
          },
          {
            opcode: 'lastKeyCode',
            blockType: Scratch.BlockType.REPORTER,
            text: 'last key code'
          },
          {
            opcode: 'keyCount',
            blockType: Scratch.BlockType.REPORTER,
            text: 'key count'
          },
          {
            opcode: 'glyphIndex',
            blockType: Scratch.BlockType.REPORTER,
            text: 'glyph index of [CH]',
            arguments: {
              CH: { type: Scratch.ArgumentType.STRING, defaultValue: 'A' }
            }
          },
          {
            opcode: 'consoleLog',
            blockType: Scratch.BlockType.COMMAND,
            text: 'console.log [TEXT]',
            arguments: {
              TEXT: { type: Scratch.ArgumentType.STRING, defaultValue: '' }
            }
          },
          {
            opcode: 'clockText',
            blockType: Scratch.BlockType.REPORTER,
            text: 'clock HH:MM:SS'
          },
          {
            opcode: 'batteryText',
            blockType: Scratch.BlockType.REPORTER,
            text: 'battery'
          },
          {
            opcode: 'screenSize',
            blockType: Scratch.BlockType.REPORTER,
            text: 'screen size'
          }
        ]
      };
    }

    /* Block implementations. args are named as in getInfo above. */
    dump () { this.doDump(); }
    copy () { return this.writeClipboard(true); }
    putText (args) { this.writeClipboardRaw(String((args && args.TEXT) || '')); return ''; }
    saveText (args) {
      this.writeFileRaw(String((args && args.TEXT) || ''), String((args && args.NAME) || 'dbout.txt'));
      return '';
    }
    save (args) { return this.writeFile(args && args.NAME); }
    log (args) { this.add('project ' + String((args && args.TEXT) || '')); }
    clear () { this.lines.length = 0; this.add('keylog: cleared'); }
    record (args) { this.recording = String((args && args.ON) || '1') !== '0'; return ''; }
    autocopy (args) { this.autoCopy = String((args && args.ON) || '1') !== '0'; return ''; }
    /* The console keeps colour as {0}..{7} markers; pasted text needs real
       ANSI so the copy looks like the screen. */
    copyAnsi (args) {
      const text = String((args && args.TEXT) || '');
      let palette = [];
      try { palette = JSON.parse(String((args && args.PALETTE) || '[]')); } catch (e) { palette = []; }
      const rgb = palette.map(hex => {
        const m = /^#?([0-9a-f]{6})$/i.exec(String(hex).trim());
        if (!m) return null;
        const n = parseInt(m[1], 16);
        return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
      });
      const ESC = '\u001b';
      let out = ESC + '[0m';
      for (let i = 0; i < text.length; i += 1) {
        const ch = text[i];
        if (ch === '{' && text[i + 2] === '}') {
          const m = text[i + 1];
          if (/[0-9]/.test(m)) {
            const c = rgb[Number(m)];
            out += c ? ESC + '[38;2;' + c[0] + ';' + c[1] + ';' + c[2] + 'm' : ESC + '[0m';
          } else if (m === '~') {
            out += ESC + '[4m';
          } else if (m === '^') {
            out += ESC + '[24m';
          } else if (m === 'I') {
            out += ESC + '[3m';
          } else if (m === 'i') {
            out += ESC + '[23m';
          } else if (m === 'B') {
            out += ESC + '[1m';
          } else if (m === 'T') {
            out += ESC + '[2m';
          } else if (m === 'b' || m === 't') {
            out += ESC + '[22m';
          }
          /* {U} {L} {u} and anything unknown carry no ANSI state. */
          i += 2;
        } else if (ch === '\n') {
          out += ESC + '[0m\n';
        } else {
          out += ch;
        }
      }
      out += ESC + '[0m';
      this.writeClipboardRaw(out);
      return '';
    }

    /* The Drives extension keeps everything in memory and only pretends to
       support storage modes, so the kernel parks its export here: that is what
       makes the same drive come back after a reload. */
    watchBattery () {
      try {
        if (!navigator.getBattery) return;
        navigator.getBattery().then(b => {
          const show = () => {
            const pct = Math.round((Number(b.level) || 0) * 100);
            this.battery = pct + '%' + (b.charging ? '+' : '');
          };
          show();
          b.addEventListener('levelchange', show);
          b.addEventListener('chargingchange', show);
        }).catch(() => { /* no battery on this machine */ });
      } catch (e) { /* blocked */ }
    }

    clockText () {
      const d = new Date();
      const p = n => ('0' + n).slice(-2);
      return p(d.getHours()) + ':' + p(d.getMinutes()) + ':' + p(d.getSeconds());
    }

    batteryText () { return this.battery || ''; }
    screenSize () {
      try {
        const w = window.innerWidth || 480;
        const h = window.innerHeight || 360;
        return Math.round(w) + 'x' + Math.round(h);
      } catch (e) { return '480x360'; }
    }

    /* tui mode's only output channel: a real console.log, so the whole kernel
       can be read in devtools while the shell reads lines with ask. */
    consoleLog (args) {
      try {
        console.log(String((args && args.TEXT) || ''));
      } catch (e) { /* no console */ }
      return '';
    }

    /* A real page, with its JavaScript, in a frame that cannot leave itself:
       the sandbox has no allow-popups and no allow-top-navigation, so links
       open inside the frame and nothing can navigate the editor away. The
       frame is sized to the stage (same shape, 8% in on each side) and starts
       below the top bar so the bar stays visible and clickable. */
    stageBox () {
      const canvas = document.querySelector('canvas');
      if (canvas && canvas.getBoundingClientRect) {
        const r = canvas.getBoundingClientRect();
        if (r.width > 40 && r.height > 40) return r;
      }
      return { left: 0, top: 0, width: window.innerWidth, height: window.innerHeight };
    }

    placeFrame (frame) {
      const r = this.stageBox();
      const insetX = Math.round(r.width * 0.08);
      const insetY = Math.round(r.height * 0.08);
      const bar = Math.round(r.height * 0.05) + 2;
      frame.style.left = Math.round(r.left + insetX) + 'px';
      frame.style.top = Math.round(r.top + insetY + bar) + 'px';
      frame.style.width = Math.max(80, Math.round(r.width - insetX * 2)) + 'px';
      frame.style.height = Math.max(60, Math.round(r.height - insetY * 2 - bar)) + 'px';
    }

    ensureFrame () {
      let frame = document.getElementById('antknl-web');
      if (!frame) {
        frame = document.createElement('iframe');
        frame.id = 'antknl-web';
        frame.setAttribute('sandbox', 'allow-scripts allow-forms');
        frame.setAttribute('referrerpolicy', 'no-referrer');
        frame.style.cssText = 'position:fixed;border:1px solid #2a2a2a;border-radius:4px;' +
          'z-index:2147483000;background:#000;color-scheme:normal;box-shadow:0 0 0 1px #000';
        document.body.appendChild(frame);
        if (!this.frameResize) {
          this.frameResize = () => {
            const f = document.getElementById('antknl-web');
            if (f) this.placeFrame(f);
          };
          window.addEventListener('resize', this.frameResize);
        }
      }
      this.placeFrame(frame);
      return frame;
    }

    frame (args) {
      try {
        const url = String((args && args.URL) || '').trim();
        if (!url) return '';
        const frame = this.ensureFrame();
        frame.setAttribute('sandbox', 'allow-scripts allow-forms');
        frame.src = url;
        return '';
      } catch (e) {
        return '';
      }
    }

    frameOff () {
      try {
        const frame = document.getElementById('antknl-web');
        if (frame) frame.remove();
      } catch (e) { /* nothing to close */ }
      return '';
    }

    storePrefix (key) {
      return 'antknl:' + String(key || 'antknl');
    }

    saveStore (args) {
      const key = this.storePrefix(args && args.KEY);
      const value = String((args && args.VALUE) || '');
      try {
        window.localStorage.setItem(key, value);
        return '';
      } catch (e) {
        return '';
      }
    }

    loadStore (args) {
      try {
        const value = window.localStorage.getItem(this.storePrefix(args && args.KEY));
        return value === null ? '' : String(value);
      } catch (e) {
        return '';
      }
    }

    dropStore (args) {
      try {
        window.localStorage.removeItem(this.storePrefix(args && args.KEY));
      } catch (e) { /* private mode */ }
      return '';
    }

    getText () { return this.text(); }
    lastKey () { return this.last; }
    lastKeyCode () { return this.lastCode; }
    keyCount () { return this.events; }
    /* Scratch's list indexOf and = ignore case, so a console that looked up
       font_chars with indexOf drew every letter from the uppercase row. This
       is the one case-sensitive primitive the pen needs: ASCII 32 is font row
       1, ASCII 126 is row 95. */
    glyphIndex (args) {
      const ch = String((args && args.CH) || '');
      if (ch.length !== 1) return 0;
      const code = ch.charCodeAt(0);
      return code >= 32 && code <= 126 ? code - 31 : 0;
    }
  }

  Scratch.extensions.register(new KeyLog());
})(Scratch);
