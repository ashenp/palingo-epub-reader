// Firefox smoke test (opt-in): `FIREFOX_BIN=/path/to/firefox pnpm e2e:firefox` after `pnpm build`.
//
// It installs the Firefox store package as a temporary add-on over WebDriver BiDi (puppeteer-core) in a
// new temporary profile, and checks the main paths. Limits of the remote protocol in Firefox, all
// observed with Firefox 161, and how this script works around them:
// - The add-on's internal UUID is random: the pref `extensions.webextensions.uuids` fixes it.
// - BiDi refuses a direct navigation to a moz-extension: page: a local page links to the reader
//   (it is web-accessible), and the script clicks that link.
// - Scripting an extension page needs MOZ_REMOTE_ALLOW_SYSTEM_ACCESS=1.
// - BiDi refuses file input and real key or mouse input on an extension page: the script acts inside
//   the page (drops File objects, dispatches key events, calls click()).
// - The book frame is not in the frame list: the script reads the position from the UI and checks the
//   publisher's stylesheet with colour boxes in a screenshot.
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import http from 'node:http';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { unzipSync } from 'fflate';
import puppeteer from 'puppeteer-core';
import { buildEpub } from '../../scripts/lib/epub-writer.mjs';
import { generateAll } from '../fixtures/generate.mjs';
import { countColor, decodePng } from './png.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const FIREFOX = process.env.FIREFOX_BIN;
if (!FIREFOX) {
  console.error('Set FIREFOX_BIN to a Firefox binary (Firefox 140 or later).');
  process.exit(2);
}
const version = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8')).version;
// FIREFOX_PACKAGE: another package ZIP (for example a variant with a changed manifest).
const PACKAGE = process.env.FIREFOX_PACKAGE ?? join(ROOT, `build/palingo-epub-reader-firefox-add-ons-${version}.zip`);
const OUT = join(ROOT, 'test-results/firefox');
const ADDON_ID = 'epub-reader@palingo.pro';
const UUID = '11111111-2222-4333-8444-555555555555';
const READER = `moz-extension://${UUID}/reader.html`;
// The publisher's stylesheet paints a green box; an inline style paints a blue box as a control.
// The boxes use box-shadow, which no reader theme overrides (the dark themes clear backgrounds).
const SHEET_GREEN = [0, 200, 0];
const INLINE_BLUE = [0, 0, 200];

const work = mkdtempSync(join(tmpdir(), 'palingo-firefox-'));
const addonDir = join(work, 'addon');
const fixtures = join(work, 'fixtures');
mkdirSync(OUT, { recursive: true });
for (const [path, data] of Object.entries(unzipSync(new Uint8Array(readFileSync(PACKAGE))))) {
  if (path.endsWith('/')) continue;
  mkdirSync(dirname(join(addonDir, path)), { recursive: true });
  writeFileSync(join(addonDir, path), data);
}
generateAll(fixtures);
writeFileSync(
  join(fixtures, 'style-probe.epub'),
  buildEpub({
    identifier: 'urn:uuid:7c1f0e8e-style-probe',
    title: 'Style Probe',
    language: 'en',
    css: '.sheet-box { height: 140px; box-shadow: inset 0 0 0 70px rgb(0, 200, 0); }',
    chapters: [
      {
        id: 'c1',
        title: 'Probe',
        body: '    <h1>Probe</h1>\n    <div class="sheet-box"></div>\n    <div style="height: 140px; box-shadow: inset 0 0 0 70px rgb(0, 0, 200)"></div>\n    <p>The boxes above test the stylesheet of the book.</p>',
      },
    ],
  }),
);

const results = [];
const record = (name, ok, detail = '') => {
  results.push(ok);
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? `  (${detail})` : ''}`);
};
const sleep = (ms) => new Promise((resolveSleep) => setTimeout(resolveSleep, ms));

const hits = [];
const server = http.createServer((req, res) => {
  const url = new URL(req.url ?? '/', 'http://127.0.0.1');
  hits.push(url.pathname);
  if (url.pathname === '/go') {
    res.writeHead(200, { 'Content-Type': 'text/html' });
    res.end(`<!doctype html><title>go</title><a id="r" href="${READER}">reader</a>`);
    return;
  }
  if (url.pathname === '/frame') {
    res.writeHead(200, { 'Content-Type': 'text/html' });
    res.end(`<!doctype html><title>frame</title><iframe id="f" src="${READER}" width="600" height="400"></iframe>`);
    return;
  }
  const match = /^\/(cors|plain)\/([a-z0-9-]+\.epub)$/.exec(url.pathname);
  if (!match) {
    res.writeHead(404).end();
    return;
  }
  const body = readFileSync(join(fixtures, match[2]));
  res.writeHead(200, {
    'Content-Type': 'application/epub+zip',
    'Content-Length': body.length,
    ...(match[1] === 'cors' ? { 'Access-Control-Allow-Origin': '*' } : {}),
  });
  res.end(body);
});
await new Promise((resolveListen) => server.listen(0, '127.0.0.1', resolveListen));
const BASE = `http://127.0.0.1:${server.address().port}`;

