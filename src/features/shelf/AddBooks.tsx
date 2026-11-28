import { ChevronDown, FilePlus2, Link2, Plus, Settings2 } from 'lucide-react';
import { useT } from '../../i18n/provider';
import { Menu, MenuContent, MenuItem, MenuSeparator, MenuTrigger } from '../../ui/overlays';
import { cx, Tooltip } from '../../ui/primitives';
import { useLinksDialog } from '../open/LinksDialog';
import { useOpenLinkDialog } from '../open/OpenLinkDialog';

/**
 * The "Add books" control: the primary button opens the file picker; the attached menu adds
 * "Open from link" (SPEC 15.3 B). Below 640 px one round button opens the menu.
 */
export function AddBooksControl({ onChooseFiles }: { onChooseFiles: () => void }) {
  const { t } = useT();
  const showLinkDialog = useOpenLinkDialog((s) => s.show);
  const showLinksDialog = useLinksDialog((s) => s.show);
  const items = (
    <MenuContent align="end">
      <MenuItem icon={FilePlus2} onSelect={onChooseFiles}>
        {t('shelf.chooseFiles')}
      </MenuItem>
      <MenuItem icon={Link2} onSelect={() => showLinkDialog(true)} data-testid="menu-open-link">
        {t('shelf.openLink')}
      </MenuItem>
      <MenuSeparator />
      <MenuItem icon={Settings2} onSelect={() => showLinksDialog(true)} data-testid="menu-link-settings">
        {t('shelf.linkSettings')}
      </MenuItem>
    </MenuContent>
  );
  const segment =
    'inline-flex h-8 items-center bg-primary text-on-primary shadow-1 transition-opacity transition-quick hover:opacity-92 forced-colors:border forced-colors:border-[ButtonText]';
  return (
    <>
      <div className="flex items-center max-sm:hidden">
        <button
          type="button"
          onClick={onChooseFiles}
          className={cx(segment, 'gap-2 rounded-l-sm pr-3 pl-3 font-medium text-menu')}
        >
          <Plus size={16} strokeWidth={1.5} aria-hidden />
          {t('shelf.add')}
        </button>
        <Menu>
          <Tooltip label={t('shelf.addMenu')}>
            <MenuTrigger asChild>
              <button
                type="button"
                aria-label={t('shelf.addMenu')}
                data-testid="add-menu"
                className={cx(segment, 'w-8 justify-center rounded-r-sm border-l border-on-primary/25')}
              >
                <ChevronDown size={16} strokeWidth={1.5} aria-hidden />
              </button>
            </MenuTrigger>
          </Tooltip>
          {items}
        </Menu>
      </div>
      <Menu>
        <MenuTrigger asChild>
          <button
            type="button"
            aria-label={t('shelf.add')}
            className="inline-flex size-10 items-center justify-center rounded-sm bg-primary text-on-primary sm:hidden"
          >
            <Plus size={18} strokeWidth={1.5} aria-hidden />
          </button>
        </MenuTrigger>
        {items}
      </Menu>
    </>
  );
}
