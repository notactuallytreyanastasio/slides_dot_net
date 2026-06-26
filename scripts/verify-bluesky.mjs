// Verify Bluesky embeds hydrate end-to-end in a real browser. Builds a viewer
// link containing both a handle-form and a DID-form bsky.app post link, loads it
// in the present/view route, and asserts each .md-bluesky host gets a real
// embed.bsky.app iframe. Run: node scripts/verify-bluesky.mjs (preview on :4317)
import { chromium } from 'playwright-core';
import { existsSync, readdirSync } from 'node:fs';
import LZString from 'lz-string';

function findChrome() {
  if (process.env.CHROME && existsSync(process.env.CHROME)) return process.env.CHROME;
  const cache = `${process.env.HOME}/Library/Caches/ms-playwright`;
  if (existsSync(cache)) {
    for (const d of readdirSync(cache)) {
      if (!d.startsWith('chromium')) continue;
      const p = `${cache}/${d}/chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing`;
      if (existsSync(p)) return p;
    }
  }
  const sys = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
  if (existsSync(sys)) return sys;
  throw new Error('No Chromium found; set CHROME=/path/to/chrome');
}

const deck = {
  id: 'verify',
  title: 'bsky verify',
  theme: 'black',
  columns: [
    [{ id: 's1', markdown: '# Handle form\n\nhttps://bsky.app/profile/atl.nws-bot.us/post/3mokdj4ig5o26' }],
    [{ id: 's2', markdown: '# DID form\n\nhttps://bsky.app/profile/did:plc:qtb2vepbl3gayeypkaenzl4d/post/3mokdj4ig5o26' }],
  ],
};
const BASE = process.env.BASE || 'http://localhost:4317';
const url = `${BASE}/#/view/${LZString.compressToEncodedURIComponent(JSON.stringify(deck))}`;

const browser = await chromium.launch({ executablePath: findChrome() });
const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
page.on('console', (m) => { if (m.type() === 'error') console.log('  [page error]', m.text()); });

await page.goto(url, { waitUntil: 'networkidle' });
// reveal renders all sections in the DOM; give the async DID-resolve + embed.js
// scan time to swap placeholders for iframes.
await page.waitForTimeout(6000);

const result = await page.evaluate(() => {
  const hosts = Array.from(document.querySelectorAll('.md-bluesky'));
  return hosts.map((h) => {
    const iframe = h.querySelector('iframe');
    return {
      url: h.getAttribute('data-bluesky-url'),
      text: h.textContent.trim().slice(0, 60),
      iframeSrc: iframe ? iframe.src : null,
    };
  });
});

console.log(`Found ${result.length} .md-bluesky host(s):`);
let ok = result.length === 2;
for (const r of result) {
  const good = r.iframeSrc && r.iframeSrc.includes('embed.bsky.app/embed/did:plc:');
  ok = ok && good;
  console.log(`  ${good ? 'PASS' : 'FAIL'} ${r.url}`);
  console.log(`       iframe: ${r.iframeSrc || '(none) text=' + JSON.stringify(r.text)}`);
}
await browser.close();
console.log(ok ? '\n✅ Bluesky embeds hydrate correctly' : '\n❌ verification failed');
process.exit(ok ? 0 : 1);
