import { useT } from '../../i18n/provider';
import { useLibrary } from '../../library/store';
import { ConfirmDialog } from '../../ui/overlays';
import { ExportDialog } from '../export/ExportDialog';
import { BookDetailsDialog } from './BookDetails';
import { useShelfUi } from './shelf-ui';

/** The dialogs that the shelf item menu opens. */
export function ShelfDialogs() {
  const { t } = useT();
  const dialog = useShelfUi((state) => state.dialog);
  const show = useShelfUi((state) => state.show);
  const book = useLibrary((state) => state.books.find((item) => item.id === dialog?.bookId));
  const remove = useLibrary((state) => state.remove);
  const close = (open: boolean) => {
    if (!open) show(null);
  };
  return (
    <>
      <BookDetailsDialog book={book} open={dialog?.kind === 'details' && Boolean(book)} onOpenChange={close} />
      <ExportDialog book={book} open={dialog?.kind === 'export' && Boolean(book)} onOpenChange={close} />
      <ConfirmDialog
        open={dialog?.kind === 'remove' && Boolean(book)}
        onOpenChange={close}
        title={t('remove.title')}
        description={t('remove.body', { title: book?.title || t('common.untitled') })}
        confirmLabel={t('remove.confirm')}
        cancelLabel={t('common.cancel')}
        onConfirm={() => {
          if (book) void remove(book.id);
        }}
      />
    </>
  );
}
