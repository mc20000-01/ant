#!/usr/bin/env node
/* A small local web proxy for `browse --render` and the frame extension.

   node tools/proxy.js [--port 8787] [--host 127.0.0.1] [--allow-private]

   Request a page as http://127.0.0.1:8787/https://example.com/path . Every
   response carries Access-Control-Allow-Origin: *, X-Frame-Options and
   Content-Security-Policy are removed so the page can live in a frame, and
   relative href/src/srcset/CSS URLs are rewritten to absolute URLs through the
   proxy. Private, loopback and link-local targets are refused unless
   --allow-private is given. */

'use strict';

const http = require('http');
const https = require('https');
const net = require('net');
const dns = require('dns');

const args = process.argv.slice(2);
const flag = (name, fallback) => {
  const i = args.indexOf(name);
  return i === -1 ? fallback : (args[i + 1] && !args[i + 1].startsWith('--') ? args[i + 1] : true);
};

const PORT = parseInt(flag('--port', process.env.PORT || '8787'), 10);
const HOST = String(flag('--host', '127.0.0.1'));
const ALLOW_PRIVATE = args.includes('--allow-private');
const MAX_BYTES = parseInt(flag('--max-mb', '10'), 10) * 1024 * 1024;
const TIMEOUT = parseInt(flag('--timeout', '20'), 10) * 1000;
const MAX_REDIRECTS = 5;

const DROP_HEADERS = new Set([
  'x-frame-options',
  'content-security-policy',
  'content-security-policy-report-only',
  'frame-options',
  'content-encoding',
  'content-length',
  'transfer-encoding',
  'connection',
  'keep-alive',
  'set-cookie'
]);

/* ---------------------------------------------------------------- IP guard */

function privateIp (ip) {
  if (net.isIPv4(ip)) {
    const p = ip.split('.').map(Number);
    if (p.length !== 4 || p.some((n) => !Number.isFinite(n))) return true;
    return p[0] === 0 || p[0] === 10 || p[0] === 127 ||
      (p[0] === 169 && p[1] === 254) ||
      (p[0] === 172 && p[1] >= 16 && p[1] <= 31) ||
      (p[0] === 192 && p[1] === 168) ||
      (p[0] === 100 && p[1] >= 64 && p[1] <= 127) ||
      (p[0] === 198 && (p[1] === 18 || p[1] === 19)) ||
      (p[0] === 192 && p[1] === 0 && p[2] === 0) ||
      p[0] >= 224;
  }
  if (net.isIPv6(ip)) {
    const s = ip.toLowerCase().replace(/^\[|\]$/g, '');
    if (s === '::' || s === '::1') return true;
    if (/^fe[89ab]/.test(s)) return true;               // link-local fe80::/10
    if (/^f[cd]/.test(s)) return true;                  // unique-local fc00::/7
    if (s.startsWith('::ffff:')) return privateIp(s.slice(7));
    return false;
  }
  return true;
}

function privateHost (hostname) {
  const h = hostname.toLowerCase().replace(/\.$/, '');
  if (net.isIP(h)) return privateIp(h);
  return h === 'localhost' || h.endsWith('.localhost') ||
    h.endsWith('.local') || h.endsWith('.internal');
}

/* Resolve once, validate every answer, and pin the chosen address for the
   request, so a name that resolves differently on a second lookup cannot slip
   through to a private address. */
function resolveTarget (hostname) {
  return new Promise((resolve, reject) => {
    if (privateHost(hostname)) {
      if (!ALLOW_PRIVATE) return reject(new Error('private address blocked: ' + hostname));
      if (net.isIP(hostname)) return resolve({ address: hostname, family: net.isIP(hostname) });
    }
    dns.lookup(hostname, { all: true }, (err, addrs) => {
      if (err) return reject(err);
      if (!addrs || !addrs.length) return reject(new Error('no address for ' + hostname));
      if (!ALLOW_PRIVATE) {
        const bad = addrs.find((a) => privateIp(a.address));
        if (bad) return reject(new Error('private address blocked: ' + hostname + ' -> ' + bad.address));
      }
      resolve(addrs.find((a) => a.family === 4) || addrs[0]);
    });
  });
}

