/* rotur.js - Rotur API and Sable helpers for antknl's `rotur` app.
 *
 * The shell draws lists and pages; this extension does the network work and
 * returns one line per record, fields separated by "|". Values have "|" and
 * newlines flattened so the kernel can split a line without a JSON parser.
 *
 *   feed N                 public Claw feed            post|id|user|...|
 *   post ID                one post as field|value lines
 *   apps                   official app directory      app|slug|name|...
 *   user NAME              public profile              field|value
 *   docs                   pulled docs index           doc|route|title|file
 *   doc FILE               one pulled docs page
 *   sable MODE THREAD TEXT TOKEN
 *   workspace KIND PATH TOKEN
 *   whoami TOKEN / forget
 *
 * Sable and the workspace blocks speak the single WebSocket at
 * wss://sable.rotur.dev/api/ws: auth -> ready -> one request -> wait for the
 * matching reply -> close. They need a token; without one they return a
 * readable error instead of hanging.
 */
(function (Scratch) {
  'use strict';

  if (!Scratch.extensions.unsandboxed) {
    throw new Error('rotur must run unsandboxed: it fetches the API and opens the Sable socket.');
  }
  if (window.__antknlRotur) return;
  window.__antknlRotur = true;

  const API = 'https://api.rotur.dev';
  const SABLE = 'wss://sable.rotur.dev/api/ws';
  const REPO = 'https://raw.githubusercontent.com/mc20000-01/ant';
  /* Pin this to the commit that holds rotur-docs/ once the corpus is pushed.
     Until then `main` is the only ref that can serve it. */
  const DOCS_REV = '27d33e6';
  const MAX = 200000;

  const bundledDocs = () => {
    const d = typeof window !== 'undefined' ? window.__ANTKNL_ROTUR_DOCS__ : null;
    return d && d.index && Array.isArray(d.index.pages) && d.files ? d : null;
  };

  const clean = (s, n) => String(s == null ? '' : s)
    .replace(/[\r\n\t]+/g, ' ')
    .replace(/\|/g, '/')
    .trim()
    .slice(0, n || 240);

  const relTime = (ts) => {
    const t = Number(ts);
    if (!Number.isFinite(t) || t <= 0) return '';
    const s = Math.max(0, Math.round((Date.now() - t) / 1000));
    if (s < 60) return s + 's';
    if (s < 3600) return Math.round(s / 60) + 'm';
    if (s < 86400) return Math.round(s / 3600) + 'h';
    return Math.round(s / 86400) + 'd';
  };

  const clock = (ts) => {
    const t = Number(ts);
    if (!Number.isFinite(t) || t <= 0) return '';
    const d = new Date(t);
    return String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0');
  };

  async function getJSON (path, token) {
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), 12000);
    try {
      const res = await fetch(API + path, {
        signal: ctl.signal,
        headers: token ? { Authorization: 'Bearer ' + token } : {}
      });
      const text = await res.text();
      let data = null;
      try { data = JSON.parse(text); } catch (e) { /* keep null */ }
      if (!res.ok) {
        const why = data && (data.error || data.message) ? (data.error || data.message) : ('HTTP ' + res.status);
        throw new Error(why);
      }
      if (!data) throw new Error('API returned non-JSON');
      return data;
    } finally {
      clearTimeout(timer);
    }
  }

  function openSocket (token) {
    const ws = new WebSocket(SABLE);
    const queue = [];
    const waits = [];
    const api = {
      ws,
      send (msg) { ws.send(JSON.stringify(msg)); },
      next (pred, ms) {
        const i = queue.findIndex(pred);
        if (i >= 0) return Promise.resolve(queue.splice(i, 1)[0]);
        return new Promise((resolve, reject) => {
          const entry = { pred, resolve, reject };
          entry.timer = setTimeout(() => {
            const at = waits.indexOf(entry);
            if (at >= 0) waits.splice(at, 1);
            reject(new Error('Sable timed out'));
          }, ms || 9000);
          waits.push(entry);
        });
      },
      close () { try { ws.close(); } catch (e) { /* already gone */ } }
    };
    ws.addEventListener('message', (event) => {
      let msg;
      try { msg = JSON.parse(event.data); } catch (e) { return; }
      for (let i = 0; i < waits.length; i += 1) {
        if (waits[i].pred(msg)) {
          const hit = waits.splice(i, 1)[0];
          clearTimeout(hit.timer);
          hit.resolve(msg);
          return;
        }
      }
      queue.push(msg);
      if (queue.length > 200) queue.shift();
    });
    api.ready = new Promise((resolve, reject) => {
      ws.addEventListener('open', () => {
        ws.send(JSON.stringify({
          type: 'auth',
          token,
          tz: Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'
        }));
        api.next((m) => m && m.type === 'ready', 9000).then(resolve, reject);
      });
      ws.addEventListener('error', () => reject(new Error('Sable socket failed')));
      setTimeout(() => reject(new Error('Sable connect timed out')), 10000);
    });
    return api;
  }

  async function sable (mode, thread, text, token) {
    if (!token) return 'error|no Rotur token: run rotur login TOKEN';
    const s = openSocket(token);
    try {
      const ready = await s.ready;
      if (mode === 'threads') {
        const lines = ['user|' + clean(ready.user && ready.user.username, 40)];
        for (const t of (ready.threads || [])) {
          lines.push(['thread', clean(t.id, 40), clean(t.title, 50), clean(t.status, 12),
            clean(t.lastAuthor, 30), relTime(t.lastSableAt || t.updated), clean(t.lastText, 100)].join('|'));
        }
        return lines.join('\n');
      }
      const target = String(thread || 'main');
      if (mode === 'read') {
        s.send({ type: 'open', thread: target, limit: 60 });
        const hist = await s.next((m) => m && m.type === 'history' && m.thread === target, 12000);
        const lines = ['thread|' + clean(target, 40) + '|' + (hist.messages || []).length];
        for (const m of (hist.messages || [])) {
          lines.push(['msg', clean(m.from, 30), clock(m.ts), clean(m.text, 500)].join('|'));
        }
        return lines.join('\n');
      }
      if (mode === 'send') {
        const nonce = 'ant' + Date.now().toString(36);
        s.send({ type: 'send', thread: target, text: String(text || ''), nonce });
        await s.next((m) => m && m.type === 'message' && m.message &&
          (m.message.nonce === nonce || (m.thread === target && m.message.text === text)), 9000);
        return 'ok|sent to ' + clean(target, 40);
      }
      return 'error|unknown sable mode ' + mode;
    } finally {
      s.close();
    }
  }

  async function workspace (kind, path, token) {
    if (!token) return 'error|no Rotur token: run rotur login TOKEN';
    const s = openSocket(token);
    try {
      await s.ready;
      if (kind === 'reminders') {
        s.send({ type: 'reminders' });
        const msg = await s.next((m) => m && m.type === 'reminders', 9000);
        const lines = ['reminders|' + ((msg.reminders || []).length)];
        for (const r of (msg.reminders || [])) {
          if (typeof r === 'string') lines.push('reminder|' + clean(r, 160));
          else lines.push('reminder|' + clean(r.text || r.title || JSON.stringify(r), 160));
        }
        return lines.join('\n');
      }
      if (kind === 'note') {
        s.send({ type: 'notebook', action: 'read', path: String(path || '') });
        const msg = await s.next((m) => m && (m.type === 'notebook.file' || m.type === 'notebook'), 9000);
        if (msg.type === 'notebook.file') {
          const lines = ['file|' + clean(msg.path, 80)];
          for (const ln of String(msg.text || '').split('\n')) lines.push('line|' + ln.slice(0, 400));
          return lines.join('\n');
        }
      }
      s.send({ type: 'notebook', action: 'list', path: String(path || '') });
      const msg = await s.next((m) => m && m.type === 'notebook' && Array.isArray(m.entries), 9000);
      const lines = ['path|' + clean(msg.path || path, 80)];
      for (const e of msg.entries) {
        lines.push(['entry', e.dir ? 'dir' : 'file', clean(e.name, 60),
          String(e.size == null ? '' : e.size), relTime(e.modified)].join('|'));
      }
      return lines.join('\n');
    } finally {
      s.close();
    }
  }

  class Rotur {
    getInfo () {
      return {
        id: 'antrotur',
        name: 'rotur (antknl)',
        color1: '#6a4c93',
        color2: '#563d7c',
        blocks: [
          {
            opcode: 'feed',
            blockType: Scratch.BlockType.REPORTER,
            text: 'Claw feed, [N] posts',
            arguments: { N: { type: Scratch.ArgumentType.NUMBER, defaultValue: 30 } }
          },
          {
            opcode: 'post',
            blockType: Scratch.BlockType.REPORTER,
            text: 'post [ID]',
            arguments: { ID: { type: Scratch.ArgumentType.STRING, defaultValue: '' } }
          },
          {
            opcode: 'create',
            blockType: Scratch.BlockType.REPORTER,
            text: 'create Claw post [CONTENT] token [TOKEN]',
            arguments: {
              CONTENT: { type: Scratch.ArgumentType.STRING, defaultValue: '' },
              TOKEN: { type: Scratch.ArgumentType.STRING, defaultValue: '' }
            }
          },
          {
            opcode: 'apps',
            blockType: Scratch.BlockType.REPORTER,
            text: 'official Rotur apps',
            arguments: {}
          },
          {
            opcode: 'user',
            blockType: Scratch.BlockType.REPORTER,
            text: 'public profile [NAME]',
            arguments: { NAME: { type: Scratch.ArgumentType.STRING, defaultValue: '' } }
          },
          {
            opcode: 'docs',
            blockType: Scratch.BlockType.REPORTER,
            text: 'pulled Rotur docs index',
            arguments: {}
          },
          {
            opcode: 'doc',
            blockType: Scratch.BlockType.REPORTER,
            text: 'pulled doc [FILE]',
            arguments: { FILE: { type: Scratch.ArgumentType.STRING, defaultValue: 'index.txt' } }
          },
          {
            opcode: 'sable',
            blockType: Scratch.BlockType.REPORTER,
            text: 'sable [MODE] thread [THREAD] text [TEXT] token [TOKEN]',
            arguments: {
              MODE: { type: Scratch.ArgumentType.STRING, defaultValue: 'threads' },
              THREAD: { type: Scratch.ArgumentType.STRING, defaultValue: 'main' },
              TEXT: { type: Scratch.ArgumentType.STRING, defaultValue: '' },
              TOKEN: { type: Scratch.ArgumentType.STRING, defaultValue: '' }
            }
          },
          {
            opcode: 'workspace',
            blockType: Scratch.BlockType.REPORTER,
            text: 'workspace [KIND] path [PATH] token [TOKEN]',
            arguments: {
              KIND: { type: Scratch.ArgumentType.STRING, defaultValue: 'notebook' },
              PATH: { type: Scratch.ArgumentType.STRING, defaultValue: '' },
              TOKEN: { type: Scratch.ArgumentType.STRING, defaultValue: '' }
            }
          },
          {
            opcode: 'whoami',
            blockType: Scratch.BlockType.REPORTER,
            text: 'Rotur account for token [TOKEN]',
            arguments: { TOKEN: { type: Scratch.ArgumentType.STRING, defaultValue: '' } }
          },
          {
            opcode: 'forget',
            blockType: Scratch.BlockType.COMMAND,
            text: 'forget the saved Rotur token',
            arguments: {}
          }
        ]
      };
    }

    async feed (args) {
      try {
        const data = await getJSON('/v3/posts?limit=' + Math.max(1, Math.min(50, Number(args.N) || 30)));
        const items = data.items || [];
        const lines = ['count|' + items.length];
        for (const p of items) {
          const a = p.author || {};
          lines.push(['post', clean(p.id, 40), clean(p.user || a.username, 30),
            clean(a.display_name || p.user || a.username, 40), relTime(p.timestamp),
            String(p.like_count == null ? 0 : p.like_count), String(p.reply_count == null ? 0 : p.reply_count),
            clean(p.content, 160)].join('|'));
        }
        return lines.join('\n');
      } catch (e) {
        return 'error|' + clean(e.message, 160);
      }
    }

    async post (args) {
      try {
        const p = await getJSON('/v3/posts/' + encodeURIComponent(args.ID));
        const a = p.author || {};
        const lines = [];
        const add = (k, v) => { if (v != null && String(v).length) lines.push(k + '|' + clean(v, 2000)); };
        add('id', p.id);
        add('user', p.user || a.username);
        add('name', a.display_name);
        add('when', new Date(p.timestamp || 0).toISOString());
        add('likes', p.like_count);
        add('replies', p.reply_count);
        add('reposts', p.repost_count);
        add('views', p.view_count);
        add('os', p.os);
        add('content', p.content);
        if (Array.isArray(p.replies)) for (const r of p.replies) add('reply', (r.user || '') + ': ' + (r.content || ''));
        return lines.join('\n');
      } catch (e) {
        return 'error|' + clean(e.message, 160);
      }
    }

    async create (args) {
      try {
        const content = String(args.CONTENT || '').trim();
        if (!content) return 'error|content required';
        const token = String(args.TOKEN || '').trim();
        if (!token) return 'error|no token';
        const ctl = new AbortController();
        const timer = setTimeout(() => ctl.abort(), 12000);
        let res;
        try {
          res = await fetch(API + '/v3/posts', {
            method: 'POST',
            signal: ctl.signal,
            headers: {
              Authorization: 'Bearer ' + token,
              'Content-Type': 'application/json'
            },
            body: JSON.stringify({ content })
          });
        } finally {
          clearTimeout(timer);
        }
        const text = await res.text();
        let data = null;
        try { data = JSON.parse(text); } catch (e) { /* keep null */ }
        if (!res.ok) {
          const why = data && (data.error || data.message) ? (data.error || data.message) : ('HTTP ' + res.status);
          throw new Error(why);
        }
        if (!data) throw new Error('API returned non-JSON');
        return 'ok|' + clean(data.id, 40) + '|' + clean(data.content || content, 160);
      } catch (e) {
        return 'error|' + clean(e.message, 160);
      }
    }

    async apps () {
      try {
        const data = await getJSON('/v3/apps/official');
        const items = data.items || [];
        const lines = ['count|' + items.length];
        for (const a of items) {
          lines.push(['app', clean(a.slug, 30), clean(a.name, 50), clean(a.website, 80),
            clean((a.scopes || []).join(','), 80), clean(a.description, 120)].join('|'));
        }
        return lines.join('\n');
      } catch (e) {
        return 'error|' + clean(e.message, 160);
      }
    }

    async user (args) {
      try {
        const u = await getJSON('/v3/users/' + encodeURIComponent(args.NAME));
        const lines = [];
        const add = (k, v) => { if (v != null && String(v).length) lines.push(k + '|' + clean(v, 2000)); };
        add('username', u.username);
        add('name', u.display_name);
        add('bio', u.bio);
        add('followers', u.followers);
        add('following', u.following);
        add('posts', Array.isArray(u.posts) ? u.posts.length : u.posts);
        add('joined', u.created_at ? new Date(u.created_at).toISOString().slice(0, 10) : '');
        add('private', u.private ? 'yes' : 'no');
        add('banned', u['sys.banned'] ? 'yes' : 'no');
        add('avatar', u.pfp);
        if (u.banner) add('banner', u.banner);
        return lines.join('\n');
      } catch (e) {
        return 'error|' + clean(e.message, 160);
      }
    }

    async docs () {
      const bundled = bundledDocs();
      if (bundled) {
        const lines = ['count|' + bundled.index.pages.length];
        for (const p of bundled.index.pages) {
          lines.push(['doc', clean(p.route, 80), clean(p.title, 80), clean(p.file, 80)].join('|'));
        }
        return lines.join('\n');
      }
      try {
        const ctl = new AbortController();
        const timer = setTimeout(() => ctl.abort(), 12000);
        const res = await fetch(REPO + '/' + DOCS_REV + '/rotur-docs/index.json', { signal: ctl.signal });
        clearTimeout(timer);
        if (!res.ok) throw new Error('HTTP ' + res.status);
        const data = await res.json();
        const lines = ['count|' + (data.pages || []).length];
        for (const p of (data.pages || [])) {
          lines.push(['doc', clean(p.route, 80), clean(p.title, 80), clean(p.file, 80)].join('|'));
        }
        return lines.join('\n');
      } catch (e) {
        return 'error|' + clean(e.message, 160);
      }
    }

    async doc (args) {
      const file = String(args.FILE || '').replace(/\.\./g, '').replace(/^\/+/, '');
      const bundled = bundledDocs();
      if (bundled && typeof bundled.files[file] === 'string') {
        return bundled.files[file].slice(0, MAX);
      }
      try {
        const ctl = new AbortController();
        const timer = setTimeout(() => ctl.abort(), 12000);
        const res = await fetch(REPO + '/' + DOCS_REV + '/rotur-docs/' + file, { signal: ctl.signal });
        clearTimeout(timer);
        if (!res.ok) throw new Error('HTTP ' + res.status);
        return (await res.text()).slice(0, MAX);
      } catch (e) {
        return 'error|' + clean(e.message, 160);
      }
    }

    async sable (args) {
      try {
        return await sable(args.MODE, args.THREAD, args.TEXT, args.TOKEN);
      } catch (e) {
        return 'error|' + clean(e.message, 160);
      }
    }

    async workspace (args) {
      try {
        return await workspace(args.KIND, args.PATH, args.TOKEN);
      } catch (e) {
        return 'error|' + clean(e.message, 160);
      }
    }

    async whoami (args) {
      try {
        const me = await getJSON('/v3/me', args.TOKEN);
        const name = (me && (me.username || (me.user && me.user.username))) || 'unknown';
        try { localStorage.setItem('rotur.token', String(args.TOKEN)); } catch (e) { /* storage off */ }
        return 'ok|' + clean(name, 40);
      } catch (e) {
        return 'error|' + clean(e.message, 160);
      }
    }

    forget () {
      try { localStorage.removeItem('rotur.token'); } catch (e) { /* storage off */ }
    }
  }

  Scratch.extensions.register(new Rotur());
})(Scratch);
