/** The 11 UI locales. `code` is the `_locales` folder name; `tag` is the BCP 47 tag. */
export const LOCALES = [
  { code: 'en', tag: 'en', name: 'English' },
  { code: 'zh_CN', tag: 'zh-CN', name: '简体中文' },
  { code: 'zh_TW', tag: 'zh-TW', name: '繁體中文' },
  { code: 'ja', tag: 'ja', name: '日本語' },
  { code: 'ko', tag: 'ko', name: '한국어' },
  { code: 'es', tag: 'es', name: 'Español' },
  { code: 'fr', tag: 'fr', name: 'Français' },
  { code: 'de', tag: 'de', name: 'Deutsch' },
  { code: 'pt_BR', tag: 'pt-BR', name: 'Português (Brasil)' },
  { code: 'vi', tag: 'vi', name: 'Tiếng Việt' },
  { code: 'id', tag: 'id', name: 'Bahasa Indonesia' },
] as const;

export type LocaleCode = (typeof LOCALES)[number]['code'];

export const DEFAULT_LOCALE: LocaleCode = 'en';

export function localeTag(code: LocaleCode): string {
  return LOCALES.find((locale) => locale.code === code)?.tag ?? 'en';
}

/** Map one browser language tag to a supported locale, or null. */
export function matchLocale(tag: string): LocaleCode | null {
  const lower = tag.trim().replace('_', '-').toLowerCase();
  if (!lower) return null;
  const [language, ...rest] = lower.split('-');
  if (language === 'zh') {
    const traditional = rest.some((part) => ['tw', 'hk', 'mo', 'hant'].includes(part));
    return traditional ? 'zh_TW' : 'zh_CN';
  }
  if (language === 'pt') return 'pt_BR';
  if (language === 'in') return 'id';
  const found = LOCALES.find((locale) => locale.code === language);
  return found ? found.code : null;
}

/** The first supported locale in a list of browser languages, or English. */
export function resolveLocale(preferred: readonly string[]): LocaleCode {
  for (const tag of preferred) {
    const match = matchLocale(tag);
    if (match) return match;
  }
  return DEFAULT_LOCALE;
}
