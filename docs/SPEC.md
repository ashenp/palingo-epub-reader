# EPUB Reader by Palingo — Specification v1

Status: approved for implementation. Date: 2026-11-27. Target version: 0.1.0.

This document is the authority for version 1. If the code and this document disagree, change the code or
ask for a change to this document. Do not add features that this document does not list.

## 1. Purpose

A browser extension that opens EPUB files on the user's device, immediately, with no account and no upload.
It is a free product. It has one commercial function: a link that sends the user to Palingo
(`app.palingo.pro`) to translate the book.

Success after 90 days in the stores: 2,000 or more users, and 20 or more visits to Palingo from the link.

### 1.1 Product principles

1. **Local only.** A book never leaves the device. The extension sends no data. From version 0.2 it makes
   one kind of network request: it downloads a book file from a link that the user chose to open
   (section 15).
2. **Complete without Palingo.** Reading, search, bookmarks, highlights, and export work with no Palingo
   connection. The store rejects an extension that only opens another website.
3. **Minimal permissions.** No host permission at installation. No install warning. Site access is
   optional, and the user grants it for each site (section 15).
4. **The book is the interface.** The controls stay out of the way of the text.
5. **Fix what the incumbents get wrong.** Store reviews of the present readers ask for: in-book search,
   bookmarks that work, a scroll mode that works, a dark mode, and "remember my last book".

### 1.2 Not in version 1

Accounts, sync, payments, analytics, error reporting, AI functions, translation inside the reader,
read-aloud, PDF, MOBI/AZW3/FB2/CBZ, DRM, OPDS catalogs, Firefox for Android, a popup, an options page.

Version 0.2 adds the opening of `.epub` links and `file://` links (section 15). Version 0.1.0 did not
have it.

## 2. Relation to the current Palingo extension

The main Palingo extension uses Plasmo 0.90, React 18, and Tailwind 3. This project keeps its
architecture shape and replaces the parts that are no longer maintained.

| Topic                     | Current extension                                                             | This project                     | Reason                                                                              |
| ------------------------- | ----------------------------------------------------------------------------- | -------------------------------- | ----------------------------------------------------------------------------------- |
| Platform                  | Manifest V3, Chrome + Edge + Firefox                                          | Same                             | —                                                                                   |
| Language, UI              | TypeScript, React, Tailwind, Radix                                            | Same, current major versions     | —                                                                                   |
| Framework                 | Plasmo 0.90.5                                                                 | **WXT 0.21** (Vite)              | Plasmo has had no release since 2025-05-17. WXT is maintained (0.21.5, 2026-10-26). |
| Entry points              | Convention-based files                                                        | Same idea: WXT `entrypoints/`    | —                                                                                   |
| Main surface              | Extension tab pages (`src/tabs/`)                                             | One extension tab page           | —                                                                                   |
| i18n                      | `_locales` for the manifest, `react-intl` for the UI, 11 locales              | Same                             | —                                                                                   |
| Design tokens             | `product-theme.css` RGB tokens, navy + gold + paper                           | Same values, Tailwind 4 `@theme` | —                                                                                   |
| Package manager           | pnpm, own lockfile                                                            | Same                             | —                                                                                   |
| Build outputs             | Local unpacked folder + Chrome, Edge, Firefox ZIP files + verification script | Same                             | —                                                                                   |
| Tests                     | Unit tests + Chrome for Testing E2E                                           | Vitest + Playwright (Chromium)   | Native to Vite; first-class extension support.                                      |
| Backend, sign-in, PostHog | Yes                                                                           | **None**                         | Product principle 1.                                                                |

## 3. Technology

Pin exact versions in `package.json` (no `^`). Commit the lockfile. Set `minimumReleaseAge: 10080`
(7 days) in `pnpm-workspace.yaml`, so that a version published in the last 7 days is not installed.
Versions below are the latest stable versions on 2026-11-27; use the newest version that passes the
7-day rule.

| Area                              | Choice                                                   | Version (2026-11-27) | Licence          |
| --------------------------------- | -------------------------------------------------------- | -------------------- | ---------------- |
| Extension framework               | `wxt` + `@wxt-dev/module-react`                          | 0.21.5 / 1.2.2       | MIT              |
| Bundler                           | `vite`                                                   | 8.3.x                | MIT              |
| UI library                        | `react`, `react-dom`                                     | 19.3.1               | MIT              |
| Language                          | `typescript`                                             | 7.0.2 (see note 1)   | Apache-2.0       |
| Styles                            | `tailwindcss` + `@tailwindcss/vite`                      | 4.3.x                | MIT              |
| Accessible primitives             | `radix-ui`                                               | 1.8.1                | MIT              |
| Icons                             | `lucide-react`                                           | 1.8x                 | ISC              |
| State                             | `zustand`                                                | 5.1.0                | MIT              |
| IndexedDB                         | `idb`                                                    | 8.0.4                | ISC              |
| UI messages                       | `react-intl`                                             | 12.x                 | BSD-3-Clause     |
| EPUB engine                       | `foliate-js`, vendored at commit `78914aef` (2026-05-01) | —                    | MIT              |
| ZIP writing (welcome book, tests) | `fflate`                                                 | 0.8.3                | MIT              |
| Fonts                             | `@fontsource-variable/newsreader`, `/literata`, `/inter` | 5.3.0                | OFL-1.1          |
| Lint + format                     | `@biomejs/biome`                                         | 2.6.x                | MIT / Apache-2.0 |
| Unit tests                        | `vitest` + `happy-dom`                                   | 5.1.x / 21.x         | MIT              |
| E2E tests                         | `@playwright/test`                                       | 1.65.x               | Apache-2.0       |

Runtime: Node 22 or later. Package manager: pnpm.

Notes:

1. If TypeScript 7 breaks WXT type generation or another tool, use TypeScript 6.0.3 and record the cause
   in `ARCHITECTURE.md`.
2. **Read the installed documentation before you write configuration.** WXT 0.21, Tailwind 4, Vite 8,
   React 19, and TypeScript 7 are newer than most examples. Use the package README files, the type
   definitions in `node_modules`, and the official documentation sites. Do not write configuration from
   memory.
