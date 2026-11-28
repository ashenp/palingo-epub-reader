import { browser } from 'wxt/browser';
import { originPattern } from './url';

/** True in the Firefox build. */
export const IS_FIREFOX = import.meta.env.BROWSER === 'firefox';

/** True when the extension has site access for the URL's origin. */
export async function hasSiteAccess(url: URL): Promise<boolean> {
  if (url.protocol === 'file:') return true;
  try {
    return await browser.permissions.contains({ origins: [originPattern(url)] });
  } catch {
    return false;
  }
}

/** Ask for site access for one origin. Call only from a click on a button that names the site. */
export async function requestSiteAccess(url: URL): Promise<boolean> {
  try {
    return await browser.permissions.request({ origins: [originPattern(url)] });
  } catch {
    return false;
  }
}

/** True when the browser setting "Allow access to file URLs" is on for this extension. */
export async function fileAccessAllowed(): Promise<boolean> {
  if (IS_FIREFOX) return false;
  try {
    return await browser.extension.isAllowedFileSchemeAccess();
  } catch {
    return false;
  }
}

/** The address of this extension's details page, where the user turns on file access. */
export function extensionDetailsAddress(): string {
  const isEdge = /\bEdg\//.test(navigator.userAgent);
  return `${isEdge ? 'edge' : 'chrome'}://extensions/?id=${browser.runtime.id}`;
}

/** Open the extension details page. Returns false when the browser refuses. */
export async function openExtensionDetails(): Promise<boolean> {
  try {
    await browser.tabs.create({ url: extensionDetailsAddress() });
    return true;
  } catch {
    return false;
  }
}

/** `browser.storage.session` as a token area (extension pages and the background only). */
export function sessionArea(): import('./open-token').TokenArea {
  const area = browser.storage.session;
  return {
    get: (key) => area.get(key),
    set: (items) => area.set(items),
    remove: (key) => area.remove(key),
  };
}

let trustedUrl: string | null = null;

/** Mark the next open route for this URL as a trusted arrival (the "Open from link" dialog). In memory only. */
export function markTrusted(url: string): void {
  trustedUrl = url;
}

/** True once when the open route is for the URL that the dialog marked. */
export function takeTrusted(url: string): boolean {
  const ok = trustedUrl === url;
  trustedUrl = null;
  return ok;
}
