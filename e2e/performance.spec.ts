import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { bookFrame, expect, test } from './extension';
import { addBooks, bookCards, waitForImports, waitForReader } from './helpers';
import { SCREENSHOTS } from './paths';

const results: Record<string, number | string> = {};

test.afterAll(() => {
  writeFileSync(join(SCREENSHOTS, '..', 'performance.json'), `${JSON.stringify(results, null, 2)}\n`);
  console.log('Performance (SPEC 9):', JSON.stringify(results, null, 2));
});

test('performance: import, shelf, first page, page turn, appearance change', async ({ openReader }) => {
  test.setTimeout(120_000);
  const page = await openReader();

  // Import of a 5 MB book (hash, metadata, cover).
  await addBooks(page, ['large.epub']);
  await waitForImports(page);
  results.importLargeBookMs = Math.round(
    await page.evaluate(() => performance.getEntriesByName('import:large.epub')[0]?.duration ?? -1),
  );

  // Shelf visible after the tab opens, with 20 books (plus the large one).
  await addBooks(
    page,
    Array.from({ length: 20 }, (_, i) => `shelf-${String(i + 1).padStart(2, '0')}.epub`),
  );
  await waitForImports(page);
  await expect(bookCards(page)).toHaveCount(21);
  const shelfRuns: number[] = [];
  for (let run = 0; run < 3; run++) {
    await page.reload();
    await expect(bookCards(page)).toHaveCount(21);
    shelfRuns.push(
      await page.evaluate(async () => {
        for (let i = 0; i < 50 && !performance.getEntriesByName('shelf-visible').length; i++) {
          await new Promise((resolve) => setTimeout(resolve, 20));
        }
        return performance.getEntriesByName('shelf-visible')[0]?.startTime ?? -1;
      }),
    );
  }
  results.shelfVisibleMs = Math.round(Math.max(...shelfRuns));
  results.shelfVisibleRunsMs = shelfRuns.map(Math.round).join(', ');

  // First page visible after a click on the 5 MB book.
  const card = bookCards(page).filter({ hasText: 'A Long Book of Harbours' }).locator('a');
  const clickedAt = await card.evaluate((link) => {
    const at = performance.now();
    (link as HTMLAnchorElement).click();
    return at;
  });
  await waitForReader(page);
  const firstPage = await page.evaluate(async () => {
    for (let i = 0; i < 100 && !performance.getEntriesByName('reader-first-page').length; i++) {
      await new Promise((resolve) => setTimeout(resolve, 20));
    }
    return performance.getEntriesByName('reader-first-page')[0]?.startTime ?? -1;
  });
  results.firstPageLargeBookMs = Math.round(firstPage - clickedAt);

  // Page turn: frames from the key press to the first moved frame, and long frames in the slide.
  await page.waitForTimeout(600);
  const iframe = await (await bookFrame(page)).frameElement();
  const turn = await page.evaluate(
    async (element) => {
      if (!element) return null;
      const start = element.getBoundingClientRect().left;
      const times: number[] = [];
      const lefts: number[] = [];
      let pressedAt = 0;
      await new Promise<void>((resolve) => {
        const tick = (time: number) => {
          times.push(time);
          lefts.push(element.getBoundingClientRect().left);
          if (times.length === 3) {
            pressedAt = performance.now();
            window.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
          }
          if (times.length < 60) requestAnimationFrame(tick);
          else resolve();
        };
        requestAnimationFrame(tick);
      });
      const firstMoved = lefts.findIndex((left) => Math.abs(left - start) > 0.5);
      const moving = lefts
        .map((left, i) => ({ left, time: times[i] ?? 0 }))
        .filter((_, i) => i >= firstMoved && i > 0 && lefts[i] !== lefts[i - 1]);
      const gaps = moving.slice(1).map((entry, i) => entry.time - (moving[i]?.time ?? entry.time));
      const frame16 = gaps.length ? Math.min(...gaps) : 16.7;
      return {
        framesToStart: firstMoved < 0 ? -1 : times.slice(0, firstMoved + 1).filter((time) => time > pressedAt).length,
        slideFrames: moving.length,
        longestFrameMs: gaps.length ? Math.round(Math.max(...gaps) * 10) / 10 : 0,
        droppedFrames: gaps.filter((gap) => gap > frame16 * 1.5).length,
      };
    },
    iframe as unknown as HTMLElement,
  );
  results.pageTurn = JSON.stringify(turn);

  // Appearance change applied: from the click on "Larger text" to the new size in the book frame.
  await page.keyboard.press('a');
  await expect(page.getByTestId('appearance-popover')).toBeVisible();
  const bookIframe = await (await bookFrame(page)).frameElement();
  const appearanceMs = await page.evaluate(
    async (element) => {
      const frameDoc = (element as HTMLIFrameElement).contentDocument as Document;
      const before = getComputedStyle(frameDoc.documentElement).fontSize;
      const button = document.querySelector<HTMLButtonElement>(
        '[data-testid="appearance-popover"] button[aria-label="Larger text"]',
      );
      const at = performance.now();
      button?.click();
      for (;;) {
        await new Promise((resolve) => requestAnimationFrame(resolve));
        if (getComputedStyle(frameDoc.documentElement).fontSize !== before) return performance.now() - at;
        if (performance.now() - at > 2000) return -1;
      }
    },
    bookIframe as unknown as HTMLElement,
  );
  results.appearanceChangeMs = Math.round(appearanceMs);
  expect(appearanceMs).toBeGreaterThan(0);
});
