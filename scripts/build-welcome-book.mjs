// Builds the welcome book: one EPUB 3 file per UI locale, from
// content/welcome-book/<locale>.txt, into public/welcome/welcome-<locale>.epub.
// Usage: node scripts/build-welcome-book.mjs
//
// Source format:
// - Header lines `key: value` before the first chapter: title, cover (lines split by `|`), author,
//   contents (the navigation title).
// - `# <id> | <title>` starts a chapter. The IDs are reading, search, highlights, translate.
// - A blank line separates paragraphs.
// - `[text](#<id>)` links to a chapter; `[text](palingo)` links to Palingo.
// - `[^1]` marks the footnote; a line `[^1]: text` gives its text (one footnote per book).
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { strToU8 } from 'fflate';
import { buildEpub, xmlEscape } from './lib/epub-writer.mjs';

/** This file's path, or null when a test runner gives it a non-file URL. */
function selfPath() {
  try {
    return fileURLToPath(import.meta.url);
  } catch {
    return null;
  }
}
const SELF = selfPath();
const ROOT = SELF ? resolve(SELF, '../..') : process.cwd();
const SOURCE_DIR = join(ROOT, 'content/welcome-book');
const OUT_DIR = join(ROOT, 'public/welcome');

export const LOCALE_TAGS = {
  en: 'en',
  zh_CN: 'zh-CN',
  zh_TW: 'zh-TW',
  ja: 'ja',
  ko: 'ko',
  es: 'es',
  fr: 'fr',
  de: 'de',
  pt_BR: 'pt-BR',
  vi: 'vi',
  id: 'id',
};

/** The same URL as `palingoUrl('welcome-book')` in src/palingo/link.ts (a unit test checks this). */
export const WELCOME_PALINGO_URL =
  'https://app.palingo.pro/ebook/?utm_source=palingo-epub-reader&utm_medium=extension&utm_campaign=translate-book&utm_content=welcome-book';

const CHAPTER_IDS = ['reading', 'search', 'highlights', 'translate'];

const CSS = `body { margin: 0; }
h1 { font-size: 1.7em; font-weight: 500; line-height: 1.2; margin: 0 0 1.1em; }
p { margin: 0 0 0.9em; }
sup { line-height: 0; }
sup a { text-decoration: none; padding: 0 0.1em; }
aside { margin-top: 2.4em; padding-top: 0.8em; border-top: 1px solid; font-size: 0.85em; }
aside p { margin: 0; }
`;

/** Parse a welcome-book source file. */
export function parseSource(text) {
  const lines = text.replace(/\r\n/g, '\n').split('\n');
  const meta = {};
  let index = 0;
  for (; index < lines.length; index++) {
    const line = lines[index] ?? '';
    if (line.startsWith('# ')) break;
    const match = /^(\w+):\s*(.*)$/.exec(line);
    if (match) meta[match[1]] = match[2].trim();
  }
  const chapters = [];
  let footnote = null;
  let current = null;
  let paragraph = [];
  const flush = () => {
    if (current && paragraph.length) current.paragraphs.push(paragraph.join(' ').trim());
    paragraph = [];
  };
  for (; index < lines.length; index++) {
    const line = lines[index] ?? '';
    const heading = /^# (\w+) \| (.+)$/.exec(line);
    const note = /^\[\^1\]:\s*(.+)$/.exec(line);
    if (heading) {
      flush();
      current = { id: heading[1], title: heading[2].trim(), paragraphs: [], hasNote: false };
      chapters.push(current);
    } else if (note) {
      flush();
      footnote = { chapter: current?.id, text: note[1].trim() };
      if (current) current.hasNote = true;
    } else if (!line.trim()) {
      flush();
    } else {
      paragraph.push(line.trim());
    }
  }
  flush();
  for (const key of ['title', 'cover', 'author', 'contents']) {
    if (!meta[key]) throw new Error(`Missing "${key}" in the welcome-book source`);
  }
  const ids = chapters.map((chapter) => chapter.id).join(',');
  if (ids !== CHAPTER_IDS.join(',')) throw new Error(`Chapters must be ${CHAPTER_IDS.join(', ')}; found ${ids}`);
  if (!footnote) throw new Error('The welcome book needs one footnote');
  return { meta, chapters, footnote };
}

