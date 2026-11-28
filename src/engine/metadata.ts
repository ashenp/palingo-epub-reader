import type { BookMetadata, TocItem } from './types';

/** A language map such as `{ ja: "草枕", en: "Kusamakura" }`, or a plain string. */
type LanguageMap = string | Record<string, string>;

type Contributor = LanguageMap | { name?: LanguageMap } | null | undefined;

/** Pick one string from a language map. Prefers the book language, then the first value. */
export function pickLanguageMap(value: unknown, preferred?: string): string {
  if (typeof value === 'string') return value.trim();
  if (!value || typeof value !== 'object') return '';
  const map = value as Record<string, unknown>;
  if (preferred && typeof map[preferred] === 'string') return (map[preferred] as string).trim();
  for (const entry of Object.values(map)) {
    if (typeof entry === 'string' && entry.trim()) return entry.trim();
  }
  return '';
}

function contributorName(value: Contributor, preferred?: string): string {
  if (!value) return '';
  if (typeof value === 'string') return value.trim();
  if (typeof value === 'object' && 'name' in value) return pickLanguageMap(value.name, preferred);
  return pickLanguageMap(value, preferred);
}

/** Join one or more contributors with ", ". */
export function formatContributors(value: unknown, preferred?: string): string {
  const list = Array.isArray(value) ? value : [value];
  const names = list.map((item) => contributorName(item as Contributor, preferred)).filter((name) => name.length > 0);
  return [...new Set(names)].join(', ');
}

function firstLanguage(value: unknown): string {
  if (Array.isArray(value)) return typeof value[0] === 'string' ? value[0] : '';
  return typeof value === 'string' ? value : '';
}

/** Strip markup from a description. */
export function plainText(value: string): string {
  return value
    .replace(/<[^>]*>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/\s+/g, ' ')
    .trim();
}

/** Convert foliate-js metadata into `BookMetadata`. */
export function normalizeMetadata(
  raw: Record<string, unknown> | undefined,
  options: { dir?: string; layout?: string },
): BookMetadata {
  const metadata = raw ?? {};
  const language = firstLanguage(metadata.language);
  const publisher = metadata.publisher;
  return {
    title: pickLanguageMap(metadata.title, language),
    author: formatContributors(metadata.author, language),
    language,
    publisher:
      typeof publisher === 'object' && publisher && 'name' in publisher
        ? pickLanguageMap((publisher as { name: unknown }).name, language)
        : formatContributors(publisher, language),
    description: plainText(pickLanguageMap(metadata.description, language)),
    published: typeof metadata.published === 'string' ? metadata.published : '',
    dir: options.dir === 'rtl' ? 'rtl' : 'ltr',
    fixedLayout: options.layout === 'pre-paginated',
  };
}

interface RawTocItem {
  id?: number;
  label?: unknown;
  href?: unknown;
  subitems?: RawTocItem[] | null;
}

/** Convert the foliate-js table of contents. IDs follow foliate-js (depth-first order). */
export function normalizeToc(items: RawTocItem[] | undefined): TocItem[] {
  let next = 0;
  const walk = (list: RawTocItem[]): TocItem[] =>
    list.map((item) => {
      const id = typeof item.id === 'number' ? item.id : next;
      next = Math.max(next, id) + 1;
      return {
        id,
        label: typeof item.label === 'string' ? item.label.replace(/\s+/g, ' ').trim() : '',
        href: typeof item.href === 'string' ? item.href : '',
        children: walk(item.subitems ?? []),
      };
    });
  return walk(items ?? []);
}

/** Flatten a table of contents in reading order. */
export function flattenToc(items: TocItem[]): TocItem[] {
  return items.flatMap((item) => [item, ...flattenToc(item.children)]);
}

/** The separator between a parent contents entry and its child in a label ("Book Four · XI"). */
export const LABEL_SEPARATOR = ' · ';

/** A contents label with one level of parent. `parent` is empty for a top-level entry. */
export interface SectionPath {
  parent: string;
  label: string;
}

/** A label in a form for comparison: trimmed, white space collapsed, case folded. */
function foldLabel(label: string): string {
  return label.normalize('NFKC').replace(/\s+/g, ' ').trim().toLowerCase();
}

/**
 * Map each nested entry ID to the label of its direct parent. Top-level entries have no row. A parent
 * whose label equals the book title adds nothing (Standard Ebooks nests every chapter under the title),
 * so it is left out.
 */
export function tocParents(items: TocItem[], bookTitle = ''): Map<number, string> {
  const out = new Map<number, string>();
  const title = foldLabel(bookTitle);
  const walk = (list: TocItem[], parent: TocItem | null) => {
    for (const item of list) {
      if (parent?.label && (!title || foldLabel(parent.label) !== title)) out.set(item.id, parent.label);
      walk(item.children, item);
    }
  };
  walk(items, null);
  return out;
}

/** One string for a path: "parent · label", or the label alone. */
export function joinSectionPath(path: SectionPath): string {
  return path.parent && path.label ? `${path.parent}${LABEL_SEPARATOR}${path.label}` : path.label;
}

/** The most scrubber tick marks; more look like a ruler. */
export const MAX_TICKS = 40;

/**
 * Tick marks for the scrubber. Use the section starts when they fit; else the starts of the
 * top-level contents entries; else no ticks. Ticks closer than 0.4% are merged.
 */
export function chooseTicks(sectionFractions: number[], topLevelSections: number[], max = MAX_TICKS): number[] {
  const clean = (list: number[]) => {
    const out: number[] = [];
    for (const f of [...list].sort((a, b) => a - b)) {
      if (!(f > 0.002 && f < 0.998)) continue;
      if (out.length && f - (out[out.length - 1] ?? 0) < 0.004) continue;
      out.push(f);
    }
    return out;
  };
  const sections = clean(sectionFractions);
  if (sections.length <= max) return sections;
  const top = clean(
    [...new Set(topLevelSections)].map((index) => sectionFractions[index]).filter((f) => f !== undefined),
  );
  return top.length <= max ? top : [];
}
