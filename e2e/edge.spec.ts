import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { chromium, expect, test } from '@playwright/test';
import { unzipSync } from 'fflate';
import { fixture } from './paths';

// Opt-in smoke test of the Edge package in Microsoft Edge: EDGE_SMOKE=1 pnpm e2e e2e/edge.spec.ts
// It uses a new temporary profile and the unpacked Edge ZIP. It never touches the user's Edge profile.
test.skip(!process.env.EDGE_SMOKE, 'Set EDGE_SMOKE=1 to run the Edge smoke test.');

const LOCAL = ['chrome-extension:', 'extension:', 'blob:', 'data:', 'about:', 'edge:', 'chrome:', 'devtools:'];

test('Edge: the Edge package loads, imports a book, and turns a page', async () => {
  const { version } = JSON.parse(readFileSync(resolve('package.json'), 'utf8'));
  const zip = resolve(`build/palingo-epub-reader-edge-add-ons-${version}.zip`);
  const work = mkdtempSync(join(tmpdir(), 'palingo-epub-edge-'));
  const extensionDir = join(work, 'extension');
  for (const [path, bytes] of Object.entries(unzipSync(new Uint8Array(readFileSync(zip))))) {
    mkdirSync(dirname(join(extensionDir, path)), { recursive: true });
    writeFileSync(join(extensionDir, path), bytes);
  }
  const step = (name: string) => console.log(`[edge] ${new Date().toISOString()} ${name}`);
  step('launch');
  const context = await chromium.launchPersistentContext(join(work, 'profile'), {
    channel: 'msedge',
    // Playwright adds --disable-extensions by default; it cancels --load-extension.
    ignoreDefaultArgs: ['--disable-extensions'],
    headless: !process.env.EDGE_HEADED,
    viewport: { width: 1440, height: 900 },
    args: [`--disable-extensions-except=${extensionDir}`, `--load-extension=${extensionDir}`, '--no-first-run'],
  });
  step('launched');
  const errors: string[] = [];
  const requests: string[] = [];
  context.on('request', (request) => {
    if (!LOCAL.some((scheme) => request.url().startsWith(scheme))) requests.push(request.url());
  });
  try {
    let [worker] = context.serviceWorkers();
    if (!worker) worker = await context.waitForEvent('serviceworker', { timeout: 15_000 });
    const id = new URL(worker.url()).host;
    step(`service worker ${worker.url()}`);
    const page = context.pages()[0] ?? (await context.newPage());
    page.on('console', (message) => {
      if (message.type() === 'error') errors.push(message.text());
    });
    page.on('pageerror', (error) => errors.push(error.message));
    await page.goto(`chrome-extension://${id}/reader.html`);
    await page.getByTestId('file-input').setInputFiles(fixture('plain.epub'));
    await expect(page.locator('[data-testid="import-list"] [data-status="added"]')).toHaveCount(1, { timeout: 15_000 });
    step('imported');
    const frameProbe = await page.evaluate(
      () =>
        new Promise<string>((resolve) => {
          requestAnimationFrame(() => resolve('animation frame fired'));
          setTimeout(() => resolve(`no animation frame in 2 s; visibilityState=${document.visibilityState}`), 2000);
        }),
    );
    step(frameProbe);
    // Playwright waits for animation frames before a click. On 2026-11-27, Edge 158.0.4370.33 under
    // Playwright 1.65 produced no animation frame on any page, also without this extension.
    expect(frameProbe, 'Edge rendered no animation frame; the click cannot run').toBe('animation frame fired');
    await page.getByTestId('book-card').first().locator('a').click({ timeout: 10_000 });
    step('clicked');
    await expect(page.getByTestId('percent')).not.toHaveText('', { timeout: 15_000 });
    const before = await page.getByTestId('bottom-chapter').textContent();
    await page.keyboard.press('ArrowRight');
    await expect(page.getByTestId('bottom-chapter')).not.toHaveText(before ?? '');
    expect(errors).toEqual([]);
  } finally {
    // Edge itself may contact Microsoft services; this lists every request so the report can separate them.
    console.log(
      `[edge] requests to other origins: ${JSON.stringify(requests)}; console errors: ${JSON.stringify(errors)}`,
    );
    await context.close();
    rmSync(work, { recursive: true, force: true });
  }
});
