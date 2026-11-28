import { bookFrame, expect, test } from './extension';
import { openBookFromShelf, readerPosition, showBars, visibleParagraphs, waitForReader } from './helpers';

const BOOK = 'The Lighthouse Keeper';

test('3: turn pages with keys and clicks; after a reload the position is the same', async ({ openReader }) => {
  const page = await openReader();
  await openBookFromShelf(page, 'plain.epub', BOOK);
  const start = await visibleParagraphs(page);
  await page.keyboard.press('ArrowRight');
  await page.waitForTimeout(450);
  await page.keyboard.press('PageDown');
  await page.waitForTimeout(450);
  const afterKeys = await visibleParagraphs(page);
  expect(afterKeys).not.toEqual(start);

  // A click on the right 20% of the page turns forward; the left 20% turns back.
  await page.mouse.click(1440 * 0.92, 450);
  await page.waitForTimeout(500);
  const afterRight = await visibleParagraphs(page);
  expect(afterRight).not.toEqual(afterKeys);
  await page.mouse.click(1440 * 0.08, 450);
  await page.waitForTimeout(500);
  expect(await visibleParagraphs(page)).toEqual(afterKeys);
  await page.keyboard.press('Space');
  await page.waitForTimeout(500);
  const afterSpace = await visibleParagraphs(page);
  expect(afterSpace).not.toEqual(afterKeys);
  await page.keyboard.press('Shift+Space');
  await page.waitForTimeout(500);
  expect(await visibleParagraphs(page)).toEqual(afterKeys);
  await page.keyboard.press('ArrowRight');
  await page.waitForTimeout(500);

  const before = await readerPosition(page);
  const paragraphs = await visibleParagraphs(page);
  await page.waitForTimeout(800);
  await page.reload();
  await waitForReader(page);
  expect(await readerPosition(page)).toEqual(before);
  expect(await visibleParagraphs(page)).toEqual(paragraphs);
});

test('4: contents panel navigation; scrubber navigation', async ({ openReader }) => {
  const page = await openReader();
  await openBookFromShelf(page, 'plain.epub', BOOK);
  await showBars(page);
  await page.getByRole('button', { name: 'Contents' }).click();
  const panel = page.getByTestId('reader-panel');
  await expect(panel).toBeVisible();
  await expect(panel.locator('[aria-current="location"]')).toHaveText(/The Lamp on the Hill/);
  await panel.getByRole('button', { name: 'The Marigold Field' }).click();
  await expect(panel).toBeHidden();
  const frame = await bookFrame(page);
  await expect(frame.locator('h1')).toHaveText('The Marigold Field');
  await expect(page.getByTestId('bottom-chapter')).toContainText('The Marigold Field');

  // Drag the scrubber: a preview label shows before release.
  await showBars(page);
  const track = page.getByTestId('scrubber');
  const box = await track.boundingBox();
  if (!box) throw new Error('No scrubber');
  const y = box.y + box.height / 2;
  await page.mouse.move(box.x + box.width * 0.1, y);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * 0.95, y, { steps: 8 });
  await expect(page.getByTestId('scrubber-preview')).toContainText('The Last Evening');
  await page.mouse.up();
  await expect(page.getByTestId('bottom-chapter')).toContainText('The Last Evening');
  const percent = Number.parseInt((await page.getByTestId('percent').textContent()) ?? '0', 10);
  expect(percent).toBeGreaterThanOrEqual(85);
});

