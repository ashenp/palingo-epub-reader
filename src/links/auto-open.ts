import { browser } from 'wxt/browser';
import { migrateSettings, SETTINGS_KEY, type Settings } from '../settings/schema';
import { fileAccessAllowed } from './platform';
import { ALL_SITES, buildRules, FIRST_RULE_ID } from './rules';

async function readSettings(): Promise<Settings> {
  const stored = await browser.storage.local.get(SETTINGS_KEY);
  return migrateSettings(stored[SETTINGS_KEY]);
}

async function writeSettings(settings: Settings): Promise<void> {
  await browser.storage.local.set({ [SETTINGS_KEY]: settings });
}

async function granted(origins: string[]): Promise<boolean> {
  try {
    return await browser.permissions.contains({ origins });
  } catch {
    return false;
  }
}

/** Write the redirect rules for the current settings and site access (SPEC 15.5). */
export async function syncAutoOpenRules(): Promise<void> {
  const settings = await readSettings();
  const sites: string[] = [];
  for (const site of settings.autoOpenSites) if (await granted([site])) sites.push(site);
  const rules = buildRules({
    mode: settings.autoOpen,
    sites,
    allSitesGranted: settings.autoOpen === 'all' && (await granted([...ALL_SITES])),
    readerUrl: browser.runtime.getURL('/reader.html'),
    includeFile: settings.autoOpen === 'all' && (await fileAccessAllowed()),
  });
  const existing = await browser.declarativeNetRequest.getDynamicRules();
  await browser.declarativeNetRequest.updateDynamicRules({
    removeRuleIds: existing.map((rule) => rule.id).filter((id) => id >= FIRST_RULE_ID),
    addRules: rules as Parameters<typeof browser.declarativeNetRequest.updateDynamicRules>[0]['addRules'],
  });
}

/**
 * Site access was removed (for example in the browser settings): remove those sites from the automatic
 * list, and turn "On all sites" off when access to all sites is gone. Storage changes then sync the rules.
 */
export async function onSiteAccessRemoved(origins: string[]): Promise<void> {
  if (!origins.length) return;
  const settings = await readSettings();
  const removed = new Set(origins);
  const sites = settings.autoOpenSites.filter((site) => !removed.has(site));
  const allGone = settings.autoOpen === 'all' && ALL_SITES.some((pattern) => removed.has(pattern));
  if (sites.length === settings.autoOpenSites.length && !allGone) return;
  await writeSettings({ ...settings, autoOpenSites: sites, autoOpen: allGone ? 'off' : settings.autoOpen });
}

/** Background wiring: keep the rules in step with the settings and the site access. */
export function watchAutoOpen(): void {
  const sync = () => void syncAutoOpenRules().catch(() => undefined);
  browser.runtime.onInstalled.addListener(sync);
  browser.runtime.onStartup.addListener(sync);
  browser.storage.onChanged.addListener((changes, area) => {
    if (area === 'local' && SETTINGS_KEY in changes) sync();
  });
  browser.permissions.onAdded.addListener(sync);
  browser.permissions.onRemoved.addListener((permissions) => {
    void onSiteAccessRemoved(permissions.origins ?? []).then(sync);
  });
}
