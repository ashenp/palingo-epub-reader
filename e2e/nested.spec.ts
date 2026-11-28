import { mkdirSync, readFileSync } from 'node:fs';
import type { Page } from '@playwright/test';
import { bookFrame, expect, test } from './extension';
import { openBookFromShelf, selectInBook, showBars, waitForReader } from './helpers';
import { SCREENSHOTS } from './paths';

// A long novel in the form of a Standard Ebooks edition (fixture nested.epub): 12 books of 26
// chapters (325 sections), a nested contents list, and endnotes with backlinks.
const BOOK = 'The Long Campaign';
mkdirSync(SCREENSHOTS, { recursive: true });

async function goToChapter(page: Page, part: string, chapter: string): Promise<void> {
  await showBars(page);
  await page.getByRole('button', { name: 'Contents' }).click();
  const panel = page.getByTestId('reader-panel');
  await expect(panel).toBeVisible();
  await panel.locator('li', { hasText: part }).getByRole('button', { name: chapter, exact: true }).click();
  await expect(panel).toBeHidden();
  await waitForReader(page);
}

test('nested contents: the bars, the bookmark, and the export show "<parent> · <entry>"', async ({ openReader }) => {
  const page = await openReader();
  await openBookFromShelf(page, 'nested.epub', BOOK);
  await goToChapter(page, 'Book Four', 'XI');
  await expect((await bookFrame(page)).locator('h3')).toHaveText('XI');
  await showBars(page);
  await expect(page.getByTestId('top-chapter')).toHaveText('Book Four · XI');
  await expect(page.getByTestId('bottom-chapter')).toContainText('Book Four · XI');
  await page.screenshot({ path: `${SCREENSHOTS}/reader-nested-label-1440.png` });

  // A bookmark and a highlight store the label with its parent; the export uses it.
  const percent = (await page.getByTestId('percent').textContent()) ?? '';
  await page.keyboard.press('b');
  await expect(page.getByTestId('bookmark-ribbon')).toBeAttached();
  const text = 'At the bridge the officer stopped the column';
  expect(await selectInBook(page, text)).toBe(text);
  const selectionBar = page.getByTestId('selection-popover');
  await selectionBar.getByRole('button', { name: 'Highlight in Gold' }).click();
  await expect(selectionBar).toBeHidden();
  await page.waitForTimeout(400);

  await page.keyboard.press('t');
  const panel = page.getByTestId('reader-panel');
  await panel.getByRole('tab', { name: 'Bookmarks' }).click();
  await expect(panel.getByTestId('bookmark-list')).toContainText('Book Four · XI');
  await page.keyboard.press('Escape');

  await showBars(page);
  await page.getByRole('button', { name: 'More' }).click();
  await page.getByRole('menuitem', { name: 'Export notes' }).click();
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'Download Markdown' }).click(),
  ]);
  const markdown = readFileSync(await download.path(), 'utf8');
  expect(markdown).toContain(`## Book Four · XI\n\n> ${text}\n`);
  expect(markdown).toContain(`- Book Four · XI — ${percent}`);
});

test('nested contents: at most 40 scrubber ticks, from the top-level entries; the preview shows the parent', async ({
  openReader,
}) => {
  const page = await openReader();
  await openBookFromShelf(page, 'nested.epub', BOOK);
  await showBars(page);
  // 325 sections: the ticks are the starts of the 12 books and the endnotes (Book One starts at 0).
  const ticks = page.getByTestId('scrubber-tick');
  await expect(ticks).toHaveCount(12);

  const track = page.getByTestId('scrubber');
  const box = await track.boundingBox();
  if (!box) throw new Error('No scrubber');
  const y = box.y + box.height / 2;
  await page.mouse.move(box.x + 2, y);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * 0.4, y, { steps: 6 });
  await expect(page.getByTestId('scrubber-preview')).toHaveText(/^Book \w+ · [IVX]+ · \d+%$/);
  await page.mouse.up();
  await waitForReader(page);
  await expect(page.getByTestId('bottom-chapter')).toContainText(/^Book \w+ · [IVX]+/);
});

test('nested contents: the endnote popover leaves out the backlink', async ({ openReader }) => {
  const page = await openReader();
  await openBookFromShelf(page, 'nested.epub', BOOK);
  await goToChapter(page, 'Book One', 'I');
  const frame = await bookFrame(page);
  await frame.locator('#noteref-1').click();
  const note = page.getByTestId('footnote-popover');
  await expect(note).toBeVisible();
  await expect(note.getByTestId('footnote-body')).toHaveText('Vasíli Denísov, a captain of hussars.');
  await expect(note).not.toContainText('↩');
});

test('search: a common word stops at 1,000 results; the status never says "No results" while it searches', async ({
  openReader,
}) => {
  test.setTimeout(90_000);
  const page = await openReader();
  await openBookFromShelf(page, 'nested.epub', BOOK);
  await page.keyboard.press('/');
  const status = page.getByTestId('search-status');
  // Record every status text from the first key press on.
  await status.evaluate((element) => {
    const seen: string[] = [];
    (window as unknown as { __statuses: string[] }).__statuses = seen;
    new MutationObserver(() => seen.push(element.textContent ?? '')).observe(element, {
      childList: true,
      characterData: true,
      subtree: true,
    });
  });
  const input = page.getByRole('searchbox', { name: 'Search in book' });
  const started = Date.now();
  await input.pressSequentially('the');
  await expect(status).toHaveText('These are the first 1,000 results. Type more letters to narrow the search.', {
    timeout: 60_000,
  });
  const elapsed = Date.now() - started;
  console.log(`search "the": stopped at 1,000 results after ${elapsed} ms`);
  await expect(page.getByTestId('search-results').locator('button[data-index]')).toHaveCount(1000);
  const statuses = await page.evaluate(() => (window as unknown as { __statuses: string[] }).__statuses);
  expect(statuses.length).toBeGreaterThan(0);
  expect(statuses.filter((text) => /No results/.test(text))).toEqual([]);
  console.log(`search "the": status texts seen: ${[...new Set(statuses)].slice(0, 6).join(' | ')}`);
  await page.screenshot({ path: `${SCREENSHOTS}/search-capped-1440.png` });

  // The panel stays responsive: a new query replaces the result list at once.
  await input.fill('Denísov');
  await expect(status).toHaveText('2 results');
  await expect(page.getByTestId('search-results').locator('button[data-index]')).toHaveCount(2);

  // A close during a long search cancels it; the reader stays usable.
  await input.fill('the');
  await page.waitForTimeout(400);
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('reader-panel')).toBeHidden();
  await page.keyboard.press('ArrowRight');
  await waitForReader(page);
});

test('nested contents: the label at phone width', async ({ openReader }) => {
  const page = await openReader({ viewport: { width: 390, height: 844 } });
  await openBookFromShelf(page, 'nested.epub', BOOK);
  await goToChapter(page, 'Book Four', 'XI');
  await showBars(page);
  await expect(page.getByTestId('bottom-chapter')).toContainText('XI');
  await page.screenshot({ path: `${SCREENSHOTS}/reader-nested-label-390.png` });
});