test('8: each theme, scrolled mode, two columns, and font size keep the position', async ({ openReader }) => {
  const page = await openReader();
  await openBookFromShelf(page, 'plain.epub', BOOK);
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('ArrowRight');
  await page.waitForTimeout(500);
  const anchor = (await visibleParagraphs(page))[0];
  expect(anchor).toBeTruthy();
  const holds = async () => {
    await page.waitForTimeout(450);
    expect(await visibleParagraphs(page)).toContain(anchor);
  };

  await page.keyboard.press('a');
  const popover = page.getByTestId('appearance-popover');
  await expect(popover).toBeVisible();
  for (const theme of ['Sepia', 'Night', 'Black', 'Paper']) {
    await popover.getByRole('radio', { name: theme }).click();
    await expect(page.locator('html')).toHaveAttribute('data-theme', theme.toLowerCase());
    await holds();
  }
  const frame = await bookFrame(page);
  await popover.getByRole('radio', { name: 'Night' }).click();
  await expect
    .poll(() => frame.evaluate(() => getComputedStyle(document.body).backgroundColor))
    .toBe('rgb(15, 27, 45)');
  await popover.getByRole('radio', { name: 'Paper' }).click();

  await popover.getByRole('button', { name: 'Larger text' }).click();
  await popover.getByRole('button', { name: 'Larger text' }).click();
  await holds();
  await popover.getByRole('radio', { name: 'One' }).click();
  await expect(page.getByTestId('gutter')).toHaveCount(0);
  await holds();
  await popover.getByRole('radio', { name: 'Two' }).click();
  await expect(page.getByTestId('gutter')).toHaveCount(1);
  await holds();
  await popover.getByRole('radio', { name: 'Scrolled' }).click();
  await expect(page.getByTestId('gutter')).toHaveCount(0);
  await holds();
  await popover.getByRole('radio', { name: 'Paginated' }).click();
  await holds();
  await page.keyboard.press('Escape');
  await expect(popover).toBeHidden();
});

test('reader: a footnote opens in a popover; an internal link offers Back', async ({ openReader }) => {
  const page = await openReader();
  await openBookFromShelf(page, 'footnotes.epub', 'Notes on Small Harbours');
  const frame = await bookFrame(page);
  await frame.locator('#r1').click();
  const note = page.getByTestId('footnote-popover');
  await expect(note).toContainText('A boat is a vessel that a ship can carry.');
  await page.keyboard.press('Escape');
  await expect(note).toBeHidden();

  await frame.locator('a', { hasText: 'the northern harbour' }).click();
  await expect(page.getByTestId('bottom-chapter')).toContainText('Six Harbours');
  await page.getByTestId('link-back').click();
  await expect(page.getByTestId('bottom-chapter')).toContainText('Introduction');
  await expect(page.getByTestId('link-back')).toHaveCount(0);
});

test('reader: a book that is not in the library shows "not found" with a link to the shelf', async ({ openReader }) => {
  const page = await openReader({ path: '#/book/0123456789abcdef0123456789abcdef' });
  await expect(page.getByRole('heading', { name: 'This book is not in your library' })).toBeVisible();
  await page.getByRole('button', { name: 'Go to the library' }).click();
  await expect(page.getByRole('heading', { name: 'Your library is empty' })).toBeVisible();
});

test('reader: shortcut list and full screen', async ({ openReader }) => {
  const page = await openReader();
  await openBookFromShelf(page, 'plain.epub', BOOK);
  await page.keyboard.press('?');
  await expect(page.getByTestId('shortcuts')).toBeVisible();
  await expect(page.getByTestId('shortcuts')).toContainText('Next or previous page');
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('shortcuts')).toBeHidden();
  // Headless Chromium has no full-screen window; record the request instead.
  await page.evaluate(() => {
    const w = window as unknown as { __fullscreenCalls: number };
    w.__fullscreenCalls = 0;
    document.documentElement.requestFullscreen = async () => {
      w.__fullscreenCalls += 1;
    };
  });
  await page.keyboard.press('f');
  await expect
    .poll(() => page.evaluate(() => (window as unknown as { __fullscreenCalls: number }).__fullscreenCalls))
    .toBe(1);
});

test('reader: the bars hide after 2.5 s without pointer movement and return on movement', async ({ openReader }) => {
  const page = await openReader();
  await openBookFromShelf(page, 'plain.epub', BOOK);
  await showBars(page);
  const bar = page.locator('[data-reader-bar="top"]');
  await expect(bar).toHaveAttribute('data-visible', 'false', { timeout: 4000 });
  await page.mouse.move(600, 300);
  await page.mouse.move(610, 310);
  await expect(bar).toHaveAttribute('data-visible', 'true');
  await page.keyboard.press('t');
  await page.waitForTimeout(3000);
  await expect(bar).toHaveAttribute('data-visible', 'true');
});
