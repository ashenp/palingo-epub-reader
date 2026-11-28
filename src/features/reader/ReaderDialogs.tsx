import { Fragment } from 'react';
import type { MessageId } from '../../i18n/messages/en';
import { useT } from '../../i18n/provider';
import { useLibrary } from '../../library/store';
import { Dialog } from '../../ui/overlays';
import { Kbd } from '../../ui/primitives';
import { ExportDialog } from '../export/ExportDialog';
import { BookDetailsDialog } from '../shelf/BookDetails';
import { useReader } from './reader-store';

const MOD = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform) ? '⌘' : 'Ctrl';

/** Shortcut rows: each key list is the keys to press; a nested list is a chord. */
const SHORTCUTS: [MessageId, (string | MessageId)[][]][] = [
  ['shortcuts.pages', [['←'], ['→'], ['key.space'], ['key.shift', 'key.space'], ['key.pageUp'], ['key.pageDown']]],
  ['shortcuts.ends', [['key.home'], ['key.end']]],
  ['shortcuts.contents', [['T']]],
  ['shortcuts.search', [['/'], [MOD, 'F']]],
  ['shortcuts.bookmark', [['B']]],
  ['shortcuts.appearance', [['A']]],
  ['shortcuts.fullscreen', [['F']]],
  ['shortcuts.fontSize', [['['], [']']]],
  ['shortcuts.searchResults', [['key.enter'], ['key.shift', 'key.enter']]],
  ['shortcuts.help', [['?']]],
  ['shortcuts.close', [['key.esc']]],
];

function ShortcutsDialog() {
  const { t } = useT();
  const open = useReader((state) => state.shortcutsOpen);
  const set = useReader((state) => state.set);
  const label = (key: string) => (key.startsWith('key.') ? t(key as MessageId) : key);
  return (
    <Dialog
      open={open}
      onOpenChange={(next) => set({ shortcutsOpen: next })}
      title={t('shortcuts.title')}
      closeLabel={t('common.close')}
      width="md"
    >
      <dl className="flex flex-col divide-y divide-line text-menu" data-testid="shortcuts">
        {SHORTCUTS.map(([id, keys]) => (
          <div key={id} className="flex min-h-10 items-center justify-between gap-4 py-1.5">
            <dt className="text-ink">{t(id)}</dt>
            <dd className="flex flex-wrap justify-end gap-1.5 text-muted">
              {keys.map((chord) => (
                <span key={chord.join('+')} className="inline-flex items-center gap-0.5">
                  {chord.map((key, index) => (
                    <Fragment key={key}>
                      {index > 0 ? <span aria-hidden>+</span> : null}
                      <Kbd>{label(key)}</Kbd>
                    </Fragment>
                  ))}
                </span>
              ))}
            </dd>
          </div>
        ))}
      </dl>
    </Dialog>
  );
}

/** Dialogs that the reader More menu opens. */
export function ReaderDialogs() {
  const detailsOpen = useReader((state) => state.detailsOpen);
  const exportOpen = useReader((state) => state.exportOpen);
  const bookId = useReader((state) => state.book?.id);
  const book = useLibrary((state) => state.books.find((item) => item.id === bookId));
  const set = useReader((state) => state.set);
  return (
    <>
      <ShortcutsDialog />
      <BookDetailsDialog book={book} open={detailsOpen} onOpenChange={(open) => set({ detailsOpen: open })} />
      <ExportDialog book={book} open={exportOpen} onOpenChange={(open) => set({ exportOpen: open })} />
    </>
  );
}
