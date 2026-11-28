import { describe, expect, it } from 'vitest';
import { LOCALES, matchLocale, resolveLocale } from './locales';

describe('locale resolution', () => {
  it('has the 11 locales', () => {
    expect(LOCALES.map((l) => l.code)).toEqual([
      'en',
      'zh_CN',
      'zh_TW',
      'ja',
      'ko',
      'es',
      'fr',
      'de',
      'pt_BR',
      'vi',
      'id',
    ]);
  });

  it('maps browser tags to supported locales', () => {
    expect(matchLocale('fr-CA')).toBe('fr');
    expect(matchLocale('zh-CN')).toBe('zh_CN');
    expect(matchLocale('zh-Hans-SG')).toBe('zh_CN');
    expect(matchLocale('zh-TW')).toBe('zh_TW');
    expect(matchLocale('zh-HK')).toBe('zh_TW');
    expect(matchLocale('zh-Hant')).toBe('zh_TW');
    expect(matchLocale('pt-PT')).toBe('pt_BR');
    expect(matchLocale('pt_BR')).toBe('pt_BR');
    expect(matchLocale('de-AT')).toBe('de');
    expect(matchLocale('in')).toBe('id');
    expect(matchLocale('nl')).toBeNull();
    expect(matchLocale('')).toBeNull();
  });

  it('takes the first supported language, with English as the fallback', () => {
    expect(resolveLocale(['nl-NL', 'ja-JP', 'en'])).toBe('ja');
    expect(resolveLocale(['nl', 'sv'])).toBe('en');
    expect(resolveLocale([])).toBe('en');
  });
});
