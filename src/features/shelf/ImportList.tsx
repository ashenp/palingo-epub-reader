import { AlertCircle, Check, CircleDashed, X } from 'lucide-react';
import { useEffect } from 'react';
import { useT } from '../../i18n/provider';
import { type ImportItem, useLibrary } from '../../library/store';
import { IconButton } from '../../ui/primitives';

function StatusIcon({ item }: { item: ImportItem }) {
  const common = { size: 16, strokeWidth: 1.5, 'aria-hidden': true } as const;
  if (item.status === 'reading')
    return <CircleDashed {...common} className="animate-spin text-muted [animation-duration:2.4s]" />;
  if (item.status === 'error') return <AlertCircle {...common} className="text-accent-text" />;
  return <Check {...common} className="text-ink" />;
}

/**
 * Import progress and results: a quiet list at the bottom right. It does not
 * cover the grid heading, and the user can dismiss it.
 */
export function ImportList() {
  const { t } = useT();
  const imports = useLibrary((state) => state.imports);
  const dismiss = useLibrary((state) => state.dismissImports);
  const busy = imports.some((item) => item.status === 'reading');
  const failed = imports.some((item) => item.status === 'error');
  // A list with only good results closes by itself. Errors stay until dismissed.
  useEffect(() => {
    if (!imports.length || busy || failed) return;
    const timer = window.setTimeout(dismiss, 6000);
    return () => window.clearTimeout(timer);
  }, [imports, busy, failed, dismiss]);
  if (!imports.length) return null;
  const statusText = (item: ImportItem) => {
    if (item.status === 'reading') return t('import.reading');
    if (item.status === 'added') return t('import.added');
    if (item.status === 'duplicate') return t('import.duplicate');
    return t(`import.error.${item.code ?? 'damaged'}`);
  };
  return (
    <aside
      aria-live="polite"
      data-testid="import-list"
      className="fixed right-6 bottom-6 z-30 w-[360px] max-w-[calc(100vw-32px)] rounded-sm border border-line bg-paper shadow-3 animate-popover max-sm:right-4 max-sm:bottom-4"
    >
      <div className="flex h-11 items-center justify-between gap-2 border-b border-line pr-1.5 pl-4">
        <p className="text-meta font-medium text-ink">
          {busy ? t('import.heading', { count: imports.length }) : t('import.done', { count: imports.length })}
        </p>
        <IconButton icon={X} iconSize={16} label={t('import.dismiss')} onClick={dismiss} tooltipSide="top" />
      </div>
      <ul className="max-h-[240px] overflow-y-auto py-1.5 max-sm:max-h-[156px]">
        {imports.map((item) => (
          <li key={item.key} className="flex items-start gap-3 px-4 py-2" data-status={item.status}>
            <span className="mt-0.5 shrink-0">
              <StatusIcon item={item} />
            </span>
            <div className="min-w-0 flex-1">
              <p className="truncate text-meta text-ink" title={item.fileName}>
                {item.fileName}
              </p>
              <p
                className={item.status === 'error' ? 'text-meta text-accent-text text-pretty' : 'text-meta text-muted'}
              >
                {statusText(item)}
              </p>
            </div>
          </li>
        ))}
      </ul>
    </aside>
  );
}
