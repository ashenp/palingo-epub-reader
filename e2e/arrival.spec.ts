import type { BrowserContext, Page } from '@playwright/test';
import { expect, type Problems, test } from './extension';
import { waitForReader } from './helpers';
import { type LinkServer, startLinkServer } from './link-server';
import { E2E_EXTENSION_PATH } from './paths';

/**
 * Trusted and untrusted arrivals at the open route (SPEC 15.7). Two local servers: a "page" origin that
 * links to the open route, and a "target" origin that serves the book and records each request with its
 * Cookie header. The E2E-only build has site access for 127.0.0.1, so the target is reachable.
 */
let pageServer: LinkServer;
let target: LinkServer;
test.beforeAll(async () => {
  pageServer = await startLinkServer();
  target = await startLinkServer();
});
test.afterAll(async () => {
  await pageServer.close();
  await target.close();
});

test.use({ extensionPath: E2E_EXTENSION_PATH });

test.beforeEach(async ({ allowRequest, context }) => {
  target.requests.length = 0;
  allowRequest((url) => url.startsWith(pageServer.origin) || url.startsWith(target.origin));
  await context.addCookies([{ name: 'session', value: '1', domain: '127.0.0.1', path: '/' }]);
});

async function setSettings(page: Page, patch: Record<string, unknown>): Promise<void> {
  await page.evaluate(async (values) => {
    type Local = { get(k: string): Promise<Record<string, object>>; set(v: unknown): Promise<void> };
    const local = (globalThis as unknown as { chrome: { storage: { local: Local } } }).chrome.storage.local;
    const settings = (await local.get('settings')).settings ?? {};
    // A stored object with no version is migrated from version 1, which resets automatic opening.
    await local.set({ settings: { version: 2, ...settings, ...values } });
  }, patch);
}

/** A web page on the "page" origin follows a link to the open route for a target URL. */
async function arriveFromPage(context: BrowserContext, extensionId: string, bookUrl: string): Promise<Page> {
  const route = `chrome-extension://${extensionId}/reader.html#/open?url=${encodeURIComponent(bookUrl)}`;
  const tab = await context.newPage();
  await tab.goto(`${pageServer.origin}/go?to=${encodeURIComponent(route)}`);
  await tab.locator('#go').click();
  await tab.waitForURL(/^chrome-extension:\/\/[a-p]{32}\/reader\.html#/);
  return tab;
}

/** The browser logs the 401 response as a console error; the test causes it on purpose. */
function dropExpected(problems: Problems, pattern: RegExp): void {
  problems.errors = problems.errors.filter((line) => !pattern.test(line));
}

function bookRequests(path: string) {
  return target.requests.filter((request) => request.path === path);
}

test('(a) a web page opens the route for a site that is not listed: no request before "Open book"', async ({
  context,
  extensionId,
  openReader,
}) => {
  await openReader();
  const tab = await arriveFromPage(context, extensionId, `${target.origin}/plain/plain.epub`);
  await expect(tab.getByTestId('open-screen')).toHaveAttribute('data-state', 'confirm');
  await expect(tab.getByTestId('open-url')).toHaveText(`${target.origin}/plain/plain.epub`);
  // The "Always open" offer must not show for an unconfirmed arrival, and nothing reaches the target.
  await tab.waitForTimeout(800);
  expect(target.requests).toEqual([]);
  console.log(`(a) before the click: ${target.requests.length} request(s) to the target`);

  await tab.getByRole('button', { name: 'Open book' }).click();
  // A confirmed arrival is trusted: it uses site access, so the offer shows.
  await tab.getByRole('button', { name: 'Not now' }).click();
  await waitForReader(tab);
  const requests = bookRequests('/plain/plain.epub');
  expect(requests).toHaveLength(1);
  expect(requests[0]?.cookie).toBe('session=1');
  console.log(`(a) after the click: ${requests.length} request(s), Cookie: ${requests[0]?.cookie}`);
});

test('(b) "On all sites": the download has no cookies; "Try again signed in" sends them', async ({
  context,
  extensionId,
  openReader,
  problems,
}) => {
  const reader = await openReader();
  await setSettings(reader, { autoOpen: 'all' });
  const tab = await arriveFromPage(context, extensionId, `${target.origin}/auth/plain.epub`);
  await expect(tab.getByTestId('open-screen')).toHaveAttribute('data-state', 'network', { timeout: 30_000 });
  await expect(tab.getByTestId('open-body')).toContainText('The server answered with error 401.');
  const first = bookRequests('/auth/plain.epub');
  expect(first).toHaveLength(1);
  expect(first[0]?.cookie).toBeNull();
  console.log(`(b) first download: ${first.length} request(s), Cookie: ${first[0]?.cookie}`);

  const host = new URL(target.origin).host;
  await tab.getByRole('button', { name: `Try again signed in to ${host}` }).click();
  await waitForReader(tab);
  // No offer after an untrusted arrival: the book opens directly.
  expect(tab.url()).toMatch(/#\/book\/[0-9a-f]{32}$/);
  const all = bookRequests('/auth/plain.epub');
  expect(all).toHaveLength(2);
  expect(all[1]?.cookie).toBe('session=1');
  dropExpected(problems, /status of 401/);
  console.log(`(b) signed-in retry: ${all.length - 1} request(s), Cookie: ${all[1]?.cookie}`);
});

test('(c) a listed site with access: the download arrives with the cookie and opens with no confirm', async ({
  context,
  extensionId,
  openReader,
}) => {
  const reader = await openReader();
  await setSettings(reader, { autoOpen: 'sites', autoOpenSites: ['http://127.0.0.1/*'] });
  const tab = await arriveFromPage(context, extensionId, `${target.origin}/plain/second.epub`);
  await waitForReader(tab);
  expect(tab.url()).toMatch(/#\/book\/[0-9a-f]{32}$/);
  const requests = bookRequests('/plain/second.epub');
  expect(requests).toHaveLength(1);
  expect(requests[0]?.cookie).toBe('session=1');
  console.log(`(c) listed site: ${requests.length} request(s), Cookie: ${requests[0]?.cookie}`);
});

test('(f) automatic opening "Off" with a listed site and access: confirm state, no request before the click', async ({
  context,
  extensionId,
  openReader,
}) => {
  const reader = await openReader();
  await setSettings(reader, { autoOpen: 'off', autoOpenSites: ['http://127.0.0.1/*'] });
  const tab = await arriveFromPage(context, extensionId, `${target.origin}/plain/footnotes.epub`);
  await expect(tab.getByTestId('open-screen')).toHaveAttribute('data-state', 'confirm');
  await tab.waitForTimeout(800);
  expect(target.requests).toEqual([]);
  console.log(`(f) mode off, listed site: ${target.requests.length} request(s) before the click`);
  await tab.getByRole('button', { name: 'Open book' }).click();
  await waitForReader(tab);
  const requests = bookRequests('/plain/footnotes.epub');
  expect(requests).toHaveLength(1);
  console.log(`(f) after the click: ${requests.length} request(s), Cookie: ${requests[0]?.cookie}`);
});