const browser = await puppeteer.launch({
  browser: 'firefox',
  executablePath: FIREFOX,
  headless: true,
  protocol: 'webDriverBiDi',
  defaultViewport: { width: 1440, height: 900 },
  userDataDir: join(work, 'profile'),
  env: { ...process.env, MOZ_REMOTE_ALLOW_SYSTEM_ACCESS: '1' },
  extraPrefsFirefox: {
    'extensions.webextensions.uuids': JSON.stringify({ [ADDON_ID]: UUID }),
    'xpinstall.signatures.required': false,
  },
});
const errors = [];
try {
  console.log(`browser: ${await browser.version()}`);
  const id = await browser.installExtension(addonDir);
  record('the Firefox package installs as a temporary add-on', id === ADDON_ID, `id=${id}`);

  const page = await browser.newPage();
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text().slice(0, 200));
  });
  page.on('pageerror', (error) => errors.push(`pageerror: ${String(error.message).slice(0, 200)}`));
  const shot = async (name) => {
    const data = await page.screenshot({ path: join(OUT, `${name}.png`) });
    return decodePng(data);
  };

  await page.goto(`${BASE}/go`, { waitUntil: 'load' });
  await page.click('#r');
  for (let i = 0; i < 30 && !page.url().startsWith('moz-extension:'); i++) await sleep(300);
  await sleep(1200);
  const title = await page.title();
  const heading = await page.evaluate(() => document.querySelector('h1, h2')?.textContent ?? '');
  record(
    'the reader page loads',
    title.includes('EPUB') && heading.length > 0,
    `title="${title}" heading="${heading}"`,
  );

  const key = (name) =>
    page.evaluate((value) => {
      const target =
        document.activeElement && document.activeElement !== document.body ? document.activeElement : document.body;
      target.dispatchEvent(new KeyboardEvent('keydown', { key: value, code: value, bubbles: true, cancelable: true }));
    }, name);
  const dropFiles = (list) =>
    page.evaluate(async (items) => {
      const transfer = new DataTransfer();
      for (const { url, name } of items) {
        const blob = await (await fetch(url)).blob();
        transfer.items.add(new File([blob], name, { type: 'application/epub+zip' }));
      }
      for (const type of ['dragenter', 'dragover', 'drop']) {
        document.body.dispatchEvent(new DragEvent(type, { dataTransfer: transfer, bubbles: true, cancelable: true }));
      }
      return transfer.files.length;
    }, list);
  const hash = () => page.evaluate(() => location.hash);
  const percent = () => page.$eval('[data-testid="percent"]', (el) => el.textContent ?? '').catch(() => '');
  const state = () =>
    page.$eval('[data-testid="open-screen"]', (el) => el.getAttribute('data-state')).catch(() => null);
  const waitBook = async (ms = 20000) => {
    const end = Date.now() + ms;
    while (Date.now() < end) {
      if ((await hash()).startsWith('#/book/') && (await percent()) !== '') return true;
      await sleep(300);
    }
    return false;
  };
  const openCard = async (text) => {
    await page.evaluate(() => {
      location.hash = '#/';
    });
    await sleep(800);
    const link = await page.evaluateHandle(
      (needle) =>
        Array.from(document.querySelectorAll('[data-testid="book-card"]'))
          .find((card) => card.textContent?.includes(needle))
          ?.querySelector('a'),
      text,
    );
    await link.asElement()?.evaluate((a) => a.click());
    return waitBook();
  };
  const clickButton = async (pattern) => {
    const handle = await page.evaluateHandle(
      (source) =>
        Array.from(document.querySelectorAll('button')).find((b) => new RegExp(source).test(b.textContent ?? '')),
      pattern,
    );
    const element = handle.asElement();
    if (element) await element.evaluate((b) => b.click());
    return Boolean(element);
  };

  // Import: a generated book and the style probe.
  const dropped = await dropFiles([
    { url: `${BASE}/cors/plain.epub`, name: 'plain.epub' },
    { url: `${BASE}/cors/style-probe.epub`, name: 'style-probe.epub' },
  ]);
  let cards = 0;
  for (let i = 0; i < 40 && cards < 2; i++) {
    await sleep(400);
    cards = await page.$$eval('[data-testid="book-card"]', (els) => els.length);
  }
  record('import of two books', dropped === 2 && cards === 2, `cards=${cards}`);
  await shot('ff-shelf');

  // The publisher's stylesheet applies (CSP style-src blob:), and the book shows a position.
  const probeOpened = await openCard('Style Probe');
  await sleep(1200);
  const probe = await shot('ff-style-probe');
  const green = countColor(probe, SHEET_GREEN);
  const blue = countColor(probe, INLINE_BLUE);
  record('the style probe opens and shows a position', probeOpened, `percent=${await percent()}`);
  record(
    "the book's own stylesheet applies (green box from the stylesheet; blue inline box as control)",
    blue > 2000 && green > 2000,
    `green pixels=${green} blue pixels=${blue}`,
  );

  // Page turns in a longer book.
  const plainOpened = await openCard('The Lighthouse Keeper');
  await sleep(800);
  const firstPage = await page.$eval('[data-testid="bottom-chapter"]', (el) => el.textContent ?? '').catch(() => '');
  const startPercent = await percent();
  for (let i = 0; i < 6; i++) {
    await key('ArrowRight');
    await sleep(450);
  }
  const afterPercent = await percent();
  const afterPage = await page.$eval('[data-testid="bottom-chapter"]', (el) => el.textContent ?? '').catch(() => '');
  record(
    'the book opens and page turns move forward',
    plainOpened && (afterPercent !== startPercent || afterPage !== firstPage),
    `${firstPage} ${startPercent} -> ${afterPage} ${afterPercent}`,
  );
  await shot('ff-book');

  // Search.
  await key('/');
  await sleep(600);
  await page.evaluate((value) => {
    const input = document.querySelector('input[type="search"]');
    if (!input) return;
    input.focus();
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(input, value);
    input.dispatchEvent(new Event('input', { bubbles: true }));
  }, 'marigold');
  let status = '';
  for (let i = 0; i < 40; i++) {
    await sleep(300);
    status = await page.$eval('[data-testid="search-status"]', (el) => el.textContent ?? '').catch(() => '');
    if (/^\d+ results?$/.test(status)) break;
  }
  record('search of the whole book', status === '4 results', `status="${status}"`);
  await shot('ff-search');
  await key('Escape');
  await sleep(400);

  // A reload keeps the position.
  const before = await percent();
  await sleep(1000);
  await page.evaluate(() => location.reload()).catch(() => {});
  await sleep(2500);
  await waitBook();
  record('a reload keeps the position', (await percent()) === before, `${before} -> ${await percent()}`);

  // The open route.
  const openRoute = async (url) => {
    await page.evaluate(() => {
      location.hash = '#/';
    });
    await sleep(600);
    await page.evaluate(
      (h) => {
        location.hash = h;
      },
      `#/open?url=${encodeURIComponent(url)}`,
    );
    await sleep(1200);
  };
  await openRoute(`${BASE}/cors/second.epub`);
  let current = await state();
  record(
    'an untrusted arrival shows "Open this book?" and makes no request',
    current === 'confirm' && !hits.includes('/cors/second.epub'),
    `state=${current}`,
  );
  await shot('ff-confirm');
  await clickButton('^Open book$');
  const downloaded = await waitBook(15000);
  record(
    '"Open book" downloads from a CORS server and the book opens',
    downloaded,
    `requests=${hits.filter((h) => h === '/cors/second.epub').length}`,
  );

  await openRoute(`${BASE}/plain/no-cover.epub`);
  await clickButton('^Open book$');
  for (let i = 0; i < 20; i++) {
    await sleep(400);
    current = await state();
    if (current && !['downloading', 'confirm', 'checking'].includes(current)) break;
  }
  record('a server with no CORS headers shows "needs access"', current === 'needs-access', `state=${current}`);
  await shot('ff-needs-access');

  await openRoute('file:///tmp/book.epub');
  await clickButton('^Open book$');
  for (let i = 0; i < 12; i++) {
    await sleep(300);
    current = await state();
    if (current === 'file-unsupported') break;
  }
  record('a file link shows "file links not supported"', current === 'file-unsupported', `state=${current}`);
  await shot('ff-file');

  // A web page cannot frame the reader (frame-ancestors moz-extension:).
  const framer = await browser.newPage();
  await framer.goto(`${BASE}/frame`, { waitUntil: 'load' });
  await sleep(1500);
  const frameUrls = framer.frames().map((frame) => frame.url());
  const readerFrame = framer.frames().find((frame) => frame.url().startsWith('moz-extension:'));
  const framedText = readerFrame
    ? await readerFrame.evaluate(() => document.body?.textContent ?? '').catch(() => '')
    : '';
  record(
    'a web page that frames the reader gets no reader',
    !framedText.trim(),
    `frames=${JSON.stringify(frameUrls.slice(1))} text="${framedText.slice(0, 40)}"`,
  );
  await framer.screenshot({ path: join(OUT, 'ff-framed.png') });
  await framer.close();

  const unexpected = errors.filter((line) => !/CORS|Cross-Origin|NetworkError|status of 404/i.test(line));
  record('no unexpected console error or page error', unexpected.length === 0, JSON.stringify(unexpected));
} catch (error) {
  record('the smoke test ran to the end', false, String(error?.stack ?? error).slice(0, 400));
} finally {
  await browser.close().catch(() => {});
  server.close();
  rmSync(work, { recursive: true, force: true });
}
const passed = results.filter(Boolean).length;
console.log(`\n${passed} of ${results.length} checks passed. Screenshots: ${OUT}`);
process.exit(passed === results.length ? 0 : 1);
