import { fileURLToPath } from 'node:url';
import tailwindcss from '@tailwindcss/vite';
import type { Plugin } from 'vite';
import { defineConfig } from 'wxt';

/**
 * The CSP for extension pages (SPEC section 4). It blocks scripts in a book
 * and every remote resource that a book refers to.
 *
 * Per browser (M14, seen in Firefox 161): Firefox applies the inherited `frame-ancestors` to the
 * blob: book frame, so `'none'` (and `'self'`) blank every book there; `moz-extension:` lets the book
 * render and still blocks a web page that frames the reader. Chrome and Edge keep `'none'`.
 * `style-src` lists `blob:` because the engine serves the publisher's stylesheets as blob: URLs;
 * Firefox blocks them without it.
 */
export function extensionPageCsp(browser: string): string {
  return [
    "default-src 'self'",
    "script-src 'self'",
    "style-src 'self' 'unsafe-inline' blob:",
    "img-src 'self' blob: data:",
    "font-src 'self' blob: data:",
    "media-src 'self' blob: data:",
    "frame-src 'self' blob:",
    // Book downloads (SPEC 15). Book frames inherit this CSP, but they run no script and load images,
    // fonts, and media only from the book itself.
    "connect-src 'self' blob: data: http: https: file:",
    "object-src 'none'",
    "base-uri 'none'",
    "form-action 'none'",
    browser === 'firefox' ? 'frame-ancestors moz-extension:' : "frame-ancestors 'none'",
  ].join('; ');
}

/** Set E2E_HOST_ACCESS=1 for the E2E-only build: site access for the local test server (SPEC 15.9). */
const E2E_HOST_ACCESS = process.env.E2E_HOST_ACCESS === '1';

const FOLIATE_DIR = fileURLToPath(new URL('./vendor/foliate-js/', import.meta.url));

/**
 * foliate-js `view.js` imports format modules lazily (PDF, MOBI, FB2, comic
 * books, text-to-speech). Version 1 opens EPUB only, so these files are not
 * vendored. This plugin resolves those imports to a stub that throws, so the
 * vendored engine stays unchanged.
 */
const REMOVED_ENGINE_MODULES = new Set([
  './pdf.js',
  './mobi.js',
  './fb2.js',
  './comic-book.js',
  './tts.js',
  './vendor/fflate.js',
]);
const STUB_ID = '\0foliate-removed-module';

function foliateRemovedModules(): Plugin {
  return {
    name: 'foliate-removed-modules',
    enforce: 'pre',
    resolveId(source, importer) {
      if (!importer || !REMOVED_ENGINE_MODULES.has(source)) return null;
      if (!importer.startsWith(FOLIATE_DIR)) return null;
      return STUB_ID;
    },
    load(id) {
      if (id !== STUB_ID) return null;
      return [
        'const unsupported = () => { throw new Error("Format not supported") };',
        'export const isMOBI = async () => false;',
        'export const MOBI = unsupported;',
        'export const makePDF = unsupported;',
        'export const makeFB2 = unsupported;',
        'export const makeComicBook = unsupported;',
        'export const TTS = unsupported;',
        'export const unzlibSync = unsupported;',
      ].join('\n');
    },
  };
}

/**
 * Library error messages name documentation pages (React, FormatJS). The
 * extension never fetches them, but SPEC 11 allows no such URL in the built
 * JavaScript. This plugin removes the scheme, so the text stays readable.
 */
function stripDocumentationUrls(): Plugin {
  const prefixes = ['https://react.dev/', 'https://formatjs.github.io/'];
  return {
    name: 'strip-documentation-urls',
    apply: 'build',
    renderChunk(code) {
      let next = code;
      for (const prefix of prefixes) next = next.split(prefix).join(prefix.replace('https://', ''));
      return next === code ? null : { code: next, map: null };
    },
  };
}

export default defineConfig({
  modules: ['@wxt-dev/module-react'],
  imports: false,
  manifestVersion: 3,
  outDir: '.output',
  alias: {
    '@foliate': FOLIATE_DIR,
  },
  vite: () => ({
    plugins: [foliateRemovedModules(), stripDocumentationUrls(), tailwindcss()],
    build: {
      sourcemap: false,
      chunkSizeWarningLimit: 700,
    },
  }),
  manifest: ({ browser }) => ({
    name: '__MSG_extName__',
    description: '__MSG_extDescription__',
    default_locale: 'en',
    version: '0.2.0',
    permissions: ['storage', 'unlimitedStorage', 'contextMenus', 'declarativeNetRequestWithHostAccess'],
    // Site access is optional: the user grants it for one site, or for all sites (SPEC 15).
    optional_host_permissions: ['http://*/*', 'https://*/*'],
    // file:///* gives no install warning; it has effect only when the user turns on file access.
    // Firefox does not let extensions read file URLs.
    ...(browser === 'firefox'
      ? E2E_HOST_ACCESS
        ? { host_permissions: ['http://127.0.0.1/*'] }
        : {}
      : { host_permissions: ['file:///*', ...(E2E_HOST_ACCESS ? ['http://127.0.0.1/*'] : [])] }),
    // The Palingo mark with the navy tile (SPEC 6.7); PNG files from `pnpm icons`.
    icons: {
      16: 'icons/icon-16.png',
      32: 'icons/icon-32.png',
      48: 'icons/icon-48.png',
      ...(browser === 'firefox' ? { 96: 'icons/icon-96.png' } : {}),
      128: 'icons/icon-128.png',
    },
    action: {
      default_title: '__MSG_extName__',
      default_icon: { 16: 'icons/icon-16.png', 32: 'icons/icon-32.png' },
    },
    // Automatic opening redirects a book link to the reader page (SPEC 15.5). A redirect from a web
    // page needs the target to be web-accessible; frame-ancestors (per browser, see extensionPageCsp) and
    // the top-window guard in the reader stop any page from framing it.
    web_accessible_resources: [
      {
        resources: ['reader.html'],
        matches: browser === 'firefox' ? ['http://*/*', 'https://*/*'] : ['http://*/*', 'https://*/*', 'file:///*'],
      },
    ],
    content_security_policy: {
      extension_pages: extensionPageCsp(browser),
    },
    ...(browser === 'firefox'
      ? {
          browser_specific_settings: {
            gecko: {
              id: 'epub-reader@palingo.pro',
              strict_min_version: '140.0',
              data_collection_permissions: { required: ['none'] },
            },
          },
        }
      : {
          // Object.groupBy and Map.groupBy (foliate-js epub.js) need Chrome 117. Other APIs in
          // use need less: color-mix() 111, Array.prototype.toSorted 110, inert 102.
          minimum_chrome_version: '117',
        }),
  }),
});
