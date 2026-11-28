import {
  ALargeSmall,
  ArrowLeft,
  BookmarkCheck,
  Bookmark as BookmarkIcon,
  FileDown,
  Globe,
  Info,
  Keyboard,
  Languages,
  List,
  Maximize,
  Minimize,
  MoreHorizontal,
  Search,
} from 'lucide-react';
import { type ReactNode, useEffect, useState } from 'react';
import { LOCALES } from '../../i18n/locales';
import { useT } from '../../i18n/provider';
import { useOpenPalingo } from '../../palingo/dialog';
import { goToShelf } from '../../router';
import { useSettings } from '../../settings/store';
import {
  Menu,
  MenuContent,
  MenuItem,
  MenuRadioGroup,
  MenuRadioItem,
  MenuSeparator,
  MenuSub,
  MenuSubContent,
  MenuSubTrigger,
  MenuTrigger,
} from '../../ui/overlays';
import { cx, IconButton, Tooltip } from '../../ui/primitives';
import { AppearancePopover } from './AppearancePopover';
import { toggleBookmark } from './annotations-actions';
import { usePageBookmarked } from './BookmarkRibbon';
import { useReader } from './reader-store';
import { SectionTitle } from './SectionTitle';
import { toggleFullscreen } from './use-keys';

/** Shared bar frame: paper at 88% with a 12 px blur, over the page (SPEC 6.6). */
export function BarFrame({
  visible,
  edge,
  children,
  className,
}: {
  visible: boolean;
  edge: 'top' | 'bottom';
  children: ReactNode;
  className?: string;
}) {
  return (
    <div
      data-reader-bar={edge}
      data-visible={visible}
      inert={!visible}
      className={cx(
        'absolute right-0 left-0 z-20 bar-material transition-[transform,opacity] transition-panel',
        edge === 'top' ? 'top-0 border-b border-line' : 'bottom-0 border-t border-line',
        visible
          ? 'translate-y-0 opacity-100'
          : edge === 'top'
            ? '-translate-y-[calc(100%*var(--move))] opacity-0'
            : 'translate-y-[calc(100%*var(--move))] opacity-0',
        className,
      )}
    >
      {children}
    </div>
  );
}

function useFullscreen(): boolean {
  const [on, setOn] = useState(Boolean(document.fullscreenElement));
  useEffect(() => {
    const onChange = () => setOn(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', onChange);
    return () => document.removeEventListener('fullscreenchange', onChange);
  }, []);
  return on;
}

/** Keep a count of open menus in the reader store, so the bars stay visible. */
export function trackMenu(open: boolean): void {
  const { openMenus, set } = useReader.getState();
  set({ openMenus: Math.max(0, openMenus + (open ? 1 : -1)) });
}

export function TopBar({ visible }: { visible: boolean }) {
  const { t } = useT();
  const book = useReader((state) => state.book);
  const location = useReader((state) => state.location);
  const set = useReader((state) => state.set);
  const panel = useReader((state) => state.panel);
  const openPalingo = useOpenPalingo();
  const fullscreen = useFullscreen();
  const locale = useSettings((state) => state.settings.locale);
  const update = useSettings((state) => state.update);
  const title = book?.title || t('common.untitled');
  const bookmarked = usePageBookmarked();

  return (
    <BarFrame visible={visible} edge="top">
      <div className="flex h-12 items-center gap-1 px-2 max-sm:h-14 max-sm:px-1">
        <IconButton icon={ArrowLeft} label={t('reader.back')} onClick={goToShelf} />
        <div className="ml-1.5 flex min-w-0 flex-1 flex-col justify-center">
          <p
            lang={book?.language || undefined}
            dir="auto"
            className="truncate text-left font-display text-[15px] leading-[18px] font-medium text-ink"
          >
            {title}
          </p>
          <p className="flex min-w-0 text-left text-meta text-muted max-sm:hidden" data-testid="top-chapter">
            {location?.sectionLabel ? (
              <SectionTitle parent={location.sectionParent} label={location.sectionEntry} />
            ) : (
              '\u00a0'
            )}
          </p>
        </div>
        <div className="flex shrink-0 items-center gap-0.5">
          <IconButton
            icon={List}
            label={t('reader.contents')}
            shortcut="T"
            active={panel === 'contents'}
            onClick={() => set({ panel: panel === 'contents' ? null : 'contents', panelTab: 'contents' })}
          />
          <IconButton
            icon={Search}
            label={t('reader.search')}
            shortcut="/"
            active={panel === 'search'}
            onClick={() => set({ panel: panel === 'search' ? null : 'search' })}
          />
          <IconButton
            icon={bookmarked ? BookmarkCheck : BookmarkIcon}
            label={bookmarked ? t('reader.bookmark.remove') : t('reader.bookmark.add')}
            shortcut="B"
            aria-pressed={bookmarked}
            data-testid="bookmark-button"
            className={bookmarked ? 'text-accent-text [&_svg]:fill-accent [&_svg]:text-accent-text' : undefined}
            onClick={() => void toggleBookmark()}
          />
          <AppearancePopover>
            <IconButton icon={ALargeSmall} label={t('reader.appearance')} shortcut="A" />
          </AppearancePopover>
          <Tooltip label={t('reader.translate.tooltip')}>
            <button
              type="button"
              onClick={() => openPalingo('reader-toolbar')}
              className="mx-1.5 inline-flex h-8 items-center gap-1.5 px-1 font-medium text-ink text-menu underline decoration-2 decoration-accent underline-offset-[7px] transition-[text-decoration-color] transition-quick hover:decoration-accent-text max-sm:hidden"
            >
              {t('reader.translate')}
            </button>
          </Tooltip>
          <Menu onOpenChange={trackMenu}>
            <MenuTrigger asChild>
              <IconButton icon={MoreHorizontal} label={t('reader.more')} />
            </MenuTrigger>
            <MenuContent align="end" className="min-w-[232px]">
              <MenuItem icon={Languages} className="sm:hidden" onSelect={() => openPalingo('reader-toolbar')}>
                {t('reader.translate.tooltip')}
              </MenuItem>
              <MenuItem icon={fullscreen ? Minimize : Maximize} hint="F" onSelect={toggleFullscreen}>
                {fullscreen ? t('reader.fullscreen.exit') : t('reader.fullscreen.enter')}
              </MenuItem>
              <MenuItem icon={Info} onSelect={() => set({ detailsOpen: true })}>
                {t('reader.details')}
              </MenuItem>
              <MenuItem icon={FileDown} onSelect={() => set({ exportOpen: true })}>
                {t('reader.export')}
              </MenuItem>
              <MenuItem icon={Keyboard} hint="?" onSelect={() => set({ shortcutsOpen: true })}>
                {t('reader.shortcuts')}
              </MenuItem>
              <MenuSeparator />
              <MenuSub>
                <MenuSubTrigger icon={Globe}>{t('reader.language')}</MenuSubTrigger>
                <MenuSubContent>
                  <MenuRadioGroup value={locale} onValueChange={(value) => update({ locale: value as typeof locale })}>
                    <MenuRadioItem value="auto">{t('reader.language.auto')}</MenuRadioItem>
                    {LOCALES.map((item) => (
                      <MenuRadioItem key={item.code} value={item.code}>
                        <span lang={item.tag}>{item.name}</span>
                      </MenuRadioItem>
                    ))}
                  </MenuRadioGroup>
                </MenuSubContent>
              </MenuSub>
            </MenuContent>
          </Menu>
        </div>
      </div>
    </BarFrame>
  );
}