/** Inline markup: escape, then links and the footnote reference. */
export function inline(text) {
  return xmlEscape(text)
    .replace(/\[\^1\]/g, '<sup><a epub:type="noteref" role="doc-noteref" href="#fn1" id="fnref1">1</a></sup>')
    .replace(/\[([^\]]+)\]\(palingo\)/g, (_, label) => `<a href="${xmlEscape(WELCOME_PALINGO_URL)}">${label}</a>`)
    .replace(/\[([^\]]+)\]\(#(\w+)\)/g, (_, label, id) => {
      if (!CHAPTER_IDS.includes(id)) throw new Error(`Unknown chapter link #${id}`);
      return `<a href="${id}.xhtml">${label}</a>`;
    });
}

const BOOK =
  'M374.69 422.8L374.57 475.67L347.11 453.67L317.86 475.99L318.26 427.88L181.45 439.65C175.6 440.16 168.07 437.83 162.58 435.81C165.2 438.5 166.96 439.39 170.09 441.22C162.26 440.74 155.1 435.01 149.31 430.13C125.78 410.28 129.83 377.03 150.09 356.73C156.1 350.71 163.33 345.62 171.88 344.55C168.84 345.98 168.5 345.85 167.28 348.43L228.19 344.53L231.34 344.45L307.78 340.4L310.92 340.27L358.74 338.15L374.85 335.8L361.4 327.95L361.16 325.9L365.69 326.57L417.24 347.86C420.97 349.4 423.04 354.11 421 357.85C418.07 363.23 413.93 360.63 411.44 362.83C407.91 365.96 407.81 379.68 407.78 384.31C407.75 387.96 408.11 397.57 410.66 400.25C413.8 403.55 418.76 401.24 421.32 407.08C423.14 411.23 420.65 418.72 415.54 419.18L374.69 422.8Z';
const PAGES =
  'M405.72 362.3C401.2 375.51 401.22 389.55 404.84 402.98L184.89 422.13C160.66 424.23 163.62 374.35 186.92 373.17L380.48 363.39L405.72 362.3Z';
const CAT =
  'M299.82 264.12C296.84 265.37 295.03 271.11 293.66 274C289.64 282.49 283.97 304.99 288.96 313.51C290.61 316.33 296.29 316.69 298.92 318.63C302.52 321.29 306.89 328.88 302.64 332.92C301.47 334.04 294.05 334.17 292.1 334.35L262.22 336.17L225.72 338.35C201.08 339.51 175.45 339.4 155.54 356.25C134.24 374.29 128.72 405.86 150.13 426.39L160.14 433.99C165.23 437.08 176.52 440.89 176.96 447.79C177.66 458.95 163.03 461.34 154.78 460.38C134.48 458.04 116.14 447.73 103.04 432.09C70.07 392.72 91.9 339.99 130.81 314.8C138.68 309.7 147.17 305.13 156.1 302.21C158.34 301.48 170.48 298.38 171.41 297.46C172.62 296.28 171.56 292.49 171.37 290.98C170.69 285.41 170.69 279.58 171.22 273.99C172.84 257.08 178.11 239.75 187.39 225.44C197.98 209.11 212.02 194.75 228.95 184.95C242.52 177.1 257.96 172.19 269.72 161.48C279.81 152.28 286.98 139.8 285.36 125.74C284.94 122.09 279.69 112.29 278.18 107.65C274.97 97.82 274.39 88.03 275.06 77.79C275.6 69.44 278.17 59.78 282.38 52.54C284.08 49.6 285.54 45.97 289.51 46.09C295.71 46.26 305.62 58.43 309.1 63.19C310.7 65.38 313.47 70.78 316.38 71.25C319.78 71.8 323.87 70.02 327.27 69.66L340.49 70.04C347.87 71.1 352.18 76.05 358.67 77.65C363.15 78.76 370.98 75.38 373.43 81.03C377.37 90.1 376.94 100.4 370.86 108.48C364.03 117.55 354.27 120.24 352.63 133.14C351.39 142.9 357.19 151.98 360.77 160.57C364.75 170.1 366.45 180.76 366.15 191.07C365.65 207.56 358.51 221.63 352.42 236.56C348.39 246.43 345.11 256.8 343.48 267.35C341.47 280.44 340.07 300.5 345.07 312.95L346.74 315.17L350.98 316.32C355.82 318.18 361.96 323.15 360.6 329.15C359.86 332.42 354.21 331.57 351.64 331.67L327.38 332.57C325.17 332.63 320.42 333.37 318.86 331.47C316.37 328.44 315.21 320.4 314.05 316.51L303.39 279.6C302.46 276.05 301.34 266.53 299.82 264.12Z';

