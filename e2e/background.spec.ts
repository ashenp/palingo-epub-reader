import { expect, test } from './extension';

const MESSAGE = { type: 'palingo-epub-reader/focus-reader' };

/** The extension API inside the service worker. */
type WorkerGlobal = { chrome: { runtime: { sendMessage(message: unknown): Promise<unknown> } } };

test('toolbar button: an open reader page focuses its tab; with no page, the message gets no answer', async ({
  context,
  openReader,
}) => {
  let [worker] = context.serviceWorkers();
  if (!worker) worker = await context.waitForEvent('serviceworker');

  // Playwright cannot click the toolbar button; it sends the same message that the click handler sends.
  const noPage = await worker.evaluate(async (message) => {
    try {
      return await (globalThis as unknown as WorkerGlobal).chrome.runtime.sendMessage(message);
    } catch {
      return 'no receiver';
    }
  }, MESSAGE);
  expect(noPage).toBe('no receiver');

  const page = await openReader();
  await expect(page.getByRole('heading', { name: 'Your library is empty' })).toBeVisible();
  const reply = await worker.evaluate(
    (message) => (globalThis as unknown as WorkerGlobal).chrome.runtime.sendMessage(message),
    MESSAGE,
  );
  expect(reply).toEqual({ focused: true });
});
