import type { BookErrorCode } from '../engine/types';
import type { DownloadError } from './download';
import type { UrlError } from './url';

/** States of the open route (SPEC 15.3 and 15.4). */
export type OpenState =
  | { status: 'checking' }
  | { status: 'confirm' }
  | { status: 'invalid'; error: UrlError }
  | { status: 'downloading'; loaded: number; total: number | null }
  | { status: 'importing' }
  | { status: 'needs-access' }
  | { status: 'needs-file-access' }
  | { status: 'file-unsupported' }
  | { status: 'not-epub' }
  | { status: 'drm' }
  | { status: 'damaged' }
  | { status: 'storage' }
  | { status: 'too-large'; limit: number }
  | { status: 'network'; httpStatus?: number; stalled?: boolean }
  | { status: 'cancelled' }
  | { status: 'done'; bookId: string };

export type OpenEvent =
  | { type: 'confirm' }
  | { type: 'start' }
  | { type: 'progress'; loaded: number; total: number | null }
  | { type: 'downloaded' }
  | { type: 'failed'; error: DownloadError }
  | { type: 'imported'; bookId: string }
  | { type: 'import-failed'; code: BookErrorCode | 'storage' };

/** Before the arrival decision: no request yet. */
export const INITIAL_OPEN_STATE: OpenState = { status: 'checking' };

/** States that end the flow. */
export function isFinal(state: OpenState): boolean {
  return state.status !== 'downloading' && state.status !== 'importing' && state.status !== 'checking';
}

/** States that offer "Try again" (network and access states). */
export function canRetry(state: OpenState): boolean {
  return ['needs-access', 'needs-file-access', 'network', 'cancelled'].includes(state.status);
}

/** The state machine of the open route. Pure. */
export function openReducer(state: OpenState, event: OpenEvent): OpenState {
  switch (event.type) {
    case 'confirm':
      return state.status === 'checking' ? { status: 'confirm' } : state;
    case 'start':
      return { status: 'downloading', loaded: 0, total: null };
    case 'progress':
      if (state.status !== 'downloading') return state;
      return { status: 'downloading', loaded: event.loaded, total: event.total };
    case 'downloaded':
      return state.status === 'downloading' ? { status: 'importing' } : state;
    case 'failed': {
      if (state.status !== 'downloading') return state;
      const error = event.error;
      switch (error.kind) {
        case 'too-large':
          return { status: 'too-large', limit: error.limit };
        case 'network':
          return { status: 'network', httpStatus: error.status, stalled: error.stalled };
        default:
          return { status: error.kind };
      }
    }
    case 'imported':
      return state.status === 'importing' ? { status: 'done', bookId: event.bookId } : state;
    case 'import-failed': {
      if (state.status !== 'importing') return state;
      // A link that returned something that is not a ZIP is "not an EPUB" (for example a sign-in page).
      if (event.code === 'not-epub') return { status: 'not-epub' };
      return { status: event.code };
    }
  }
}
