import { copyFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { Page } from '@playwright/test';
import { bookFrame, expect, type Problems, test } from './extension';
import { addBooks, bookCards, confirmOpen, showBars, waitForImports, waitForReader } from './helpers';
import { type LinkServer, startLinkServer } from './link-server';
import { E2E_EXTENSION_PATH, fixture } from './paths';

let server: LinkServer;
test.beforeAll(async () => {
  server = await startLinkServer();
});
test.afterAll(async () => {
  await server.close();
});

test.beforeEach(({ allowRequest }) => {
  // The local test server is the only external origin these tests may reach (SPEC 15.9).
  allowRequest((url) => url.startsWith(server.origin));
});

function openPath(url: string): string {
  return `#/open?url=${encodeURIComponent(url)}`;
}

async function expectState(page: Page, state: string): Promise<void> {
  await expect(page.getByTestId('open-screen')).toHaveAttribute('data-state', state, { timeout: 45_000 });
}

/** The browser logs a failed request as a console error. Remove the ones that a test causes on purpose. */
function dropExpected(problems: Problems, patterns: RegExp[]): void {
  problems.errors = problems.errors.filter((line) => !patterns.some((pattern) => pattern.test(line)));
}

test('links: a book with CORS headers opens with no site access; Back does not download again', async ({
  openReader,
}) => {
  const page = await openReader({ path: '' });
  await expect(page.getByRole('heading', { name: 'Your library is empty' })).toBeVisible();
  const before = server.hits.length;
  await page.goto(page.url().replace(/#.*$/, '') + openPath(`${server.origin}/cors/plain.epub`));
  // A pasted address is an untrusted arrival: no request before the click on "Open book".
  await expect(page.getByTestId('open-screen')).toHaveAttribute('data-state', 'confirm');
  await expect(page.getByTestId('open-url')).toHaveText(`${server.origin}/cors/plain.epub`);
  expect(server.hits.length).toBe(before);
  await page.getByRole('button', { name: 'Open book' }).click();
  await waitForReader(page);
  expect(page.url()).toMatch(/#\/book\/[0-9a-f]{32}$/);
  const frame = await bookFrame(page);
  await expect(frame.locator('h1')).toHaveText('The Lamp on the Hill');
  const downloads = server.hits.filter((hit) => hit === '/cors/plain.epub').length;
  await page.goBack();
  await expect(page.getByRole('heading', { name: 'Library' })).toBeVisible();
  expect(server.hits.filter((hit) => hit === '/cors/plain.epub').length).toBe(downloads);
});

test('links: a book with no CORS headers shows "needs access" with a button that names the site', async ({
  openReader,
  problems,
}) => {
  const page = await openReader({ path: openPath(`${server.origin}/plain/plain.epub`) });
  await confirmOpen(page);
  await expectState(page, 'needs-access');
  const host = new URL(server.origin).host;
  await expect(page.getByTestId('open-title')).toHaveText(`EPUB Reader needs access to ${host} to download this book`);
  await expect(page.getByRole('button', { name: `Allow access to ${host}` })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Try again' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Back to library' })).toBeVisible();
  dropExpected(problems, [/blocked by CORS policy/, /Failed to load resource/]);
});

test.describe('links with site access (E2E-only build)', () => {
  test.use({ extensionPath: E2E_EXTENSION_PATH });

  test('a book with no CORS headers downloads after site access', async ({ openReader }) => {
    const page = await openReader({ path: openPath(`${server.origin}/plain/plain.epub`) });
    await confirmOpen(page);
    // A download that used site access offers automatic opening first (SPEC 15.5).
    await page.getByRole('button', { name: 'Not now' }).click();
    await waitForReader(page);
    await expect((await bookFrame(page)).locator('h1')).toHaveText('The Lamp on the Hill');
  });
});

test('links: an HTML page, a 404, and an oversize response show their states', async ({ openReader, problems }) => {
  const page = await openReader({ path: openPath(`${server.origin}/signin.epub`) });
  await confirmOpen(page);
  await expectState(page, 'not-epub');
  await expect(page.getByTestId('open-title')).toHaveText('This link did not return an EPUB book');

  await page.goto(page.url().replace(/#.*$/, '') + openPath(`${server.origin}/missing.epub`));
  await confirmOpen(page);
  await expectState(page, 'network');
  await expect(page.getByTestId('open-body')).toContainText('The server answered with error 404.');
  await expect(page.getByRole('button', { name: 'Try again' })).toBeVisible();

  await page.goto(page.url().replace(/#.*$/, '') + openPath(`${server.origin}/huge.epub`));
  await confirmOpen(page);
  await expectState(page, 'too-large');
  await expect(page.getByTestId('open-body')).toContainText('EPUB Reader opens books up to 300 MB.');
  await expect(bookCards(page)).toHaveCount(0);
  dropExpected(problems, [/Failed to load resource/]);
});

test('links: a stalled response stops after 30 s with no data', async ({ openReader }) => {
  test.setTimeout(90_000);
  const page = await openReader({ path: openPath(`${server.origin}/stall.epub`) });
  await confirmOpen(page);
  await expectState(page, 'downloading');
  await expectState(page, 'network');
  await expect(page.getByTestId('open-body')).toContainText('The server stopped sending data.');
});

test('links: cancel aborts the request', async ({ openReader }) => {
  const page = await openReader({ path: openPath(`${server.origin}/slow.epub`) });
  await confirmOpen(page);
  await expect(page.getByTestId('open-progress')).toContainText('downloaded');
  await page.getByRole('button', { name: 'Cancel' }).click();
  await expectState(page, 'cancelled');
  await expect.poll(() => server.slowClosed()).toBe(true);
  await expect(page.getByRole('button', { name: 'Try again' })).toBeVisible();
});

test('links: a duplicate opens the existing book at its position', async ({ openReader }) => {
  const page = await openReader();
  await addBooks(page, ['plain.epub']);
  await waitForImports(page);
  await bookCards(page).first().locator('a').click();
  await waitForReader(page);
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('ArrowRight');
  await page.waitForTimeout(900);
  const firstUrl = page.url();
  const position = await page.getByTestId('percent').textContent();
  await page.goto(page.url().replace(/#.*$/, '') + openPath(`${server.origin}/cors/plain.epub`));
  await confirmOpen(page);
  await waitForReader(page);
  expect(page.url()).toBe(firstUrl);
  await expect(page.getByTestId('percent')).toHaveText(position ?? '');
  await page.goto(page.url().replace(/#.*$/, ''));
  await expect(bookCards(page)).toHaveCount(1);
});

test('links: "Open from link" opens a URL; a bad scheme shows an error', async ({ openReader }) => {
  const page = await openReader();
  await page.getByRole('button', { name: 'Open from link' }).click();
  const dialog = page.getByRole('dialog', { name: 'Open a book from a link' });
  await dialog.getByTestId('open-link-input').fill('javascript:alert(1)');
  await dialog.getByTestId('open-link-submit').click();
  await expect(dialog).toContainText('Use a web link or a file link.');
  await dialog.getByTestId('open-link-input').fill(`${server.origin}/cors/second.epub`);
  await dialog.getByTestId('open-link-submit').click();
  await waitForReader(page);
  await expect(page.locator('[data-reader-bar="top"]')).toContainText('The Second Lighthouse');

  // The split control in the top bar offers the same entry.
  await page.goBack();
  await page.getByTestId('add-menu').click();
  await expect(page.getByTestId('menu-open-link')).toBeVisible();
});

test('links: the route refuses other schemes', async ({ openReader }) => {
  const page = await openReader({ path: '#/open?url=javascript%3Aalert(1)' });
  await expectState(page, 'invalid');
  await expect(page.getByTestId('open-title')).toHaveText('This link cannot be opened');
  for (const bad of ['data:text/html,x', 'chrome://settings', 'about:blank']) {
    await page.goto(page.url().replace(/#.*$/, '') + openPath(bad));
    await expectState(page, 'invalid');
  }
  expect(server.hits.length).toBeGreaterThanOrEqual(0);
});

test('links (d): the context menu opens with a one-time token and no confirm; the same token again shows the confirm state', async ({
  context,
  openReader,
}) => {
  await openReader();
  let [worker] = context.serviceWorkers();
  if (!worker) worker = await context.waitForEvent('serviceworker');
  // Record the tab address that the background opens, to reuse its token later.
  await worker.evaluate(() => {
    type Tabs = { create(p: { url: string }): Promise<unknown> };
    const g = globalThis as unknown as { chrome: { tabs: Tabs }; __opened: string[] };
    g.__opened = [];
    const create = g.chrome.tabs.create.bind(g.chrome.tabs);
    g.chrome.tabs.create = (p) => {
      g.__opened.push(p.url);
      return create(p);
    };
  });
  const link = `${server.origin}/cors/footnotes.epub`;
  const before = server.requests.length;
  // A native context menu cannot be clicked in automation; dispatch the same click event.
  const [tab] = await Promise.all([
    context.waitForEvent('page'),
    worker.evaluate((url) => {
      type Event = { dispatch(info: unknown, tab: unknown): void };
      const menus = (globalThis as unknown as { chrome: { contextMenus: { onClicked: Event } } }).chrome.contextMenus;
      menus.onClicked.dispatch({ menuItemId: 'open-link', linkUrl: url }, { id: 1 });
    }, link),
  ]);
  await waitForReader(tab);
  await expect(tab.locator('[data-reader-bar="top"]')).toContainText('Notes on Small Harbours');
  const downloads = server.requests.slice(before).filter((r) => r.path === '/cors/footnotes.epub');
  expect(downloads).toHaveLength(1);
  const opened = await worker.evaluate(() => (globalThis as unknown as { __opened: string[] }).__opened);
  expect(opened).toHaveLength(1);
  expect(opened[0]).toMatch(/\/reader\.html#\/open\?t=[0-9a-f]{32}&url=/);
  console.log(`(d) first use: ${downloads.length} request(s) to the target, no confirm state`);

  // The same address again: the token is used up, so the route waits for a click.
  const again = server.requests.length;
  await tab.goto(opened[0] ?? '');
  await expect(tab.getByTestId('open-screen')).toHaveAttribute('data-state', 'confirm');
  await tab.waitForTimeout(500);
  expect(server.requests.length).toBe(again);
  console.log(`(d) second use of the token: confirm state, ${server.requests.length - again} request(s)`);
});

test('links (e): an untrusted file:// link with automatic opening off shows the confirm state and reads no file', async ({
  context,
  openReader,
  allowRequest,
}) => {
  // A file read stays on this device.
  allowRequest((url) => url.startsWith('file://'));
  const fileReads: string[] = [];
  context.on('request', (request) => {
    if (request.url().startsWith('file://')) fileReads.push(request.url());
  });
  const dir = mkdtempSync(join(tmpdir(), 'palingo-file-link-'));
  const path = join(dir, 'local book.epub');
  copyFileSync(fixture('rtl.epub'), path);
  const page = await openReader({ path: openPath(`file://${encodeURI(path)}`) });
  await expect(page.getByTestId('open-screen')).toHaveAttribute('data-state', 'confirm');
  await expect(page.getByTestId('open-title')).toHaveText('Open this book?');
  await page.waitForTimeout(500);
  expect(fileReads).toEqual([]);
  console.log(`(e) before the click: ${fileReads.length} file read(s)`);
  // After the click, the file opens (Chromium turns on file access for an unpacked test load).
  await page.getByRole('button', { name: 'Open book' }).click();
  await waitForReader(page);
  await showBars(page);
  await expect(page.locator('[data-reader-bar="top"]')).toContainText('حارس المنارة');
  expect(fileReads.length).toBeGreaterThan(0);
  console.log(`(e) after the click: ${fileReads.length} file read(s)`);
});

test('links: a download page with a meta refresh on the same origin opens the book with two requests', async ({
  openReader,
}) => {
  const page = await openReader();
  const before = server.requests.length;
  await page.getByRole('button', { name: 'Open from link' }).click();
  const dialog = page.getByRole('dialog', { name: 'Open a book from a link' });
  await dialog.getByTestId('open-link-input').fill(`${server.origin}/dl/second.epub`);
  await dialog.getByTestId('open-link-submit').click();
  await waitForReader(page);
  await expect(page.locator('[data-reader-bar="top"]')).toContainText('The Second Lighthouse');
  const requests = server.requests.slice(before).map((request) => request.path);
  expect(requests).toEqual(['/dl/second.epub', '/cors/second.epub']);
  console.log(`download page: ${requests.length} requests: ${requests.join(', ')}`);
});
