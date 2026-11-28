import { expect, test } from './extension';
import { bookCards, openBookFromShelf, showBars } from './helpers';

const URL_BASE =
  'https://app.palingo.pro/ebook/?utm_source=palingo-epub-reader&utm_medium=extension&utm_campaign=translate-book&utm_content=';

test('10: the Palingo link shows the first-click dialog and opens the exact URL', async ({
  openReader,
  context,
  allowRequest,
}) => {
  // The Palingo tab is the one expected request to another origin.
  allowRequest((url) => url.startsWith('https://app.palingo.pro/'));
  // Do not load the real site in the test: answer the Palingo tab locally.
  await context.route('https://app.palingo.pro/**', (route) =>
    route.fulfill({ status: 200, contentType: 'text/html', body: '<!doctype html><title>Palingo</title>' }),
  );
  const page = await openReader();
  await openBookFromShelf(page, 'plain.epub', 'The Lighthouse Keeper');
  await showBars(page);
  await page.getByRole('button', { name: 'Translate', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Translate this book in Palingo' });
  await expect(dialog).toBeVisible();
  await expect(dialog).toContainText('Palingo is a separate web app. It opens in a new tab.');
  await expect(dialog).toContainText('This reader sends nothing to Palingo.');

  // Cancel opens nothing.
  await dialog.getByRole('button', { name: 'Cancel' }).click();
  await expect(dialog).toBeHidden();
  expect(context.pages()).toHaveLength(1);

  await showBars(page);
  await page.getByRole('button', { name: 'Translate', exact: true }).click();
  const [tab] = await Promise.all([
    context.waitForEvent('page'),
    page.getByRole('button', { name: 'Open Palingo' }).click(),
  ]);
  await tab.waitForLoadState();
  expect(tab.url()).toBe(`${URL_BASE}reader-toolbar`);
  await tab.close();

  // "Do not show this again": the next click opens the tab at once.
  await page.bringToFront();
  await page.goBack();
  const card = bookCards(page).first();
  await card.hover();
  await card.getByRole('button', { name: /Options for/ }).click();
  await page.getByRole('menuitem', { name: 'Translate in Palingo' }).click();
  await page.getByText('Do not show this again').click();
  const [second] = await Promise.all([
    context.waitForEvent('page'),
    page.getByRole('button', { name: 'Open Palingo' }).click(),
  ]);
  await second.waitForLoadState();
  expect(second.url()).toBe(`${URL_BASE}shelf-menu`);
  await second.close();

  await card.hover();
  await card.getByRole('button', { name: /Options for/ }).click();
  const [third] = await Promise.all([
    context.waitForEvent('page'),
    page.getByRole('menuitem', { name: 'Translate in Palingo' }).click(),
  ]);
  await third.waitForLoadState();
  expect(third.url()).toBe(`${URL_BASE}shelf-menu`);
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await third.close();
});