3. No animation library. Use CSS transitions and the motion tokens in section 6.
4. Do not add a dependency that this table does not list, unless a requirement cannot be met without it.
   Record each addition and its reason in `ARCHITECTURE.md`.

### 3.1 EPUB engine decision

| Candidate            | Result       | Reason                                                                                                                                                                                                                                |
| -------------------- | ------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `foliate-js`         | **Selected** | Renders fully in the browser from a `File`. MIT. The engine of Foliate and Readest (26.7k stars, all platforms). Supports EPUB 2/3, fixed layout, CFI, search, an overlay for highlights, footnotes, vertical and right-to-left text. |
| `epubjs`             | Rejected     | Last release 0.3.93 on 2022-02-16. 519 open issues.                                                                                                                                                                                   |
| `@readium/navigator` | Rejected     | Maintained, but it needs a publication server to make the manifest. That breaks "local only".                                                                                                                                         |

Rules for the engine:

- The upstream README states that the API is not stable and that there are no releases. So: copy the
  repository at commit `78914aef` into `vendor/foliate-js/`. Do not use the `foliate-js` package on npm
  (its publisher is not the upstream author).
- Add `vendor/foliate-js/VENDOR.md` with the source URL, the commit, the date, the licence text, and a
  list of local changes (target: none).
- Delete the vendored files that version 1 does not use (PDF, MOBI, FB2, comic book, OPDS, dictionaries),
  if the engine loads them lazily and the build still passes. Record what you delete.
- Only `src/engine/` may import from `vendor/foliate-js/`. All other code uses the `BookEngine`
  interface (section 5.2). This makes a later engine change possible.

## 4. Manifest and security

- `manifest_version`: 3. Name and description from `_locales` (`extName`, `extDescription`).
- English name: `EPUB Reader by Palingo`. English description (132 characters maximum):
  `Open EPUB books instantly on your device. Search, bookmarks, highlights, notes export. No account, no upload.`
- `action` with no popup. A click opens the reader tab. If a reader tab is open, focus it. Do this
  without the `tabs` permission: the background sends a runtime message; an open reader page answers and
  focuses its own tab; with no answer, the background creates the tab.
- Permissions: `storage`, `unlimitedStorage`. No `host_permissions`. No content scripts. No
  `web_accessible_resources`.
- Extension page CSP (make it as strict as the engine permits; this is the starting point):
  `default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' blob: data:; font-src 'self' blob: data:; media-src 'self' blob: data:; frame-src 'self' blob:; connect-src 'self' blob: data:; object-src 'none'; base-uri 'none'; form-action 'none'`
  The CSP must block scripts in a book and must block every remote resource that a book refers to.
- Final extension page CSP (version 0.2, after M14), per browser:
  - Chrome and Edge: `default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline' blob:; img-src 'self' blob: data:; font-src 'self' blob: data:; media-src 'self' blob: data:; frame-src 'self' blob:; connect-src 'self' blob: data: http: https: file:; object-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'`
  - Firefox: the same, with `frame-ancestors moz-extension:` in place of `frame-ancestors 'none'`.
    Firefox applies the inherited `frame-ancestors` to the `blob:` book frame, so `'none'` and
    `'self'` blank every book; `moz-extension:` lets the book render and still blocks a web page that
    frames the reader.
  - `style-src` includes `blob:` in all builds: the engine serves the publisher's stylesheets as
    `blob:` URLs, and Firefox blocks them without it.
- Second guard against framing, in all browsers: the reader page renders nothing and starts nothing
  when it is not the top window (`window.top !== window.self`).
- Firefox: add-on ID `epub-reader@palingo.pro`, `strict_min_version` `140.0`,
  `data_collection_permissions: { "required": ["none"] }`.
- Chrome: set `minimum_chrome_version` to the lowest version that has every API in use.
- No credentials, keys, or tokens exist in this project. Do not add a `key` to the store manifest.

## 5. Architecture

### 5.1 Layout

```
entrypoints/
  background.ts            action click -> open or focus the reader tab
  reader/                  index.html + main.tsx: the single page (shelf and reader)
src/
  engine/                  BookEngine interface + the foliate-js adapter (only importer of vendor/)
  library/                 IndexedDB repository, import pipeline (hash, metadata, cover)
  annotations/             bookmark + highlight repository, Markdown export (pure function)
  settings/                settings schema, defaults, migration, storage
  palingo/                 Palingo link builder (pure function)
  i18n/                    react-intl provider, messages/<locale>.ts, locale resolution
  ui/                      design-system components on Radix + Tailwind tokens
  features/shelf/          shelf screen
  features/reader/         reader screen
  styles/                  theme.css (tokens), fonts.css
vendor/foliate-js/         pinned engine copy + VENDOR.md
content/welcome-book/      sources of the welcome book, one text file per locale
public/_locales/<locale>/  messages.json (extension name and description only)
scripts/                   build-welcome-book, build-extension, verify-extension-artifacts
e2e/                       Playwright tests + fixture generators
docs/                      SPEC.md (this file)
```

Routing: hash routes on the one page. `#/` is the shelf. `#/book/<bookId>` is the reader. Browser Back
goes from the reader to the shelf. No router library.

### 5.2 `BookEngine` interface

The adapter exposes, as a minimum: open a `Blob` and return metadata, table of contents, and cover;
mount into an element; go to a CFI, a table-of-contents target, or a fraction; next and previous;
apply appearance settings without a reload of the book; search as an async iterator that can be
cancelled; a relocate event with CFI, fraction, section label, and page counts; a selection event with
CFI, text, and screen rectangle; draw and remove highlights; destroy. Write the interface in
`src/engine/types.ts` with doc comments. Unit-test the adapter's pure parts.

### 5.3 Data

IndexedDB database `palingo-epub-reader`, version 1, through `idb`:

