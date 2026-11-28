// Checks the build outputs of SPEC section 11. Exits with code 1 on a failure.
// Usage: node scripts/verify-extension-artifacts.mjs [--chrome-only]
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { strFromU8, unzipSync, zipSync } from 'fflate';

const ROOT = resolve(fileURLToPath(new URL('.', import.meta.url)), '..');
const BUILD = join(ROOT, 'build');
const { version } = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8'));
const chromeOnly = process.argv.includes('--chrome-only');

const LOCALES = ['en', 'zh_CN', 'zh_TW', 'ja', 'ko', 'es', 'fr', 'de', 'pt_BR', 'vi', 'id'];
/** The extension page CSP of each build (SPEC 4). Firefox differs only in `frame-ancestors`. */
const CSP_BASE =
  "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline' blob:; img-src 'self' blob: data:; font-src 'self' blob: data:; media-src 'self' blob: data:; frame-src 'self' blob:; connect-src 'self' blob: data: http: https: file:; object-src 'none'; base-uri 'none'; form-action 'none'";
const CSP = {
  chrome: `${CSP_BASE}; frame-ancestors 'none'`,
  edge: `${CSP_BASE}; frame-ancestors 'none'`,
  firefox: `${CSP_BASE}; frame-ancestors moz-extension:`,
};
/** The exact permission set of version 0.2 (SPEC 15.6). */
const PERMISSIONS = ['contextMenus', 'declarativeNetRequestWithHostAccess', 'storage', 'unlimitedStorage'];
const OPTIONAL_HOSTS = ['http://*/*', 'https://*/*'];
const ALLOWED_URL = 'https://app.palingo.pro/ebook/';
/**
 * Identifiers that look like URLs but are never fetched: XML namespace names
 * (React DOM, the EPUB parser, SVG drawing), EPUB metadata vocabulary
 * prefixes, the IDPF and Adobe font obfuscation algorithm names, and a base
 * URL under the reserved `.invalid` top-level domain (RFC 2606) that the
 * EPUB parser uses to resolve relative paths.
 */
const IDENTIFIER_URLS = new Set([
  'http://www.w3.org/2000/svg',
  'http://www.w3.org/1999/xlink',
  'http://www.w3.org/1999/xhtml',
  'http://www.w3.org/XML/1998/namespace',
  'http://www.w3.org/1998/Math/MathML',
  'http://www.w3.org/ns/SMIL',
  'http://www.w3.org/2001/XMLSchema#',
  'http://www.w3.org/2001/04/xmlenc#',
  'http://www.idpf.org/2007/opf',
  'http://www.idpf.org/2007/ops',
  'http://www.idpf.org/2008/embedding',
  'http://www.idpf.org/vocab/rendition/#',
  'http://www.idpf.org/epub/vocab/package/a11y/#',
  'http://www.idpf.org/epub/vocab/overlays/#',
  'http://www.idpf.org/epub/vocab/structure/magazine/#',
  'http://www.daisy.org/z3986/2005/ncx/',
  'http://purl.org/dc/elements/1.1/',
  'http://purl.org/dc/terms/',
  'http://ns.adobe.com/pdf/enc#RC',
  'http://schema.org/',
  'http://id.loc.gov/vocabulary/',
  'http://www.editeur.org/ONIX/book/codelists/current.html#',
  'http://www.prismstandard.org/specifications/3.0/PRISM_CV_Spec_3.0.htm#',
  'https://invalid.invalid/',
  // Host-permission match patterns for "On all sites" (SPEC 15.5): passed to permissions.request and
  // permissions.contains, never fetched.
  'http://*/*',
  'https://*/*',
]);
/** SPEC 9: Chrome ZIP size without fonts / with fonts. */
const BUDGET_WITHOUT_FONTS = 600 * 1024;
const BUDGET_WITH_FONTS = 1.6 * 1024 * 1024;

const failures = [];
const notes = [];
const fail = (where, message) => failures.push(`${where}: ${message}`);

function listDir(dir, base = dir) {
  const out = {};
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) Object.assign(out, listDir(path, base));
    else out[relative(base, path).split('\\').join('/')] = new Uint8Array(readFileSync(path));
  }
  return out;
}

/** Remove block comments that hold a licence, so their URLs do not count. */
function withoutLicenceComments(source) {
  return source.replace(/\/\*[\s\S]*?\*\//g, (comment) =>
    /licen[cs]e|copyright|@preserve|@license/i.test(comment) ? '' : comment,
  );
}

/** Width and height of a PNG, or null when the bytes are not a PNG. */
function pngSize(bytes) {
  const signature = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
  if (bytes.length < 24 || signature.some((value, i) => bytes[i] !== value)) return null;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  return { width: view.getUint32(16), height: view.getUint32(20) };
}

