// Writes small EPUB 3 files. Used by the welcome-book builder and the E2E
// fixture generators. Output is deterministic for the same input.
import { strToU8, zipSync } from 'fflate';

const FIXED_DATE = new Date('2026-11-27T00:00:00Z');

/** Escape text for XML content and attribute values. */
export function xmlEscape(value) {
  return String(value)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}

function containerXml() {
  return `<?xml version="1.0" encoding="UTF-8"?>
<container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container">
  <rootfiles>
    <rootfile full-path="OEBPS/package.opf" media-type="application/oebps-package+xml"/>
  </rootfiles>
</container>
`;
}

function chapterXhtml(book, chapter) {
  const dir = book.dir === 'rtl' ? ' dir="rtl"' : '';
  const styles = book.css ? '\n    <link rel="stylesheet" type="text/css" href="style.css"/>' : '';
  const head = chapter.head ?? '';
  return `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE html>
<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops" xml:lang="${xmlEscape(book.language)}" lang="${xmlEscape(book.language)}"${dir}>
  <head>
    <meta charset="utf-8"/>
    <title>${xmlEscape(chapter.title)}</title>${styles}${head}
  </head>
  <body>
${chapter.body}
  </body>
</html>
`;
}

function navXhtml(book) {
  const dir = book.dir === 'rtl' ? ' dir="rtl"' : '';
  // `navItems` (optional) is ready-made `<li>` markup, for a nested contents list.
  const items =
    book.navItems ??
    book.chapters
      .filter((chapter) => chapter.inToc !== false)
      .map((chapter) => `        <li><a href="${chapter.id}.xhtml">${xmlEscape(chapter.title)}</a></li>`)
      .join('\n');
  return `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE html>
<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops" xml:lang="${xmlEscape(book.language)}" lang="${xmlEscape(book.language)}"${dir}>
  <head>
    <meta charset="utf-8"/>
    <title>${xmlEscape(book.navTitle ?? book.title)}</title>
  </head>
  <body>
    <nav epub:type="toc" id="toc">
      <h1>${xmlEscape(book.navTitle ?? book.title)}</h1>
      <ol>
${items}
      </ol>
    </nav>
  </body>
</html>
`;
}

function coverXhtml(book) {
  return chapterXhtml(book, {
    title: book.title,
    body: `    <section epub:type="cover" style="text-align:center;margin:0;padding:0">
      <img src="${book.cover.href}" alt="${xmlEscape(book.title)}" style="max-width:100%;max-height:100%"/>
    </section>`,
  });
}

function packageOpf(book) {
  const manifest = ['    <item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/>'];
  const spine = [];
  if (book.css) manifest.push('    <item id="css" href="style.css" media-type="text/css"/>');
  if (book.cover) {
    manifest.push(
      `    <item id="cover-image" href="${book.cover.href}" media-type="${book.cover.mediaType}" properties="cover-image"/>`,
      '    <item id="cover" href="cover.xhtml" media-type="application/xhtml+xml"/>',
    );
    spine.push('    <itemref idref="cover" linear="no"/>');
  }
  for (const resource of book.resources ?? []) {
    manifest.push(
      `    <item id="${resource.id}" href="${resource.href}" media-type="${resource.mediaType}"${
        resource.properties ? ` properties="${resource.properties}"` : ''
      }/>`,
    );
  }
  for (const chapter of book.chapters) {
    const props = chapter.properties ? ` properties="${chapter.properties}"` : '';
    manifest.push(
      `    <item id="${chapter.id}" href="${chapter.id}.xhtml" media-type="application/xhtml+xml"${props}/>`,
    );
    spine.push(`    <itemref idref="${chapter.id}"${chapter.linear === false ? ' linear="no"' : ''}/>`);
  }
  const ppd = book.dir === 'rtl' ? ' page-progression-direction="rtl"' : '';
  const author = book.author ? `    <dc:creator id="creator">${xmlEscape(book.author)}</dc:creator>\n` : '';
  const coverMeta = book.cover ? '    <meta name="cover" content="cover-image"/>\n' : '';
  const extraMeta = book.extraMeta ?? '';
  return `<?xml version="1.0" encoding="UTF-8"?>
<package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="uid" xml:lang="${xmlEscape(book.language)}">
  <metadata xmlns:dc="http://purl.org/dc/elements/1.1/">
    <dc:identifier id="uid">${xmlEscape(book.identifier)}</dc:identifier>
    <dc:title>${xmlEscape(book.title)}</dc:title>
${author}    <dc:language>${xmlEscape(book.language)}</dc:language>
    <meta property="dcterms:modified">2026-11-27T00:00:00Z</meta>
${coverMeta}${extraMeta}  </metadata>
  <manifest>
${manifest.join('\n')}
  </manifest>
  <spine${ppd}>
${spine.join('\n')}
  </spine>
</package>
`;
}

/**
 * Build an EPUB file.
 *
 * @param {object} book
 * @param {string} book.identifier
 * @param {string} book.title
 * @param {string} [book.author]
 * @param {string} book.language
 * @param {'ltr'|'rtl'} [book.dir]
 * @param {string} [book.css]
 * @param {string} [book.navItems] ready-made `<li>` markup for the contents list (nested lists allowed)
 * @param {{href: string, mediaType: string, data: Uint8Array}} [book.cover]
 * @param {{id: string, title: string, body: string, head?: string, inToc?: boolean, linear?: boolean, properties?: string}[]} book.chapters
 * @param {{id: string, href: string, mediaType: string, data: Uint8Array|string, properties?: string}[]} [book.resources]
 * @returns {Uint8Array}
 */
export function buildEpub(book) {
  const files = {
    mimetype: [strToU8('application/epub+zip'), { level: 0, mtime: FIXED_DATE }],
    'META-INF/container.xml': [strToU8(containerXml()), { mtime: FIXED_DATE }],
    'OEBPS/package.opf': [strToU8(packageOpf(book)), { mtime: FIXED_DATE }],
    'OEBPS/nav.xhtml': [strToU8(navXhtml(book)), { mtime: FIXED_DATE }],
  };
  if (book.css) files['OEBPS/style.css'] = [strToU8(book.css), { mtime: FIXED_DATE }];
  if (book.cover) {
    files[`OEBPS/${book.cover.href}`] = [book.cover.data, { level: 0, mtime: FIXED_DATE }];
    files['OEBPS/cover.xhtml'] = [strToU8(coverXhtml(book)), { mtime: FIXED_DATE }];
  }
  for (const resource of book.resources ?? []) {
    const data = typeof resource.data === 'string' ? strToU8(resource.data) : resource.data;
    files[`OEBPS/${resource.href}`] = [data, { mtime: FIXED_DATE }];
  }
  for (const chapter of book.chapters) {
    files[`OEBPS/${chapter.id}.xhtml`] = [strToU8(chapterXhtml(book, chapter)), { mtime: FIXED_DATE }];
  }
  // fflate keeps insertion order, so `mimetype` is the first entry.
  return zipSync(files, { level: 6 });
}
