# Architecture

This document describes the module boundaries, the data model, the engine adapter, and each decision
that differs from `docs/SPEC.md`, with its reason.

## Runtime surfaces

| Surface                   | File                        | Job                                                                                                                                                                                                             |
| ------------------------- | --------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Background service worker | `entrypoints/background.ts` | A toolbar click opens the reader tab. It first sends a runtime message; an open reader page focuses its own tab and answers. With no answer, the background creates the tab. No `tabs` permission is necessary. |
| Reader page               | `entrypoints/reader/`       | The single page. Hash routes: `#/` is the shelf, `#/book/<bookId>` is the reader.                                                                                                                               |

The reader page starts in `entrypoints/reader/main.tsx`: it installs the font faces, loads the
settings and the book list in parallel, loads the active message catalog, and renders `App`. The
reader screen (and with it the engine) loads with a dynamic import, so the shelf does not pay for it.

## Module boundaries

```
entrypoints/reader/App.tsx
  ├─ src/features/shelf/      shelf screen, import list, drop zone, dialogs
  ├─ src/features/reader/     reader screen (lazy chunk)
  ├─ src/features/export/     export dialog (shelf and reader)
  ├─ src/palingo/             link builder (pure) and the first-click dialog
  ├─ src/i18n/                locales, 11 catalogs, provider, useT()
  ├─ src/settings/            schema + migration (pure), storage.local, zustand store
  ├─ src/library/             IndexedDB, books repository, import pipeline, zustand store
  ├─ src/annotations/         annotations repository, Markdown export (pure)
  ├─ src/ui/                  design-system components (Radix + tokens)
  ├─ src/styles/              theme.css (tokens), bundled font faces
  └─ src/engine/              BookEngine interface + foliate-js adapter
        └─ vendor/foliate-js/ (only src/engine/ imports it, through the @foliate alias)
```

Rules:

- Only `src/engine/` imports `@foliate/*`. The alias exists in Vite only (not in `tsconfig.json`), so
  TypeScript uses the declarations in `src/engine/foliate-js.d.ts`.
- `src/engine/cfi.ts` exposes a CFI comparison. The shelf export dialog loads it on demand; it pulls in
  only `epubcfi.js`, not the renderer.
- The import pipeline loads `parseBook` from the engine with a dynamic import.

## Data model

IndexedDB database `palingo-epub-reader`, version 1 (`src/library/db.ts`):

