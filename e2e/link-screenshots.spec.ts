import { mkdirSync } from 'node:fs';
import type { Page } from '@playwright/test';
import en from '../src/i18n/messages/en';
import fr from '../src/i18n/messages/fr';
import zhCN from '../src/i18n/messages/zh_CN';
import zhTW from '../src/i18n/messages/zh_TW';
import { expect, type Problems, test } from './extension';
import { addBooks, waitForImports } from './helpers';
import { type LinkServer, startLinkServer } from './link-server';
import { E2E_EXTENSION_PATH, SCREENSHOTS } from './paths';

// Evidence for the design review of version 0.2 (SPEC 15.9): each new state at 1440×900 and 390×844,
// in English, French, and Traditional Chinese.
mkdirSync(SCREENSHOTS, { recursive: true });

let server: LinkServer;
test.beforeAll(async () => {
  server = await startLinkServer();
});
test.afterAll(async () => {
  await server.close();
});

const VIEWPORTS = [
  { width: 1440, height: 900 },
  { width: 390, height: 844 },
];
const LOCALES = [
  { locale: 'en-US', code: 'en', messages: en },
  { locale: 'fr-FR', code: 'fr', messages: fr },
  { locale: 'zh-TW', code: 'zh_TW', messages: zhTW },
] as const;

async function uiStrings(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const out: string[] = [];
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const text = node.textContent?.trim();
      if (text && !node.parentElement?.closest('[lang]:not(html)')) out.push(text);
    }
    for (const el of Array.from(document.querySelectorAll('[aria-label], [placeholder]'))) {
      for (const name of ['aria-label', 'placeholder']) {
        const value = el.getAttribute(name)?.trim();
        if (value) out.push(value);
      }
    }
    return out;
  });
}

function forbidden(source: Record<string, string>, target: Record<string, string>): Set<string> {
  return new Set(
    Object.entries(source)
      .filter(([key, value]) => !value.includes('{') && value !== target[key] && value.length > 2)
      .map(([, value]) => value),
  );
}

/** Text that must not be on screen for a locale: English, and for zh_TW also Simplified Chinese. */
function wrongText(code: string): Set<string> {
  if (code === 'fr') return forbidden(en, fr);
  if (code === 'zh_TW') return new Set([...forbidden(en, zhTW), ...forbidden(zhCN, zhTW)]);
  return new Set();
}

async function capture(page: Page, code: string, name: string, seen: string[]): Promise<void> {
  await page.waitForTimeout(450);
  seen.push(...(await uiStrings(page)));
  const width = page.viewportSize()?.width ?? 0;
  await page.screenshot({ path: `${SCREENSHOTS}/link-${name}-${code}-${width}.png` });
}

function dropExpected(problems: Problems): void {
  problems.errors = problems.errors.filter(
    (line) => !/blocked by CORS policy|Failed to load resource|net::ERR_ABORTED|status of 401/.test(line),
  );
}

async function route(page: Page, url: string): Promise<void> {
  await page.goto(`${page.url().replace(/#.*$/, '')}#/open?url=${encodeURIComponent(url)}`);
}

/** A pasted address is an untrusted arrival: click "Open book" in the confirm state. */
async function routeConfirmed(page: Page, url: string, openLabel: string): Promise<void> {
  await route(page, url);
  await state(page, 'confirm');
  await page.getByRole('button', { name: openLabel }).click();
}

async function setSettings(page: Page, patch: Record<string, unknown>): Promise<void> {
  await page.evaluate(async (values) => {
    type Local = { get(k: string): Promise<Record<string, object>>; set(v: unknown): Promise<void> };
    const local = (globalThis as unknown as { chrome: { storage: { local: Local } } }).chrome.storage.local;
    const settings = (await local.get('settings')).settings ?? {};
    await local.set({ settings: { version: 2, ...settings, ...values } });
  }, patch);
}

async function state(page: Page, name: string): Promise<void> {
  await expect(page.getByTestId('open-screen')).toHaveAttribute('data-state', name, { timeout: 15_000 });
}

