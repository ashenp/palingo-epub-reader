import { describe, expect, it } from 'vitest';
import { fakeBrowser } from 'wxt/testing/fake-browser';
import { DEFAULT_SETTINGS, migrateSettings, resolveTheme, SETTINGS_KEY } from './schema';
import { loadSettings, saveSettings } from './storage';

describe('settings migration', () => {
  it('returns the defaults for an empty or invalid value', () => {
    expect(migrateSettings(undefined)).toEqual(DEFAULT_SETTINGS);
    expect(migrateSettings('x')).toEqual(DEFAULT_SETTINGS);
    expect(migrateSettings(null)).toEqual(DEFAULT_SETTINGS);
  });

  it('keeps valid values and replaces invalid ones with the default', () => {
    const out = migrateSettings({
      version: 1,
      theme: 'sepia',
      locale: 'fr',
      font: 'comic-sans',
      fontSize: 99,
      lineHeight: 1.0,
      margin: 'wide',
      justify: 'yes',
      flow: 'scrolled',
      columns: '3',
      unknownKey: true,
    });
    expect(out).toMatchObject({
      theme: 'sepia',
      locale: 'fr',
      font: DEFAULT_SETTINGS.font,
      fontSize: 28,
      lineHeight: 1.3,
      margin: 'wide',
      justify: DEFAULT_SETTINGS.justify,
      flow: 'scrolled',
      columns: DEFAULT_SETTINGS.columns,
    });
    expect(out).not.toHaveProperty('unknownKey');
  });

  it('migrates version 1 to version 2 with automatic opening off', () => {
    const out = migrateSettings({ version: 1, theme: 'night', fontSize: 20 });
    expect(out).toMatchObject({ version: 2, theme: 'night', fontSize: 20, autoOpen: 'off', autoOpenSites: [] });
  });

  it('keeps valid site patterns only', () => {
    const out = migrateSettings({
      version: 2,
      autoOpen: 'sites',
      autoOpenSites: [
        'https://a.org/*',
        'https://a.org/*',
        'http://127.0.0.1/*',
        'file:///*',
        '<all_urls>',
        'https://*/*',
        5,
      ],
    });
    expect(out.autoOpen).toBe('sites');
    expect(out.autoOpenSites).toEqual(['https://a.org/*', 'http://127.0.0.1/*']);
  });

  it('rounds to the setting steps', () => {
    expect(migrateSettings({ fontSize: 17.4, lineHeight: 1.63 })).toMatchObject({ fontSize: 17, lineHeight: 1.65 });
  });

  it('treats an unknown locale as auto', () => {
    expect(migrateSettings({ locale: 'xx' }).locale).toBe('auto');
  });

  it('resolves the system theme', () => {
    expect(resolveTheme('system', true)).toBe('night');
    expect(resolveTheme('system', false)).toBe('paper');
    expect(resolveTheme('black', false)).toBe('black');
  });

  it('stores settings under one key in storage.local', async () => {
    fakeBrowser.reset();
    expect(await loadSettings()).toEqual(DEFAULT_SETTINGS);
    await saveSettings({ ...DEFAULT_SETTINGS, theme: 'night' });
    const raw = await fakeBrowser.storage.local.get(SETTINGS_KEY);
    expect((raw[SETTINGS_KEY] as { theme: string }).theme).toBe('night');
    expect((await loadSettings()).theme).toBe('night');
  });
});
