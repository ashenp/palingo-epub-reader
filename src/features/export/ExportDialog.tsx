import { Copy, Download } from 'lucide-react';
import { useEffect, useState } from 'react';
import { exportFileName, exportMarkdown, isoDate } from '../../annotations/export';
import { listAnnotations } from '../../annotations/repository';
import { useT } from '../../i18n/provider';
import type { AnnotationRecord, BookRecord } from '../../library/db';
import { Dialog } from '../../ui/overlays';
import { Button } from '../../ui/primitives';

interface Props {
  book: BookRecord | undefined;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

/** Build the Markdown for a book. Loads the CFI compare function on demand. */
export async function buildBookMarkdown(
  book: BookRecord,
  annotations: AnnotationRecord[],
  formatPercent: (fraction: number) => string,
): Promise<string> {
  const { compareCfi } = await import('../../engine/cfi');
  return exportMarkdown({
    title: book.title,
    author: book.author,
    exported: isoDate(new Date()),
    annotations,
    compare: compareCfi,
    formatPercent,
  });
}

function download(name: string, text: string): void {
  const url = URL.createObjectURL(new Blob([text], { type: 'text/markdown;charset=utf-8' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.rel = 'noopener';
  document.body.append(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

/** Export notes: one Markdown file per book, as a download or a copy (SPEC 5.4). */
export function ExportDialog({ book, open, onOpenChange }: Props) {
  const { t, percent } = useT();
  const [annotations, setAnnotations] = useState<AnnotationRecord[] | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!open || !book) return;
    let alive = true;
    setCopied(false);
    void listAnnotations(book.id).then((list) => {
      if (alive) setAnnotations(list);
    });
    return () => {
      alive = false;
    };
  }, [open, book]);

  if (!book) return null;
  const highlights = annotations?.filter((item) => item.type === 'highlight').length ?? 0;
  const bookmarks = annotations?.filter((item) => item.type === 'bookmark').length ?? 0;
  const empty = annotations !== null && highlights + bookmarks === 0;
  const markdown = () => buildBookMarkdown(book, annotations ?? [], percent);

  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title={t('export.title')}
      closeLabel={t('common.close')}
      description={
        <span data-testid="export-summary">
          {annotations === null ? ' ' : empty ? t('export.empty') : t('export.summary', { highlights, bookmarks })}
        </span>
      }
      footer={
        <>
          <Button
            icon={Copy}
            disabled={annotations === null}
            onClick={async () => {
              const text = await markdown();
              try {
                await navigator.clipboard.writeText(text);
                setCopied(true);
              } catch {
                setCopied(false);
              }
            }}
          >
            {copied ? t('export.copied') : t('export.copy')}
          </Button>
          <Button
            variant="primary"
            icon={Download}
            disabled={annotations === null}
            onClick={async () => download(exportFileName(book.title || t('common.untitled')), await markdown())}
          >
            {t('export.download')}
          </Button>
        </>
      }
    />
  );
}
