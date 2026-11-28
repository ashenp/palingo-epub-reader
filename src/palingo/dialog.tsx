import { Check, ExternalLink } from 'lucide-react';
import { Checkbox } from 'radix-ui';
import { useState } from 'react';
import { create } from 'zustand';
import { useT } from '../i18n/provider';
import { useSettings } from '../settings/store';
import { Dialog } from '../ui/overlays';
import { Button } from '../ui/primitives';
import { type PalingoPlace, palingoUrl } from './link';

interface PalingoState {
  place: PalingoPlace | null;
  ask: (place: PalingoPlace) => void;
  close: () => void;
}

const usePalingoDialog = create<PalingoState>((set) => ({
  place: null,
  ask: (place) => set({ place }),
  close: () => set({ place: null }),
}));

function openTab(place: PalingoPlace): void {
  const opened = window.open(palingoUrl(place), '_blank', 'noopener,noreferrer');
  if (opened) opened.opener = null;
}

/**
 * Open Palingo from a place. The first time, a dialog explains what happens;
 * after "Do not show this again", the link opens at once.
 */
export function useOpenPalingo(): (place: PalingoPlace) => void {
  const dismissed = useSettings((state) => state.settings.palingoDialogDismissed);
  const ask = usePalingoDialog((state) => state.ask);
  return (place) => {
    if (dismissed) openTab(place);
    else ask(place);
  };
}

/** The first-click dialog (SPEC 5.4). Mount once near the app root. */
export function PalingoDialog() {
  const { t } = useT();
  const place = usePalingoDialog((state) => state.place);
  const close = usePalingoDialog((state) => state.close);
  const update = useSettings((state) => state.update);
  const [dontShow, setDontShow] = useState(false);

  const confirm = () => {
    if (!place) return;
    if (dontShow) update({ palingoDialogDismissed: true });
    openTab(place);
    close();
  };

  return (
    <Dialog
      open={place !== null}
      onOpenChange={(open) => {
        if (!open) close();
      }}
      title={t('palingo.title')}
      closeLabel={t('common.close')}
      footer={
        <>
          <Button onClick={close}>{t('common.cancel')}</Button>
          <Button variant="primary" icon={ExternalLink} onClick={confirm}>
            {t('palingo.open')}
          </Button>
        </>
      }
    >
      <ul className="flex flex-col gap-3 text-ink">
        {(['palingo.separate', 'palingo.addThere', 'palingo.sendsNothing'] as const).map((id) => (
          <li key={id} className="flex gap-3 text-pretty">
            <span aria-hidden className="mt-[9px] size-1.5 shrink-0 rounded-full bg-accent" />
            <span>{t(id)}</span>
          </li>
        ))}
      </ul>
      <label
        htmlFor="palingo-dont-show"
        className="mt-5 flex min-h-8 w-fit cursor-default items-center gap-2.5 text-menu text-ink max-sm:min-h-10"
      >
        <Checkbox.Root
          id="palingo-dont-show"
          checked={dontShow}
          onCheckedChange={(value) => setDontShow(value === true)}
          className="flex size-4 items-center justify-center rounded-xs border border-line-strong bg-paper data-[state=checked]:border-primary data-[state=checked]:bg-primary"
        >
          <Checkbox.Indicator>
            <Check size={12} strokeWidth={2} className="text-on-primary" aria-hidden />
          </Checkbox.Indicator>
        </Checkbox.Root>
        {t('palingo.dontShow')}
      </label>
    </Dialog>
  );
}
