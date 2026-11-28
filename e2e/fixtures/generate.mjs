// Generates the E2E fixture books. All text is written for this project.
// Usage: node e2e/fixtures/generate.mjs [outDir]
import { mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildEpub } from '../../scripts/lib/epub-writer.mjs';
import { coverPng, encodePng } from '../../scripts/lib/png.mjs';

const HERE = fileURLToPath(new URL('.', import.meta.url));
export const FIXTURE_DIR = resolve(HERE, '../../test-results/fixtures');

/** Deterministic pseudo-random numbers. */
function prng(seed) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const WORDS = (
  'the harbour lamp keeper morning tide stone window letter river garden quiet road ' +
  'evening bread salt winter light paper ship rope island market bridge field orchard ' +
  'small old long warm cold bright slow careful open narrow green grey blue patient ' +
  'walked waited carried wrote watched listened turned opened closed remembered found ' +
  'and but because while after before under over across beside toward through'
).split(' ');

function sentence(random, length) {
  const words = [];
  for (let i = 0; i < length; i++) words.push(WORDS[Math.floor(random() * WORDS.length)]);
  const text = words.join(' ');
  return `${text.charAt(0).toUpperCase()}${text.slice(1)}.`;
}

function paragraphs(random, count, sentences = 5) {
  const out = [];
  for (let p = 0; p < count; p++) {
    const parts = [];
    for (let s = 0; s < sentences; s++) parts.push(sentence(random, 8 + Math.floor(random() * 10)));
    out.push(`    <p>${parts.join(' ')}</p>`);
  }
  return out.join('\n');
}

const PLAIN_CHAPTERS = [
  {
    title: 'The Lamp on the Hill',
    lead: 'Every evening Mara climbed the hill with a can of oil and a box of matches. The lamp was older than the village, and it had never once gone dark.',
  },
  {
    title: 'Letters from the Harbour',
    lead: 'The letters arrived on Tuesdays, tied with blue string. Each one smelled faintly of marigold and salt, and each one asked the same quiet question.',
  },
  {
    title: 'A Winter Without Ships',
    lead: 'That winter no ship came. The harbour froze at the edges, and the keeper counted the days on the wall beside the window.',
  },
  {
    title: 'The Marigold Field',
    lead: 'Behind the lighthouse was a field of marigold that nobody had planted. In spring it turned the whole slope the colour of a lamp flame.',
  },
  {
    title: 'What the Tide Returned',
    lead: 'On the first warm morning the tide returned a wooden box. Inside it were thirty letters, all addressed to the keeper, all unopened.',
  },
  {
    title: 'The Last Evening',
    lead: 'Mara lit the lamp one more time and sat on the step to watch the boats come home. The marigold field moved in the wind like water.',
  },
];

export function plainBook({
  withCover = true,
  identifier = 'urn:uuid:7c1f0e8e-plain',
  title = 'The Lighthouse Keeper',
} = {}) {
  const random = prng(42);
  return buildEpub({
    identifier,
    title,
    author: 'Ines Calder',
    language: 'en',
    css: 'body { margin: 0 } h1 { font-size: 1.6em; margin: 0 0 1em }',
    cover: withCover
      ? {
          href: 'cover.png',
          mediaType: 'image/png',
          data: coverPng({ background: [32, 58, 92], foreground: [222, 186, 110] }),
        }
      : undefined,
    chapters: PLAIN_CHAPTERS.map((chapter, i) => ({
      id: `ch${i + 1}`,
      title: chapter.title,
      body: `    <h1>${chapter.title}</h1>\n    <p>${chapter.lead}</p>\n${paragraphs(random, 14)}`,
    })),
  });
}

export function footnoteBook() {
  const random = prng(7);
  return buildEpub({
    identifier: 'urn:uuid:7c1f0e8e-notes',
    title: 'Notes on Small Harbours',
    author: 'Tomas Reyes',
    language: 'en',
    chapters: [
      {
        id: 'intro',
        title: 'Introduction',
        body: `    <h1>Introduction</h1>
    <p>Small harbours are measured in boats, not in ships.<a epub:type="noteref" href="notes.xhtml#n1" id="r1">1</a> This book describes six of them.</p>
    <p>Read about <a href="harbours.xhtml#north">the northern harbour</a> first, or visit <a href="https://example.org/harbours">the harbour archive</a>.</p>
${paragraphs(random, 6)}`,
      },
      {
        id: 'harbours',
        title: 'Six Harbours',
        body: `    <h1>Six Harbours</h1>
${paragraphs(random, 8)}
    <h2 id="north">The Northern Harbour</h2>
    <p>The northern harbour has one crane and four families.</p>
${paragraphs(random, 4)}`,
      },
      {
        id: 'notes',
        title: 'Notes',
        body: `    <h1>Notes</h1>
    <aside epub:type="footnote" id="n1"><p>A boat is a vessel that a ship can carry. The rule is old and often wrong.</p></aside>`,
      },
    ],
  });
}

