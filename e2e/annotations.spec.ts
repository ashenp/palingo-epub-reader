import { readFileSync } from 'node:fs';
import { expect, test } from './extension';
import { openBookFromShelf, selectInBook, showBars, textCenter, waitForReader } from './helpers';

const BOOK = 'The Lighthouse Keeper';
const FIRST = 'Every evening Mara climbed the hill';
const SECOND = 'The lamp was older than the village';

test('5: search finds a known word, and Enter moves through the results', async ({ openReader }) => {
  const page = await openReader();
  await openBookFromShelf(page, 'plain.epub', BOOK);
  await page.keyboard.press('/');
  const panel = page.getByTestId('search-panel');
  await expect(panel).toBeVisible();
  await page.getByRole('searchbox', { name: 'Search in book' }).fill('marigold');
  await expect(page.getByTestId('search-status')).toHaveText('4 results');
  const results = page.getByTestId('search-results');
  await expect(results.locator('h3')).toHaveText([
    'Letters from the Harbour',
    'The Marigold Field',
    'The Last Evening',
  ]);
  await expect(results.locator('mark').first()).toHaveText('marigold');

  const input = page.getByRole('searchbox', { name: 'Search in book' });
  await input.press('Enter');
  await expect(page.getByTestId('search-status')).toContainText('1 of 4');
  await expect(page.getByTestId('bottom-chapter')).toContainText('Letters from the Harbour');
  await input.press('Enter');
  await expect(page.getByTestId('search-status')).toContainText('2 of 4');
  await expect(page.getByTestId('bottom-chapter')).toContainText('The Marigold Field');
  await input.press('Shift+Enter');
  await expect(page.getByTestId('search-status')).toContainText('1 of 4');

  // A new query replaces the previous one.
  await input.fill('lighthouse keeper nowhere');
  await expect(page.getByTestId('search-status')).toHaveText('No results');
  await input.fill('orchard');
  await expect(page.getByTestId('search-status')).toHaveText(/\d+ results/);
});

/** Bookmark the first page, highlight two passages, add a note to the second. */
async function annotate(page: import('@playwright/test').Page): Promise<string> {
  const percent = (await page.getByTestId('percent').textContent()) ?? '';
  await page.keyboard.press('b');
  await expect(page.getByTestId('bookmark-ribbon')).toBeAttached();

  expect(await selectInBook(page, FIRST)).toBe(FIRST);
  const selectionBar = page.getByTestId('selection-popover');
  await expect(selectionBar).toBeVisible();
  await selectionBar.getByRole('button', { name: 'Highlight in Rose' }).click();
  await expect(selectionBar).toBeHidden();

  await selectInBook(page, SECOND);
  await expect(selectionBar).toBeVisible();
  await selectionBar.getByRole('button', { name: 'Highlight in Sage' }).click();
  await expect(selectionBar).toBeHidden();

  // Click the second highlight: its popover opens; add a note.
  const point = await textCenter(page, SECOND);
  const highlightBar = page.getByTestId('highlight-popover');
  // The highlight is saved and drawn asynchronously; click again until its popover opens.
  await expect(async () => {
    await page.mouse.click(point.x, point.y);
    await expect(highlightBar).toBeVisible({ timeout: 800 });
  }).toPass({ timeout: 8000 });
  await expect(highlightBar.getByRole('button', { name: 'Change colour to Sage' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await highlightBar.getByRole('button', { name: 'Note' }).click();
  const editor = page.getByTestId('note-editor');
  await expect(editor).toBeVisible();
  await editor.getByRole('textbox').fill('A note about the lamp.');
  await editor.getByRole('textbox').press('ControlOrMeta+Enter');
  await expect(editor).toBeHidden();
  return percent;
}

test('6: bookmark; highlight in two colours; add a note; after a reload all are present', async ({ openReader }) => {
  const page = await openReader();
  await openBookFromShelf(page, 'plain.epub', BOOK);
  await annotate(page);
  await page.waitForTimeout(600);
  await page.reload();
  await waitForReader(page);
  await expect(page.getByTestId('bookmark-ribbon')).toBeAttached();
  await showBars(page);
  await expect(page.getByTestId('bookmark-button')).toHaveAttribute('aria-pressed', 'true');

  await page.keyboard.press('t');
  const panel = page.getByTestId('reader-panel');
  await panel.getByRole('tab', { name: 'Bookmarks' }).click();
  await expect(panel.getByTestId('bookmark-list').locator('li')).toHaveCount(1);
  await expect(panel.getByTestId('bookmark-list')).toContainText('The Lamp on the Hill');
  await panel.getByRole('tab', { name: 'Highlights' }).click();
  const list = panel.getByTestId('highlight-list');
  await expect(list.getByRole('button')).toHaveCount(2);
  await expect(list).toContainText(FIRST);
  await expect(list).toContainText(SECOND);
  await expect(list).toContainText('A note about the lamp.');
  await page.keyboard.press('Escape');
  await expect(panel).toBeHidden();

  // The highlight colours survived the reload.
  const point = await textCenter(page, FIRST);
  await page.mouse.click(point.x, point.y);
  await expect(
    page.getByTestId('highlight-popover').getByRole('button', { name: 'Change colour to Rose' }),
  ).toHaveAttribute('aria-pressed', 'true');
});

test('7: export notes: the Markdown text equals the expected text', async ({ openReader }) => {
  const page = await openReader();
  await openBookFromShelf(page, 'plain.epub', BOOK);
  const percent = await annotate(page);
  await showBars(page);
  await page.getByRole('button', { name: 'More' }).click();
  await page.getByRole('menuitem', { name: 'Export notes' }).click();
  await expect(page.getByTestId('export-summary')).toHaveText(
    'This book has 2 highlights and 1 bookmark. Notes are exported with their highlights.',
  );
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'Download Markdown' }).click(),
  ]);
  expect(download.suggestedFilename()).toBe('The Lighthouse Keeper - notes.md');
  const path = await download.path();
  const text = readFileSync(path, 'utf8');
  const now = new Date();
  const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  expect(text).toBe(`---
title: "The Lighthouse Keeper"
author: "Ines Calder"
exported: ${today}
highlights: 2
bookmarks: 1
---

# The Lighthouse Keeper

*Ines Calder*

## The Lamp on the Hill

> ${FIRST}

> ${SECOND}

A note about the lamp.

## Bookmarks

- The Lamp on the Hill — ${percent}
`);
});
