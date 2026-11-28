import { Link2, Lock, Plus, Settings2 } from 'lucide-react';
import { useState } from 'react';
import { useT } from '../../i18n/provider';
import { PalingoMark } from '../../ui/brand';
import { Button } from '../../ui/primitives';
import { useLinksDialog } from '../open/LinksDialog';
import { useOpenLinkDialog } from '../open/OpenLinkDialog';
import { openWelcomeBook } from './welcome';

/** The empty shelf (SPEC 6.4). */
export function EmptyState({ onAdd }: { onAdd: () => void }) {
  const { t, intl } = useT();
  const [busy, setBusy] = useState(false);
  const showLinkDialog = useOpenLinkDialog((s) => s.show);
  const showLinksDialog = useLinksDialog((s) => s.show);
  return (
    <section className="mx-auto flex min-h-[calc(100vh-64px)] max-w-[440px] flex-col items-center justify-center pb-16 text-center">
      <PalingoMark size={96} />
      <h1 className="mt-8 font-display text-shelf-title font-medium tracking-[-0.015em] text-ink">
        {t('shelf.empty.title')}
      </h1>
      <p className="mt-3 text-[15px] leading-6 text-muted">{t('shelf.empty.body')}</p>
      <Button variant="primary" icon={Plus} onClick={onAdd} className="mt-8 h-10 px-4">
        {t('shelf.add')}
      </Button>
      <div className="mt-3 flex flex-wrap items-center justify-center gap-1">
        <Button variant="quiet" icon={Link2} onClick={() => showLinkDialog(true)}>
          {t('shelf.openLink')}
        </Button>
        <Button
          variant="quiet"
          icon={Settings2}
          onClick={() => showLinksDialog(true)}
          data-testid="empty-link-settings"
        >
          {t('shelf.linkSettings')}
        </Button>
      </div>
      <Button
        variant="text"
        disabled={busy}
        className="mt-4"
        onClick={async () => {
          setBusy(true);
          try {
            await openWelcomeBook(intl.locale);
          } finally {
            setBusy(false);
          }
        }}
      >
        {t('shelf.empty.welcome')}
      </Button>
      <p className="mt-10 flex items-center gap-1.5 text-meta text-muted">
        <Lock size={13} strokeWidth={1.5} aria-hidden />
        {t('shelf.empty.local')}
      </p>
    </section>
  );
}
