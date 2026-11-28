import { matchLocale } from '../../i18n/locales';
import { useLibrary } from '../../library/store';
import { openBook } from '../../router';

/** The welcome-book file name for a UI locale tag. */
export function welcomeFileName(localeTag: string): string {
  return `welcome-${matchLocale(localeTag) ?? 'en'}.epub`;
}

/**
 * Add the welcome book for the active UI locale and open it. It is not on the
 * shelf until the user opens it (SPEC 5.4).
 */
export async function openWelcomeBook(localeTag: string): Promise<void> {
  const name = welcomeFileName(localeTag);
  // The welcome books are files of this extension (public/welcome/).
  const response = await fetch(`/welcome/${name}`);
  if (!response.ok) return;
  const file = new File([await response.blob()], name, { type: 'application/epub+zip' });
  const [item] = await useLibrary.getState().importFiles([file]);
  useLibrary.getState().dismissImports();
  if (item?.bookId) openBook(item.bookId);
}
