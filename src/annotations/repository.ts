import type { AnnotationRecord, HighlightColor } from '../library/db';
import { openReaderDB } from '../library/db';

export const MAX_TEXT_LENGTH = 2000;

export interface NewAnnotation {
  bookId: string;
  type: AnnotationRecord['type'];
  cfi: string;
  text: string;
  sectionLabel: string;
  fraction: number;
  color?: HighlightColor | null;
  note?: string;
}

/** Limit text to 2,000 characters without cutting a surrogate pair. */
export function clampText(text: string): string {
  const chars = Array.from(text);
  return chars.length <= MAX_TEXT_LENGTH ? text : chars.slice(0, MAX_TEXT_LENGTH).join('');
}

export async function listAnnotations(bookId: string): Promise<AnnotationRecord[]> {
  const db = await openReaderDB();
  return db.getAllFromIndex('annotations', 'bookId', bookId);
}

export async function addAnnotation(input: NewAnnotation, now = Date.now()): Promise<AnnotationRecord> {
  const record: AnnotationRecord = {
    id: crypto.randomUUID(),
    bookId: input.bookId,
    type: input.type,
    cfi: input.cfi,
    text: clampText(input.text.trim()),
    note: input.note ?? '',
    color: input.type === 'highlight' ? (input.color ?? 'gold') : null,
    sectionLabel: input.sectionLabel,
    fraction: Math.min(1, Math.max(0, input.fraction)),
    createdAt: now,
    updatedAt: now,
  };
  const db = await openReaderDB();
  await db.put('annotations', record);
  return record;
}

/** Change the note or the colour. Returns the new record, or undefined when it is gone. */
export async function updateAnnotation(
  id: string,
  patch: Partial<Pick<AnnotationRecord, 'note' | 'color'>>,
  now = Date.now(),
): Promise<AnnotationRecord | undefined> {
  const db = await openReaderDB();
  const tx = db.transaction('annotations', 'readwrite');
  const current = await tx.store.get(id);
  if (!current) {
    await tx.done;
    return undefined;
  }
  const next: AnnotationRecord = {
    ...current,
    ...(patch.note !== undefined ? { note: clampText(patch.note) } : {}),
    ...(patch.color !== undefined && current.type === 'highlight' ? { color: patch.color } : {}),
    updatedAt: now,
  };
  await Promise.all([tx.store.put(next), tx.done]);
  return next;
}

export async function deleteAnnotation(id: string): Promise<void> {
  const db = await openReaderDB();
  await db.delete('annotations', id);
}
