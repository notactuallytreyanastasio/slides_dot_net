// Renders scripts/og.html to public/og.png at 1200x630 (the Open Graph size).
// Uses playwright-core with a system/Playwright Chromium. Set CHROME to override
// the browser binary. Run: node scripts/make-og.mjs
import { chromium } from 'playwright-core';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';
import { existsSync, readdirSync } from 'node:fs';

const here = dirname(fileURLToPath(import.meta.url));
const htmlPath = resolve(here, 'og.html');
const outPath = resolve(here, '../public/og.png');

// Find a Chromium: explicit CHROME, a Playwright cache build, or system Chrome.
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

const browser = await chromium.launch({ executablePath: findChrome() });
const page = await browser.newPage({ viewport: { width: 1200, height: 630 }, deviceScaleFactor: 2 });
await page.goto('file://' + htmlPath, { waitUntil: 'networkidle' });
await page.screenshot({ path: outPath, clip: { x: 0, y: 0, width: 1200, height: 630 } });
await browser.close();
console.log('wrote', outPath);