for (const { locale, code, messages } of LOCALES) {
  const openLabel = messages['open.confirm.open'];
  test.describe(`link states ${code}`, () => {
    test.use({ locale });

    for (const viewport of VIEWPORTS) {
      test(`without site access ${viewport.width}`, async ({ openReader, allowRequest, problems }) => {
        allowRequest((url) => url.startsWith(server.origin));
        const seen: string[] = [];
        const page = await openReader({ viewport });
        await addBooks(page, ['plain.epub']);
        await waitForImports(page);
        await page.mouse.move(1, 1);
        if (viewport.width < 640) await page.locator('header button[aria-haspopup="menu"]').last().click();
        else await page.getByTestId('add-menu').click();
        await page.getByTestId('menu-open-link').click();
        await capture(page, code, 'dialog', seen);
        await page.keyboard.press('Escape');

        await route(page, `${server.origin}/plain/plain.epub`);
        await state(page, 'confirm');
        await capture(page, code, 'confirm', seen);
        await page.getByRole('button', { name: openLabel }).click();
        await state(page, 'needs-access');
        await capture(page, code, 'needs-access', seen);
        await routeConfirmed(page, `${server.origin}/slow.epub`, openLabel);
        await state(page, 'downloading');
        await capture(page, code, 'downloading', seen);
        await page.getByTestId('open-screen').getByRole('button').last().click();
        await state(page, 'cancelled');
        await capture(page, code, 'cancelled', seen);
        await routeConfirmed(page, `${server.origin}/signin.epub`, openLabel);
        await state(page, 'not-epub');
        await capture(page, code, 'not-epub', seen);
        await routeConfirmed(page, `${server.origin}/missing.epub`, openLabel);
        await state(page, 'network');
        await capture(page, code, 'network', seen);
        await routeConfirmed(page, `${server.origin}/huge.epub`, openLabel);
        await state(page, 'too-large');
        await capture(page, code, 'too-large', seen);
        await page.goto(`${page.url().replace(/#.*$/, '')}#/open?url=javascript%3Ax`);
        await state(page, 'invalid');
        await capture(page, code, 'invalid', seen);

        const wrong = wrongText(code);
        expect(seen.filter((text) => wrong.has(text))).toEqual([]);
        dropExpected(problems);
      });
    }

    test.describe('with site access', () => {
      test.use({ extensionPath: E2E_EXTENSION_PATH });
      for (const viewport of VIEWPORTS) {
        test(`offer, Links dialog, and signed-in retry ${viewport.width}`, async ({
          openReader,
          allowRequest,
          problems,
        }) => {
          allowRequest((url) => url.startsWith(server.origin));
          const seen: string[] = [];
          const page = await openReader({
            viewport,
            path: `#/open?url=${encodeURIComponent(`${server.origin}/plain/plain.epub`)}`,
          });
          await state(page, 'confirm');
          await page.getByRole('button', { name: openLabel }).click();
          await state(page, 'offer');
          await capture(page, code, 'offer', seen);
          await page.getByTestId('open-screen').getByRole('button').first().click();
          await expect(page.getByTestId('percent')).not.toHaveText('', { timeout: 15_000 });
          await page.goto(page.url().replace(/#.*$/, ''));
          await page.mouse.move(1, 1);
          if (viewport.width < 640) await page.locator('header button[aria-haspopup="menu"]').last().click();
          else await page.getByTestId('add-menu').click();
          await page.getByTestId('menu-link-settings').click();
          await capture(page, code, 'links-sites', seen);
          await page.getByTestId('links-modes').getByRole('radio').last().click();
          await expect(page.getByTestId('links-all')).toBeVisible();
          await capture(page, code, 'links-all', seen);
          await page.keyboard.press('Escape');

          // "On all sites" downloads an untrusted link to a site that is not listed without cookies; a 401 offers the signed-in retry.
          await setSettings(page, { autoOpen: 'all', autoOpenSites: [] });
          await route(page, `${server.origin}/auth/plain.epub`);
          await state(page, 'network');
          await expect(
            page.getByRole('button', {
              name: messages['open.signedIn'].replace('{host}', new URL(server.origin).host),
            }),
          ).toBeVisible();
          await capture(page, code, 'signed-in', seen);
          dropExpected(problems);
          const wrong = wrongText(code);
          expect(seen.filter((text) => wrong.has(text))).toEqual([]);
        });
      }
    });
  });
}