| Store         | Key         | Fields                                                                                                                                                                                                                                |
| ------------- | ----------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `books`       | `id`        | `id` (first 32 hex characters of the SHA-256 of the file), `title`, `author`, `language`, `fileName`, `size`, `cover` (Blob, 600 px high maximum, or none), `addedAt`, `lastOpenedAt`, `progress` (`cfi`, `fraction`, `sectionLabel`) |
| `files`       | `bookId`    | `blob` (the original file, unchanged)                                                                                                                                                                                                 |
| `annotations` | `id` (UUID) | `bookId` (indexed), `type` (`bookmark` or `highlight`), `cfi`, `text` (2,000 characters maximum), `note`, `color`, `sectionLabel`, `createdAt`, `updatedAt`                                                                           |

- Settings go in `browser.storage.local` under one key, with a schema version and a migration function.
- A second import of the same file opens the existing book. It does not make a copy.
- "Remove" deletes the book, its file, and its annotations after one confirmation dialog.
- Ask for persistent storage (`navigator.storage.persist()`) after the first import.
- Save the reading position on each relocate event, debounced to 500 ms, and on page hide.
- Every repository function is async and has unit tests against `fake-indexeddb` or the Vitest browser
  equivalent.

### 5.4 Functions

**Shelf**

- Add books: the "Add books" button (file picker, multiple files, `.epub`) and drag-and-drop anywhere
  on the page. Show import progress for each file. Show a clear, localized error for a file that is not
  an EPUB, is damaged, or has DRM; the other files continue.
- "Continue reading": the book opened last, with its progress.
- Grid of all books: cover, title, author, progress percentage. Sort by last opened (default), date
  added, title, author. Filter by title or author as the user types.
- Item menu: Open, Translate in Palingo, Book details, Export notes, Remove.
- A book with no cover gets a generated typographic cover (section 6.5).
- Empty state with "Add books" and "Read the welcome book".

**Reader**

- Layout modes: Paginated (default) and Scrolled. Columns in paginated mode: Auto (default; two pages
  when the viewport is wide), 1, 2.
- Page turn: left and right keys, Space and Shift+Space, Page Up and Page Down, a click on the left or
  right 20% of the page, and the mouse wheel or trackpad. Scrolled mode scrolls continuously through
  the chapter and continues into the next chapter.
- Contents panel with three tabs: Contents (nested table of contents, current chapter marked),
  Bookmarks, Highlights. A click goes to the position.
- Search in the full book: results grouped by chapter, each with an excerpt and the match marked.
  Search runs without blocking the page, and a new query or a close cancels the running search at
  once. Enter and Shift+Enter go to the next and previous result. Between the first key press and the
  end of a search, the status shows the searching state, never "No results". A search stops at 1,000
  matches and shows at most 1,000 rows; the status then says that these are the first 1,000 results
  and that more letters narrow the search.
- Bookmark the current position (button and `B`). A bookmarked page shows a ribbon mark in the top
  right corner.
- Highlights: select text, then choose one of four colours. Add or edit a note. Change the colour or
  delete from the popover of an existing highlight. Copy the selection.
- Export notes: one Markdown file for each book (section 5.5), as a download and as "Copy as Markdown".
- Appearance: theme, font, font size, line height, page margins, text alignment (publisher or
  justified), hyphenation, layout mode, columns. Each change applies in less than 100 ms and keeps the
  reading position.
- Progress: a thin scrubber with chapter tick marks; chapter name; page in chapter; percentage of the
  book. Dragging the scrubber shows a preview label (chapter and percentage) before release. The
  scrubber shows at most about 40 ticks: the section starts when they fit, else the starts of the
  top-level contents entries, else no ticks.
- Chapter name: when the current contents entry has a parent, show "<parent> · <entry>" (for example
  "Book Four · XI"), with one level of parent only. This applies to the top bar, the bottom bar, the
  scrubber preview, the bookmark label, and the Markdown export heading. When space is short, the
  parent truncates (with an ellipsis) first. When the parent label equals the book title (after
  trimming and case folding), leave the parent out everywhere: Standard Ebooks nests every chapter
  under the title.
- Footnotes and endnote links open in a popover. The popover leaves out backlinks: elements with
  `epub:type~="backlink"` or `role~="doc-backlink"`, and a link whose text is only an arrow (↩, ↩︎). Internal links work, with a "Back" action to the
  previous position. External links open in a new tab only after the user clicks, with
  `rel="noopener noreferrer"`.
- Focus: `F` toggles full screen. `?` opens the keyboard shortcut list. `Esc` closes the top layer.
- Opens at the saved position. A book that the store cannot find shows a "not found" state with a link
  to the shelf.
- Right-to-left books, vertical text, and fixed-layout books render correctly (the engine supports
  them). The appearance controls that do not apply to a fixed-layout book are disabled, with a reason.

**Palingo link**

- Places: the reader top bar ("Translate"), the shelf item menu, and the last chapter of the welcome
  book.
- URL: `https://app.palingo.pro/ebook/?utm_source=palingo-epub-reader&utm_medium=extension&utm_campaign=translate-book&utm_content=<place>`,
  where `<place>` is `reader-toolbar`, `shelf-menu`, or `welcome-book`. No book data goes in the URL.
- The first click opens a dialog that says: Palingo is a separate web app; it opens in a new tab; the
  user adds the book there; this reader sends nothing. It has "Open Palingo", "Cancel", and "Do not
  show this again".

**Welcome book**

- A short EPUB that this project writes (four chapters: reading, search and bookmarks, highlights and
  export, translate with Palingo). It is the onboarding, and it is an E2E fixture.
- `scripts/build-welcome-book.mjs` builds one EPUB for each of the 11 locales from
  `content/welcome-book/`. The reader opens the one for the active UI locale.
- It is valid EPUB 3 with a navigation document, a cover, one footnote, and one internal link.
- The welcome book is not added to the shelf until the user opens it. The user can remove it.

### 5.5 Markdown export format

```markdown
---

title: "Book title"
author: "Author name"
exported: 2026-11-27
highlights: 3
bookmarks: 1
---

# Book title

_Author name_

## Chapter name

> The highlighted text.

A note that the user wrote.

> A second highlight, with no note.

## Bookmarks

- Chapter name — 42%
```

Rules: positions in book order; one `##` heading for each chapter that has highlights; YAML strings
escaped; line breaks in a highlight kept inside the block quote; file name `<title> - notes.md` with
characters that a file system forbids removed. The export function is pure and has unit tests.

