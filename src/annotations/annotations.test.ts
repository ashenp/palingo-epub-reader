import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { type AnnotationRecord, closeReaderDB, DB_NAME } from '../library/db';
import { blockQuote, exportFileName, exportMarkdown, yamlString } from './export';
import { addAnnotation, clampText, deleteAnnotation, listAnnotations, updateAnnotation } from './repository';

beforeEach(async () => {
  await closeReaderDB();
  indexedDB.deleteDatabase(DB_NAME);
});

afterEach(async () => {
  await closeReaderDB();
});

describe('annotations repository', () => {
  it('adds, lists, updates, and deletes', async () => {
    const bookmark = await addAnnotation(
      { bookId: 'b', type: 'bookmark', cfi: 'epubcfi(/6/4!/4)', text: ' page ', sectionLabel: 'One', fraction: 0.4 },
      10,
    );
    const highlight = await addAnnotation(
      {
        bookId: 'b',
        type: 'highlight',
        cfi: 'epubcfi(/6/4!/2)',
        text: 'Hi',
        sectionLabel: 'One',
        fraction: 0.3,
        color: 'sky',
      },
      11,
    );
    await addAnnotation({ bookId: 'other', type: 'bookmark', cfi: 'x', text: '', sectionLabel: '', fraction: 0 });
    expect(bookmark).toMatchObject({ type: 'bookmark', text: 'page', color: null, createdAt: 10 });
    expect(highlight).toMatchObject({ color: 'sky', note: '' });
    expect((await listAnnotations('b')).map((a) => a.id).sort()).toEqual([bookmark.id, highlight.id].sort());

    const updated = await updateAnnotation(highlight.id, { note: 'A note', color: 'rose' }, 20);
    expect(updated).toMatchObject({ note: 'A note', color: 'rose', updatedAt: 20, createdAt: 11 });
    // A bookmark has no colour.
    expect((await updateAnnotation(bookmark.id, { color: 'gold' }))?.color).toBeNull();
    expect(await updateAnnotation('missing', { note: 'x' })).toBeUndefined();

    await deleteAnnotation(bookmark.id);
    expect((await listAnnotations('b')).map((a) => a.id)).toEqual([highlight.id]);
  });

  it('limits the text to 2,000 characters', async () => {
    expect(clampText('a'.repeat(2500))).toHaveLength(2000);
    expect(Array.from(clampText('😀'.repeat(2100)))).toHaveLength(2000);
    const record = await addAnnotation({
      bookId: 'b',
      type: 'highlight',
      cfi: 'c',
      text: 'x'.repeat(3000),
      sectionLabel: '',
      fraction: 0,
    });
    expect(record.text).toHaveLength(2000);
  });
});

function annotation(patch: Partial<AnnotationRecord>): AnnotationRecord {
  return {
    id: patch.cfi ?? 'id',
    bookId: 'b',
    type: 'highlight',
    cfi: '',
    text: '',
    note: '',
    color: 'gold',
    sectionLabel: '',
    fraction: 0,
    createdAt: 0,
    updatedAt: 0,
    ...patch,
  };
}

describe('Markdown export', () => {
  const compare = (a: string, b: string) => a.localeCompare(b);
  const formatPercent = (f: number) => `${Math.round(f * 100)}%`;

  it('writes the format of SPEC 5.5', () => {
    const markdown = exportMarkdown({
      title: 'Book title',
      author: 'Author name',
      exported: '2026-11-27',
      compare,
      formatPercent,
      annotations: [
        annotation({ type: 'bookmark', cfi: 'd', sectionLabel: 'Chapter name', fraction: 0.42, color: null }),
        annotation({ cfi: 'b', text: 'A second highlight, with no note.', sectionLabel: 'Chapter name' }),
        annotation({
          cfi: 'a',
          text: 'The highlighted text.',
          note: 'A note that the user wrote.',
          sectionLabel: 'Chapter name',
        }),
        annotation({ cfi: 'c', text: 'Line one\nLine two', sectionLabel: 'Another chapter' }),
      ],
    });
    expect(markdown).toBe(`---
title: "Book title"
author: "Author name"
exported: 2026-11-27
highlights: 3
bookmarks: 1
---

# Book title

*Author name*

## Chapter name

> The highlighted text.

A note that the user wrote.

> A second highlight, with no note.

## Another chapter

> Line one
> Line two

## Bookmarks

- Chapter name — 42%
`);
  });

  it('escapes YAML strings and omits an empty author line', () => {
    const markdown = exportMarkdown({
      title: 'Say "hi" \\ now',
      author: '',
      exported: '2026-01-02',
      compare,
      formatPercent,
      annotations: [],
    });
    expect(markdown).toContain('title: "Say \\"hi\\" \\\\ now"');
    expect(markdown).toContain('author: ""');
    expect(markdown).not.toContain('**');
    expect(markdown.endsWith('# Say "hi" \\ now\n')).toBe(true);
    expect(yamlString('a\nb')).toBe('"a\\nb"');
  });

  it('keeps blank lines inside a quote', () => {
    expect(blockQuote('One\n\nTwo')).toBe('> One\n>\n> Two');
  });

  it('removes characters that a file system forbids from the file name', () => {
    expect(exportFileName('A: "Tale" of <Two> Cities?')).toBe('A Tale of Two Cities - notes.md');
    expect(exportFileName('../..')).toBe('book - notes.md');
    expect(exportFileName('草枕')).toBe('草枕 - notes.md');
  });
});
