import type { Appearance } from '../../engine/types';
import type { ResolvedTheme, Settings } from '../../settings/schema';
import { BOOK_FONT_STACKS, bookFontFaceCss } from '../../styles/fonts';

/** Read the book colours from the theme tokens on <html>. */
export function readBookColors(theme: ResolvedTheme): Appearance['colors'] {
  const root = document.documentElement;
  root.dataset.theme = theme;
  const style = getComputedStyle(root);
  const token = (name: string) => style.getPropertyValue(name).trim();
  const dark = theme === 'night' || theme === 'black';
  return {
    background: token('--color-paper'),
    text: token('--color-body'),
    link: dark ? token('--color-accent') : token('--color-ink'),
    selection: `color-mix(in srgb, ${token('--color-accent')} 38%, transparent)`,
    dark,
  };
}

export function prefersReducedMotion(): boolean {
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/** Build the engine appearance from the settings and the theme. */
export function buildAppearance(settings: Settings, theme: ResolvedTheme): Appearance {
  return {
    colors: readBookColors(theme),
    font: settings.font,
    fontStacks: BOOK_FONT_STACKS,
    fontFaces: bookFontFaceCss(),
    fontSize: settings.fontSize,
    lineHeight: settings.lineHeight,
    margin: settings.margin,
    justify: settings.justify,
    hyphenate: settings.hyphenate,
    flow: settings.flow,
    columns: settings.columns,
    animated: !prefersReducedMotion(),
  };
}
