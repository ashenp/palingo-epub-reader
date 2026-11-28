// Render the extension icons from the Palingo mark (assets/palingo-mark.svg)
// with Playwright Chromium.
// Usage: node scripts/build-icons.mjs. The PNG files in public/icons/ are committed; the build does
// not run this script.
import { mkdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';

const ROOT = resolve(fileURLToPath(new URL('.', import.meta.url)), '..');
export const ICON_SIZES = [16, 32, 48, 96, 128];
const svg = readFileSync(join(ROOT, 'assets/palingo-mark.svg'), 'utf8');
const out = join(ROOT, 'public/icons');
mkdirSync(out, { recursive: true });

const browser = await chromium.launch({ channel: 'chromium', headless: true });
try {
  for (const size of ICON_SIZES) {
    const page = await browser.newPage({ viewport: { width: size, height: size }, deviceScaleFactor: 1 });
    const image = svg.replace('<svg ', `<svg width="${size}" height="${size}" `);
    await page.setContent(
      `<!doctype html><html><head><style>html,body{margin:0;background:transparent}svg{display:block}</style></head><body>${image}</body></html>`,
    );
    await page.screenshot({ path: join(out, `icon-${size}.png`), omitBackground: true });
    await page.close();
    console.log(`public/icons/icon-${size}.png`);
  }
} finally {
  await browser.close();
}
