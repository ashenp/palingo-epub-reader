# foliate-js (vendored)

- Source: https://github.com/johnfactotum/foliate-js
- Commit: `78914aef4466eb960965702401634c2cb348e9b1` (2026-05-01, "Use original hrefs for external links and add isExternal in fb2.js (#129)")
- Copied on: 2026-11-27
- Licence: MIT (see `LICENSE` in this folder and the text below)
- Bundled third-party code: `vendor/zip.js` is a Rollup build of `@zip.js/zip.js` 2.8.22 (`zip-core.js`), BSD-3-Clause.

## Files copied

`view.js`, `epub.js`, `epubcfi.js`, `paginator.js`, `fixed-layout.js`, `progress.js`, `overlayer.js`,
`search.js`, `text-walker.js`, `footnotes.js`, `vendor/zip.js`, `LICENSE`.

## Files not copied

Version 1 opens EPUB only. These upstream files are not in this folder:

- `pdf.js`, `vendor/pdfjs/` (PDF)
- `mobi.js`, `vendor/fflate.js` (MOBI, KF8)
- `fb2.js` (FictionBook)
- `comic-book.js` (CBZ)
- `opds.js`, `uri-template.js` (OPDS catalogs)
- `dict.js` (dictionaries)
- `tts.js` (text to speech)
- `quote-image.js`, `reader.html`, `reader.js`, `ui/`, `tests/`, `rollup/`, `rollup.config.js`,
  `eslint.config.js`, `package.json`, `package-lock.json`

`view.js` imports `pdf.js`, `mobi.js`, `fb2.js`, `comic-book.js`, `tts.js`, and `vendor/fflate.js`
lazily. The Vite plugin `foliate-removed-modules` in `wxt.config.ts` resolves these imports to a stub
module that throws. The adapter opens EPUB files only, so the stub never runs.

## Local changes

None. The files are byte-identical to the upstream commit.

## Licence

```
MIT License

Copyright (c) 2022 John Factotum

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```
