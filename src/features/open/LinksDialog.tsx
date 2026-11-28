import { Globe, X } from 'lucide-react';
import { RadioGroup } from 'radix-ui';
import { useEffect, useState } from 'react';
import { browser } from 'wxt/browser';
import { create } from 'zustand';
import type { MessageId } from '../../i18n/messages/en';
import { useT } from '../../i18n/provider';
import { IS_FIREFOX } from '../../links/platform';
import { ALL_SITES } from '../../links/rules';
import type { AutoOpenMode } from '../../settings/schema';
import { useSettings } from '../../settings/store';
import { Dialog } from '../../ui/overlays';
import { Button, cx, IconButton } from '../../ui/primitives';

interface LinksDialogState {
  open: boolean;
  show: (open: boolean) => void;
}

export const useLinksDialog = create<LinksDialogState>((set) => ({ open: false, show: (open) => set({ open }) }));

function hostOf(pattern: string): string {
  return /^https?:\/\/([^/]+)\/\*$/.exec(pattern)?.[1] ?? pattern;
}

const MODES: AutoOpenMode[] = ['off', 'sites', 'all'];

/** The Links dialog (SPEC 15.5): automatic opening off, on allowed sites, or on all sites. */
export function LinksDialog() {
  const { t } = useT();
  const open = useLinksDialog((s) => s.open);
  const show = useLinksDialog((s) => s.show);
  const settings = useSettings((s) => s.settings);
  const update = useSettings((s) => s.update);
  const [choice, setChoice] = useState<AutoOpenMode>(settings.autoOpen);
  const [denied, setDenied] = useState(false);

  useEffect(() => {
    if (open) {
      setChoice(settings.autoOpen);
      setDenied(false);
    }
  }, [open, settings.autoOpen]);

  const choose = (mode: AutoOpenMode) => {
    setChoice(mode);
    setDenied(false);
    // "On all sites" needs the browser prompt first; the button below asks for it.
    if (mode !== 'all') update({ autoOpen: mode });
  };

  const allowAll = async () => {
    let granted = false;
    try {
      granted = await browser.permissions.request({ origins: [...ALL_SITES] });
    } catch {
      granted = false;
    }
    if (granted) update({ autoOpen: 'all' });
    else setDenied(true);
  };

  const removeSite = async (site: string) => {
    try {
      await browser.permissions.remove({ origins: [site] });
    } catch {
      // A site that the manifest requires cannot be removed; the list entry still goes.
    }
    update({ autoOpenSites: settings.autoOpenSites.filter((item) => item !== site) });
  };

  return (
    <Dialog open={open} onOpenChange={show} title={t('links.title')} closeLabel={t('common.close')} width="md">
      <p className="text-menu text-muted text-pretty">{t('links.body')}</p>
      <RadioGroup.Root
        value={choice}
        onValueChange={(value) => choose(value as AutoOpenMode)}
        aria-label={t('links.title')}
        className="mt-4 flex flex-col gap-1"
        data-testid="links-modes"
      >
        {MODES.map((mode) => (
          <label
            key={mode}
            htmlFor={`links-mode-${mode}`}
            className={cx(
              'flex cursor-default gap-3 rounded-sm border px-3 py-2.5 transition-colors transition-quick',
              choice === mode ? 'border-line-strong bg-wash' : 'border-transparent hover:bg-wash',
            )}
          >
            <RadioGroup.Item
              id={`links-mode-${mode}`}
              value={mode}
              className="mt-0.5 flex size-4 shrink-0 items-center justify-center rounded-full border border-line-strong bg-paper data-[state=checked]:border-primary"
            >
              <RadioGroup.Indicator className="block size-2 rounded-full bg-primary" />
            </RadioGroup.Item>
            <span className="flex flex-col">
              <span className="text-menu font-medium text-ink">{t(`links.mode.${mode}` as MessageId)}</span>
              <span className="text-meta text-muted text-pretty">{t(`links.mode.${mode}.hint` as MessageId)}</span>
            </span>
          </label>
        ))}
      </RadioGroup.Root>

      {choice === 'sites' ? (
        <section className="mt-5" aria-label={t('links.sites.label')}>
          <h3 className="text-meta text-muted">{t('links.sites.label')}</h3>
          {settings.autoOpenSites.length ? (
            <ul className="mt-2 divide-y divide-line border-y border-line" data-testid="links-sites">
              {settings.autoOpenSites.map((site) => (
                <li key={site} className="flex min-h-10 items-center justify-between gap-3 pl-1">
                  <span className="truncate text-menu text-ink">{hostOf(site)}</span>
                  <IconButton
                    icon={X}
                    iconSize={16}
                    label={t('links.sites.remove', { host: hostOf(site) })}
                    onClick={() => void removeSite(site)}
                  />
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-2 text-meta text-muted text-pretty">{t('links.sites.empty')}</p>
          )}
        </section>
      ) : null}

      {choice === 'all' && settings.autoOpen !== 'all' ? (
        <section className="mt-5 rounded-sm border border-line bg-page p-4" data-testid="links-all">
          <p className="text-menu text-ink text-pretty">{t('links.all.explain')}</p>
          <Button variant="primary" icon={Globe} className="mt-3" onClick={() => void allowAll()}>
            {t('links.all.allow')}
          </Button>
          {denied ? (
            <p className="mt-2 text-meta text-accent-text" role="alert">
              {t('links.all.denied')}
            </p>
          ) : null}
        </section>
      ) : null}

      {choice === 'all' && !IS_FIREFOX ? (
        <p className="mt-4 text-meta text-muted text-pretty">{t('links.file')}</p>
      ) : null}
    </Dialog>
  );
}
