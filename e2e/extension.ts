import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { type BrowserContext, test as base, chromium, expect, type Page } from '@playwright/test';
import { EXTENSION_PATH } from './paths';

export interface Problems {
  /** Requests to an origin other than the extension. */
  requests: string[];
  /** Console errors and unhandled rejections. */
  errors: string[];
  /** Requests that the test expects (the Palingo tab). */
  allowed: ((url: string) => boolean)[];
  /** Requests that failed, with the reason (for diagnosis). */
  failed: string[];
}

interface Fixtures {
  context: BrowserContext;
  extensionId: string;
  problems: Problems;
  /** Requests that a test expects (the Palingo tab). They are excluded from `problems.requests`. */
  allowRequest: (predicate: (url: string) => boolean) => void;
  /** The unpacked extension to load (default: the local build). */
  extensionPath: string;
  /** Open the reader page. */
  openReader: (options?: { path?: string; viewport?: { width: number; height: number } }) => Promise<Page>;
}

const LOCAL_SCHEMES = ['chrome-extension:', 'blob:', 'data:', 'about:', 'chrome:', 'devtools:'];

export const test = base.extend<Fixtures>({
  extensionPath: [EXTENSION_PATH, { option: true }],
  // biome-ignore lint/correctness/noEmptyPattern: Playwright requires a destructuring pattern.
  problems: async ({}, use) => {
    await use({ requests: [], errors: [], allowed: [], failed: [] });
  },
  allowRequest: async ({ problems }, use) => {
    await use((predicate) => problems.allowed.push(predicate));
  },
  context: async ({ locale, problems, extensionPath }, use) => {
    const userDataDir = mkdtempSync(join(tmpdir(), 'palingo-epub-e2e-'));
    const context = await chromium.launchPersistentContext(userDataDir, {
      channel: 'chromium',
      headless: true,
      locale: locale ?? 'en-US',
      viewport: { width: 1440, height: 900 },
      args: [
        `--disable-extensions-except=${extensionPath}`,
        `--load-extension=${extensionPath}`,
        `--lang=${locale ?? 'en-US'}`,
        '--no-first-run',
        '--no-default-browser-check',
        '--disable-background-networking',
        '--disable-component-update',
        '--disable-sync',
        '--disable-features=OptimizationHints,MediaRouter,Translate,AutofillServerCommunication',
      ],
    });
    context.on('request', (request) => {
      const url = request.url();
      if (LOCAL_SCHEMES.some((scheme) => url.startsWith(scheme))) return;
      if (problems.allowed.some((predicate) => predicate(url))) return;
      problems.requests.push(url);
    });
    context.on('requestfailed', (request) => {
      problems.failed.push(`${request.url()} ${request.failure()?.errorText ?? ''}`);
    });
    const watchPage = (page: Page) => {
      page.on('console', (message) => {
        if (message.type() === 'error') problems.errors.push(`console: ${message.text()}`);
      });
      page.on('pageerror', (error) =>
        problems.errors.push(`pageerror: ${error.message}${process.env.E2E_STACKS ? `\n${error.stack}` : ''}`),
      );
    };
    context.on('page', watchPage);
    for (const page of context.pages()) watchPage(page);
    await use(context);
    await context.close();
    rmSync(userDataDir, { recursive: true, force: true });
  },
  extensionId: async ({ context }, use) => {
    let [worker] = context.serviceWorkers();
    if (!worker) worker = await context.waitForEvent('serviceworker');
    const id = new URL(worker.url()).host;
    await use(id);
  },
  openReader: async ({ context, extensionId }, use) => {
    await use(async (options = {}) => {
      const page = context.pages()[0] ?? (await context.newPage());
      if (options.viewport) await page.setViewportSize(options.viewport);
      await page.goto(`chrome-extension://${extensionId}/reader.html${options.path ?? ''}`);
      return page;
    });
  },
});

test.afterEach(async ({ problems }, testInfo) => {
  if (testInfo.status !== testInfo.expectedStatus) return;
  expect(
    problems.errors,
    `console errors and unhandled rejections; failed requests: ${problems.failed.join(', ')}`,
  ).toEqual([]);
  expect(problems.requests, 'requests to other origins').toEqual([]);
});

export { expect };

/** The frame that shows the current book section. */
export async function bookFrame(page: Page) {
  const handle = await page.waitForFunction(() => {
    const view = document.querySelector('foliate-view');
    if (!view) return null;
    return true;
  });
  await handle.dispose();
  // The engine uses closed shadow roots; reach the iframe through the frame list.
  await expect.poll(() => page.frames().filter((frame) => frame.url().startsWith('blob:')).length).toBeGreaterThan(0);
  const frames = page.frames().filter((frame) => frame.url().startsWith('blob:'));
  const frame = frames[frames.length - 1];
  if (!frame) throw new Error('No book frame');
  return frame;
}
