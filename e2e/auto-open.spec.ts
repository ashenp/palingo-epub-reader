import type { BrowserContext, Page, Worker } from '@playwright/test';
import { expect, type Problems, test } from './extension';
import { bookCards, confirmOpen, waitForReader } from './helpers';
import { type LinkServer, startLinkServer } from './link-server';
import { E2E_EXTENSION_PATH } from './paths';

let server: LinkServer;
test.beforeAll(async () => {
  server = await startLinkServer();
});
test.afterAll(async () => {
  await server.close();
});
test.beforeEach(({ allowRequest }) => {
  allowRequest((url) => url.startsWith(server.origin));
});

type Chrome = {
  declarativeNetRequest: { getDynamicRules(): Promise<{ id: number }[]> };
  permissions: { onRemoved: { dispatch(permissions: unknown): void } };
};

async function serviceWorker(context: BrowserContext): Promise<Worker> {
  const [worker] = context.serviceWorkers();
  return worker ?? context.waitForEvent('serviceworker');
}

function ruleCount(worker: Worker): Promise<number> {
  return worker.evaluate(async () => {
    const chrome = (globalThis as unknown as { chrome: Chrome }).chrome;
    return (await chrome.declarativeNetRequest.getDynamicRules()).length;
  });
}

async function linkClick(context: BrowserContext): Promise<{ page: Page; downloads: string[] }> {
  const page = await context.newPage();
  const downloads: string[] = [];
  page.on('download', (download) => downloads.push(download.url()));
  await page.goto(`${server.origin}/page`);
  await page.locator('#plain').click();
  return { page, downloads };
}

function dropExpected(problems: Problems): void {
  // A navigation that becomes a download aborts the page load; the browser logs no error for it.
  problems.errors = problems.errors.filter((line) => !/net::ERR_ABORTED/.test(line));
}

test.describe('automatic opening (E2E-only build with site access for 127.0.0.1)', () => {
  test.use({ extensionPath: E2E_EXTENSION_PATH });

  test('the offer adds the site; a click on a book link then opens the reader, with no download', async ({
    context,
    openReader,
    problems,
  }) => {
    const worker = await serviceWorker(context);
    const page = await openReader({ path: `#/open?url=${encodeURIComponent(`${server.origin}/plain/second.epub`)}` });
    // The offer shows only after a trusted arrival; a click on "Open book" makes this one trusted.
    await confirmOpen(page);
    await expect(page.getByTestId('open-screen')).toHaveAttribute('data-state', 'offer');
    const host = new URL(server.origin).host;
    await page.getByRole('button', { name: `Always open EPUB links from ${host}` }).click();
    await waitForReader(page);
    await expect.poll(() => ruleCount(worker)).toBe(1);

    const { page: tab, downloads } = await linkClick(context);
    await waitForReader(tab);
    expect(tab.url()).toMatch(/^chrome-extension:\/\/[a-p]{32}\/reader\.html#\/book\/[0-9a-f]{32}$/);
    await expect(tab.locator('[data-reader-bar="top"]')).toContainText('The Lighthouse Keeper');
    expect(downloads).toEqual([]);

    // The Links dialog lists the site; removing it removes the rule, and the link downloads again.
    await page.goto(page.url().replace(/#.*$/, ''));
    await expect(bookCards(page)).toHaveCount(2);
    await page.getByTestId('add-menu').click();
    await page.getByTestId('menu-link-settings').click();
    const dialog = page.getByRole('dialog', { name: 'Open EPUB links' });
    await expect(dialog.getByRole('radio', { name: /On sites I allow/ })).toBeChecked();
    await expect(dialog.getByTestId('links-sites')).toContainText('127.0.0.1');
    await dialog.getByRole('button', { name: 'Remove 127.0.0.1 and its access' }).click();
    await expect(dialog).toContainText('No sites yet.');
    await expect.poll(() => ruleCount(worker)).toBe(0);
    const again = await linkClick(context);
    await expect.poll(() => again.downloads.length).toBe(1);
    dropExpected(problems);
  });

  test('"Not now" opens the book and does not offer again; site access removed in the browser removes the site', async ({
    context,
    openReader,
  }) => {
    const worker = await serviceWorker(context);
    const route = `#/open?url=${encodeURIComponent(`${server.origin}/plain/plain.epub`)}`;
    const page = await openReader({ path: route });
    await confirmOpen(page);
    await page.getByRole('button', { name: 'Not now' }).click();
    await waitForReader(page);
    await page.goto(
      `${page.url().replace(/#.*$/, '')}#/open?url=${encodeURIComponent(`${server.origin}/plain/footnotes.epub`)}`,
    );
    await confirmOpen(page);
    await waitForReader(page);

    // Add the site through the Links dialog state, then remove access as the browser settings would.
    await page.evaluate(async () => {
      const key = 'settings';
      const chrome = (
        globalThis as unknown as {
          chrome: {
            storage: {
              local: {
                get(k: string): Promise<Record<string, Record<string, unknown>>>;
                set(v: unknown): Promise<void>;
              };
            };
          };
        }
      ).chrome;
      const settings = (await chrome.storage.local.get(key))[key] ?? {};
      await chrome.storage.local.set({
        [key]: { ...settings, autoOpen: 'sites', autoOpenSites: ['http://127.0.0.1/*'] },
      });
    });
    await expect.poll(() => ruleCount(worker)).toBe(1);
    await worker.evaluate(() => {
      const chrome = (globalThis as unknown as { chrome: Chrome }).chrome;
      chrome.permissions.onRemoved.dispatch({ origins: ['http://127.0.0.1/*'], permissions: [] });
    });
    await expect.poll(() => ruleCount(worker)).toBe(0);
  });
});

test('"On all sites" explains the permission before the browser prompt', async ({ openReader }) => {
  const page = await openReader();
  await page.getByTestId('empty-link-settings').click();
  const dialog = page.getByRole('dialog', { name: 'Open EPUB links' });
  await expect(dialog.getByRole('radio', { name: /Off/ })).toBeChecked();
  await dialog.getByText('On all sites', { exact: true }).click();
  await expect(dialog.getByTestId('links-all')).toContainText('read and change all your data on all websites');
  await expect(dialog.getByRole('button', { name: 'Allow access to all sites' })).toBeVisible();
  // The browser prompt cannot be answered in an automated run; the setting stays off until it is.
  await page.keyboard.press('Escape');
  await page.getByTestId('empty-link-settings').click();
  await expect(dialog.getByRole('radio', { name: /Off/ })).toBeChecked();
});
