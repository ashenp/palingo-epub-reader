import { Undo2 } from 'lucide-react';
import { useT } from '../../i18n/provider';
import { Tooltip } from '../../ui/primitives';
import { useReader } from './reader-store';

/** After an internal link, a "Back" action returns to the previous position. */
export function LinkBack() {
  const { t } = useT();
  const canGoBack = useReader((state) => state.canGoBack);
  const engine = useReader((state) => state.engine);
  const set = useReader((state) => state.set);
  if (!canGoBack) return null;
  return (
    <div className="pointer-events-none absolute bottom-14 left-1/2 z-20 -translate-x-1/2 max-sm:bottom-16">
      <Tooltip label={t('reader.linkBack.tooltip')} side="top">
        <button
          type="button"
          data-testid="link-back"
          onClick={() => {
            engine?.back();
            set({ canGoBack: false });
          }}
          className="pointer-events-auto inline-flex h-8 items-center gap-2 rounded-full border border-line bg-paper px-3.5 font-medium text-ink text-menu shadow-2 transition-colors transition-quick hover:bg-wash animate-popover max-sm:h-10"
        >
          <Undo2 size={16} strokeWidth={1.5} aria-hidden />
          {t('reader.linkBack')}
        </button>
      </Tooltip>
    </div>
  );
}