/* ------------------------------------------------------------------ fetching */

function requestOnce (url, redirects = 0) {
  return new Promise((resolve, reject) => {
    let target;
    try { target = new URL(url); } catch (e) { return reject(new Error('bad URL')); }
    if (target.protocol !== 'http:' && target.protocol !== 'https:') {
      return reject(new Error('only http and https are proxied'));
    }
    resolveTarget(target.hostname).then((addr) => {
      const lib = target.protocol === 'https:' ? https : http;
      const options = {
        hostname: target.hostname,
        port: target.port || (target.protocol === 'https:' ? 443 : 80),
        path: target.pathname + target.search,
        method: 'GET',
        timeout: TIMEOUT,
        lookup: (hostname, opts, cb) => {
          if (opts && opts.all) cb(null, [{ address: addr.address, family: addr.family }]);
          else cb(null, addr.address, addr.family);
        },
        headers: {
          'user-agent': 'antknl-proxy/1.0',
          accept: 'text/html,application/xhtml+xml,text/css;q=0.9,*/*;q=0.8',
          'accept-language': 'en',
          'accept-encoding': 'identity'
        }
      };
      if (target.protocol === 'https:') options.servername = target.hostname;
      const req = lib.request(options, (res) => {
        const status = res.statusCode || 502;
        const location = res.headers.location;
        if (status >= 300 && status < 400 && location && redirects < MAX_REDIRECTS) {
          res.resume();
          let next;
          try { next = new URL(location, target).toString(); } catch (e) { return reject(new Error('bad redirect')); }
          return requestOnce(next, redirects + 1).then(resolve, reject);
        }
        const chunks = [];
        let size = 0;
        res.on('data', (chunk) => {
          size += chunk.length;
          if (size > MAX_BYTES) {
            req.destroy();
            reject(new Error('response larger than ' + (MAX_BYTES / 1048576) + ' MB'));
            return;
          }
          chunks.push(chunk);
        });
        res.on('end', () => resolve({
          status,
          headers: res.headers,
          body: Buffer.concat(chunks),
          finalUrl: target.toString()
        }));
        res.on('error', reject);
      });
      req.on('timeout', () => req.destroy(new Error('proxy timeout')));
      req.on('error', reject);
      req.end();
    }, reject);
  });
}

/* ----------------------------------------------------------------- rewriting */

const KEEP_SCHEME = /^(?:[a-z][a-z0-9+.-]*:|\/\/)/i;

function proxyUrl (base, value) {
  const raw = String(value || '').trim();
  if (!raw || raw.startsWith('#')) return null;
  if (/^(?:javascript|mailto|tel|data|blob|about|magnet|file):/i.test(raw)) return null;
  let abs;
  try { abs = new URL(raw, base); } catch (e) { return null; }
  if (abs.protocol !== 'http:' && abs.protocol !== 'https:') return null;
  return '/' + abs.toString();
}

