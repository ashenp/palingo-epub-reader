import type { Page } from '@playwright/test';
import en from '../src/i18n/messages/en';
import fr from '../src/i18n/messages/fr';
import zhCN from '../src/i18n/messages/zh_CN';
import zhTW from '../src/i18n/messages/zh_TW';
import { expect, test } from './extension';
import { bookCards, openBookFromShelf, showBars } from './helpers';
import { SCREENSHOTS } from './paths';

/** Visible UI strings: text nodes, labels, titles, placeholders. Book content (elements with `lang`) is skipped. */
async function uiStrings(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const out: string[] = [];
    const skip = (el: Element | null) => Boolean(el?.closest('[lang]:not(html)'));
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const text = node.textContent?.trim();
      if (text && !skip(node.parentElement)) out.push(text);
    }
    for (const el of Array.from(document.querySelectorAll('[aria-label], [title], [placeholder]'))) {
      if (skip(el)) continue;
      for (const name of ['aria-label', 'title', 'placeholder']) {
        const value = el.getAttribute(name)?.trim();
        if (value) out.push(value);
      }
    }
    return out;
  });
}

/** Catalog values without arguments that must not appear in the other locale. */
function forbidden(source: Record<string, string>, target: Record<string, string>): string[] {
  return Object.entries(source)
    .filter(([key, value]) => !value.includes('{') && value !== target[key] && value.length > 2)
    .map(([, value]) => value);
}

async function collect(page: Page, prefix: string): Promise<string[]> {
  const all: string[] = [];
  const grab = async (name: string) => {
    await page.waitForTimeout(450);
    all.push(...(await uiStrings(page)));
    await page.screenshot({ path: `${SCREENSHOTS}/${prefix}-${name}-1440.png` });
  };
  await openBookFromShelf(page, 'plain.epub', 'The Lighthouse Keeper');
  await showBars(page);
  await grab('reader');
  await page.keyboard.press('a');
  await grab('appearance');
  await page.keyboard.press('Escape');
  await page.keyboard.press('?');
  await grab('shortcuts');
  await page.keyboard.press('Escape');
  await page.keyboard.press('t');
  await grab('contents');
  await page.keyboard.press('Escape');
  await page.goBack();
  await expect(bookCards(page)).toHaveCount(1);
  await page.mouse.move(10, 10);
  await grab('shelf');
  const card = bookCards(page).first();
  await card.hover();
  await card.locator('button').click();
  all.push(...(await uiStrings(page)));
  await page.keyboard.press('Escape');
  await card.hover();
  await card.locator('button').click();
  await page.getByRole('menuitem').nth(1).click();
  await grab('palingo-dialog');
  await page.keyboard.press('Escape');
  return all;
}

test.describe('9: UI locale fr', () => {
  test.use({ locale: 'fr-FR' });
  test('no English text remains on the shelf, in the reader bars, or in the dialogs', async ({ openReader }) => {
    const page = await openReader();
    await expect(page.getByRole('heading', { name: 'Votre bibliothèque est vide' })).toBeVisible();
    const strings = [...(await uiStrings(page)), ...(await collect(page, 'fr'))];
    const english = new Set(forbidden(en, fr));
    const found = strings.filter((text) => english.has(text));
    expect(found).toEqual([]);
    await expect(page.locator('html')).toHaveAttribute('lang', 'fr');
  });
});

test.describe('9: UI locale zh_TW', () => {
  test.use({ locale: 'zh-TW' });
  test('no English or Simplified Chinese text remains', async ({ openReader }) => {
    const page = await openReader();
    await expect(page.getByRole('heading', { name: '書櫃是空的' })).toBeVisible();
    const strings = [...(await uiStrings(page)), ...(await collect(page, 'zh_TW'))];
    const english = new Set(forbidden(en, zhTW));
    const simplified = new Set(forbidden(zhCN, zhTW));
    expect(strings.filter((text) => english.has(text))).toEqual([]);
    expect(strings.filter((text) => simplified.has(text))).toEqual([]);
    await expect(page.locator('html')).toHaveAttribute('lang', 'zh-TW');
  });
});

test('9: the language setting in the More menu changes the whole page at once', async ({ openReader }) => {
  const page = await openReader();
  await openBookFromShelf(page, 'plain.epub', 'The Lighthouse Keeper');
  await page.keyboard.press('?');
  await expect(page.getByRole('dialog', { name: 'Keyboard shortcuts' })).toBeVisible();
  await page.keyboard.press('Escape');
  await showBars(page);
  await page.getByRole('button', { name: 'More' }).click();
  await page.getByRole('menuitem', { name: 'Language' }).click();
  await page.getByRole('menuitemradio', { name: 'Deutsch' }).click();
  await expect(page.getByRole('button', { name: 'Zurück zur Bibliothek' })).toBeAttached();
  // The book stays open at the same place.
  await expect(page.getByTestId('bottom-chapter')).toContainText('The Lamp on the Hill');
  await page.keyboard.press('?');
  await expect(page.getByRole('dialog', { name: 'Tastenkürzel' })).toBeVisible();
});
