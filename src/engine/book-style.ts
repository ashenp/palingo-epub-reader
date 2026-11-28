import type { Appearance, ColumnChoice, MarginChoice } from './types';

/** Page margins: block margin in px (room for the bars) and the column gap in %. */
export const MARGINS: Record<MarginChoice, { block: number; gapPercent: number }> = {
  narrow: { block: 64, gapPercent: 4 },
  medium: { block: 72, gapPercent: 6 },
  wide: { block: 88, gapPercent: 9 },
};

/** Hyphenation limits: minimum word length, and minimum characters before and after the hyphen. */
export const HYPHENATE_LIMIT = { word: 9, before: 4, after: 4 } as const;

/** Viewport width (px) from which "Auto" columns shows two pages. */
export const AUTO_TWO_PAGE_MIN_WIDTH = 1100;

/** About 68 characters of body text per line for a given font size. */
export function lineLengthPx(fontSize: number): number {
  return Math.round(fontSize * 33);
}

/** The number of page columns in paginated mode for a host size. */
export function resolveColumnCount(columns: ColumnChoice, width: number, height: number): 1 | 2 {
  // The engine always uses one column in a portrait container.
  if (height > width) return 1;
  if (columns === '1') return 1;
  if (columns === '2') return 2;
  return width >= AUTO_TWO_PAGE_MIN_WIDTH ? 2 : 1;
}

/** Renderer attributes for an appearance and a host size. */
export function rendererAttributes(appearance: Appearance, width: number, height: number): Record<string, string> {
  const margin = MARGINS[appearance.margin];
  const count = resolveColumnCount(appearance.columns, width, height);
  let inline = lineLengthPx(appearance.fontSize);
  if (appearance.flow === 'paginated' && count === 2) {
    // Two pages must fit side by side.
    inline = Math.min(inline, Math.floor(width / 2));
  }
  return {
    flow: appearance.flow,
    margin: `${margin.block}px`,
    gap: `${margin.gapPercent}%`,
    'max-inline-size': `${inline}px`,
    'max-block-size': '1600px',
    'max-column-count': String(appearance.flow === 'paginated' ? count : 1),
  };
}

/** CSS that the engine injects into each book document. */
export function bookCss(appearance: Appearance): string {
  const { colors, font, fontStacks, fontSize, lineHeight, justify, hyphenate } = appearance;
  const family = font === 'publisher' ? null : fontStacks[font];
  const hyphens = hyphenate ? 'auto' : 'manual';
  // Break only words of HYPHENATE_LIMIT.word or more characters, with at least `before` characters
  // before and `after` characters after the hyphen, so short words such as "after" stay whole.
  const limit = hyphenate
    ? ` hyphenate-limit-chars: ${HYPHENATE_LIMIT.word} ${HYPHENATE_LIMIT.before} ${HYPHENATE_LIMIT.after} !important;`
    : '';
  const rules: string[] = [
    appearance.fontFaces,
    `html { color-scheme: ${colors.dark ? 'dark' : 'light'}; font-size: ${fontSize}px !important; -webkit-text-size-adjust: none; text-size-adjust: none; }`,
    `html, body { background: ${colors.background} !important; color: ${colors.text} !important; }`,
    `body { font-size: 1rem !important; }`,
    `html, body, p, li, blockquote, dd, dt, div, td, th { -webkit-hyphens: ${hyphens} !important; hyphens: ${hyphens} !important;${limit} }`,
    `p, li, blockquote, dd, div { line-height: ${lineHeight} !important; }`,
    `a:any-link { color: ${colors.link} !important; text-decoration-thickness: 1px; text-underline-offset: 0.15em; }`,
    `::selection { background: ${colors.selection}; }`,
    'img, svg, video { max-width: 100%; height: auto; }',
    'pre { white-space: pre-wrap !important; }',
  ];
  if (family) {
    rules.push(
      `html, body, body *:not(code):not(pre):not(kbd):not(samp):not(tt):not(math):not(math *) { font-family: ${family} !important; }`,
    );
  }
  if (justify) {
    rules.push('p, li, blockquote, dd { text-align: justify !important; }');
  }
  if (colors.dark) {
    // Book colours meant for white paper become unreadable on a dark page.
    rules.push(
      `body *:not(a):not(img):not(svg):not(svg *) { color: inherit !important; background-color: transparent !important; border-color: ${colors.text}33 !important; }`,
      'img { filter: brightness(0.9); }',
    );
  }
  return rules.join('\n');
}

/** Book CSS for fixed-layout books: only the page colour changes. */
export function fixedLayoutCss(appearance: Appearance): string {
  return `html { color-scheme: ${appearance.colors.dark ? 'dark' : 'light'}; }`;
}
