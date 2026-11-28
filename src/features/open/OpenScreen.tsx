import {
  AlertCircle,
  ArrowLeft,
  BookDown,
  BookOpen,
  Copy,
  FileLock2,
  Globe,
  KeyRound,
  LogIn,
  RotateCw,
  Settings2,
  ShieldQuestion,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from 'react';
import type { MessageId } from '../../i18n/messages/en';
import { useT } from '../../i18n/provider';
import { useLibrary } from '../../library/store';
import { type ArrivalDecision, decideArrival, wantsSignedInRetry } from '../../links/arrival';
import { DownloadFailure, downloadBook } from '../../links/download';
import { canRetry, INITIAL_OPEN_STATE, type OpenEvent, type OpenState, openReducer } from '../../links/open-state';
import { consumeToken } from '../../links/open-token';
import {
  extensionDetailsAddress,
  fileAccessAllowed,
  hasSiteAccess,
  IS_FIREFOX,
  openExtensionDetails,
  requestSiteAccess,
  sessionArea,
  takeTrusted,
} from '../../links/platform';
import { checkBookUrl, chooseFileName, displayHost } from '../../links/url';
import { goToShelf, replaceWithBook } from '../../router';
import { useSettings } from '../../settings/store';
import { PalingoMark } from '../../ui/brand';
import { Button } from '../../ui/primitives';
import { useFileSize } from '../shelf/BookDetails';
import { AlwaysOpenOffer, shouldOffer } from './AlwaysOpenOffer';

/**
 * The open route (SPEC 15.3): download a book link, import it, then replace the route with the book.
 * This page acts on nothing but a download of the given URL under the rules of SPEC 15.4.
 * Before any request or file read, it decides how the link arrived (SPEC 15.7, `decideArrival`).
 */
export default function OpenScreen({ url, token }: { url: string; token: string | null }) {
  const { t, intl } = useT();
  const fileSize = useFileSize();
  const check = useMemo(() => checkBookUrl(url), [url]);
  const [state, send] = useReducer(
    openReducer,
    check.ok ? INITIAL_OPEN_STATE : ({ status: 'invalid', error: check.error } as OpenState),
  );
  const [copied, setCopied] = useState(false);
  const controller = useRef<AbortController | null>(null);
  const runId = useRef(0);
  const usedAccess = useRef(false);
  /** The arrival is trusted (link menu token, Open from link dialog, or a click on "Open book"). */
  const trusted = useRef(false);
  /** Read the token or the dialog mark once; React StrictMode runs the mount effect twice. */
  const arrival = useRef<Promise<boolean> | null>(null);
  const decision = useRef<ArrivalDecision | null>(null);
  const credentials = useRef<'include' | 'omit'>('omit');
  const [offerBook, setOfferBook] = useState<string | null>(null);
  const importOne = useLibrary((s) => s.importOne);

  const target = check.ok ? check.url : null;
  const host = target ? displayHost(target) : '';
  const fileName = target ? chooseFileName(target, null) : '';

  const run = useCallback(async () => {
    if (!target) return;
    const withCookies = credentials.current === 'include';
    // Only the latest run may change the state; an aborted run ends quietly.
    const id = ++runId.current;
    const dispatch = (event: OpenEvent) => {
      if (id === runId.current) send(event);
    };
    dispatch({ type: 'start' });
    if (target.protocol === 'file:') {
      if (IS_FIREFOX) return dispatch({ type: 'failed', error: { kind: 'file-unsupported' } });
      if (!(await fileAccessAllowed())) return dispatch({ type: 'failed', error: { kind: 'needs-file-access' } });
    }
    const access = await hasSiteAccess(target);
    usedAccess.current = access && withCookies && target.protocol !== 'file:';
    controller.current?.abort();
    const current = new AbortController();
    controller.current = current;
    let file: File;
    try {
      file = await downloadBook(target, {
        signal: current.signal,
        hasSiteAccess: access,
        credentials: withCookies ? 'include' : 'omit',
        onProgress: (progress) => dispatch({ type: 'progress', ...progress }),
      });
    } catch (error) {
      if (current.signal.aborted && !(error instanceof DownloadFailure)) return;
      dispatch({
        type: 'failed',
        error: error instanceof DownloadFailure ? error.error : { kind: 'network' },
      });
      return;
    }
    dispatch({ type: 'downloaded' });
    const result = await importOne(file);
    if (result.status === 'error') return dispatch({ type: 'import-failed', code: result.code });
    dispatch({ type: 'imported', bookId: result.book.id });
  }, [target, importOne]);

  /** Decide what this arrival may do, then download or show the confirm state. */
  const decideAndRun = useCallback(async (): Promise<boolean> => {
    if (!target) return false;
    const isFile = target.protocol === 'file:';
    const { settings } = useSettings.getState();
    const next = decideArrival({
      trusted: trusted.current,
      url: target,
      mode: settings.autoOpen,
      sites: settings.autoOpenSites,
      siteAccess: isFile ? false : await hasSiteAccess(target),
      fileAccess: isFile ? await fileAccessAllowed() : false,
    });
    decision.current = next;
    if (next.action === 'confirm') return false;
    credentials.current = next.credentials;
    void run();
    return true;
  }, [target, run]);

  // Once per URL. Nothing is requested and no file is read until the arrival is known.
  useEffect(() => {
    if (!target) return;
    let live = true;
    arrival.current ??= token
      ? consumeToken(sessionArea(), token, url).catch(() => false)
      : Promise.resolve(takeTrusted(target.href));
    void arrival.current.then(async (isTrusted) => {
      if (!live) return;
      trusted.current = isTrusted;
      const started = await decideAndRun();
      if (live && !started) send({ type: 'confirm' });
    });
    return () => {
      live = false;
      controller.current?.abort();
    };
  }, [target, token, url, decideAndRun]);

  useEffect(() => {
    document.title = t('app.name');
  }, [t]);

  useEffect(() => {
    if (state.status !== 'done' || !target) return;
    // No offer after an untrusted arrival: only a link that the user chose can add a site (SPEC 15.7).
    if (trusted.current && shouldOffer(target, usedAccess.current, useSettings.getState().settings)) {
      setOfferBook(state.bookId);
    } else replaceWithBook(state.bookId);
  }, [state, target]);

  if (offerBook && target) {
    return <AlwaysOpenOffer url={target} onDone={() => replaceWithBook(offerBook)} />;
  }

  const actions: React.ReactNode[] = [];
  let icon = AlertCircle;
  let title = '';
  let body = '';
  const busy = state.status === 'downloading' || state.status === 'importing';
  switch (state.status) {
    case 'checking':
      icon = ShieldQuestion;
      title = t('open.checking');
      break;
    case 'confirm':
      icon = BookOpen;
      title = t('open.confirm.title');
      body = t('open.confirm.body');
      actions.push(
        <Button
          key="open"
          variant="primary"
          icon={BookOpen}
          onClick={() => {
            trusted.current = true;
            void decideAndRun();
          }}
        >
          {t('open.confirm.open')}
        </Button>,
      );
      break;
    case 'downloading':
      icon = BookDown;
      title = t('open.downloading');
      break;
    case 'importing':
      icon = BookDown;
      title = t('open.importing');
      break;
    case 'done':
      icon = BookDown;
      title = t('open.importing');
      break;
    case 'invalid':
      title = t('open.invalid.title');
      body = t(`link.error.${state.error}` as MessageId);
      break;
    case 'needs-access':
      icon = KeyRound;
      title = t('open.needsAccess.title', { host });
      body = t('open.needsAccess.body');
      actions.push(
        <Button
          key="allow"
          variant="primary"
          icon={Globe}
          onClick={async () => {
            if (!target) return;
            if (!(await requestSiteAccess(target))) return;
            // The user named the site in the browser prompt: a trusted arrival with cookies.
            trusted.current = true;
            credentials.current = 'include';
            void run();
          }}
        >
          {t('open.needsAccess.action', { host })}
        </Button>,
      );
      break;
    case 'needs-file-access':
      icon = FileLock2;
      title = t('open.needsFile.title');
      body = t('open.needsFile.body');
      actions.push(
        <Button
          key="settings"
          icon={Settings2}
          variant="outline"
          onClick={async () => {
            if (await openExtensionDetails()) return;
            await navigator.clipboard.writeText(extensionDetailsAddress()).catch(() => undefined);
            setCopied(true);
          }}
        >
          {t('open.needsFile.open')}
        </Button>,
        <Button
          key="copy"
          icon={Copy}
          onClick={async () => {
            await navigator.clipboard.writeText(extensionDetailsAddress()).catch(() => undefined);
            setCopied(true);
          }}
        >
          {copied ? t('open.needsFile.copied') : t('open.needsFile.copy')}
        </Button>,
      );
      break;
    case 'file-unsupported':
      icon = FileLock2;
      title = t('open.fileUnsupported.title');
      body = t('open.fileUnsupported.body');
      break;
    case 'not-epub':
      title = t('open.notEpub.title');
      body = t('open.notEpub.body');
      break;
    case 'drm':
      title = t('open.drm.title');
      body = t('import.error.drm');
      break;
    case 'damaged':
      title = t('open.damaged.title');
      body = t('import.error.damaged');
      break;
    case 'storage':
      title = t('open.storage.title');
      body = t('import.error.storage');
      break;
    case 'too-large':
      title = t('open.tooLarge.title');
      body = t('open.tooLarge.body', { size: fileSize(state.limit) });
      break;
    case 'network':
      title = t('open.network.title');
      body = [
        state.httpStatus ? t('open.network.status', { status: state.httpStatus }) : '',
        state.stalled ? t('open.network.stalled') : '',
        t('open.network.body'),
      ]
        .filter(Boolean)
        // Chinese and Japanese sentences follow each other with no space.
        .join(/^(zh|ja)/.test(intl.locale) ? '' : ' ');
      break;
    case 'cancelled':
      title = t('open.cancelled.title');
      body = t('open.cancelled.body');
      break;
  }
  const signedIn =
    decision.current?.action === 'download' && decision.current.signedInRetry && credentials.current !== 'include';
  if (signedIn && wantsSignedInRetry(state)) {
    body = [t('open.signedIn.body'), body].filter(Boolean).join(/^(zh|ja)/.test(intl.locale) ? '' : ' ');
    actions.push(
      <Button
        key="signed-in"
        variant="primary"
        icon={LogIn}
        onClick={() => {
          credentials.current = 'include';
          void run();
        }}
      >
        {t('open.signedIn', { host })}
      </Button>,
    );
  }
  if (canRetry(state)) {
    actions.push(
      <Button
        key="retry"
        icon={RotateCw}
        variant={state.status === 'needs-access' || signedIn ? 'quiet' : 'primary'}
        onClick={() => void run()}
      >
        {t('open.retry')}
      </Button>,
    );
  }

  const Icon = icon;
  const progress = state.status === 'downloading' ? state : null;
  const fraction = progress?.total ? Math.min(1, progress.loaded / progress.total) : null;

  return (
    <div className="flex min-h-full flex-col bg-page" data-testid="open-screen" data-state={state.status}>
      <header className="mx-auto flex h-16 w-full max-w-[1120px] items-center px-8 max-sm:px-4">
        <button
          type="button"
          onClick={goToShelf}
          className="flex items-center gap-2.5 rounded-sm"
          aria-label={t('app.name')}
        >
          <PalingoMark size={28} />
          <span className="font-display text-[20px] leading-7 font-medium tracking-[-0.01em] text-ink max-sm:hidden">
            {t('app.name')}
          </span>
        </button>
      </header>
      <main className="mx-auto flex w-full max-w-[520px] flex-1 flex-col justify-center px-6 pb-24" aria-live="polite">
        <Icon size={32} strokeWidth={1.25} aria-hidden className="text-muted" />
        <h1
          className="mt-5 font-display text-[28px] leading-9 font-medium tracking-[-0.01em] text-ink text-balance max-sm:text-[24px] max-sm:leading-8"
          data-testid="open-title"
        >
          {title}
        </h1>
        {target ? (
          <div className="mt-4 flex min-w-0 items-center gap-2 border-y border-line py-3 text-meta text-muted">
            <span className="shrink-0">{host ? t('open.from', { host }) : t('open.localFile')}</span>
            <span aria-hidden>·</span>
            <span className="truncate text-ink" title={fileName}>
              {fileName}
            </span>
          </div>
        ) : null}
        {state.status === 'confirm' && target ? (
          <div className="mt-4">
            <p className="text-meta text-muted">{t('open.confirm.link')}</p>
            <p
              className="mt-1 max-h-32 overflow-y-auto rounded-sm border border-line bg-wash px-3 py-2 font-mono text-[13px] leading-5 text-ink break-all select-text"
              data-testid="open-url"
            >
              {target.href}
            </p>
          </div>
        ) : null}
        {busy ? (
          <div className="mt-6" aria-live="polite">
            <div
              role="progressbar"
              aria-label={title}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={fraction === null ? undefined : Math.round(fraction * 100)}
              className="relative h-0.5 overflow-hidden rounded-full bg-line"
            >
              {fraction === null ? (
                <div className="absolute inset-y-0 w-1/3 rounded-full bg-accent animate-[indeterminate_1.4s_var(--ease-out)_infinite]" />
              ) : (
                <div
                  className="h-full origin-left rounded-full bg-accent transition-transform transition-quick"
                  style={{ transform: `scaleX(${fraction})` }}
                />
              )}
            </div>
            {progress ? (
              <p className="mt-2 text-meta text-muted tabular" data-testid="open-progress">
                {progress.total
                  ? t('open.progress', { loaded: fileSize(progress.loaded), total: fileSize(progress.total) })
                  : t('open.progressUnknown', { loaded: fileSize(progress.loaded) })}
              </p>
            ) : null}
          </div>
        ) : null}
        {body ? (
          <p className="mt-4 text-[15px] leading-6 text-muted text-pretty" data-testid="open-body">
            {body}
          </p>
        ) : null}
        <div className="mt-8 flex flex-wrap items-center gap-2">
          {actions}
          {busy ? (
            <Button
              variant="outline"
              onClick={() => {
                controller.current?.abort();
              }}
            >
              {t('open.cancel')}
            </Button>
          ) : (
            <Button icon={ArrowLeft} onClick={goToShelf}>
              {t('open.back')}
            </Button>
          )}
        </div>
      </main>
    </div>
  );
}