## 6. Design

The design language is Palingo's "editorial paper": a quiet page, serif type for the book and for
headings, navy for the one primary action, gold for small accents, thin lines in place of heavy boxes.
The quality target is a printed book and a well-made reading app, not a utility panel.

### 6.1 Rules

1. One primary (navy) button on a screen. All other actions are quiet (ghost or text).
2. Gold is an accent: progress, the bookmark ribbon, the active tab line, focus. Never a large area.
3. Surfaces are flat paper with a 1 px line. Use a shadow only for a thing that floats (cover, popover,
   dialog).
4. Nothing moves the text. Panels, popovers, and bars lie over the page. Opening a panel must not
   change the layout of the book or lose the reading position.
5. Icons: Lucide, 1.5 px stroke, 18 px in bars and 16 px in menus. Each icon-only button has a
   localized tooltip that also shows its shortcut key.
6. Text in the UI uses `text-wrap: balance` for headings and `text-wrap: pretty` for paragraphs.
7. No emoji, no gradients, no glass effect except the reader bars (section 6.6), no drop caps added by
   the reader.

### 6.2 Tokens

Define tokens once in `src/styles/theme.css` with Tailwind 4 `@theme` and CSS variables. Switch them
with `data-theme` on `<html>`. Components use tokens only; no hexadecimal colour in a component.

| Token                         | Paper     | Sepia     | Night     | Black     |
| ----------------------------- | --------- | --------- | --------- | --------- |
| `page` (app background)       | `#F7F6F2` | `#EFE6D2` | `#0C1626` | `#000000` |
| `paper` (surface, book page)  | `#FFFEFA` | `#F6EEDC` | `#0F1B2D` | `#000000` |
| `wash` (hover, quiet fill)    | `#F3F0E8` | `#EADFC8` | `#16263E` | `#111111` |
| `line`                        | `#DEDBD3` | `#D8CBB0` | `#24344D` | `#1F1F1F` |
| `line-strong`                 | `#C8C1B2` | `#C2B291` | `#34476A` | `#2E2E2E` |
| `ink` (UI text)               | `#102B51` | `#3B2F1E` | `#E8E4DA` | `#D9D5CB` |
| `body` (book text)            | `#1C2433` | `#3B2F1E` | `#D6D2C8` | `#BDB9B0` |
| `muted`                       | `#6D7583` | `#7A6A50` | `#9AA3B2` | `#8C8A84` |
| `primary` (button fill)       | `#12305A` | `#12305A` | `#F7F6F2` | `#F7F6F2` |
| `on-primary`                  | `#FFFEFA` | `#FFFEFA` | `#12305A` | `#12305A` |
| `accent` (gold, not for text) | `#D2AD68` | `#B98A3A` | `#D2AD68` | `#D2AD68` |
| `accent-text` (gold for text) | `#9A7030` | `#7F5A1F` | `#D2AD68` | `#D2AD68` |

- Check each text pair: 4.5:1 minimum for UI text, 7:1 minimum for book text. Correct a value that
  fails and record the change.
- Theme setting: System (default; Paper or Night from `prefers-color-scheme`), Paper, Sepia, Night,
  Black. One setting controls the UI and the book page, so the two always agree.
- Highlight colours: gold `#F2D58A`, rose `#F4B8B0`, sage `#BFD9B4`, sky `#B5D3EE`. On Paper and
  Sepia draw them with `mix-blend-mode: multiply`. On Night and Black draw them at 35% opacity with
  `screen`. Text under a highlight must keep 4.5:1 contrast.
- Radius: 4, 8, 16, 24, full. A nested box uses (outer radius − padding), 4 minimum.
- Spacing: a 4 px grid.
- Shadow, three levels (ink-tinted on light themes, black on dark themes):
  `0 1px 2px / 4%`; `0 1px 2px / 4%, 0 16px 40px -24px / 22%`; `0 2px 4px / 6%, 0 24px 48px -16px / 28%`.
- Motion: 150 ms (hover, press), 250 ms (panels, page turn), 350 ms (dialogs). Ease-out
  `cubic-bezier(0.22, 1, 0.36, 1)`. Animate only `transform` and `opacity`. With
  `prefers-reduced-motion: reduce`, remove movement and keep a 100 ms fade.

### 6.3 Type

- Bundle the fonts in the extension. No remote font. Include the Latin, Latin Extended, and Vietnamese
  subsets. Use the system fonts for Chinese, Japanese, and Korean, with a serif stack for each
  language (`:lang()` rules, as Palingo does).
- UI: Inter Variable. 13 px for controls and metadata, 14 px for menus and body, 16 px for dialogs.
- Display: Newsreader Variable. Shelf heading 32 px / 40 px, weight 500. Book titles on the shelf
  15 px / 20 px, weight 500. The title in the "Continue reading" block 28 px / 34 px.
