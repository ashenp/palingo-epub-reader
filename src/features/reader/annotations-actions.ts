import { addAnnotation, deleteAnnotation, listAnnotations, updateAnnotation } from '../../annotations/repository';
import type { Location } from '../../engine/types';
import type { AnnotationRecord, HighlightColor } from '../../library/db';
import { useReader } from './reader-store';

function replace(list: AnnotationRecord[], record: AnnotationRecord): AnnotationRecord[] {
  return [...list.filter((item) => item.id !== record.id), record];
}

/** Bookmarks on the page that a location shows. */
export function bookmarksOnPage(
  annotations: readonly AnnotationRecord[],
  location: Location | null,
  compare: (a: string, b: string) => number,
): AnnotationRecord[] {
  if (!location) return [];
  return annotations.filter(
    (item) =>
      item.type === 'bookmark' && compare(item.cfi, location.cfi) >= 0 && compare(item.cfi, location.endCfi) <= 0,
  );
}

/** Load the book's annotations and draw its highlights. */
export async function loadAnnotations(bookId: string): Promise<void> {
  const annotations = await listAnnotations(bookId);
  const { engine, set } = useReader.getState();
  set({ annotations });
  for (const item of annotations) {
    if (item.type === 'highlight' && item.color) await engine?.addHighlight({ cfi: item.cfi, color: item.color });
  }
}

/** Add a bookmark to the current page, or remove the bookmarks on it (button and B). */
export async function toggleBookmark(): Promise<'added' | 'removed' | null> {
  const { engine, book, location, annotations, set } = useReader.getState();
  if (!engine || !book || !location) return null;
  const onPage = bookmarksOnPage(annotations, location, (a, b) => engine.compare(a, b));
  if (onPage.length) {
    await Promise.all(onPage.map((item) => deleteAnnotation(item.id)));
    const ids = new Set(onPage.map((item) => item.id));
    set({ annotations: useReader.getState().annotations.filter((item) => !ids.has(item.id)) });
    return 'removed';
  }
  const record = await addAnnotation({
    bookId: book.id,
    type: 'bookmark',
    cfi: location.cfi,
    text: location.excerpt,
    sectionLabel: location.sectionLabel,
    fraction: location.fraction,
  });
  set({ annotations: replace(useReader.getState().annotations, record) });
  return 'added';
}

/** Highlight the current selection in a colour. Returns the new highlight. */
export async function highlightSelection(color: HighlightColor, note = ''): Promise<AnnotationRecord | null> {
  const { engine, book, selection, location, set } = useReader.getState();
  if (!engine || !book || !selection) return null;
  // Clear the selection first, so a newer selection made while this saves is not lost.
  engine.clearSelection();
  set({ selection: null });
  // Draw at once; the record is saved next.
  await engine.addHighlight({ cfi: selection.cfi, color });
  const sectionLabel = (await engine.labelForCfi(selection.cfi)) || location?.sectionLabel || '';
  const record = await addAnnotation({
    bookId: book.id,
    type: 'highlight',
    cfi: selection.cfi,
    text: selection.text,
    sectionLabel,
    fraction: location?.fraction ?? 0,
    color,
    note,
  });
  useReader.getState().set({ annotations: replace(useReader.getState().annotations, record) });
  return record;
}

export async function setHighlightColor(id: string, color: HighlightColor): Promise<void> {
  const record = await updateAnnotation(id, { color });
  if (!record) return;
  await useReader.getState().engine?.addHighlight({ cfi: record.cfi, color });
  useReader.getState().set({ annotations: replace(useReader.getState().annotations, record) });
}

export async function setNote(id: string, note: string): Promise<void> {
  const current = useReader.getState().annotations.find((item) => item.id === id);
  if (!current || current.note === note) return;
  const record = await updateAnnotation(id, { note });
  if (record) useReader.getState().set({ annotations: replace(useReader.getState().annotations, record) });
}

export async function removeAnnotation(id: string): Promise<void> {
  const { annotations, engine, set } = useReader.getState();
  const current = annotations.find((item) => item.id === id);
  await deleteAnnotation(id);
  if (current?.type === 'highlight') await engine?.removeHighlight(current.cfi);
  set({ annotations: useReader.getState().annotations.filter((item) => item.id !== id) });
}

/** Copy text to the clipboard. Falls back to a hidden text area. */
export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const area = document.createElement('textarea');
    area.value = text;
    area.setAttribute('readonly', '');
    area.style.position = 'fixed';
    area.style.opacity = '0';
    document.body.append(area);
    area.select();
    const ok = document.execCommand('copy');
    area.remove();
    return ok;
  }
}
