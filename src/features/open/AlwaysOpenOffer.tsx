import { ArrowRight, BookCheck, Zap } from 'lucide-react';
import { useT } from '../../i18n/provider';
import { displayHost, originPattern } from '../../links/url';
import { useSettings } from '../../settings/store';
import { PalingoMark } from '../../ui/brand';
import { Button } from '../../ui/primitives';

/**
 * After a download that used site access, offer automatic opening for that site (SPEC 15.5). Only this
 * offer and the Links dialog change the automatic list; both need a click from the user.
 */
export function AlwaysOpenOffer({ url, onDone }: { url: URL; onDone: () => void }) {
  const { t } = useT();
  const settings = useSettings((state) => state.settings);
  const update = useSettings((state) => state.update);
  const host = displayHost(url);
  const pattern = originPattern(url);
  return (
    <div className="flex min-h-full flex-col bg-page" data-testid="open-screen" data-state="offer">
      <header className="mx-auto flex h-16 w-full max-w-[1120px] items-center gap-2.5 px-8 max-sm:px-4">
        <PalingoMark size={28} />
        <span className="font-display text-[20px] leading-7 font-medium tracking-[-0.01em] text-ink max-sm:hidden">
          {t('app.name')}
        </span>
      </header>
      <main className="mx-auto flex w-full max-w-[520px] flex-1 flex-col justify-center px-6 pb-24">
        <BookCheck size={32} strokeWidth={1.25} aria-hidden className="text-muted" />
        <h1 className="mt-5 font-display text-[28px] leading-9 font-medium tracking-[-0.01em] text-ink text-balance max-sm:text-[24px] max-sm:leading-8">
          {t('offer.title')}
        </h1>
        <p className="mt-4 text-[15px] leading-6 text-muted text-pretty">{t('offer.body', { host })}</p>
        <div className="mt-8 flex flex-wrap items-center gap-2">
          <Button
            variant="primary"
            icon={Zap}
            onClick={() => {
              update({
                autoOpen: settings.autoOpen === 'all' ? 'all' : 'sites',
                autoOpenSites: [...settings.autoOpenSites.filter((site) => site !== pattern), pattern],
              });
              onDone();
            }}
          >
            {t('offer.accept', { host })}
          </Button>
          <Button
            icon={ArrowRight}
            className="flex-row-reverse"
            onClick={() => {
              update({ autoOpenDeclined: [...settings.autoOpenDeclined.filter((site) => site !== pattern), pattern] });
              onDone();
            }}
          >
            {t('offer.decline')}
          </Button>
        </div>
      </main>
    </div>
  );
}

/** True when the offer applies: a web link from a site with site access that is not in the list yet. */
export function shouldOffer(
  url: URL,
  usedSiteAccess: boolean,
  settings: { autoOpen: string; autoOpenSites: string[]; autoOpenDeclined: string[] },
): boolean {
  if (url.protocol === 'file:' || !usedSiteAccess || settings.autoOpen === 'all') return false;
  const pattern = originPattern(url);
  return !settings.autoOpenSites.includes(pattern) && !settings.autoOpenDeclined.includes(pattern);
}
