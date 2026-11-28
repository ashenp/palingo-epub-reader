import { expect, test } from './extension';
import { addBooks, bookCards, dropBooks, openBookFromShelf, waitForImports } from './helpers';

test('2: add a book with the file picker; add two by drag-and-drop; a damaged file shows an error', async ({
  openReader,
}) => {
  const page = await openReader();
  await expect(page.getByRole('heading', { name: 'Your library is empty' })).toBeVisible();

  await page.getByRole('button', { name: 'Add books' }).click({ trial: true });
  await addBooks(page, ['plain.epub']);
  await waitForImports(page);
  await expect(bookCards(page)).toHaveCount(1);
  await expect(bookCards(page).first()).toContainText('The Lighthouse Keeper');
  await expect(bookCards(page).first()).toContainText('Ines Calder');

  await dropBooks(page, ['no-cover.epub', 'second.epub']);
  await waitForImports(page);
  await expect(bookCards(page)).toHaveCount(3);
  await expect(page.getByTestId('drop-zone')).toHaveAttribute('data-active', 'false');

  await addBooks(page, ['damaged.epub', 'footnotes.epub', 'not-a-book.epub']);
  await waitForImports(page);
  const list = page.getByTestId('import-list');
  await expect(list.locator('[data-status="error"]')).toHaveCount(2);
  await expect(list).toContainText('This file is damaged and cannot be opened.');
  await expect(list).toContainText('This file is not an EPUB book.');
  await expect(bookCards(page)).toHaveCount(4);

  // A second import of the same file opens no copy.
  await addBooks(page, ['plain.epub']);
  await waitForImports(page);
  await expect(list).toContainText('Already in your library');
  await expect(bookCards(page)).toHaveCount(4);

  // Filter as the user types.
  await page.getByPlaceholder('Filter by title or author').fill('second');
  await expect(bookCards(page)).toHaveCount(1);
  await page.getByPlaceholder('Filter by title or author').fill('');

  // Remove with one confirmation.
  const card = bookCards(page).filter({ hasText: 'The Second Lighthouse' });
  await card.hover();
  await card.getByRole('button', { name: /Options for/ }).click();
  await page.getByRole('menuitem', { name: 'Remove' }).click();
  await page.getByRole('button', { name: 'Remove book' }).click();
  await expect(bookCards(page)).toHaveCount(3);
  await page.reload();
  await expect(bookCards(page)).toHaveCount(3);
});

test('shelf: a book read to the end shows "Finished" and the hero button says "Open"', async ({ openReader }) => {
  const page = await openReader();
  await openBookFromShelf(page, 'plain.epub', 'The Lighthouse Keeper');
  await page.keyboard.press('End');
  await expect(page.getByTestId('percent')).toHaveText('100%');
  await page.waitForTimeout(800);
  await page.goBack();
  const hero = page.getByTestId('continue-reading');
  await expect(hero).toContainText('Finished');
  await expect(hero).not.toContainText('100% read');
  // The label keeps the last-opened rule; the button changes its wording.
  await expect(hero).toContainText('Continue reading');
  await expect(page.getByTestId('continue-action')).toHaveText('Open');
  await expect(bookCards(page).first()).toContainText('Finished');
  await expect(bookCards(page).first()).not.toContainText('100%');
});