- Book text font choices: Publisher (the book's own fonts), Newsreader (default), Literata, Inter,
  System serif, System sans.
- Book text defaults: 18 px (range 14–28, step 1), line height 1.6 (range 1.3–2.0), maximum line
  length 68 characters in one-column mode, left-aligned with hyphenation on.
- Use tabular figures for page numbers and percentages. Format numbers and percentages with the
  active UI locale.

### 6.4 Shelf

- Width 1,120 px maximum, centred, 32 px side padding (16 px below 640 px).
- Top bar, 64 px, no background change on scroll except a 1 px line: the Palingo mark (28 px) and
  "EPUB Reader" in Newsreader on the left; filter field, sort menu, and the navy "Add books" button
  on the right.
- "Continue reading" block: cover (2:3, 148 px wide, shadow level 2) on the left; label in gold small
  capitals, title, author, a 2 px progress line with percentage, and a quiet "Continue" button on the
  right. The full block is one link target.
- Grid: `repeat(auto-fill, minmax(148px, 1fr))`, 40 px row gap, 28 px column gap. Each item: cover
  (2:3, radius 4, 1 px line, shadow level 2), then title (2 lines maximum), author (1 line, muted),
  progress (muted, tabular). Hover and focus: the cover rises 2 px to shadow level 3 in 150 ms, and
  the item menu button shows.
- Drag over the page: a 2 px dashed `accent` frame inset 12 px, and a centred "Drop to add" label.
  The grid does not move.
- Import progress and results show in a quiet list at the bottom right. It does not cover the grid
  heading and it can be dismissed.
- Empty state: centred; the Palingo cat mark at 96 px; a Newsreader heading; one sentence; the navy
  "Add books" button; a text link "Read the welcome book"; a small line "Books stay on this device."

### 6.5 Generated cover

For a book with no cover image: a 2:3 tile, fill `#12305A`, a 1 px `#D2AD68` rule inset 10 px, the
title in Newsreader 500 in `#F7F6F2` (4 lines maximum, centred, balanced), the author in Inter 11 px
small capitals in `#D2AD68` at the bottom. Choose one of three fills (navy `#12305A`, deep green
`#1F3B2F`, oxblood `#4A1F24`) from the book ID, so the same book always gets the same cover.

### 6.6 Reader

- The page fills the window in the `paper` colour. In one-column mode the text block is centred. In
  two-page mode a 1 px `line` rule marks the gutter.
- Top bar, 48 px, over the page: `paper` at 88% opacity with a 12 px backdrop blur and a 1 px bottom
  line. Left: back arrow, then the book title (Newsreader 15 px) and the chapter name (Inter 13 px,
  muted), each truncated on one line. Right: Contents, Search, Bookmark, Appearance ("Aa"), the
  "Translate" text button (ink text with a 2 px gold underline, not a filled button), and a More menu
  (full screen, book details, export notes, keyboard shortcuts).
- Bottom bar, 40 px, same material: the scrubber (2 px track in `line`, fill in `accent`, chapter
  ticks) with the chapter name and page in chapter on the left and the percentage on the right.
- Bars hide after 2.5 seconds with no pointer movement while the user reads, and return on pointer
  movement, on any key that is not a page-turn key, or on a click in the middle of the page. They stay
  visible while a panel, popover, or menu is open, and while keyboard focus is in a bar. In Scrolled
  mode the bars hide on scroll down and return on scroll up.
- Contents and search panel: 340 px, from the left, over the page, `paper` fill, 1 px line, shadow
  level 3, 250 ms slide. Tabs with a 2 px gold line under the active tab. Table-of-contents rows are
  36 px high; nested levels indent 16 px; the current chapter has `ink` weight 600 and a gold dot.
- Appearance popover: 320 px, anchored to "Aa". Rows in this order: theme (four round swatches, 28 px,
  the active one with a 2 px gold ring), font (menu), size (A− / value / A+), line height (slider),
  margins (Narrow / Medium / Wide), layout (Paginated / Scrolled), columns (Auto / 1 / 2), justify
  (switch), hyphenation (switch).
- Selection popover: above the selection (below when there is no room), 8 px radius, shadow level 3:
  four colour dots (20 px), then Note, then Copy. It never covers the selected text.
- Note editor: a small popover with a text area (Newsreader 15 px), "Save" and "Delete note". Saved on
  blur and on `Cmd/Ctrl+Enter`.
- Bookmark ribbon: a 14 px × 22 px `accent` ribbon at the top right of the page when the page has a
  bookmark.
- Page turn in paginated mode: a 250 ms horizontal slide (the engine's animation). No page-curl effect.
- Minimum window width 360 px. Below 640 px: one column, the panel takes the full width, the top bar
  moves the chapter name out, and "Translate" moves into the More menu.

### 6.7 Icon and brand

- Use the Palingo mark (a cat on a gold book, navy tile) stored in `assets/palingo-mark.svg`.
- Make the 16, 32, 48, and 128 px icons from that SVG. Use the tile-free mark inside the UI where it
  sits on `page`.
- Done in M15: `assets/palingo-mark.svg` is committed in the repository, so the
  build is self-contained. `pnpm icons` renders `public/icons/icon-<size>.png`
  (16, 32, 48, 96, 128) in the Playwright Chromium; the PNG files are committed. The manifest has
  `icons` (16, 32, 48, 128; Firefox also 96) and `action.default_icon` (16, 32) in all builds. The
  store icon is `public/icons/icon-128.png`.

## 7. Internationalization

- Locales: `en`, `zh_CN`, `zh_TW`, `ja`, `ko`, `es`, `fr`, `de`, `pt_BR`, `vi`, `id` (the same 11 as
  the current extension).
- No user-visible text in components. Every string is a `react-intl` message with a stable ID, present
  in all 11 catalogs. Do not use English text as a placeholder translation.
- This includes tooltips, accessible labels, empty states, errors, dialogs, the shortcut list, and the
  generated-cover fallback text ("Unknown author").
- Use complete messages with interpolation and ICU plurals. Do not join translated fragments.
- Default UI locale: the browser UI language, mapped to one of the 11, English as the fallback. The
  More menu has a language setting; a change updates the full page at once, with open dialogs.
- Dates, numbers, and percentages use the active UI locale.
- Book content, titles, and author names are never translated.
- A unit test fails when a catalog lacks a key, has an extra key, has an empty value, or has a value
  equal to the English value for a key that is not on an explicit allow-list (for example "EPUB",
  "Palingo", "Markdown").

## 8. Accessibility

- All functions work with the keyboard. Visible focus: a 2 px `accent` ring with a 2 px offset.
- Radix primitives for dialog, popover, menu, tabs, slider, switch, and tooltip, so that focus
  management and ARIA roles are correct.
- The reader announces chapter changes and search result counts through a polite live region.
- UI targets are 32 px minimum on desktop, 40 px below 640 px width.
- The page works at 200% browser zoom and in `forced-colors` mode.

Keyboard shortcuts: `←` `→` `Space` `Shift+Space` `PageUp` `PageDown` (pages); `Home` `End` (start and
end of book); `T` contents; `/` or `Cmd/Ctrl+F` search; `B` bookmark; `A` appearance; `F` full screen;
`[` `]` font size; `?` shortcut list; `Esc` close. Shortcuts do not fire while focus is in a text
field.

## 9. Performance budgets

Measure on the development Mac with the production build. Record the results in the completion report.

| Measure                                         | Budget                                                    |
| ----------------------------------------------- | --------------------------------------------------------- |
| Shelf visible after the tab opens (20 books)    | 300 ms                                                    |
| First page visible after a click on a 5 MB book | 1,000 ms                                                  |
| Page turn                                       | 1 animation frame to start; no dropped frame in the slide |
| Appearance change applied                       | 100 ms                                                    |
| Import of a 5 MB book (hash, metadata, cover)   | 1,500 ms                                                  |
| Chrome ZIP size without fonts / with fonts      | 600 kB / 1.6 MB                                           |

Load the reader screen and the engine with a dynamic import, so the shelf does not pay for them.

## 10. Tests and verification

- `pnpm check` = Biome (lint + format check), TypeScript (`--noEmit`, strict, no unused symbols),
  Vitest, production build for Chrome, and the artifact verification script. It must pass with no
  warning that this project causes.
- Unit tests (Vitest): library repository, import pipeline (valid, damaged, not an EPUB, duplicate),
  annotations repository, Markdown export, settings migration, Palingo link builder, locale
  resolution, catalog parity, welcome-book builder (the output is a valid EPUB container: `mimetype`
  first and stored, `META-INF/container.xml`, package document, navigation document).
- E2E tests (Playwright, Chromium with the built extension loaded, a new profile for each run):
  1. Empty shelf, then open the welcome book.
  2. Add a book with the file picker; add two books by drag-and-drop; a damaged file shows an error
     and the good file is added.
  3. Turn pages with keys and clicks; reload; the position is the same.
  4. Contents panel navigation; scrubber navigation.
  5. Search finds a known word, and Enter moves through the results.
  6. Bookmark; highlight in two colours; add a note; reload; all are present.
  7. Export notes: the Markdown text equals the expected text.
  8. Each theme, Scrolled mode, two-column mode, font size change: the position holds.
  9. UI locale `fr` and `zh_TW`: no English or Simplified Chinese text remains on the shelf, in the
     reader bars, or in the dialogs.
  10. Palingo link: the first-click dialog, and the exact URL of the new tab.
  11. Privacy: the full run makes **zero** requests to any origin other than the extension, apart
      from the Palingo tab in test 10. A book that refers to a remote image and has a script makes no
      request and runs no script.
  12. No console error or unhandled rejection in any test.
- Fixtures are generated by scripts in `e2e/fixtures/`: a plain book, a book with no cover, a book
  with footnotes and internal links, a right-to-left book, a 300-chapter book of about 5 MB, a damaged
  ZIP, a book with a remote image and a script. Do not add any third-party book to the repository.
- Each E2E run saves screenshots to `test-results/screenshots/` (ignored by git) at 1440×900 and
  390×844: empty shelf, shelf with books, reader in each theme, contents panel, search panel,
  appearance popover, selection popover, note editor, Palingo dialog, and the `fr` and `zh_TW` shelf.
  These are the evidence for the design review.

## 11. Build outputs

`pnpm build` runs `scripts/build-extension.mjs` and produces:

- `build/chrome-mv3-local/` — unpacked, for local loading and E2E.
- `build/palingo-epub-reader-chrome-web-store-<version>.zip`
- `build/palingo-epub-reader-edge-add-ons-<version>.zip`
- `build/palingo-epub-reader-firefox-add-ons-<version>.zip`
- `build/palingo-epub-reader-firefox-source-<version>.zip` — the source package for Mozilla review.

`scripts/verify-extension-artifacts.mjs` checks each output: manifest version 3; the permission list
is exactly `storage` and `unlimitedStorage`; no host permissions; no content scripts; the CSP is
present; all 11 `_locales` folders exist with both keys; the Firefox manifest has the add-on ID and
`data_collection_permissions`; no `http://` or `https://` URL exists in the built JavaScript other
than `https://app.palingo.pro/ebook/` and URLs inside licence comments; no source map; the ZIP sizes
meet section 9.

This task does not publish to any store.

## 12. Repository standards

- `README.md`: what the product is, how to install, run, test, build, and load the unpacked extension.
- `ARCHITECTURE.md`: the module boundaries of section 5, the data model, the engine adapter, and each
  decision that differs from this specification with its reason.
- `THIRD_PARTY_NOTICES.md`: foliate-js (MIT) and the three fonts (OFL-1.1), with licence texts.
- `package.json`: `"private": true`, version `0.1.0`.
- Write documentation and commit messages in short, direct sentences, active voice, one term for one
  concept.
- Git: initialize the repository, add a `.gitignore`, and make one commit for each milestone. Do not
  add a remote. Do not push.

## 13. Milestones

Do the milestones in order. A milestone is complete when its checks pass. Commit after each one.

| #   | Milestone                                            | Complete when                                                                                                                                                                                                                                                                                                    |
| --- | ---------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| M0  | Project scaffold and engine proof                    | WXT + React + Tailwind 4 build passes; the vendored engine shows the first page of a generated EPUB in the extension tab under the CSP of section 4, in Chromium, proven by one Playwright test. **If the engine cannot run under an MV3 extension page, stop and report; do not continue with another engine.** |
| M1  | Design system, shelf, library                        | Tokens, fonts, UI components, IndexedDB repository, import, shelf screen with all states, generated covers.                                                                                                                                                                                                      |
| M2  | Reader core                                          | Layout modes, page turn, contents, progress and scrubber, appearance, themes, position restore, shortcuts, footnotes, links.                                                                                                                                                                                     |
| M3  | Search and annotations                               | Search, bookmarks, highlights, notes, Markdown export.                                                                                                                                                                                                                                                           |
| M4  | Languages, welcome book, Palingo link, accessibility | 11 catalogs with the parity test, 11 welcome books, the link and its dialog, section 8.                                                                                                                                                                                                                          |
| M5  | Outputs and proof                                    | Section 11 outputs, the verification script, the full E2E suite with screenshots, section 9 measurements, the documents of section 12.                                                                                                                                                                           |

## 14. Completion report

Report these items, and separate observed results from assumptions:

1. The milestone reached and the commit of each milestone.
2. The output of `pnpm check` and of the E2E run (pass and fail counts; the failures in full).
3. The measured values for section 9.
4. Each difference from this specification, with the reason.
5. Each dependency added outside section 3, with the reason.
6. Known defects and the work that remains.

## 15. Version 0.2: open books from links

Status: approved for implementation. Date: 2026-11-27. Target version: 0.2.0.

### 15.1 Purpose

The largest reader in the stores opens an EPUB link directly from a web page. Version 0.1.0 cannot do
this: the user must download the file and add it by hand. Version 0.2 opens a book from an `http(s)`
link and from a `file://` link. It keeps the position of this product: no site access at installation,
and no install warning.

Terms in this section:

- **Book link:** a URL that the user asks the extension to open as a book.
- **Site access:** the optional host permission for one origin, or for all sites.
- **File access:** the browser setting "Allow access to file URLs" for this extension.

### 15.2 Rules

1. The extension downloads a book only after a user action on that link, or from a site for which the
   user turned on automatic opening.
2. The extension sends nothing except the download request for the book link. No analytics. No referrer
   (`referrerPolicy: 'no-referrer'`).
3. A downloaded book goes through the same import as a local file: hash, duplicate check, parse, store.
   A duplicate opens the existing book and keeps its position.
4. Book content stays untrusted. The content filter and the CSP of section 4 do not change, except for
   the changes that this section lists.
5. No site access is requested at installation. Each request for site access comes from a user click
   and names the site.
6. No content script. No `tabs`, `webNavigation`, `webRequest`, `downloads`, or `scripting` permission.
   No `<all_urls>` in `host_permissions`.

### 15.3 Entry points

| # | Entry point | Behaviour |
| --- | --- | --- |
| A | Context menu on a link: "Open in EPUB Reader" | All browsers. Opens the reader tab at the open route with the link URL. |
| B | "Open from link" in the shelf (in the "Add books" control) | A dialog with one URL field. Accepts `http://`, `https://`, and `file://` URLs. |
| C | Automatic opening | Optional, off by default. A navigation to a book link on a site with site access goes to the reader, not to a download. |
| D | `file://` links | Entry points A and B work for `file://` URLs when file access is on. Chrome and Edge only. |

Route: `#/open?url=<encoded URL>`. The route accepts only `http:`, `https:`, and `file:` URLs. It shows
a full-page state in the design language of section 6: the host name and file name, a progress bar
during the download (determinate when the server gives a length), and one of the result states below.
On success it replaces itself with `#/book/<bookId>` (so Back does not download again).

### 15.4 Download flow

1. Reject a URL with another scheme, or longer than 4,096 characters. Then, before any request or
   file read, decide the arrival (15.7). An untrusted arrival that the rules of
   15.7 do not allow shows the confirm state and makes no request. The steps below start only for a
   trusted arrival or an allowed untrusted arrival.
2. For `http(s)`: try the download. If the browser refuses it for cross-origin reasons and the extension
   has no site access for that origin, show the state "EPUB Reader needs access to <host> to download
   this book" with one button. The button requests site access for that origin only
   (`permissions.request` with `origins: ['<scheme>://<host>/*']`), then tries again.
3. Send cookies with the request (`credentials: 'include'`) only when the extension has site access
   for the origin and 15.7 allows cookies for the arrival, so that a book behind a sign-in on that site
   (for example a personal library server) downloads. Without site access, send no cookies. Follow redirects. If a redirect goes to
   another origin without site access, treat it as step 2 for that origin.
4. Limits: 300 MB maximum; stop with an error above it (check `Content-Length` first, then count bytes).
   Time limit: 30 s with no data received. The user can cancel; cancel aborts the request.
5. Do not trust the URL suffix or the `Content-Type`. The existing ZIP and EPUB checks decide. An HTML
   page (for example a sign-in page) gives the state "This link did not return an EPUB book".
   Exception, a download page: when the response is HTML (not a ZIP), read at most 512 kB as text and
   parse it with `DOMParser` (never render it, never run it). If it has a `meta http-equiv="refresh"`
   with a delay of 5 s or less, and its URL resolves to the same origin as the response with an
   `http(s)` scheme, download that URL once, with the same credentials mode and the same limits.
   Follow one such step only. This applies to trusted and untrusted arrivals, because the origin does
   not change. Every other HTML response gives the "not an EPUB" state.
6. File name: from `Content-Disposition` when present, else the last path segment, else `book.epub`.
7. For `file://`: if file access is off, show how to turn it on (the browser's extension details page;
   give the steps as text, and a button that copies the settings address when the browser does not let
   an extension open it). On Firefox show "Firefox does not let extensions read local file links. Add
   the file with Add books."
8. States: checking, confirm, downloading, needs site access, needs file access, not an EPUB, DRM, damaged, too large,
   network error (with the HTTP status when there is one), cancelled. Each state has a "Back to library"
   action. Network and access states also have "Try again". After a download without cookies in mode
   "On all sites" (15.7), the states HTTP 401, HTTP 403, and "not an EPUB" also have "Try again signed in
   to <host>": the click repeats the download with cookies.

### 15.5 Automatic opening (entry point C)

- Setting "Open EPUB links automatically" in a new "Links" dialog, reached from the shelf. Values:
  off (default), "On sites I allow" (a list; each row has a remove control that also removes the site
  access), "On all sites" (requests site access for all sites in one browser prompt; the dialog states
  what this permission means before the request).
- The context menu flow offers "Always open EPUB links from <host>" after a successful download that
  needed site access.
- Match a navigation of the main frame to a URL whose path ends in `.epub`, and the known suffix forms
  `.epub3`, `.epub.images`, `.epub3.images`, `.epub.noimages` (a query string may follow).
- Preferred mechanism: `declarativeNetRequest` dynamic redirect rules with the
  `declarativeNetRequestWithHostAccess` permission, limited to the origins that have site access.
- If the redirect needs the reader page to be web-accessible, restrict it as far as the platform
  permits, and add `frame-ancestors 'none'` to the extension page CSP so that no web page can frame the
  reader.
- When the user removes site access in the browser settings, remove the matching rules
  (`permissions.onRemoved`).
- Automatic opening of a `file://` navigation: do it only if the feasibility gate (15.8) shows a
  mechanism that needs no new permission warning. Otherwise entry points A and B are the `file://`
  support, and the report states this.

### 15.6 Manifest changes

- Add `contextMenus` (Firefox: `menus` if the framework needs it) and
  `declarativeNetRequestWithHostAccess`.
- Add `optional_host_permissions` for all `http` and `https` sites. Add the `file://` pattern in the
  form that gives file access with no install warning (the gate decides whether it is optional or
  required).
- Confirm for Chrome, Edge, and Firefox that the installation shows **no permission warning**. If any
  added entry causes a warning, do not ship it: stop and report the entry and the warning text.
- Firefox `data_collection_permissions` stays `{ "required": ["none"] }`: a download of a file that the
  user chose is not data collection. If the Firefox policy text says otherwise, stop and report.
- Update `scripts/verify-extension-artifacts.mjs` to the new exact permission set, and keep every
  other check. Version `0.2.0`.

### 15.7 Security

- The open route is an input from untrusted pages (a web page can make a link to it once the reader is
  web-accessible). It must not act on anything except a download of the given URL under the rules
  above. It never runs, renders, or stores a response that is not a valid EPUB.
- Trusted arrival: the user chose the link inside the extension.
  - Context menu (entry point A): the background makes a one-time random token, stores it with the URL
    in `storage.session` for 60 s, and opens `#/open?t=<token>&url=<encoded URL>`. The reader checks the
    token against the stored URL and deletes it. A token works once only.
  - "Open from link" dialog (entry point B): the reader marks the navigation as trusted in memory. The
    URL carries no token.
  - A click on "Open book" in the confirm state, or on the site-access button of the "needs access"
    state, makes the arrival trusted.
  - A trusted arrival downloads at once. It sends cookies only with site access for the origin.
- Untrusted arrival: every other load of the route (a redirect rule, a link or a script on a web page,
  a reload, a pasted address). Apply the first rule that matches:
  1. The mode is "On sites I allow" or "On all sites", the URL has a book path (15.5), its origin is
     in the automatic site list, and the extension has site access for it: download with cookies.
     With the mode "Off", no untrusted arrival downloads: every one gets the confirm state.
  2. The mode is "On all sites" with site access, and the URL has a book path: download without
     cookies (`credentials: 'omit'`). After HTTP 401, HTTP 403, or "not an EPUB", offer "Try again
     signed in to <host>" (15.4 step 8).
  3. The URL is `file:`, the mode is "On all sites", file access is on, and the URL has a book path:
     read the file.
  4. Otherwise: make no request and read no file. Show the confirm state "Open this book?" with the
     host, the file name, the full URL (wrapped, selectable), a primary button "Open book", and "Back to
     library".
- Only a leading `t=` parameter is a token. The redirect rule writes `#/open?url=<raw URL>`, and a raw
  URL can contain `&t=`; that text stays part of the URL.
- The "Always open EPUB links from <host>" offer shows only after a trusted arrival.
- Never request site access without a user click on the button that names the site.
- A page must not be able to add a site to the automatic list. Only the Links dialog and the offer
  after a download change that list.
- Block requests to the extension's own origin and to `chrome:`, `about:`, `data:`, `blob:`,
  `javascript:` URLs through the route.
- Book documents still make no request: the E2E rule "no request from a book" stays.

### 15.8 Feasibility gate (do this first)

Read the current Chrome, Edge, and Firefox documentation for each API in this section before you write
the code; do not rely on memory. Then prove these points in a real browser, each with a test or a
recorded observation, and report the results before the UI work:

1. A click on the context menu entry reaches the reader with the link URL (Chromium).
2. `permissions.request` for one origin works from the button in the reader page, and the download
   succeeds after it against a local server that sends no CORS headers.
3. A `declarativeNetRequest` redirect sends a main-frame navigation to a `.epub` URL (served with
   `Content-Disposition: attachment`) to the reader, and no download starts.
4. With file access on, the reader reads a `file://` EPUB. Record which API works (`fetch` or
   `XMLHttpRequest`) and which manifest entry file access needs.
5. Which of these points work in Firefox 140+, from the documentation. Firefox is not installed on this
   machine; mark each Firefox point as "from documentation, not run".

If point 1 or point 2 fails, stop and report. If point 3 or point 4 fails, build the parts that work,
leave the failed part out, and report it.

### 15.9 Tests

- Unit tests: URL validation, suffix matching, file-name selection, the size and time limits, rule
  generation for the automatic list, and the state machine of the open route.
- E2E with a local HTTP server on `127.0.0.1` (the only allowed external origin in these tests):
  a book with CORS headers opens with no site access; a book with no CORS headers shows the "needs
  access" state; an HTML response, a 404, an oversize response, and a stalled response show their
  states; a duplicate opens the existing book; cancel aborts.
- A browser permission prompt cannot be clicked in an automated run. For the steps after a grant, use an
  E2E-only build that has site access for `http://127.0.0.1/*` in the manifest. The store builds must
  not contain it, and the artifact check must prove that.
- Set a total time limit for the E2E run (15 minutes) so that a hung browser fails the run.
- Screenshots of each new state at 1440×900 and 390×844, in English, French, and Traditional Chinese.
- All new messages in the 11 catalogs. Update the 11 welcome books only if they state that the reader
  cannot open links.

### 15.10 Documents

Update `README.md` and `ARCHITECTURE.md`. In `README.md`, add a "Privacy" section with
the exact claims that a store listing may use: what the extension requests, when, and what it never
sends. Remove every statement that the extension makes no network request.

### 15.11 Milestones

| # | Milestone | Complete when |
| --- | --- | --- |
| M7 | Feasibility gate | The five points of 15.8 have results; the report is sent. |
| M8 | Open route, download flow, context menu, "Open from link" | 15.3 A, B, D and 15.4 work, with tests. |
| M9 | Automatic opening and the Links dialog | 15.5 works, or the report states which part the gate removed. |
| M10 | Outputs and proof | Manifest check, full E2E suite, screenshots, documents, `pnpm check` exits 0. |