| Store         | Key         | Fields                                                                                                                                                                                                                                                     |
| ------------- | ----------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `books`       | `id`        | `id` (first 32 hex characters of the file's SHA-256), `title`, `author`, `language`, `fileName`, `size`, `cover` (Blob, 600 px high at most, WebP, or null), `addedAt`, `lastOpenedAt` (null until opened), `progress` (`cfi`, `fraction`, `sectionLabel`) |
| `files`       | `bookId`    | `blob` (the original file, unchanged)                                                                                                                                                                                                                      |
| `annotations` | `id` (UUID) | `bookId` (index), `type` (`bookmark` or `highlight`), `cfi`, `text` (2,000 characters at most), `note`, `color`, `sectionLabel`, `fraction`, `createdAt`, `updatedAt`                                                                                      |

- Settings live in `browser.storage.local` under the key `settings` with `version: 1`.
  `migrateSettings` runs version steps (none yet) and then validates each field; an invalid field gets
  its default, and unknown keys are dropped.
- A second import of the same file returns the existing record (same hash).
- Removing a book deletes the record, the file, and its annotations in one transaction.
- The reader saves the position 500 ms after the last relocate event and on `pagehide`.
- After the first successful import, the page asks for persistent storage.

## Engine adapter

`src/engine/foliate-engine.ts` implements `BookEngine` (`src/engine/types.ts`) on top of foliate-js:

- **Open.** The adapter checks the ZIP signature (`not-epub`), reads the ZIP directory with the bundled
  zip.js (`damaged`), checks `META-INF/encryption.xml` and `rights.xml` for DRM (font obfuscation is not
  DRM), and parses the package with `epub.js`. Errors become `BookError` with a code.
- **Content filter.** Before foliate-js makes blob URLs, the adapter blocks script items and removes
  scripts, event-handler attributes, remote `src`/`srcset`/`poster`, remote stylesheets, and remote CSS
  `url()` and `@import` (`src/engine/sanitize.ts`). The extension page CSP is the second guard: a
  blob frame inherits it, so a script that passes the filter still cannot run.
- **Mount and display.** The adapter creates `foliate-view`, waits two frames, then calls `init`
  with the saved CFI (see "Upstream race" below).
- **Appearance.** `setAppearance` sets renderer attributes (`flow`, `margin`, `gap`,
  `max-inline-size`, `max-column-count`, `animated`) and injects book CSS (font faces with absolute
  URLs, font, size, line height, alignment, hyphenation, colours). The engine keeps the position anchor,
  so a change does not move the reading position.
- **Events.** relocate (CFI, end CFI, fraction, label, page in section, excerpt), selection, highlight
  click, footnote, external and internal links, page clicks by zone, wheel, scroll direction, pointer
  movement, and key presses from the book frame.
- **Footnotes.** The adapter detects note references (`epub:type`, ARIA roles, or a superscript link),
  reads the target from the parsed section, and copies text and simple inline formatting into a clean
  element for the popover.
- **Search.** A wrapper of `view.search` that yields chapter groups and progress, stops on an abort
  signal, and yields to the event loop every 12 ms.
- **Highlights.** Drawn on the foliate overlayer: `multiply` on light themes, 35% opacity with `screen`
  on dark themes. The adapter redraws them when a section loads and when the theme changes darkness.

### Upstream race

The foliate-js paginator renders from a `ResizeObserver`. If that observer fires while a section frame
is still loading, `columnize` reads `null` and throws. The adapter avoids this without a vendor
change: it waits two animation frames before the first `init`, and it defers renderer attribute
changes until the section `load` event when a frame is loading.

## Build

- WXT 0.21.5 with `@wxt-dev/module-react`, Vite 8.3.8, Tailwind 4.3.5 (`@tailwindcss/vite`).
- Vite plugin `foliate-removed-modules` resolves the lazy imports of removed format modules (PDF, MOBI,
  FB2, CBZ, TTS, fflate) to a stub, so `vendor/foliate-js/view.js` stays unchanged.
- Vite plugin `strip-documentation-urls` removes `https://` from documentation links in React and
  FormatJS error strings (see "Differences from the specification").
- `scripts/build-extension.mjs` builds the welcome books, then Chrome, Edge, and Firefox (MV3), and
  writes the ZIP files and the Firefox source package with fixed timestamps.
- `scripts/verify-extension-artifacts.mjs` checks every output (SPEC 11).

## Testing

- Vitest with happy-dom and `fake-indexeddb`. `src/test-setup.ts` adds `Node.lookupNamespaceURI` and
  `Node.lookupPrefix`, which happy-dom lacks and the EPUB parser needs. The engine's pure parts, the
  repositories, the import pipeline (with the real parser), the export, the settings migration, the
  link builder, locale resolution, catalog parity, and the welcome-book builder have unit tests.
- Playwright 1.65 in Chromium (`channel: 'chromium'`, headless) with `build/chrome-mv3-local`
  loaded and a new temporary profile per test. Every test fails on a console error, an unhandled
  rejection, or a request to another origin (only the Palingo tab in test 10 is allowed, and the test
  answers it locally).

## Differences from the specification

| #   | Topic                    | Specification                                              | This build                                                                                                            | Reason                                                                                                                                                                                          |
| --- | ------------------------ | ---------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | Annotation record        | Fields of SPEC 5.3                                         | Adds `fraction` (0 to 1)                                                                                              | The export line `- Chapter — 42%` needs the book percentage. The shelf export cannot compute it from a CFI without the renderer.                                                                |
| 2   | Token values             | SPEC 6.2 table                                             | `paper muted` #656C79, `paper accent-text` #8B652B, `sepia muted` #6E5F48, `night body` #DCD9D0, `black body` #C1BDB5 | The original values failed the contrast rules of SPEC 6.2 (4.5:1 for UI text on page, paper, and wash; 4.5:1 for book text under a 35% highlight). Details in `src/styles/theme.css`.           |
| 3   | Page turn                | 250 ms slide, 1 frame to start                             | 300 ms `easeOutQuad` slide; the first moved frame is the second frame after the key press                             | The slide is the engine's animation (SPEC 6.6). Changing the duration needs a vendor change.                                                                                                    |
| 4   | URLs in built JavaScript | Only `https://app.palingo.pro/ebook/` and licence comments | Also XML namespace and vocabulary identifiers and `https://invalid.invalid/`; documentation links lose their scheme   | React DOM and the EPUB parser need namespace names such as `http://www.w3.org/2000/svg`. They are identifiers, not requests. The list is fixed in the verification script; any other URL fails. |
| 5   | Theme row                | Four round swatches                                        | Four swatches and a "Match system" text button in the row label                                                       | The theme setting has a System value (SPEC 6.2). Without the button, the user cannot return to it.                                                                                              |
| 6   | Bookmark ribbon          | At the top right of the page                               | Hangs below the top bar while the bars show; at the page edge when they hide                                          | The bar lies over the page; the ribbon would hide under it.                                                                                                                                     |
| 7   | Click in the middle      | Brings the bars back                                       | Toggles the bars                                                                                                      | A reader can also hide the bars with the same click.                                                                                                                                            |
| 8   | Fonts                    | Newsreader, Literata, Inter variable                       | The weight-axis files (`wght`), normal and italic, latin, latin-ext, vietnamese                                       | The optical-size files are twice as large.                                                                                                                                                      |
| 9   | Export headings          | SPEC 5.5                                                   | The `## Bookmarks` heading is English in every UI language                                                            | The format in SPEC 5.5 fixes the heading. Percentages use the UI locale.                                                                                                                        |
| 10  | Footnote popover         | Footnotes open in a popover                                | Text and inline formatting only (no images)                                                                           | The adapter copies the note into a clean element instead of a second renderer, so no book markup reaches the host page.                                                                         |
| 11  | Margins                  | Narrow / Medium / Wide                                     | Top and bottom 64 / 72 / 88 px, column gap 4 / 6 / 9%                                                                 | The bars (48 and 40 px) lie over the page; the text must start below them.                                                                                                                      |
| 12  | `minimum_chrome_version` | Lowest version with all APIs                               | 117                                                                                                                   | `Object.groupBy` and `Map.groupBy` in foliate-js `epub.js` need Chrome 117.                                                                                                                     |
| 13  | Measurement code         | —                                                          | Three User Timing entries (`shelf-visible`, `reader-first-page`, `import:<file>`)                                     | The E2E performance test reads them to measure SPEC 9. They stay in the page.                                                                                                                   |
| 14  | TypeScript               | 7.0.2, fallback 6.0.3                                      | 7.0.2                                                                                                                 | WXT type generation and `tsc --noEmit` work with TypeScript 7. No fallback was necessary.                                                                                                       |

Versions that differ from the SPEC 3 table because of the 7-day rule (2026-11-27): `vite` 8.3.8 (8.4.0
is from 2026-11-26), `lucide-react` 1.76.0, `react-intl` 12.2.0, `@biomejs/biome` 2.6.8, `vitest`
5.1.1, `@types/react` 19.3.0.

## Additions after acceptance (M6)

- **Hyphenation limits.** With hyphenation on, the book CSS adds `hyphenate-limit-chars: 9 4 4`
  (`HYPHENATE_LIMIT` in `src/engine/book-style.ts`): only words of 9 or more characters break, with at
  least 4 characters on each side. With the first proposal, `8 3 4`, "listened" still broke as
  "lis-tened". With `9 4 4`, the first chapter of the test book at 1440 and 390 px breaks only
  "remembered", against 17 to 20 words without a limit.
- **Finished books.** A book at 99.5% or more (`isFinished` in `src/library/books.ts`) shows
  "Finished" in place of the percentage on its card and in the hero block, and the hero button says
  "Open". The hero block still shows the book opened last.
- **Edge smoke test.** `EDGE_SMOKE=1 pnpm exec playwright test e2e/edge.spec.ts` loads the unpacked
  Edge ZIP in Microsoft Edge with a new temporary profile. It is skipped unless the variable is set.
  It passes Playwright's `ignoreDefaultArgs: ['--disable-extensions']`, because that default cancels
  `--load-extension`.

## Dependencies outside the SPEC 3 table

| Package                                                | Reason                                                                                                                                      |
| ------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------- |
| `fake-indexeddb` 6.2.8 (dev)                           | SPEC 5.3 asks for repository tests against `fake-indexeddb`.                                                                                |
| `@types/react` 19.3.0, `@types/react-dom` 19.3.0 (dev) | Type definitions for React 19.                                                                                                              |
| `puppeteer-core` 25.18.1 (dev, M14)                    | The opt-in Firefox smoke test (`pnpm e2e:firefox`): installs a temporary add-on over WebDriver BiDi. 25.19.0 was newer than the 7-day rule. |

No other direct dependency was added. `@vitejs/plugin-react` comes with `@wxt-dev/module-react`.

## Version 0.2 feasibility gate (SPEC 15.8, M7)

Run on 2026-11-27 with Playwright 1.65 Chromium (build 1255), headless, disposable profiles, a gate
extension in `e2e/gate/ext/`, and a local server on `127.0.0.1`. Reproduce with
`GATE=1 pnpm exec playwright test e2e/gate`. The harness is an investigation tool; Biome and TypeScript
skip `e2e/gate/`.

| #   | Point                                                                                                                          | Result                                    | Evidence                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| --- | ------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | Context menu reaches the reader with the link URL                                                                              | Works (Chromium, observed)                | `contextMenus.create` with `contexts: ['link']` succeeds. A native menu cannot be clicked in automation; dispatching `contextMenus.onClicked` with a `linkUrl` runs the listener, and `tabs.create` (no `tabs` permission) opens `reader#/open?url=<encoded URL>`.                                                                                                                                                                                                                                       |
| 2   | `permissions.request` from the reader page, then the download                                                                  | Works with one limit (Chromium, observed) | After a click, `permissions.request({ origins: ['http://127.0.0.1/*'] })` stays pending: the browser prompt is open and automation cannot answer it. With the host permission in the manifest (the E2E-only build), `fetch(url, { credentials: 'include' })` to a server with no CORS headers returns the EPUB. Without site access, a server with `Access-Control-Allow-Origin: *` works only with `credentials: 'omit'`; `include` fails CORS.                                                         |
| 3   | `declarativeNetRequest` redirect of a main-frame `.epub` navigation that the server sends as `Content-Disposition: attachment` | Works (Chromium, observed)                | With `declarativeNetRequestWithHostAccess`, host access, and the reader in `web_accessible_resources`, a dynamic `regexFilter` rule with `regexSubstitution: 'chrome-extension://<id>/reader.html#/open?url=\0'` redirects a link click and a typed URL. No download event fires. A web page that frames the reader is refused.                                                                                                                                                                          |
| 4   | `file://` book with file access on                                                                                             | Works (Chromium, observed)                | Both `fetch` and `XMLHttpRequest` read the file when `file:///*` is in `host_permissions`. With no entry, or with `file:///*` only in `optional_host_permissions` (not granted), both fail. Chromium turns file access on for an extension loaded with `--load-extension`, so the "file access off" state was not observed. A redirect rule on a `file://…epub` navigation also works with `file:///*` in `host_permissions` and in `web_accessible_resources`.                                          |
| 5   | Firefox 140+                                                                                                                   | From documentation in M7; run in M14      | `menus`/`contextMenus` (Firefox 55+, alias kept); `optional_host_permissions` (Firefox 128+); `declarativeNetRequest` with `Redirect` and `main_frame` (Firefox 113+); `extensionPath` needs `web_accessible_resources`; redirect needs host access for the request and the initiator; `use_dynamic_url` is not supported. Firefox does not let extensions read `file://` URLs. M14 ran the Firefox package in Firefox 161 (see "Firefox in a real browser (M14)"); two CSP faults were found and fixed. |

Install warnings, from `chrome.management.getPermissionWarningsByManifest` (observed in Chromium 1255 and
in Edge 158.0.4370.33):

| Manifest entry                                                                       | Warning                                         |
| ------------------------------------------------------------------------------------ | ----------------------------------------------- |
| `contextMenus`, `declarativeNetRequestWithHostAccess`, `storage`, `unlimitedStorage` | none                                            |
| `optional_host_permissions: ["http://*/*", "https://*/*"]`                           | none                                            |
| `host_permissions: ["file:///*"]`                                                    | none                                            |
| `web_accessible_resources` for `reader.html`                                         | none                                            |
| `declarativeNetRequest` (control)                                                    | "Block content on any page"                     |
| `host_permissions: ["<all_urls>"]` (control)                                         | "Read and change all your data on all websites" |
| `host_permissions: ["http://127.0.0.1/*"]` (E2E-only build)                          | "Read and change your data on 127.0.0.1"        |

Firefox Extension Workshop ("Request the right permissions") lists `menus`/`contextMenus`,
`declarativeNetRequestWithHostAccess`, `storage`, and `unlimitedStorage` as not alerted (from
documentation). The Firefox data-consent page defines transmission as data handled outside the add-on or
the browser; a download of the user's own link is not that, so `data_collection_permissions` stays
`{ "required": ["none"] }`.

Consequences for M8–M10:

- `file:///*` goes in `host_permissions` (required, no warning); file access itself stays the user's
  browser switch. Firefox builds leave it out.
- The extension page CSP needs `connect-src` for `http:`, `https:`, and `file:` (downloads), and gets
  `frame-ancestors 'none'`. Book frames inherit the CSP, but scripts stay blocked and `img-src`,
  `font-src`, and `media-src` stay local, so a book still loads nothing from the network.
- Without site access, the download uses `credentials: 'omit'`; with site access, `credentials: 'include'`.

## Version 0.2: books from links (SPEC 15, M8–M10)

### Modules

| Module                      | Job                                                                                                                                      |
| --------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| `src/links/url.ts`          | Pure: URL checks (schemes, 4,096 characters), book suffixes, site patterns, file names, the open route.                                  |
| `src/links/download.ts`     | The download: no referrer, cookies only with site access, 300 MB limit (`Content-Length`, then counted bytes), 30 s stall limit, cancel. |
| `src/links/open-state.ts`   | Pure state machine of the open route.                                                                                                    |
| `src/links/rules.ts`        | Pure: `declarativeNetRequest` redirect rules for automatic opening.                                                                      |
| `src/links/auto-open.ts`    | Background: writes the rules from the settings and the site access; reacts to `permissions.onAdded` and `onRemoved`.                     |
| `src/links/platform.ts`     | Site access, file access, and the extension details page.                                                                                |
| `src/features/open/`        | The open route screen, the "Open from link" dialog, the Links dialog, and the offer.                                                     |
| `entrypoints/background.ts` | The link menu entry and the rule sync.                                                                                                   |

Settings are version 2: a migration step from version 1 adds `autoOpen` (`off`, `sites`, `all`),
`autoOpenSites`, and `autoOpenDeclined`.

### Manifest (store builds)

| Entry                       | Chrome and Edge                                                                      | Firefox                                       |
| --------------------------- | ------------------------------------------------------------------------------------ | --------------------------------------------- |
| `permissions`               | `storage`, `unlimitedStorage`, `contextMenus`, `declarativeNetRequestWithHostAccess` | same                                          |
| `optional_host_permissions` | `http://*/*`, `https://*/*`                                                          | same                                          |
| `host_permissions`          | `file:///*`                                                                          | none                                          |
| `web_accessible_resources`  | `reader.html` for `http://*/*`, `https://*/*`, `file:///*`                           | `reader.html` for `http://*/*`, `https://*/*` |
| CSP additions               | `connect-src … http: https: file:`, `style-src … blob:`, `frame-ancestors 'none'`    | same, but `frame-ancestors moz-extension:`    |

Evidence of no install warning: `e2e/permissions.spec.ts` passes the built Chrome and Edge store
manifests to `chrome.management.getPermissionWarningsByManifest` in Chromium and gets an empty list
(the E2E-only manifest gets "Read and change your data on 127.0.0.1" as a control). The M7 gate saw the
same empty list in Edge 158. Firefox: the install-warning list is from documentation; the package itself ran in Firefox 161 in M14.

### Differences from section 15

| #   | Topic                               | Section 15                                        | This build                                                                                                    | Reason                                                                                                                                                                                                                                                                                                      |
| --- | ----------------------------------- | ------------------------------------------------- | ------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | Cookies (15.4.3)                    | Send cookies with the request                     | Cookies only when the extension has site access for the origin                                                | Without site access the request is a CORS request; a server that sends `Access-Control-Allow-Origin: *` refuses credentials, so the download would fail (observed in M7). With site access, cookies go with the request.                                                                                    |
| 2   | Redirect to another origin (15.4.3) | Treat as "needs access" for that origin           | Shown as a network error                                                                                      | A failed cross-origin redirect gives the page no target URL, so the extension cannot name the other origin.                                                                                                                                                                                                 |
| 3   | "Needs access" detection (15.4.2)   | When the browser refuses for cross-origin reasons | Any failed request to an origin without site access                                                           | The page cannot tell a CORS refusal from a network failure. The state has "Try again".                                                                                                                                                                                                                      |
| 4   | Offer (15.5)                        | After a download that needed site access          | After a download that used site access, for a site not in the list and not declined ("Not now" is remembered) | A site whose access the user granted earlier also needed it.                                                                                                                                                                                                                                                |
| 5   | Links dialog place                  | Reached from the shelf                            | The menu of the "Add books" control, and a button in the empty shelf                                          | The empty shelf has no top-bar controls.                                                                                                                                                                                                                                                                    |
| 6   | Automatic `file://` opening (15.5)  | Only if the gate finds a way with no new warning  | Included in "On all sites" (Chrome, Edge) when file access is on                                              | The gate showed that `file:///*` in `host_permissions` and `web_accessible_resources` gives no warning and that the redirect works.                                                                                                                                                                         |
| 7   | Web-accessible reader (15.5)        | Restrict as far as the platform permits           | `reader.html` only, for `http`, `https` (and `file` on Chromium)                                              | `matches` is static, so it cannot follow the granted sites. `use_dynamic_url` needs Chrome 130 (minimum is 117) and Firefox does not support it. A page can therefore detect that the extension is installed; `frame-ancestors` (`'none'`, Firefox `moz-extension:`) and the top-window guard stop framing. |
| 8   | CSP (15.2.4)                        | Unchanged except listed changes                   | `connect-src` adds `http:`, `https:`, `file:`                                                                 | A download needs it. Book frames still run no script and load images, fonts, and media only from the book.                                                                                                                                                                                                  |
| 9   | Menu title language                 | —                                                 | The link menu entry follows the browser language (`_locales`), not the in-app language setting                | Menu titles come from `chrome.i18n` in the background.                                                                                                                                                                                                                                                      |
| 10  | Verification URL rule               | —                                                 | The artifact check also allows the patterns `http://*/*` and `https://*/*`                                    | They are permission patterns for "On all sites", never fetched.                                                                                                                                                                                                                                             |
| 11  | Lint scope                          | —                                                 | Biome skips `docs/SPEC.md` and `e2e/gate/`                                                                    | Biome 2.6 formats Markdown tables, which would change SPEC.md; the gate harness is an investigation tool.                                                                                                                                                                                                   |

### Not verified on this machine

- Firefox: until M14 every Firefox point was from documentation, and that was wrong for the CSP. In
  M14 the Firefox package ran in Firefox 161 (`pnpm e2e:firefox`); see "Firefox in a real browser
  (M14)". Still not run in Firefox: the link menu, automatic opening, and the browser prompts.
- Microsoft Edge in automation: Edge 158 rendered no animation frames under Playwright on this
  machine (see M6). Outside the headless test sandbox, a manual run of the real-book test in Edge 158
  passed 12 of 12 checks.
- Browser permission prompts: automation cannot answer them. Tests use the E2E-only build with site
  access for `127.0.0.1`. The prompt for one site and for all sites was seen to open (pending), not
  answered.
- File access off: Chromium turns file access on for an extension loaded with `--load-extension`, so the
  "needs file access" state did not appear in a browser (unit-tested state machine only). The Firefox
  "file links not supported" state did not run.
- The native link menu and the removal of site access in the browser settings: tests dispatch
  `contextMenus.onClicked` and `permissions.onRemoved` in the service worker.
- A book behind a real sign-in (cookies): not tested with a real site. The M11 tests use a local
  server that returns 401 without the cookie `session=1` and record the Cookie header.

## Trusted and untrusted arrivals (SPEC 15.7, M11)

Before M11, any web page could link to `reader.html#/open?url=…` and make the extension download that
URL at once, with the user's cookies for a site with access. M11 separates a trusted arrival from an
untrusted arrival. Nothing is requested and no file is read until the arrival is decided.

| Module                    | Job                                                                                                                                                  |
| ------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| `src/links/arrival.ts`    | Pure: `decideArrival` returns `confirm` or `download` with `credentials` and the signed-in retry flag. `wantsSignedInRetry` (401, 403, not an EPUB). |
| `src/links/open-token.ts` | One-time tokens in `storage.session`: 32 hex characters, 60 s life, deleted on the first check whether it matches or not.                            |
| `src/links/url.ts`        | `parseOpenRoute`: only a leading `t=` parameter is a token; the raw redirect form `#/open?url=<raw URL>` keeps any `&t=` inside the URL.             |
| `src/links/platform.ts`   | `sessionArea`, and `markTrusted` / `takeTrusted` for the "Open from link" dialog (in memory, single use, same page).                                 |

Flow in `OpenScreen`: on mount, consume the token if the route has one, else take the dialog mark. Then
read the settings, the site access for the origin, and (for `file:`) the file access, and call
`decideArrival`. The result is a download or the `confirm` state. The first result is kept in a ref, so
the React StrictMode double effect does not consume the token twice. "Open book", and the site-access
button of the "needs access" state, make the arrival trusted. The "Always open" offer shows only after
a trusted arrival.

### Differences from the M11 brief

| #   | Topic               | Brief                                     | This build                                                                                     | Reason                                                                                                                                                                                                           |
| --- | ------------------- | ----------------------------------------- | ---------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | "On all sites" rule | Mode "On all sites" with all-sites access | Mode "On all sites" with site access for the URL's origin                                      | The background turns the mode off when all-sites access is removed (`permissions.onRemoved`), so in a store build the two are the same. The E2E-only build can grant only `127.0.0.1`, so this form is testable. |
| 2   | Signed-in retry     | After 401, 403, or "not an EPUB"          | Same; the button also shows the reason ("downloaded without your sign-in cookies") in the body | The user needs to know why a second try can work.                                                                                                                                                                |

### Request paths outside `connect-src` that a book could use with no script

`connect-src` governs `fetch`, XHR, WebSocket, EventSource, and `navigator.sendBeacon`, which need
script; book script never runs. These paths need no script, and each was checked:

| Path                                                                                 | Status                                                                                                                                                                                                                       |
| ------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `<a ping>`, `<area ping>`                                                            | `ping` removed from every element (`sanitizeDocument`). Also, the reader cancels the link navigation and opens external links with `window.open`, which sends no ping. Unit test and E2E (no `/ping` request after a click). |
| `attributionsrc`                                                                     | Removed from every element (Attribution Reporting would send a request on a click or a load). Unit test.                                                                                                                     |
| `<link rel=prefetch, preload, preconnect, dns-prefetch, modulepreload>`              | Removed. A remote `<link href>` is removed.                                                                                                                                                                                  |
| `<form>`, `formaction`, `action`                                                     | Forms removed; remote and `javascript:` `action`/`formaction` removed; the page CSP has `form-action 'none'`.                                                                                                                |
| `<meta http-equiv>` (refresh)                                                        | Removed.                                                                                                                                                                                                                     |
| `<iframe>`, `<frame>`, `<object>`, `<embed>`, `<base>`                               | Removed.                                                                                                                                                                                                                     |
| `<img>`, `<video>`, `<audio>`, `<source>`, `<track>`, `poster`, `srcset`, SVG `href` | Remote values removed; the page CSP `img-src`, `media-src` allow only the extension, `blob:`, and `data:`.                                                                                                                   |
| CSS `url()`, `@import`, `@font-face`                                                 | Remote values stripped in `<style>` and `style`; `style-src` and `font-src` allow no remote origin.                                                                                                                          |
| `<a href>` to a remote site                                                          | Opens only after a click, in a new tab with `noopener,noreferrer`; that is a navigation the user chose, not a request from the book.                                                                                         |

E2E `privacy.spec.ts` keeps the rule "no request from a book" for the hostile book, and adds a book
whose link has `ping` to the local server.

## Real-book fixes (M13)

Defects found with two Standard Ebooks files and a real site. The fixture `nested.epub` reproduces
them: 12 books of 26 chapters (325 sections), a nested contents list, a note reference, and endnotes
with backlinks.

| Item           | Change                                                                                                                                                                                                                                                                                                       | Where                                                               |
| -------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------- |
| Search status  | The status is derived: until the search for the current query ends, it says "Searching… n%", never "No results".                                                                                                                                                                                             | `SearchPanel.tsx`                                                   |
| Search limit   | The panel stops at 1,000 matches: it keeps at most 1,000 rows and leaves the loop, which returns the engine iterator and stops the foliate-js search. A new query or a close aborts the running search. The status `search.capped` uses `{count, number}`.                                                   | `SearchPanel.tsx` (`MAX_SEARCH_RESULTS`)                            |
| Note backlinks | `cloneNoteContent` leaves out `epub:type~="backlink"`, `role~="doc-backlink"`, and a link with arrow-only text, then trims trailing white space.                                                                                                                                                             | `src/engine/sanitize.ts` (`isBacklink`)                             |
| Scrubber ticks | `chooseTicks`: section starts when 40 or fewer, else top-level contents entry starts when 40 or fewer, else none. The engine method is `tickFractions()`.                                                                                                                                                    | `src/engine/metadata.ts`                                            |
| Nested labels  | `Location.sectionLabel` is "<parent> · <entry>" (one level); `sectionEntry` and `sectionParent` hold the parts. `SectionTitle` renders the parts so the parent truncates first. Bookmarks, highlights, the export, and the search group headings use the joined label. `labelAtFraction` returns both parts. | `metadata.ts` (`tocParents`, `joinSectionPath`), `SectionTitle.tsx` |
| Download pages | `downloadBook` downloads once; if the response is HTML (by type or first byte) and not a ZIP, `findRefreshUrl` parses the first 512 kB with `DOMParser` and returns a same-origin `http(s)` URL from a refresh of 5 s or less. One more download with the same options follows; never a second step.         | `src/links/refresh.ts`, `src/links/download.ts`                     |

Measured in E2E (`e2e/nested.spec.ts`, Chromium, headless): the search for "the" in `nested.epub`
(4,369 matches in the book) stops at 1,000 results in about 1.4 to 1.9 s.

Labels stored before M13 keep the entry label alone; new bookmarks and highlights store the joined
label.

## Firefox in a real browser (M14)

Testing the Firefox package in Firefox 161 found two faults in the extension page CSP.
Both were invisible to the Chromium E2E suite.

| Fault                                                                  | Cause                                                                                                                | Fix                                                                                                                                                         |
| ---------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Every book blank; "TypeError: can't access property "head", e is null" | Firefox applies the inherited `frame-ancestors` to the `blob:` book frame. `'none'` and `'self'` both block it.      | Firefox build: `frame-ancestors moz-extension:`. Chrome and Edge keep `'none'`. A web page that frames the reader still gets `about:neterror?e=cspBlocked`. |
| Publisher styles missing (indents, centred headings)                   | The engine serves the book's stylesheets as `blob:` URLs; `style-src 'self' 'unsafe-inline'` blocks them in Firefox. | `style-src 'self' 'unsafe-inline' blob:` in all builds.                                                                                                     |

`extensionPageCsp(browser)` in `wxt.config.ts` builds the CSP; `scripts/verify-extension-artifacts.mjs`
checks the exact CSP of each package. As a second guard in every browser, `entrypoints/reader/main.tsx`
starts nothing when the page is not the top window (`src/frame-guard.ts`, unit-tested).

### Firefox smoke test

`FIREFOX_BIN=/path/to/firefox pnpm e2e:firefox`, after `pnpm build`. It is not part of `pnpm e2e` or
`pnpm check`. `e2e/firefox/smoke.mjs` unpacks the Firefox store ZIP, installs it as a temporary add-on
with `puppeteer-core` over WebDriver BiDi in a new temporary profile, and checks: install; the reader
loads; import; a position; the book's own stylesheet; page turns; search; reload; the confirm state;
a download from a CORS server; "needs access"; "file links not supported"; that a web page cannot frame
the reader; and no unexpected console error. Screenshots go to `test-results/firefox/`.

Workarounds for the remote protocol (all observed in Firefox 161): the pref
`extensions.webextensions.uuids` fixes the add-on UUID; BiDi refuses a direct navigation to a
`moz-extension:` page, so a local page links to the reader and the script clicks the link; scripting an
extension page needs `MOZ_REMOTE_ALLOW_SYSTEM_ACCESS=1`; BiDi refuses file input and real key and mouse
input on an extension page, so the script drops `File` objects, dispatches key events, and calls
`click()`; the book frame is not in the frame list, so the stylesheet check is a screenshot: a
generated book paints a green box from its own stylesheet and a blue box from an inline style (both
with `box-shadow`, which no theme overrides), and the script counts the pixels.

Evidence that the test catches both faults (Firefox 161, M14): with `style-src` without `blob:`, the
stylesheet check fails (green 0, blue 72,520 pixels); with `frame-ancestors 'none'`, four checks fail
(no position, no page turns, no download that opens). The fixed package passes 14 of 14.

## Icons and title-parent labels (M15)

- **Icons.** SPEC 6.7 asked for icons from M0; until M15 the manifest had none. `assets/palingo-mark.svg`
  holds the vector paths of the Palingo mark. `scripts/build-icons.mjs`
  (`pnpm icons`) renders it in the Playwright Chromium to `public/icons/icon-{16,32,48,96,128}.png`
  with a transparent background; the PNG files are committed and the build does not run the script.
  The manifest has `icons` (16, 32, 48, 128; the Firefox build also lists 96 for high-density
  displays) and `action.default_icon` (16, 32). The artifact check requires these entries and reads
  each PNG header for its size. `e2e/permissions.spec.ts` still finds no install warning.
  At 16 px the mark reads as a light upright shape on a gold bar in a navy tile; the cat's ears and tail
  do not show. The mark was not redrawn.
- **Title parent.** `tocParents(toc, bookTitle)` leaves out a parent whose label equals the book title
  after trimming, white-space collapse, NFKC, and case folding. Every nested label (bars, scrubber
  preview, search groups, bookmarks, highlights, export) comes from that map, so the rule holds
  everywhere.
