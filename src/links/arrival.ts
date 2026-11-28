import type { AutoOpenMode } from '../settings/schema';
import { isBookPath, originPattern } from './url';

/**
 * How a book link reached the open route (SPEC 15.4 and 15.7).
 * - Trusted: the user chose the link inside the extension (link menu with a valid token, the "Open from
 *   link" dialog, or a click on "Open book" in the confirm state).
 * - Untrusted: every other load of the route (a redirect rule, a web page, a reload, a pasted address).
 */
export interface ArrivalInput {
  trusted: boolean;
  url: URL;
  mode: AutoOpenMode;
  /** The automatic site list (`https://host/*`). */
  sites: string[];
  /** The extension has site access for the URL's origin. */
  siteAccess: boolean;
  /** File access is on (Chromium). */
  fileAccess: boolean;
}

export type ArrivalDecision =
  | { action: 'confirm' }
  | {
      action: 'download';
      credentials: 'include' | 'omit';
      /** Offer "Try again signed in to <host>" after 401, 403, or "not an EPUB". */
      signedInRetry: boolean;
    };

/** Decide what the open route may do for an arrival. Pure function. */
export function decideArrival(input: ArrivalInput): ArrivalDecision {
  const { url } = input;
  const isFile = url.protocol === 'file:';
  if (input.trusted) {
    return { action: 'download', credentials: !isFile && input.siteAccess ? 'include' : 'omit', signedInRetry: false };
  }
  const book = isBookPath(url.href);
  if (isFile) {
    if (input.mode === 'all' && input.fileAccess && book) {
      return { action: 'download', credentials: 'omit', signedInRetry: false };
    }
    return { action: 'confirm' };
  }
  // "Off": no untrusted arrival downloads.
  if (input.mode === 'off') return { action: 'confirm' };
  // The user named this site as a book site: download with cookies.
  if (book && input.siteAccess && input.sites.includes(originPattern(url))) {
    return { action: 'download', credentials: 'include', signedInRetry: false };
  }
  // "On all sites": download without cookies; the user can repeat it signed in with one click.
  if (book && input.siteAccess && input.mode === 'all') {
    return { action: 'download', credentials: 'omit', signedInRetry: true };
  }
  // Anything else: no request and no file read before a click.
  return { action: 'confirm' };
}

/** True for the results after which "Try again signed in" is offered. */
export function wantsSignedInRetry(state: { status: string; httpStatus?: number }): boolean {
  return (
    state.status === 'not-epub' ||
    (state.status === 'network' && (state.httpStatus === 401 || state.httpStatus === 403))
  );
}
