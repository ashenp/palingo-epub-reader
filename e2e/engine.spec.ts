import { bookFrame, expect, test } from './extension';
import { addBooks, bookCards, waitForImports } from './helpers';

test('M0: the vendored engine renders the first page under the extension CSP', async ({ openReader }) => {
  const page = await openReader();
  await addBooks(page, ['plain.epub']);
  await waitForImports(page);
  await bookCards(page).first().locator('a').click();
  const frame = await bookFrame(page);
  await expect(frame.locator('h1')).toHaveText('The Lamp on the Hill');
  await expect(frame.locator('p').first()).toContainText('Every evening Mara climbed the hill');
  // The text is on screen, not only in the DOM.
  const box = await frame.locator('h1').boundingBox();
  expect(box?.width ?? 0).toBeGreaterThan(10);
  // The CSP is the one from SPEC section 4.
  const csp = await page.evaluate(async () => {
    const manifest = await (await fetch('/manifest.json')).json();
    return manifest.content_security_policy.extension_pages as string;
  });
  expect(csp).toContain("script-src 'self'");
  expect(csp).toContain("frame-src 'self' blob:");
});

test('M0: the CSP blocks a script in a blob frame made like the engine frame', async ({ openReader, problems }) => {
  const page = await openReader();
  const failures: string[] = [];
  page.on('requestfailed', (request) => failures.push(`${request.url()} ${request.failure()?.errorText}`));
  const ran = await page.evaluate(async () => {
    const w = window as unknown as { __blobScriptRan?: boolean };
    const html =
      '<!doctype html><html><body><p>x</p><script>parent.__blobScriptRan = true</script><img src="https://example.com/p.png"></body></html>';
    const url = URL.createObjectURL(new Blob([html], { type: 'text/html' }));
    const frame = document.createElement('iframe');
    frame.setAttribute('sandbox', 'allow-same-origin allow-scripts');
    document.body.append(frame);
    await new Promise((resolve) => {
      frame.addEventListener('load', resolve, { once: true });
      frame.src = url;
    });
    await new Promise((resolve) => setTimeout(resolve, 300));
    frame.remove();
    return w.__blobScriptRan === true;
  });
  expect(ran).toBe(false);
  // The CSP reports the blocked script and image as console errors. They are expected here.
  expect(problems.errors.some((e) => e.includes('Content Security Policy'))).toBe(true);
  // The browser blocks the remote image before it reaches the network.
  expect(failures).toEqual(['https://example.com/p.png csp']);
  problems.requests.length = 0;
  problems.errors.length = 0;
});
