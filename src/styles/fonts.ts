import { fontFaceCss } from './font-faces';

/** CSS font stacks for the book text font choices. */
export const BOOK_FONT_STACKS = {
  newsreader: '"Newsreader Variable", Georgia, serif',
  literata: '"Literata Variable", Georgia, serif',
  inter: '"Inter Variable", system-ui, sans-serif',
  serif: 'ui-serif, Georgia, "Times New Roman", "Songti SC", "Noto Serif CJK SC", serif',
  sans: 'system-ui, -apple-system, "Segoe UI", "PingFang SC", "Noto Sans CJK SC", sans-serif',
} as const;

/** Add the bundled @font-face rules to the page once. */
export function installFontFaces(): void {
  if (document.getElementById('font-faces')) return;
  const style = document.createElement('style');
  style.id = 'font-faces';
  style.textContent = fontFaceCss();
  document.head.append(style);
}

/** The @font-face rules with absolute URLs, for book frames (blob documents). */
export function bookFontFaceCss(): string {
  return fontFaceCss(window.location.href);
}
