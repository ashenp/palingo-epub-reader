import { readFileSync } from 'node:fs';
import { basename } from 'node:path';
import type { Page } from '@playwright/test';
import { expect } from './extension';
import { fixture } from './paths';

/** Add books with the hidden file input that "Add books" opens. */
export async function addBooks(page: Page, names: string[]): Promise<void> {
  await page.getByTestId('file-input').setInputFiles(names.map(fixture));
}

/** Drop files on the page, as a drag-and-drop from the file manager does. */
export async function dropBooks(page: Page, names: string[]): Promise<void> {
  const files = names.map((name) => ({ name: basename(name), data: readFileSync(fixture(name)).toString('base64') }));
  const transfer = await page.evaluateHandle((list) => {
    const dt = new DataTransfer();
    for (const { name, data } of list) {
      const bytes = Uint8Array.from(atob(data), (c) => c.charCodeAt(0));
      dt.items.add(new File([bytes], name, { type: 'application/epub+zip' }));
    }
    return dt;
  }, files);
  await page.dispatchEvent('body', 'dragenter', { dataTransfer: transfer });
  await page.dispatchEvent('body', 'dragover', { dataTransfer: transfer });
  await expect(page.getByTestId('drop-zone')).toHaveAttribute('data-active', 'true');
  await page.dispatchEvent('body', 'drop', { dataTransfer: transfer });
}

/** Wait until the import list shows no file in progress. */
export async function waitForImports(page: Page): Promise<void> {
  await expect(page.locator('[data-testid="import-list"] [data-status="reading"]')).toHaveCount(0, { timeout: 20_000 });
}

export function bookCards(page: Page) {
  return page.getByTestId('book-card');
}

/** Add a book and open it from the shelf. Waits until the first page shows. */
export async function openBookFromShelf(page: Page, name: string, title: string): Promise<void> {
  await addBooks(page, [name]);
  await waitForImports(page);
  await bookCards(page).filter({ hasText: title }).locator('a').click();
  await waitForReader(page);
}

/** Wait until the reader shows a position. */
export async function waitForReader(page: Page): Promise<void> {
  await expect(page.getByTestId('percent')).not.toHaveText('', { timeout: 15_000 });
  await page.waitForTimeout(350);
}

/** Show the bars (they hide after 2.5 s without pointer movement). */
export async function showBars(page: Page): Promise<void> {
  const box = page.viewportSize() ?? { width: 1440, height: 900 };
  await page.mouse.move(box.width / 2, 10);
  await page.mouse.move(box.width / 2 + 4, 12);
  await expect(page.locator('[data-reader-bar="top"]')).toHaveAttribute('data-visible', 'true');
}

export async function readerPosition(page: Page): Promise<{ chapter: string; page: string; percent: string }> {
  const chapter = (await page.getByTestId('bottom-chapter').textContent()) ?? '';
  const percent = (await page.getByTestId('percent').textContent()) ?? '';
  return { chapter, page: chapter, percent };
}

/** The first characters of each paragraph that is on screen now. */
export async function visibleParagraphs(page: Page): Promise<string[]> {
  const frames = page.frames().filter((frame) => frame.url().startsWith('blob:'));
  const frame = frames[frames.length - 1];
  if (!frame) return [];
  return frame.evaluate(() => {
    const host = window.frameElement?.getBoundingClientRect();
    const parentWidth = window.parent.innerWidth;
    const parentHeight = window.parent.innerHeight;
    if (!host) return [];
    return Array.from(document.querySelectorAll('p, h1, h2'))
      .filter((el) => {
        const rect = el.getBoundingClientRect();
        const left = rect.left + host.left;
        const top = rect.top + host.top;
        return rect.width > 0 && left >= -1 && left < parentWidth - 10 && top < parentHeight && top + rect.height > 0;
      })
      .map((el) => (el.textContent ?? '').trim().slice(0, 40));
  });
}

/** Select a text substring in the book frame, as a user drag does. Returns the selected text. */
export async function selectInBook(page: Page, needle: string): Promise<string> {
  const frames = page.frames().filter((frame) => frame.url().startsWith('blob:'));
  const frame = frames[frames.length - 1];
  if (!frame) throw new Error('No book frame');
  return frame.evaluate((text) => {
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const at = node.textContent?.indexOf(text) ?? -1;
      if (at < 0) continue;
      const range = document.createRange();
      range.setStart(node, at);
      range.setEnd(node, at + text.length);
      const selection = document.getSelection();
      selection?.removeAllRanges();
      selection?.addRange(range);
      return selection?.toString() ?? '';
    }
    throw new Error(`Text not found: ${text}`);
  }, needle);
}

/** The centre of a text substring in host page coordinates. */
export async function textCenter(page: Page, needle: string): Promise<{ x: number; y: number }> {
  const frames = page.frames().filter((frame) => frame.url().startsWith('blob:'));
  const frame = frames[frames.length - 1];
  if (!frame) throw new Error('No book frame');
  return frame.evaluate((text) => {
    const host = window.frameElement?.getBoundingClientRect();
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const at = node.textContent?.indexOf(text) ?? -1;
      if (at < 0) continue;
      const range = document.createRange();
      range.setStart(node, at);
      range.setEnd(node, at + Math.min(text.length, 8));
      const rect = range.getBoundingClientRect();
      return { x: rect.left + rect.width / 2 + (host?.left ?? 0), y: rect.top + rect.height / 2 + (host?.top ?? 0) };
    }
    throw new Error(`Text not found: ${text}`);
  }, needle);
}

/** An untrusted arrival at the open route shows the confirm state; click "Open book" (SPEC 15.7). */
export async function confirmOpen(page: Page): Promise<void> {
  await expect(page.getByTestId('open-screen')).toHaveAttribute('data-state', 'confirm', { timeout: 15_000 });
  await page.getByRole('button', { name: 'Open book' }).click();
}
