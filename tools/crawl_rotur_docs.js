#!/usr/bin/env node
/* Pull every rotur.dev/docs page into rotur-docs/ as readable text.

   The docs site is a client-rendered SPA and the API reference hides each
   endpoint behind a disclosure, so this uses a real browser: it walks every
   /docs link it finds, clicks "Expand all" where the page offers it, and saves
   the <article> text under the matching path.

   node tools/crawl_rotur_docs.js [OUT_DIR]

   Requires playwright (installed in /tmp/pw for the runtime checks).
*/
'use strict';

const fs = require('fs');
const path = require('path');

const OUT = path.resolve(process.argv[2] || 'rotur-docs');
const ORIGIN = 'https://rotur.dev';
const START = '/docs';
const LIMIT = 300;

let chromium;
try {
  ({ chromium } = require('playwright'));
} catch (e) {
  ({ chromium } = require('/tmp/pw/node_modules/playwright'));
}

const seen = new Set();
const queue = [START];
const pages = [];

function fileFor (route) {
  let rel = route.replace(/^\/docs\/?/, '').replace(/[?#].*$/, '');
  if (!rel) rel = 'index';
  rel = rel.replace(/\/+$/, '');
  return path.join(OUT, rel + '.txt');
}

async function scrape (page, route) {
  await page.goto(ORIGIN + route, { waitUntil: 'networkidle', timeout: 60000 });
  await page.waitForTimeout(600);
  await page.evaluate(() => {
    for (const b of document.querySelectorAll('button')) {
      if (/^expand all$/i.test((b.textContent || '').trim())) { b.click(); return; }
    }
  });
  await page.waitForTimeout(350);
  return page.evaluate(() => {
    const a = document.querySelector('article') || document.querySelector('main');
    const links = Array.from(document.querySelectorAll('a[href^="/docs"]')).map(x => x.getAttribute('href'));
    return {
      title: (document.querySelector('h1') || {}).innerText || document.title,
      text: a ? a.innerText : '',
      links
    };
  });
}

(async () => {
  const browser = await chromium.launch();
  const context = await browser.newContext();
  const worker = async () => {
    const page = await context.newPage();
    while (queue.length) {
      const route = queue.shift();
      if (seen.has(route) || seen.size >= LIMIT) continue;
      seen.add(route);
      try {
        const data = await scrape(page, route);
        const clean = route.split('#')[0].replace(/\/+$/, '') || '/docs';
        const body = String(data.text || '').trim();
        if (body) {
          const file = fileFor(clean);
          fs.mkdirSync(path.dirname(file), { recursive: true });
          fs.writeFileSync(file, `# ${data.title.trim()}\n# source: ${ORIGIN}${clean}\n\n${body}\n`);
          pages.push({ route: clean, title: data.title.trim(), file: path.relative(OUT, file), chars: body.length });
          console.log(`ok ${clean} ${body.length}`);
        } else {
          console.log(`empty ${clean}`);
        }
        for (const href of data.links || []) {
          const cleanHref = String(href).split('#')[0].replace(/\/+$/, '') || '/docs';
          if (!seen.has(cleanHref)) queue.push(cleanHref);
        }
      } catch (e) {
        console.log(`fail ${route}: ${e.message}`);
      }
    }
    await page.close();
  };
  fs.mkdirSync(OUT, { recursive: true });
  await Promise.all([worker(), worker(), worker(), worker(), worker()]);
  pages.sort((a, b) => a.route.localeCompare(b.route));
  fs.writeFileSync(path.join(OUT, 'index.json'), JSON.stringify({ source: ORIGIN + START, pulled: new Date().toISOString(), pages }, null, 2) + '\n');
  const md = ['# Rotur docs snapshot', '', `Source: ${ORIGIN}${START}`, '', `${pages.length} pages.`, ''];
  for (const p of pages) md.push(`- [${p.title || p.route}](${p.file}) — \`${p.route}\``);
  fs.writeFileSync(path.join(OUT, 'README.md'), md.join('\n') + '\n');
  console.log(`done: ${pages.length} pages -> ${OUT}`);
  await browser.close();
})().catch(e => { console.error(e); process.exit(1); });
