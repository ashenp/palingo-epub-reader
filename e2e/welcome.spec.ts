import { bookFrame, expect, test } from './extension';
import { bookCards, waitForReader } from './helpers';

test('1: the empty shelf, then the welcome book opens', async ({ openReader }) => {
  const page = await openReader();
  await expect(page.getByRole('heading', { name: 'Your library is empty' })).toBeVisible();
  await expect(page.getByText('Books stay on this device.')).toBeVisible();
  await expect(bookCards(page)).toHaveCount(0);
  await page.getByRole('button', { name: 'Read the welcome book' }).click();
  await waitForReader(page);
  const frame = await bookFrame(page);
  await expect(frame.locator('h1')).toHaveText('Reading');
  await expect(page.locator('[data-reader-bar="top"]')).toContainText('Welcome to EPUB Reader');

  // The welcome book is on the shelf now, with its cover, and the user can remove it.
  await page.goBack();
  await expect(bookCards(page)).toHaveCount(1);
  await expect(page.getByTestId('continue-reading')).toContainText('Welcome to EPUB Reader');
  const card = bookCards(page).first();
  await card.hover();
  await card.getByRole('button', { name: /Options for/ }).click();
  await page.getByRole('menuitem', { name: 'Remove' }).click();
  await page.getByRole('button', { name: 'Remove book' }).click();
  await expect(page.getByRole('heading', { name: 'Your library is empty' })).toBeVisible();
});
