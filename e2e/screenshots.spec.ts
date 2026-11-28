import { mkdirSync } from 'node:fs';
import type { Page } from '@playwright/test';
import { expect, test } from './extension';
import { addBooks, bookCards, openBookFromShelf, selectInBook, showBars, textCenter, waitForImports } from './helpers';
import { SCREENSHOTS } from './paths';

// Evidence for the design review (SPEC 10): each state at 1440×900 and 390×844.
mkdirSync(SCREENSHOTS, { recursive: true });

const VIEWPORTS = [
  { width: 1440, height: 900 },
  { width: 390, height: 844 },
];

async function shot(page: Page, name: string): Promise<void> {
  // Let enter animations finish.
  await page.waitForTimeout(450);
  const width = page.viewportSize()?.width ?? 0;
  await page.screenshot({ path: `${SCREENSHOTS}/${name}-${width}.png` });
}

const SHELF_BOOKS = ['plain.epub', 'no-cover.epub', 'footnotes.epub', 'rtl.epub', 'second.epub', 'large.epub'];

for (const viewport of VIEWPORTS) {
  test.describe(`screenshots ${viewport.width}×${viewport.height}`, () => {
    test('shelf: empty, with books', async ({ openReader }) => {
      const page = await openReader({ viewport });
      await expect(page.getByRole('heading', { name: 'Your library is empty' })).toBeVisible();
      await shot(page, 'shelf-empty');
      await addBooks(page, SHELF_BOOKS);
      await waitForImports(page);
      await page.getByRole('button', { name: 'Close the import list' }).click();
      await bookCards(page).filter({ hasText: 'The Lighthouse Keeper' }).locator('a').click();
      await expect(page.getByTestId('percent')).not.toHaveText('');
      await page.keyboard.press('ArrowRight');
      await page.waitForTimeout(800);
      await page.goBack();
      await expect(bookCards(page)).toHaveCount(SHELF_BOOKS.length);
      await page.mouse.move(1, 1);
      await shot(page, 'shelf-books');
    });

    test('reader: themes, panels, popovers, dialogs', async ({ openReader }) => {
      const page = await openReader({ viewport });
      await openBookFromShelf(page, 'plain.epub', 'The Lighthouse Keeper');
      for (const theme of ['Paper', 'Sepia', 'Night', 'Black']) {
        await page.keyboard.press('a');
        await page.getByTestId('appearance-popover').getByRole('radio', { name: theme }).click();
        await page.keyboard.press('Escape');
        await showBars(page);
        await shot(page, `reader-${theme.toLowerCase()}`);
      }
      await page.keyboard.press('a');
      await page.getByTestId('appearance-popover').getByRole('radio', { name: 'Paper' }).click();
      await shot(page, 'appearance-popover');
      await page.keyboard.press('Escape');

      await page.keyboard.press('t');
      await expect(page.getByTestId('reader-panel')).toBeVisible();
      await shot(page, 'contents-panel');
      await page.keyboard.press('Escape');

      await page.keyboard.press('/');
      await page.getByRole('searchbox', { name: 'Search in book' }).fill('marigold');
      await expect(page.getByTestId('search-status')).toHaveText('4 results');
      await shot(page, 'search-panel');
      await page.keyboard.press('Escape');
      await expect(page.getByTestId('reader-panel')).toBeHidden();

      await selectInBook(page, 'Every evening Mara climbed the hill');
      await expect(page.getByTestId('selection-popover')).toBeVisible();
      await shot(page, 'selection-popover');
      await page.getByTestId('selection-popover').getByRole('button', { name: 'Note' }).click();
      const editor = page.getByTestId('note-editor');
      await expect(editor).toBeVisible();
      await editor.getByRole('textbox').fill('Mara climbs the hill every evening.');
      await shot(page, 'note-editor');
      await editor.getByRole('textbox').press('ControlOrMeta+Enter');
      await expect(editor).toBeHidden();

      const point = await textCenter(page, 'Every evening Mara');
      await expect(async () => {
        await page.mouse.click(point.x, point.y);
        await expect(page.getByTestId('highlight-popover')).toBeVisible({ timeout: 800 });
      }).toPass({ timeout: 8000 });
      await shot(page, 'highlight-popover');
      await page.keyboard.press('Escape');

      await showBars(page);
      if (viewport.width < 640) {
        await page.getByRole('button', { name: 'More' }).click();
        await page.getByRole('menuitem', { name: 'Translate this book in Palingo' }).click();
      } else {
        await page.getByRole('button', { name: 'Translate', exact: true }).click();
      }
      await expect(page.getByRole('dialog', { name: 'Translate this book in Palingo' })).toBeVisible();
      await shot(page, 'palingo-dialog');
      await page.keyboard.press('Escape');
    });
  });
}

for (const [locale, code, heading] of [
  ['fr-FR', 'fr', 'Votre bibliothèque est vide'],
  ['zh-TW', 'zh_TW', '書櫃是空的'],
] as const) {
  test.describe(`screenshots ${code}`, () => {
    test.use({ locale });
    for (const viewport of VIEWPORTS) {
      test(`shelf ${viewport.width}`, async ({ openReader }) => {
        const page = await openReader({ viewport });
        await expect(page.getByRole('heading', { name: heading })).toBeVisible();
        await shot(page, `shelf-empty-${code}`);
        await addBooks(page, ['plain.epub', 'no-cover.epub', 'footnotes.epub']);
        await waitForImports(page);
        await page
          .getByRole('button')
          .filter({ has: page.locator('svg.lucide-x') })
          .last()
          .click();
        await page.mouse.move(1, 1);
        await shot(page, `shelf-${code}`);
      });
    }
  });
}
