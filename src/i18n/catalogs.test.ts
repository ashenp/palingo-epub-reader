import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createIntl } from 'react-intl';
import { describe, expect, it } from 'vitest';
import { LOCALES, localeTag } from './locales';
import en, { type Catalog } from './messages/en';

/** Messages that may equal the English value: names, symbols, and key names. */
const SAME_AS_ENGLISH = new Set([
  'font.newsreader',
  'font.literata',
  'font.inter',
  'color.gold',
  'reader.scrubber.preview',
  'columns.auto',
  'key.shift',
  'key.esc',
  'key.enter',
  'key.home',
  'key.end',
  'key.pageUp',
  'key.pageDown',
  'theme.sepia',
  'color.rose',
  'details.file',
  'appearance.layout',
  'appearance.font',
  'appearance.margins',
  'selection.note',
  'note.label',
  'reader.footnote',
  'links.sites.label',
  'open.confirm.link',
]);

const SRC = join(process.cwd(), 'src');

const catalogs = await Promise.all(
  LOCALES.map(async ({ code }) => [code, (await import(`./messages/${code}.ts`)).default as Catalog] as const),
);

function argumentNames(message: string): string[] {
  return [...message.matchAll(/\{\s*(\w+)\s*[},]/g)].map((match) => match[1] ?? '').sort();
}

describe('message catalogs', () => {
  const englishKeys = Object.keys(en).sort();

  it('has one catalog file for each of the 11 locales', () => {
    const files = readdirSync(join(SRC, 'i18n/messages'))
      .filter((name) => name.endsWith('.ts'))
      .map((name) => name.replace(/\.ts$/, ''))
      .sort();
    expect(files).toEqual(LOCALES.map((locale) => locale.code).sort());
  });

  for (const [code, catalog] of catalogs) {
    describe(code, () => {
      it('has exactly the English keys', () => {
        expect(Object.keys(catalog).sort()).toEqual(englishKeys);
      });

      it('has no empty value', () => {
        const empty = Object.entries(catalog).filter(([, value]) => !value.trim());
        expect(empty).toEqual([]);
      });

      it('has no English placeholder text outside the allow-list', () => {
        if (code === 'en') return;
        const same = Object.entries(catalog)
          .filter(([key, value]) => value === en[key as keyof typeof en] && !SAME_AS_ENGLISH.has(key))
          .map(([key]) => key);
        expect(same).toEqual([]);
      });

      it('uses the same arguments as English, in valid ICU syntax', () => {
        const errors: string[] = [];
        const intl = createIntl({
          locale: localeTag(code),
          messages: catalog,
          onError: (error) => errors.push(String(error)),
        });
        for (const [key, value] of Object.entries(catalog)) {
          expect(argumentNames(value), key).toEqual(argumentNames(en[key as keyof typeof en]));
          intl.formatMessage(
            { id: key },
            {
              count: 2,
              highlights: 1,
              bookmarks: 3,
              percent: '42%',
              query: 'q',
              title: 't',
              page: 1,
              pages: 9,
              chapter: 'c',
              current: 1,
              total: 4,
              color: 'x',
              shortcut: 'k',
              host: 'example.org',
              loaded: '1 MB',
              size: '300 MB',
              status: 404,
            },
          );
        }
        expect(errors).toEqual([]);
      });
    });
  }

  it('has no hardcoded English sentence in a component', () => {
    // A rough guard: JSX text nodes in components must come from messages.
    const files = [
      ...readdirSync(join(SRC, 'features/shelf')).map((f) => `features/shelf/${f}`),
      ...readdirSync(join(SRC, 'features/reader')).map((f) => `features/reader/${f}`),
      ...readdirSync(join(SRC, 'features/export')).map((f) => `features/export/${f}`),
      'palingo/dialog.tsx',
      'ui/overlays.tsx',
      'ui/primitives.tsx',
      'ui/cover.tsx',
      'ui/brand.tsx',
    ].filter((file) => file.endsWith('.tsx'));
    const offenders: string[] = [];
    for (const file of files) {
      const source = readFileSync(join(SRC, file), 'utf8');
      for (const match of source.matchAll(/>\s*([A-Za-z][A-Za-z ,.'’!?-]{3,})\s*</g)) {
        offenders.push(`${file}: ${match[1]}`);
      }
    }
    expect(offenders).toEqual([]);
  });
});
