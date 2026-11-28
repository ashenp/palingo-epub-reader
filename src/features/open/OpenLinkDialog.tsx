import { Link2 } from 'lucide-react';
import { useEffect, useId, useState } from 'react';
import { create } from 'zustand';
import type { MessageId } from '../../i18n/messages/en';
import { useT } from '../../i18n/provider';
import { markTrusted } from '../../links/platform';
import { checkBookUrl, openRoute, type UrlError } from '../../links/url';
import { openLink } from '../../router';
import { Dialog } from '../../ui/overlays';
import { Button } from '../../ui/primitives';

interface OpenLinkState {
  open: boolean;
  show: (open: boolean) => void;
}

/** Whether the "Open from link" dialog is open. */
export const useOpenLinkDialog = create<OpenLinkState>((set) => ({ open: false, show: (open) => set({ open }) }));

/** "Open from link" (SPEC 15.3 B): one URL field for http, https, and file links. */
export function OpenLinkDialog() {
  const { t } = useT();
  const open = useOpenLinkDialog((s) => s.open);
  const show = useOpenLinkDialog((s) => s.show);
  const [value, setValue] = useState('');
  const [error, setError] = useState<UrlError | null>(null);
  const id = useId();

  useEffect(() => {
    if (open) {
      setValue('');
      setError(null);
    }
  }, [open]);

  const submit = () => {
    const check = checkBookUrl(value);
    if (!check.ok) {
      setError(check.error);
      return;
    }
    show(false);
    // The user typed or pasted this link here: a trusted arrival (SPEC 15.7).
    markTrusted(check.url.href);
    openLink(openRoute(check.url.href));
  };

  return (
    <Dialog
      open={open}
      onOpenChange={show}
      title={t('link.dialog.title')}
      description={t('link.dialog.body')}
      closeLabel={t('common.close')}
      footer={
        <>
          <Button onClick={() => show(false)}>{t('common.cancel')}</Button>
          <Button variant="primary" icon={Link2} onClick={submit} data-testid="open-link-submit">
            {t('link.dialog.open')}
          </Button>
        </>
      }
    >
      <form
        onSubmit={(event) => {
          event.preventDefault();
          submit();
        }}
      >
        <label htmlFor={id} className="text-meta text-muted">
          {t('link.dialog.label')}
        </label>
        <input
          id={id}
          type="url"
          inputMode="url"
          autoComplete="off"
          spellCheck={false}
          value={value}
          placeholder={t('link.dialog.placeholder')}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? `${id}-error` : undefined}
          onChange={(event) => {
            setValue(event.target.value);
            setError(null);
          }}
          data-testid="open-link-input"
          className="mt-1.5 h-10 w-full rounded-sm border border-line bg-page px-3 text-menu text-ink placeholder:text-muted transition-[border-color] transition-quick hover:border-line-strong focus-visible:border-accent"
        />
        <p id={`${id}-error`} className="mt-2 min-h-5 text-meta text-accent-text" role="alert">
          {error ? t(`link.error.${error}` as MessageId) : ''}
        </p>
      </form>
    </Dialog>
  );
}
