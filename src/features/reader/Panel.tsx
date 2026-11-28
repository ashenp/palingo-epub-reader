import { X } from 'lucide-react';
import { Dialog, Tabs } from 'radix-ui';
import { useEffect, useRef } from 'react';
import type { TocItem } from '../../engine/types';
import { useT } from '../../i18n/provider';
import { cx, IconButton } from '../../ui/primitives';
import { BookmarksTab, HighlightsTab } from './AnnotationTabs';
import { type PanelTab, useReader } from './reader-store';
import { SearchPanel } from './SearchPanel';
import { returnFocusAfterKey } from './use-keys';

function TocList({ items, depth, currentId }: { items: TocItem[]; depth: number; currentId: number | null }) {
  const engine = useReader((state) => state.engine);
  const set = useReader((state) => state.set);
  const { t } = useT();
  return (
    <ul className="flex flex-col">
      {items.map((item) => {
        const current = item.id === currentId;
        return (
          <li key={item.id}>
            <button
              type="button"
              data-current={current || undefined}
              aria-current={current ? 'location' : undefined}
              title={item.label}
              onClick={() => {
                set({ panel: null });
                void engine?.goTo(item.href);
              }}
              className={cx(
                'flex h-9 w-full items-center gap-2.5 rounded-xs pr-3 text-left text-menu transition-colors transition-quick hover:bg-wash max-sm:h-10',
                current ? 'font-semibold text-ink' : 'text-ink/85',
              )}
              style={{ paddingLeft: `${12 + depth * 16}px` }}
            >
              <span
                aria-hidden
                className={cx('size-1.5 shrink-0 rounded-full', current ? 'bg-accent' : 'bg-transparent')}
              />
              <span className="truncate">{item.label || '—'}</span>
              {current ? <span className="sr-only">{t('panel.toc.current')}</span> : null}
            </button>
            {item.children.length ? <TocList items={item.children} depth={depth + 1} currentId={currentId} /> : null}
          </li>
        );
      })}
    </ul>
  );
}

function ContentsTab() {
  const { t } = useT();
  const toc = useReader((state) => state.toc);
  const currentId = useReader((state) => state.location?.tocId ?? null);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    ref.current?.querySelector('[data-current]')?.scrollIntoView({ block: 'center' });
  }, []);
  if (!toc.length) return <p className="px-5 py-8 text-muted text-pretty">{t('panel.toc.empty')}</p>;
  return (
    <div ref={ref} className="px-2 py-2">
      <TocList items={toc} depth={0} currentId={currentId} />
    </div>
  );
}

const TAB_LABEL = {
  contents: 'panel.tab.contents',
  bookmarks: 'panel.tab.bookmarks',
  highlights: 'panel.tab.highlights',
} as const;

/**
 * Contents and search panel: 340 px from the left, over the page, paper fill,
 * 1 px line, shadow level 3, 250 ms slide. Full width below 640 px.
 */
export function ReaderPanel() {
  const { t } = useT();
  const panel = useReader((state) => state.panel);
  const tab = useReader((state) => state.panelTab);
  const set = useReader((state) => state.set);
  const tabs: PanelTab[] = ['contents', 'bookmarks', 'highlights'];

  return (
    <Dialog.Root open={panel !== null} onOpenChange={(open) => (open ? undefined : set({ panel: null }))}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-30 data-[state=closed]:pointer-events-none" />
        <Dialog.Content
          aria-describedby={undefined}
          data-testid="reader-panel"
          onCloseAutoFocus={returnFocusAfterKey}
          onOpenAutoFocus={(event) => {
            if (panel === 'contents') {
              event.preventDefault();
              (event.currentTarget as HTMLElement | null)
                ?.querySelector<HTMLElement>('[role="tab"][data-state="active"]')
                ?.focus();
            }
          }}
          className="fixed top-0 bottom-0 left-0 z-30 flex w-[340px] flex-col border-r border-line bg-paper text-ink shadow-3 outline-none animate-panel max-sm:w-full max-sm:border-r-0"
        >
          <Dialog.Title className="sr-only">{panel === 'search' ? t('search.label') : t('panel.label')}</Dialog.Title>
          {panel === 'search' ? (
            <SearchPanel />
          ) : (
            <Tabs.Root
              value={tab}
              onValueChange={(value) => set({ panelTab: value as PanelTab })}
              className="flex min-h-0 flex-1 flex-col"
            >
              <div className="flex h-12 shrink-0 items-end gap-1 border-b border-line pr-2 pl-3 max-sm:h-14">
                <Tabs.List aria-label={t('panel.label')} className="flex flex-1 items-end gap-1">
                  {tabs.map((value) => (
                    <Tabs.Trigger
                      key={value}
                      value={value}
                      className="relative h-10 px-2.5 text-menu text-muted transition-colors transition-quick hover:text-ink data-[state=active]:font-medium data-[state=active]:text-ink after:absolute after:right-2.5 after:bottom-[-1px] after:left-2.5 after:h-0.5 after:rounded-full after:bg-transparent data-[state=active]:after:bg-accent"
                    >
                      {t(TAB_LABEL[value])}
                    </Tabs.Trigger>
                  ))}
                </Tabs.List>
                <Dialog.Close asChild>
                  <IconButton icon={X} label={t('panel.close')} shortcut="Esc" className="mb-2" />
                </Dialog.Close>
              </div>
              <Tabs.Content value="contents" className="min-h-0 flex-1 overflow-y-auto outline-none">
                <ContentsTab />
              </Tabs.Content>
              <Tabs.Content value="bookmarks" className="min-h-0 flex-1 overflow-y-auto outline-none">
                <BookmarksTab />
              </Tabs.Content>
              <Tabs.Content value="highlights" className="min-h-0 flex-1 overflow-y-auto outline-none">
                <HighlightsTab />
              </Tabs.Content>
            </Tabs.Root>
          )}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