/** The cover: navy tile, gold rule, the Palingo mark, and the title (SPEC 6.5 and 6.7). */
export function coverSvg(lines, lang) {
  const text = lines
    .map(
      (line, i) =>
        `<text x="300" y="${560 + i * 64}" text-anchor="middle" font-size="52" font-weight="500" fill="#F7F6F2">${xmlEscape(line)}</text>`,
    )
    .join('\n    ');
  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 600 900" width="600" height="900" xml:lang="${lang}">
  <rect width="600" height="900" fill="#12305A"/>
  <rect x="24.5" y="24.5" width="551" height="851" fill="none" stroke="#D2AD68" stroke-width="1.5"/>
  <g transform="translate(190 130) scale(0.48)">
    <path fill="#DBAF63" d="${BOOK}"/>
    <path fill="#F7F6F2" d="${PAGES}"/>
    <path fill="#F7F6F2" d="${CAT}"/>
  </g>
  <g font-family="Georgia, 'Times New Roman', 'Songti SC', 'Hiragino Mincho ProN', 'AppleMyungjo', 'Noto Serif CJK SC', serif">
    ${text}
  </g>
  <text x="300" y="820" text-anchor="middle" font-family="Helvetica, Arial, sans-serif" font-size="20" letter-spacing="6" fill="#D2AD68">PALINGO</text>
</svg>
`;
}

/** Build the welcome EPUB for one locale. Returns the file bytes. */
export function buildWelcomeBook(locale, source) {
  const language = LOCALE_TAGS[locale];
  if (!language) throw new Error(`Unknown locale ${locale}`);
  const { meta, chapters, footnote } = parseSource(source);
  return buildEpub({
    identifier: `urn:palingo:epub-reader:welcome:${locale}:1`,
    title: meta.title,
    author: meta.author,
    language,
    navTitle: meta.contents,
    css: CSS,
    cover: { href: 'cover.svg', mediaType: 'image/svg+xml', data: strToU8(coverSvg(meta.cover.split('|'), language)) },
    chapters: chapters.map((chapter) => {
      const paragraphs = chapter.paragraphs.map((p) => `    <p>${inline(p)}</p>`).join('\n');
      const aside =
        chapter.id === footnote.chapter
          ? `\n    <aside epub:type="footnote" role="doc-footnote" id="fn1"><p>${inline(footnote.text)}</p></aside>`
          : '';
      return {
        id: chapter.id,
        title: chapter.title,
        body: `    <h1>${xmlEscape(chapter.title)}</h1>\n${paragraphs}${aside}`,
      };
    }),
  });
}

export function buildAllWelcomeBooks(outDir = OUT_DIR) {
  mkdirSync(outDir, { recursive: true });
  const files = readdirSync(SOURCE_DIR).filter((name) => name.endsWith('.txt'));
  const locales = files.map((name) => name.replace(/\.txt$/, '')).sort();
  const expected = Object.keys(LOCALE_TAGS).sort();
  if (locales.join(',') !== expected.join(',')) {
    throw new Error(`Welcome-book sources must exist for ${expected.join(', ')}; found ${locales.join(', ')}`);
  }
  for (const locale of locales) {
    const data = buildWelcomeBook(locale, readFileSync(join(SOURCE_DIR, `${locale}.txt`), 'utf8'));
    writeFileSync(join(outDir, `welcome-${locale}.epub`), data);
  }
  return locales;
}

if (SELF && process.argv[1] && resolve(process.argv[1]) === SELF) {
  const locales = buildAllWelcomeBooks();
  console.log(`welcome book: ${locales.length} EPUB files in public/welcome/`);
}
