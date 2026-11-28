import { create } from 'zustand';
import { DEFAULT_SETTINGS, migrateSettings, type Settings } from './schema';
import { saveSettings } from './storage';

interface SettingsState {
  settings: Settings;
  /** Replace settings without saving (initial load, change from another tab). */
  hydrate: (settings: Settings) => void;
  /** Change some settings and save them. */
  update: (patch: Partial<Settings>) => void;
}

export const useSettings = create<SettingsState>((set, get) => ({
  settings: DEFAULT_SETTINGS,
  hydrate: (settings) => set({ settings }),
  update: (patch) => {
    const next = migrateSettings({ ...get().settings, ...patch });
    set({ settings: next });
    void saveSettings(next).catch(() => {
      // Storage can fail only when the extension context is gone; the UI keeps the value.
    });
  },
}));