function rewriteCss (css, base, self) {
  return css
    .replace(/url\(\s*(['"]?)([^'")]+)\1\s*\)/gi, (m, q, u) => {
      const p = proxyUrl(base, u);
      return p ? 'url("' + self + p + '")' : m;
    })
    .replace(/@import\s+(['"])([^'"]+)\1/gi, (m, q, u) => {
      const p = proxyUrl(base, u);
      return p ? '@import "' + self + p + '"' : m;
    });
}

function rewriteHtml (html, base, self) {
  const attrs = /(\s(?:href|src|action|formaction|poster|data-src)\s*=\s*)(?:"([^"]*)"|'([^']*)'|([^\s>]+))/gi;
  let out = html.replace(attrs, (m, pre, dq, sq, bare) => {
    const p = proxyUrl(base, dq ?? sq ?? bare);
    return p ? pre + '"' + self + p + '"' : m;
  });
  const srcset = /(\ssrcset\s*=\s*)(?:"([^"]*)"|'([^']*)')/gi;
  out = out.replace(srcset, (m, pre, dq, sq) => {
    const list = String(dq ?? sq ?? '').split(',').map((part) => {
      const bits = part.trim().split(/\s+/);
      const p = bits[0] ? proxyUrl(base, bits[0]) : null;
      if (!p) return part.trim();
      bits[0] = self + p;
      return bits.join(' ');
    }).filter(Boolean);
    return pre + '"' + list.join(', ') + '"';
  });
  out = out.replace(/(<style\b[^>]*>)([\s\S]*?)(<\/style>)/gi, (m, open, css, close) =>
    open + rewriteCss(css, base, self) + close);
  out = out.replace(/<meta[^>]+http-equiv\s*=\s*["']?content-security-policy["']?[^>]*>/gi, '');
  return out;
}

/* -------------------------------------------------------------------- server */

function reply (res, status, type, body, extra = {}) {
  const headers = {
    'content-type': type || 'text/plain; charset=utf-8',
    'access-control-allow-origin': '*',
    'access-control-allow-headers': '*',
    'access-control-allow-methods': 'GET, HEAD, OPTIONS',
    /* Chrome's Private Network Access check: a page on a public origin may
       only reach loopback when the preflight says this explicitly. */
    'access-control-allow-private-network': 'true',
    'cache-control': 'no-store',
    ...extra
  };
  res.writeHead(status, headers);
  res.end(body);
}

const server = http.createServer((req, res) => {
  if (req.method === 'OPTIONS') {
    res.writeHead(204, {
      'access-control-allow-origin': '*',
      'access-control-allow-headers': '*',
      'access-control-allow-methods': 'GET, HEAD, OPTIONS',
      'access-control-allow-private-network': 'true',
      'access-control-max-age': '86400'
    });
    return res.end();
  }
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    return reply(res, 405, 'text/plain; charset=utf-8', 'only GET is proxied');
  }

  let raw = req.url || '';
  const route = new URL(raw, 'http://proxy.local');
  if (route.pathname === '/img') {
    /* Convenience for image converters: /img?u=https%3A%2F%2F... */
    raw = route.searchParams.get('u') || '';
  } else {
    raw = route.pathname.slice(1) + route.search;
  }
  if (!/^https?:\/\//i.test(raw)) {
    return reply(res, 400, 'text/plain; charset=utf-8',
      'usage: http://' + (req.headers.host || (HOST + ':' + PORT)) + '/https://example.com/path');
  }

  const self = 'http://' + (req.headers.host || (HOST + ':' + PORT));
  requestOnce(raw).then((page) => {
    const type = String(page.headers['content-type'] || 'application/octet-stream');
    let body = page.body;
    if (/text\/html|application\/xhtml\+xml/i.test(type)) {
      body = Buffer.from(rewriteHtml(body.toString('utf8'), page.finalUrl, self), 'utf8');
    } else if (/text\/css/i.test(type)) {
      body = Buffer.from(rewriteCss(body.toString('utf8'), page.finalUrl, self), 'utf8');
    }
    const headers = {};
    for (const [name, value] of Object.entries(page.headers)) {
      if (!DROP_HEADERS.has(name.toLowerCase())) headers[name] = value;
    }
    headers['content-type'] = type;
    headers['content-length'] = body.length;
    headers['access-control-allow-origin'] = '*';
    headers['cache-control'] = 'no-store';
    res.writeHead(page.status, headers);
    res.end(req.method === 'HEAD' ? undefined : body);
  }).catch((e) => {
    reply(res, 502, 'text/plain; charset=utf-8', 'proxy: ' + (e && e.message ? e.message : e));
  });
});

server.on('clientError', (err, socket) => {
  try { socket.end('HTTP/1.1 400 Bad Request\r\n\r\n'); } catch (e) {}
});

server.listen(PORT, HOST, () => {
  console.log('proxy on http://' + HOST + ':' + PORT);
  console.log('  usage: http://' + HOST + ':' + PORT + '/https://example.com/');
  console.log('  private targets: ' + (ALLOW_PRIVATE ? 'allowed' : 'blocked'));
  console.log('  CORS: *   x-frame-options/CSP: stripped   relative URLs: rewritten');
});