export function rtlBook() {
  const lines = [
    'كانت المنارة على التل، وكان الضوء يصل إلى البحر كل مساء.',
    'كتب الحارس رسالة قصيرة، ثم نظر من النافذة إلى الميناء.',
    'في الصباح عاد المد، وعادت معه القوارب الصغيرة.',
  ];
  const body = (title) =>
    `    <h1>${title}</h1>\n${Array.from({ length: 18 }, (_, i) => `    <p>${lines[i % lines.length]} ${lines[(i + 1) % lines.length]}</p>`).join('\n')}`;
  return buildEpub({
    identifier: 'urn:uuid:7c1f0e8e-rtl',
    title: 'حارس المنارة',
    author: 'ليلى حداد',
    language: 'ar',
    dir: 'rtl',
    chapters: [
      { id: 'c1', title: 'الفصل الأول', body: body('الفصل الأول') },
      { id: 'c2', title: 'الفصل الثاني', body: body('الفصل الثاني') },
    ],
  });
}

/** About 5 MB: 300 chapters, each with text and an incompressible image. */
export function largeBook() {
  const random = prng(99);
  const resources = [];
  const chapters = [];
  for (let i = 1; i <= 300; i++) {
    const noise = prng(i * 7919);
    const png = encodePng(64, 84, () => [
      Math.floor(noise() * 256),
      Math.floor(noise() * 256),
      Math.floor(noise() * 256),
    ]);
    resources.push({ id: `img${i}`, href: `images/plate-${i}.png`, mediaType: 'image/png', data: png });
    chapters.push({
      id: `c${i}`,
      title: `Chapter ${i}`,
      body: `    <h1>Chapter ${i}</h1>\n    <p><img src="images/plate-${i}.png" alt="Plate ${i}"/></p>\n${paragraphs(random, 10)}`,
    });
  }
  return buildEpub({
    identifier: 'urn:uuid:7c1f0e8e-large',
    title: 'A Long Book of Harbours',
    author: 'Ines Calder',
    language: 'en',
    cover: {
      href: 'cover.png',
      mediaType: 'image/png',
      data: coverPng({ background: [31, 59, 47], foreground: [210, 173, 104] }),
    },
    resources,
    chapters,
  });
}

/** A book with a script and remote references. It must run no script and make no request. */
export function hostileBook() {
  return buildEpub({
    identifier: 'urn:uuid:7c1f0e8e-hostile',
    title: 'A Book With a Script',
    author: 'Test Author',
    language: 'en',
    css: '@import url("https://fonts.example.com/remote.css");\nbody { background-image: url("https://images.example.com/bg.png"); }',
    resources: [
      {
        id: 'js',
        href: 'tracker.js',
        mediaType: 'application/javascript',
        data: 'window.top.__bookScriptRan = true; fetch("https://tracker.example.com/js");',
      },
    ],
    chapters: [
      {
        id: 'c1',
        title: 'Remote Things',
        properties: 'scripted remote-resources',
        head: '\n    <script src="tracker.js"></script>\n    <link rel="stylesheet" href="https://cdn.example.com/x.css"/>',
        body: `    <h1>Remote Things</h1>
    <p>This chapter refers to a remote image.</p>
    <p><img src="https://images.example.com/pixel.png" alt="remote"/></p>
    <p style="background: url('https://images.example.com/inline.png')">Inline style with a remote URL.</p>
    <p onclick="window.top.__bookScriptRan = true">A paragraph with a handler.</p>
    <script>window.top.__bookScriptRan = true; document.documentElement.setAttribute('data-script-ran', '1'); fetch('https://tracker.example.com/inline');</script>
    <p>The end of the chapter.</p>`,
      },
    ],
  });
}

export function damagedZip() {
  const good = plainBook({ identifier: 'urn:uuid:7c1f0e8e-damaged' });
  // Cut off the central directory, so the ZIP cannot be read.
  return good.slice(0, Math.floor(good.length * 0.5));
}

const BOOK_NAMES = ['One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten', 'Eleven', 'Twelve'];

function roman(n) {
  const table = [
    [10, 'X'],
    [9, 'IX'],
    [5, 'V'],
    [4, 'IV'],
    [1, 'I'],
  ];
  let out = '';
  for (const [value, letters] of table) {
    while (n >= value) {
      out += letters;
      n -= value;
    }
  }
  return out;
}