function checkFiles(where, files, browser) {
  // The store package (listings, screenshots, policy draft) is never part of an extension package.
  if (Object.keys(files).some((path) => path.startsWith('store/') || /(^|\/)privacy-policy\.md$/.test(path))) {
    fail(where, 'contains files of store/');
  }
  const manifestBytes = files['manifest.json'];
  if (!manifestBytes) {
    fail(where, 'manifest.json is missing');
    return;
  }
  const manifest = JSON.parse(strFromU8(manifestBytes));
  if (manifest.manifest_version !== 3) fail(where, `manifest_version is ${manifest.manifest_version}`);
  if (manifest.version !== version) fail(where, `version is ${manifest.version}, package.json has ${version}`);
  const permissions = [...(manifest.permissions ?? [])].sort();
  if (permissions.join(',') !== PERMISSIONS.join(',')) {
    fail(where, `permissions are [${permissions.join(', ')}]`);
  }
  // Store builds: file:///* only (no install warning), never a site. Firefox: none.
  const hosts = [...(manifest.host_permissions ?? [])].sort().join(',');
  const expectedHosts = browser === 'firefox' ? '' : 'file:///*';
  if (hosts !== expectedHosts) fail(where, `host_permissions are [${hosts}], expected [${expectedHosts}]`);
  const optionalHosts = [...(manifest.optional_host_permissions ?? [])].sort().join(',');
  if (optionalHosts !== OPTIONAL_HOSTS.join(',')) fail(where, `optional_host_permissions are [${optionalHosts}]`);
  if (manifest.optional_permissions?.length) fail(where, 'optional_permissions present');
  if (JSON.stringify(manifest).includes('127.0.0.1')) fail(where, 'contains the E2E-only host 127.0.0.1');
  if (manifest.content_scripts?.length) fail(where, 'content_scripts present');
  // Only the reader page is web-accessible (the redirect target of automatic opening, SPEC 15.5).
  const war = JSON.stringify(manifest.web_accessible_resources ?? []);
  const warMatches = browser === 'firefox' ? ['http://*/*', 'https://*/*'] : ['http://*/*', 'https://*/*', 'file:///*'];
  if (war !== JSON.stringify([{ resources: ['reader.html'], matches: warMatches }])) {
    fail(where, `web_accessible_resources are ${war}`);
  }
  if (manifest.key) fail(where, 'manifest has a key');
  if (manifest.externally_connectable) fail(where, 'externally_connectable present');
  if (manifest.content_security_policy?.extension_pages !== CSP[browser])
    fail(where, `the extension page CSP differs from SPEC 4 for ${browser}`);
  if (manifest.action?.default_popup) fail(where, 'the action has a popup');
  // Icons (SPEC 6.7): the Palingo mark at each stated size; Firefox also has 96 px.
  const iconSizes = browser === 'firefox' ? [16, 32, 48, 96, 128] : [16, 32, 48, 128];
  const expectedIcons = Object.fromEntries(iconSizes.map((size) => [String(size), `icons/icon-${size}.png`]));
  if (JSON.stringify(manifest.icons ?? {}) !== JSON.stringify(expectedIcons)) {
    fail(where, `icons are ${JSON.stringify(manifest.icons)}`);
  }
  const expectedAction = { 16: 'icons/icon-16.png', 32: 'icons/icon-32.png' };
  if (JSON.stringify(manifest.action?.default_icon ?? {}) !== JSON.stringify(expectedAction)) {
    fail(where, `action.default_icon is ${JSON.stringify(manifest.action?.default_icon)}`);
  }
  for (const [size, path] of [...Object.entries(expectedIcons), ...Object.entries(expectedAction)]) {
    const png = files[path];
    const dims = png ? pngSize(png) : null;
    if (!dims) fail(where, `${path} is missing or not a PNG`);
    else if (dims.width !== Number(size) || dims.height !== Number(size)) {
      fail(where, `${path} is ${dims.width}×${dims.height}, expected ${size}×${size}`);
    }
  }
  if (manifest.options_page || manifest.options_ui) fail(where, 'an options page is present');
  if (manifest.name !== '__MSG_extName__' || manifest.description !== '__MSG_extDescription__') {
    fail(where, 'name or description does not come from _locales');
  }
  if (manifest.default_locale !== 'en') fail(where, 'default_locale is not en');

  for (const locale of LOCALES) {
    const bytes = files[`_locales/${locale}/messages.json`];
    if (!bytes) {
      fail(where, `_locales/${locale}/messages.json is missing`);
      continue;
    }
    const messages = JSON.parse(strFromU8(bytes));
    for (const key of ['extName', 'extDescription']) {
      if (!messages[key]?.message?.trim()) fail(where, `_locales/${locale} has no ${key}`);
    }
    if ([...(messages.extDescription?.message ?? '')].length > 132) {
      fail(where, `_locales/${locale} extDescription is longer than 132 characters`);
    }
  }
  const extraLocales = Object.keys(files)
    .filter((path) => path.startsWith('_locales/'))
    .map((path) => path.split('/')[1])
    .filter((locale) => !LOCALES.includes(locale));
  if (extraLocales.length) fail(where, `unexpected _locales: ${[...new Set(extraLocales)].join(', ')}`);

  if (browser === 'firefox') {
    const gecko = manifest.browser_specific_settings?.gecko;
    if (gecko?.id !== 'epub-reader@palingo.pro') fail(where, 'the Firefox add-on ID is missing or wrong');
    if (gecko?.strict_min_version !== '140.0') fail(where, 'strict_min_version is not 140.0');
    if (JSON.stringify(gecko?.data_collection_permissions) !== JSON.stringify({ required: ['none'] })) {
      fail(where, 'data_collection_permissions is missing or wrong');
    }
  } else if (!manifest.minimum_chrome_version) {
    fail(where, 'minimum_chrome_version is missing');
  }

  for (const [path, bytes] of Object.entries(files)) {
    if (path.endsWith('.map')) fail(where, `source map ${path}`);
    if (!/\.(m?js|html|css)$/.test(path)) continue;
    const source = withoutLicenceComments(strFromU8(bytes));
    if (/sourceMappingURL=/.test(source)) fail(where, `${path} refers to a source map`);
    if (!/\.m?js$/.test(path)) continue;
    for (const match of source.matchAll(/https?:\/\/[^\s"'`)<>\\]*/g)) {
      const url = match[0];
      if (url === ALLOWED_URL || IDENTIFIER_URLS.has(url)) continue;
      fail(where, `${path} contains the URL ${url}`);
    }
  }

  const welcome = LOCALES.filter((locale) => !files[`welcome/welcome-${locale}.epub`]);
  if (welcome.length) fail(where, `welcome books missing: ${welcome.join(', ')}`);
}

function zipSize(files) {
  const entries = {};
  for (const [path, bytes] of Object.entries(files)) entries[path] = [bytes, { mtime: new Date('2026-11-27') }];
  return zipSync(entries, { level: 9 }).length;
}

function checkChromeSizes(files, zipBytes) {
  const withoutFonts = Object.fromEntries(Object.entries(files).filter(([path]) => !/\.(woff2?|ttf|otf)$/.test(path)));
  const sizeWithout = zipSize(withoutFonts);
  notes.push(
    `Chrome ZIP: ${(zipBytes / 1024).toFixed(1)} kB with fonts (budget ${(BUDGET_WITH_FONTS / 1024).toFixed(0)} kB), ` +
      `${(sizeWithout / 1024).toFixed(1)} kB without fonts (budget ${BUDGET_WITHOUT_FONTS / 1024} kB)`,
  );
  if (zipBytes > BUDGET_WITH_FONTS) fail('chrome zip', `size ${zipBytes} B is over the budget`);
  if (sizeWithout > BUDGET_WITHOUT_FONTS) fail('chrome zip', `size without fonts ${sizeWithout} B is over the budget`);
}

const local = join(BUILD, 'chrome-mv3-local');
if (!existsSync(local)) {
  fail('build', 'build/chrome-mv3-local is missing; run pnpm build');
} else {
  checkFiles('chrome-mv3-local', listDir(local), 'chrome');
}

const outputs = [['chrome', `palingo-epub-reader-chrome-web-store-${version}.zip`]];
if (!chromeOnly) {
  outputs.push(
    ['edge', `palingo-epub-reader-edge-add-ons-${version}.zip`],
    ['firefox', `palingo-epub-reader-firefox-add-ons-${version}.zip`],
  );
}
for (const [browser, name] of outputs) {
  const path = join(BUILD, name);
  if (!existsSync(path)) {
    fail(name, 'missing');
    continue;
  }
  const bytes = new Uint8Array(readFileSync(path));
  const files = unzipSync(bytes);
  checkFiles(name, files, browser);
  if (browser === 'chrome') checkChromeSizes(files, bytes.length);
}

if (!chromeOnly) {
  const source = join(BUILD, `palingo-epub-reader-firefox-source-${version}.zip`);
  if (!existsSync(source)) {
    fail('firefox source', 'missing');
  } else {
    const files = unzipSync(new Uint8Array(readFileSync(source)));
    for (const required of [
      'package.json',
      'pnpm-lock.yaml',
      'wxt.config.ts',
      'SOURCE_BUILD.md',
      'vendor/foliate-js/VENDOR.md',
    ]) {
      if (!files[required]) fail('firefox source', `${required} is missing`);
    }
    if (Object.keys(files).some((path) => path.startsWith('node_modules/')))
      fail('firefox source', 'contains node_modules');
    // The store package (listings, screenshots, policy draft) is never part of a package.
    if (Object.keys(files).some((path) => path.startsWith('store/'))) fail('firefox source', 'contains store/');
  }
}

for (const note of notes) console.log(`  ${note}`);
if (failures.length) {
  console.error(`Artifact verification failed (${failures.length}):`);
  for (const failure of failures) console.error(`  - ${failure}`);
  process.exit(1);
}
console.log(`Artifact verification passed: ${outputs.length + 1} outputs checked.`);
