import { buildEpub } from '../scripts/lib/epub-writer.mjs';
import { bookFrame, expect, test } from './extension';
import { bookCards, openBookFromShelf, waitForImports, waitForReader } from './helpers';
import { startLinkServer } from './link-server';

test('11: a book with a script and remote references makes no request and runs no script', async ({
  openReader,
  problems,
}) => {
  const page = await openReader();
  await openBookFromShelf(page, 'hostile.epub', 'A Book With a Script');
  const frame = await bookFrame(page);
  await expect(frame.locator('h1')).toHaveText('Remote Things');
  await expect(frame.locator('p').last()).toHaveText('The end of the chapter.');
  await page.waitForTimeout(800);

  const ran = await page.evaluate(() => (window as unknown as { __bookScriptRan?: boolean }).__bookScriptRan === true);
  expect(ran).toBe(false);
  expect(await frame.evaluate(() => document.documentElement.getAttribute('data-script-ran'))).toBeNull();
  expect(await frame.locator('script').count()).toBe(0);
  expect(await frame.locator('[onclick]').count()).toBe(0);
  // Clicking the paragraph that had a handler runs nothing.
  await frame.locator('p', { hasText: 'A paragraph with a handler.' }).click();
  expect(await page.evaluate(() => (window as unknown as { __bookScriptRan?: boolean }).__bookScriptRan === true)).toBe(
    false,
  );
  // Not even an attempt: no request event, and no request blocked by the CSP.
  expect(problems.requests).toEqual([]);
  expect(problems.failed.filter((line) => !line.startsWith('blob:'))).toEqual([]);
});

test('11: a book link with `ping` sends no ping request when clicked', async ({
  context,
  openReader,
  allowRequest,
}) => {
  const server = await startLinkServer();
  try {
    // The click opens the link target in a new tab; that request is expected. The ping must not happen.
    allowRequest((url) => url.startsWith(server.origin));
    const data = buildEpub({
      identifier: 'urn:uuid:7b1d2c9e-0000-4000-8000-00000000ping',
      title: 'A Book With a Ping',
      language: 'en',
      chapters: [
        {
          id: 'c1',
          title: 'Ping',
          body: `<h1>Ping</h1><p><a id="pinged" href="${server.origin}/page" ping="${server.origin}/ping">A link with ping</a></p>`,
        },
      ],
    });
    const page = await openReader();
    await page.getByTestId('file-input').setInputFiles({
      name: 'ping.epub',
      mimeType: 'application/epub+zip',
      buffer: Buffer.from(data),
    });
    await waitForImports(page);
    await bookCards(page).filter({ hasText: 'A Book With a Ping' }).locator('a').click();
    await waitForReader(page);
    const frame = await bookFrame(page);
    await expect(frame.locator('#pinged')).toBeVisible();
    expect(await frame.locator('[ping]').count()).toBe(0);
    const [tab] = await Promise.all([context.waitForEvent('page'), frame.locator('#pinged').click()]);
    await tab.waitForLoadState();
    await page.waitForTimeout(800);
    expect(server.hits.filter((hit) => hit === '/ping')).toEqual([]);
    expect(server.hits).toContain('/page');
    console.log(
      `ping: ${server.hits.filter((hit) => hit === '/ping').length} ping request(s); hits: ${server.hits.join(', ')}`,
    );
  } finally {
    await server.close();
  }
});
