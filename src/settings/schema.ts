import type { ColumnChoice, FlowChoice, FontChoice, MarginChoice } from '../engine/types';
import { LOCALES, type LocaleCode } from '../i18n/locales';

export type ThemeChoice = 'system' | 'paper' | 'sepia' | 'night' | 'black';
export type ResolvedTheme = Exclude<ThemeChoice, 'system'>;
export type ShelfSort = 'lastOpened' | 'added' | 'title' | 'author';
/** Automatic opening of book links (SPEC 15.5). */
export type AutoOpenMode = 'off' | 'sites' | 'all';

export const SETTINGS_VERSION = 2;
export const SETTINGS_KEY = 'settings';

export interface Settings {
  version: typeof SETTINGS_VERSION;
  theme: ThemeChoice;
  /** UI language. `auto` follows the browser. */
  locale: LocaleCode | 'auto';
  font: FontChoice;
  fontSize: number;
  lineHeight: number;
  margin: MarginChoice;
  justify: boolean;
  hyphenate: boolean;
  flow: FlowChoice;
  columns: ColumnChoice;
  shelfSort: ShelfSort;
  /** The user chose "Do not show this again" in the Palingo dialog. */
  palingoDialogDismissed: boolean;
  /** Automatic opening of book links: off, on the listed sites, or on all sites. */
  autoOpen: AutoOpenMode;
  /** Sites for automatic opening, as site-access patterns (`https://host/*`). */
  autoOpenSites: string[];
  /** Sites for which the user answered "Not now" to the automatic-opening offer. */
  autoOpenDeclined: string[];
}

export const FONT_SIZE = { min: 14, max: 28, step: 1 } as const;
export const LINE_HEIGHT = { min: 1.3, max: 2.0, step: 0.05 } as const;

export const DEFAULT_SETTINGS: Settings = {
  version: SETTINGS_VERSION,
  theme: 'system',
  locale: 'auto',
  font: 'newsreader',
  fontSize: 18,
  lineHeight: 1.6,
  margin: 'medium',
  justify: false,
  hyphenate: true,
  flow: 'paginated',
  columns: 'auto',
  shelfSort: 'lastOpened',
  palingoDialogDismissed: false,
  autoOpen: 'off',
  autoOpenSites: [],
  autoOpenDeclined: [],
};

const THEMES: readonly ThemeChoice[] = ['system', 'paper', 'sepia', 'night', 'black'];
const FONTS: readonly FontChoice[] = ['publisher', 'newsreader', 'literata', 'inter', 'serif', 'sans'];
const MARGIN_VALUES: readonly MarginChoice[] = ['narrow', 'medium', 'wide'];
const FLOWS: readonly FlowChoice[] = ['paginated', 'scrolled'];
const COLUMNS: readonly ColumnChoice[] = ['auto', '1', '2'];
const SORTS: readonly ShelfSort[] = ['lastOpened', 'added', 'title', 'author'];
const AUTO_OPEN_MODES: readonly AutoOpenMode[] = ['off', 'sites', 'all'];
const SITE_PATTERN = /^https?:\/\/[^/*\s]+\/\*$/;

/** Keep valid, unique `http(s)://host/*` patterns only. */
function sitePatterns(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return [...new Set(value.filter((item): item is string => typeof item === 'string' && SITE_PATTERN.test(item)))];
}

function oneOf<T extends string>(value: unknown, allowed: readonly T[], fallback: T): T {
  return typeof value === 'string' && (allowed as readonly string[]).includes(value) ? (value as T) : fallback;
}

function clampNumber(value: unknown, min: number, max: number, fallback: number, step: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
  const clamped = Math.min(max, Math.max(min, value));
  return Math.round(clamped / step) * step;
}

function bool(value: unknown, fallback: boolean): boolean {
  return typeof value === 'boolean' ? value : fallback;
}

/**
 * Version-to-version steps. Each step takes the stored object of version N
 * and returns an object of version N + 1. Version 1 is the first version, so
 * the list is empty; add a step here when the schema changes.
 */
const MIGRATIONS: Record<number, (raw: Record<string, unknown>) => Record<string, unknown>> = {
  // Version 2 (0.2.0) adds automatic opening of book links, off by default.
  1: (raw) => ({ ...raw, version: 2, autoOpen: 'off', autoOpenSites: [], autoOpenDeclined: [] }),
};

/**
 * Turn any stored value into valid current settings. Steps in `MIGRATIONS`
 * run first. Then each field is validated: an unknown or invalid field gets
 * its default, and unknown keys are dropped.
 */
export function migrateSettings(stored: unknown): Settings {
  if (!stored || typeof stored !== 'object') return { ...DEFAULT_SETTINGS };
  let raw = { ...(stored as Record<string, unknown>) };
  let version = typeof raw.version === 'number' ? raw.version : 1;
  while (version < SETTINGS_VERSION && MIGRATIONS[version]) {
    raw = MIGRATIONS[version]?.(raw) ?? raw;
    version += 1;
  }

  const d = DEFAULT_SETTINGS;
  const localeCodes = LOCALES.map((locale) => locale.code);
  return {
    version: SETTINGS_VERSION,
    theme: oneOf(raw.theme, THEMES, d.theme),
    locale: raw.locale === 'auto' ? 'auto' : oneOf(raw.locale, localeCodes, 'auto' as LocaleCode),
    font: oneOf(raw.font, FONTS, d.font),
    fontSize: clampNumber(raw.fontSize, FONT_SIZE.min, FONT_SIZE.max, d.fontSize, FONT_SIZE.step),
    lineHeight: Number(
      clampNumber(raw.lineHeight, LINE_HEIGHT.min, LINE_HEIGHT.max, d.lineHeight, LINE_HEIGHT.step).toFixed(2),
    ),
    margin: oneOf(raw.margin, MARGIN_VALUES, d.margin),
    justify: bool(raw.justify, d.justify),
    hyphenate: bool(raw.hyphenate, d.hyphenate),
    flow: oneOf(raw.flow, FLOWS, d.flow),
    columns: oneOf(raw.columns, COLUMNS, d.columns),
    shelfSort: oneOf(raw.shelfSort, SORTS, d.shelfSort),
    palingoDialogDismissed: bool(raw.palingoDialogDismissed, d.palingoDialogDismissed),
    autoOpen: oneOf(raw.autoOpen, AUTO_OPEN_MODES, d.autoOpen),
    autoOpenSites: sitePatterns(raw.autoOpenSites),
    autoOpenDeclined: sitePatterns(raw.autoOpenDeclined),
  };
}

/** The theme to show for a choice and the system colour scheme. */
export function resolveTheme(choice: ThemeChoice, prefersDark: boolean): ResolvedTheme {
  if (choice === 'system') return prefersDark ? 'night' : 'paper';
  return choice;
}