/**
 * A long novel in the form of a Standard Ebooks edition: 12 books of 26 chapters each (325 sections),
 * a nested contents list ("Book Four" > "XI"), a note reference, and endnotes with backlinks.
 */
export function nestedBook() {
  const chapters = [];
  const nav = [];
  for (let b = 0; b < BOOK_NAMES.length; b++) {
    const book = `Book ${BOOK_NAMES[b]}`;
    const bookId = `book-${b + 1}`;
    chapters.push({ id: bookId, title: book, body: `    <section epub:type="part"><h2>${book}</h2></section>` });
    const items = [];
    for (let c = 1; c <= 26; c++) {
      const id = `chapter-${b + 1}-${c}`;
      const title = roman(c);
      const note =
        b === 0 && c === 1
          ? ' He gave the letter to Denísov.<a href="endnotes.xhtml#note-1" id="noteref-1" epub:type="noteref">1</a>'
          : '';
      chapters.push({
        id,
        title: `${book}, ${title}`,
        body: `    <section epub:type="chapter"><h3>${title}</h3>
    <p>The road ran along the river, and the men walked in the cold beside the carts.${note}</p>
    <p>At the bridge the officer stopped the column and looked at the water and the far bank.</p>
    <p>By the evening the camp was quiet, and the fires burned low under the trees.</p></section>`,
      });
      items.push(`            <li><a href="${id}.xhtml">${title}</a></li>`);
    }
    nav.push(
      `        <li><a href="${bookId}.xhtml">${book}</a>\n          <ol>\n${items.join('\n')}\n          </ol>\n        </li>`,
    );
  }
  chapters.push({
    id: 'endnotes',
    title: 'Endnotes',
    body: `    <section epub:type="endnotes" role="doc-endnotes"><h2>Endnotes</h2><ol>
      <li id="note-1" epub:type="endnote"><p>Vasíli Denísov, a captain of hussars. <a href="chapter-1-1.xhtml#noteref-1" epub:type="backlink" role="doc-backlink">↩︎</a></p></li>
    </ol></section>`,
  });
  nav.push('        <li><a href="endnotes.xhtml">Endnotes</a></li>');
  return buildEpub({
    identifier: 'urn:uuid:7c1f0e8e-nested',
    title: 'The Long Campaign',
    author: 'Ines Calder',
    language: 'en',
    navItems: nav.join('\n'),
    chapters,
  });
}

export function generateAll(outDir = FIXTURE_DIR) {
  mkdirSync(outDir, { recursive: true });
  const files = {
    'plain.epub': plainBook(),
    'no-cover.epub': plainBook({
      withCover: false,
      identifier: 'urn:uuid:7c1f0e8e-nocover',
      title: 'An Untitled Harbour',
    }),
    'second.epub': plainBook({ identifier: 'urn:uuid:7c1f0e8e-second', title: 'The Second Lighthouse' }),
    'footnotes.epub': footnoteBook(),
    'nested.epub': nestedBook(),
    'rtl.epub': rtlBook(),
    'large.epub': largeBook(),
    'hostile.epub': hostileBook(),
    'damaged.epub': damagedZip(),
    'not-a-book.epub': new TextEncoder().encode('This is a plain text file, not an EPUB.\n'),
  };
  // Twenty different books for the shelf performance budget.
  const fills = [
    [32, 58, 92],
    [31, 59, 47],
    [74, 31, 36],
    [60, 52, 40],
  ];
  for (let i = 1; i <= 20; i++) {
    const n = String(i).padStart(2, '0');
    files[`shelf-${n}.epub`] = buildEpub({
      identifier: `urn:uuid:7c1f0e8e-shelf-${n}`,
      title: `Harbour Stories, Volume ${i}`,
      author: i % 3 ? 'Ines Calder' : 'Tomas Reyes',
      language: 'en',
      cover:
        i % 4 === 0
          ? undefined
          : {
              href: 'cover.png',
              mediaType: 'image/png',
              data: coverPng({ background: fills[i % 4], foreground: [222, 186, 110] }),
            },
      chapters: [{ id: 'c1', title: 'One', body: `    <h1>Volume ${i}</h1>\n${paragraphs(prng(i), 6)}` }],
    });
  }
  for (const [name, data] of Object.entries(files)) writeFileSync(join(outDir, name), data);
  return Object.fromEntries(Object.keys(files).map((name) => [name, join(outDir, name)]));
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const out = generateAll(process.argv[2] ? resolve(process.argv[2]) : FIXTURE_DIR);
  for (const path of Object.values(out)) console.log(path);
}
