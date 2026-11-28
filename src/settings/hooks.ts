import { useEffect, useState } from 'react';
import type { ResolvedTheme, Settings } from './schema';
import { resolveTheme } from './schema';
import { useSettings } from './store';

export type { ShelfSort } from './schema';

/** One settings value. */
export function useSettingsValue<K extends keyof Settings>(key: K): Settings[K] {
  return useSettings((state) => state.settings[key]);
}

const DARK_QUERY = '(prefers-color-scheme: dark)';

/** The theme to show now, following the system when the setting is `system`. */
export function useResolvedTheme(): ResolvedTheme {
  const choice = useSettingsValue('theme');
  const [prefersDark, setPrefersDark] = useState(() => window.matchMedia(DARK_QUERY).matches);
  useEffect(() => {
    const query = window.matchMedia(DARK_QUERY);
    const onChange = () => setPrefersDark(query.matches);
    query.addEventListener('change', onChange);
    return () => query.removeEventListener('change', onChange);
  }, []);
  return resolveTheme(choice, prefersDark);
}

/** Set `data-theme` on <html>. One setting controls the UI and the book page. */
export function useApplyTheme(): ResolvedTheme {
  const theme = useResolvedTheme();
  useEffect(() => {
    document.documentElement.dataset.theme = theme;
  }, [theme]);
  return theme;
}
