import { type ReactNode, useEffect, useMemo, useState } from 'react';
import { IntlProvider, useIntl } from 'react-intl';
import { browser } from 'wxt/browser';
import { useSettings } from '../settings/store';
import { DEFAULT_LOCALE, type LocaleCode, localeTag, resolveLocale } from './locales';
import en, { type Catalog, type MessageId } from './messages/en';

// English is in the main bundle; the other catalogs load on demand.
const loaders: Record<LocaleCode, () => Promise<{ default: Catalog }>> = {
  en: async () => ({ default: en }),
  zh_CN: () => import('./messages/zh_CN'),
  zh_TW: () => import('./messages/zh_TW'),
  ja: () => import('./messages/ja'),
  ko: () => import('./messages/ko'),
  es: () => import('./messages/es'),
  fr: () => import('./messages/fr'),
  de: () => import('./messages/de'),
  pt_BR: () => import('./messages/pt_BR'),
  vi: () => import('./messages/vi'),
  id: () => import('./messages/id'),
};

/** The browser UI languages, most preferred first. */
export function browserLanguages(): string[] {
  const list: string[] = [];
  try {
    const ui = browser.i18n?.getUILanguage?.();
    if (ui) list.push(ui);
  } catch {
    // Not available outside the extension.
  }
  if (typeof navigator !== 'undefined') list.push(...(navigator.languages ?? []), navigator.language);
  return list.filter(Boolean);
}

export function activeLocale(setting: LocaleCode | 'auto'): LocaleCode {
  return setting === 'auto' ? resolveLocale(browserLanguages()) : setting;
}

const cache = new Map<LocaleCode, Catalog>([['en', en]]);

/** Load a catalog. Resolves at once for a catalog that is already loaded. */
export async function loadCatalog(code: LocaleCode): Promise<Catalog> {
  const cached = cache.get(code);
  if (cached) return cached;
  const catalog = (await loaders[code]()).default;
  cache.set(code, catalog);
  return catalog;
}

export function I18nProvider({ children }: { children: ReactNode }) {
  const setting = useSettings((state) => state.settings.locale);
  const code = activeLocale(setting);
  const [loaded, setLoaded] = useState<{ code: LocaleCode; catalog: Catalog } | null>(() => {
    const catalog = cache.get(code);
    return catalog ? { code, catalog } : null;
  });

  useEffect(() => {
    let alive = true;
    void loadCatalog(code).then((catalog) => {
      if (alive) setLoaded({ code, catalog });
    });
    return () => {
      alive = false;
    };
  }, [code]);

  const current = loaded ?? { code: DEFAULT_LOCALE, catalog: en };
  const tag = localeTag(current.code);

  useEffect(() => {
    document.documentElement.lang = tag;
    document.documentElement.dir = 'ltr';
  }, [tag]);

  if (!loaded) return null;
  return (
    <IntlProvider locale={tag} messages={current.catalog} defaultLocale="en">
      {children}
    </IntlProvider>
  );
}

type Values = Record<string, string | number | Date | null | undefined>;

/** Translate a message ID. A typed wrapper of `intl.formatMessage`. */
export function useT() {
  const intl = useIntl();
  // Stable functions for one locale, so effects that use them do not run again on each render.
  return useMemo(() => {
    const t = (id: MessageId, values?: Values): string => intl.formatMessage({ id }, values);
    const percent = (fraction: number): string =>
      intl.formatNumber(Math.min(1, Math.max(0, fraction)), { style: 'percent', maximumFractionDigits: 0 });
    return { t, percent, intl };
  }, [intl]);
}
