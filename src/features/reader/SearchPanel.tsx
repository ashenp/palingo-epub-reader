import { ChevronDown, ChevronUp, Search, X } from 'lucide-react';
import { Dialog } from 'radix-ui';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { SearchMatch } from '../../engine/types';
import { useT } from '../../i18n/provider';
import { cx, IconButton } from '../../ui/primitives';
import { useReader } from './reader-store';

interface Group {
  sectionLabel: string;
  matches: SearchMatch[];
}

const SEARCH_DELAY = 250;
/** Stop a search at this many matches; more letters narrow it (SPEC 7.6). */
export const MAX_SEARCH_RESULTS = 1000;

/** Remember the last query while the reader is open. */
let lastQuery = '';

/**
 * Search in the full book. Results are grouped by chapter, with the match
 * marked. A new query cancels the previous search. Enter and Shift+Enter go to
 * the next and previous result. The search stops at 1,000 matches.
 */
export function SearchPanel() {
  const { t, percent } = useT();
  const engine = useReader((state) => state.engine);
  const set = useReader((state) => state.set);
  const [query, setQuery] = useState(lastQuery);
  const [groups, setGroups] = useState<Group[]>([]);
  const [progress, setProgress] = useState<number | null>(null);
  /** The query whose search has ended. Until it equals the current query, the status says "Searching". */
  const [finished, setFinished] = useState<string | null>(null);
  const [capped, setCapped] = useState(false);
  const [current, setCurrent] = useState(-1);
  const input = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const [announce, setAnnounce] = useState('');

  const flat = useMemo(() => groups.flatMap((group) => group.matches), [groups]);
  const total = flat.length;

  useEffect(() => {
    input.current?.focus();
    input.current?.select();
  }, []);

  // Run the search; a new query aborts the previous one.
  useEffect(() => {
    lastQuery = query;
    const text = query.trim();
    setCurrent(-1);
    setCapped(false);
    if (!engine || !text) {
      setGroups([]);
      setProgress(null);
      setFinished(null);
      setAnnounce('');
      engine?.clearSearch();
      return;
    }
    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      const found: Group[] = [];
      let count = 0;
      let hitLimit = false;
      setGroups([]);
      setProgress(0);
      try {
        for await (const event of engine.search(text, controller.signal)) {
          if (controller.signal.aborted) return;
          if (event.type === 'progress') setProgress(event.fraction);
          else {
            const room = MAX_SEARCH_RESULTS - count;
            const matches = event.matches.slice(0, room);
            if (matches.length) found.push({ sectionLabel: event.sectionLabel, matches });
            count += matches.length;
            setGroups([...found]);
            if (count >= MAX_SEARCH_RESULTS) {
              // Leaving the loop ends the engine search (its iterator returns).
              hitLimit = true;
              break;
            }
          }
        }
      } finally {
        if (!controller.signal.aborted) {
          setProgress(null);
          setCapped(hitLimit);
          setFinished(text);
          setAnnounce(hitLimit ? t('search.capped', { count }) : t('search.results', { count }));
        }
      }
    }, SEARCH_DELAY);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [engine, query, t]);

  useEffect(() => () => useReader.getState().engine?.clearSearch(), []);

  const go = (index: number) => {
    const match = flat[index];
    if (!match || !engine) return;
    setCurrent(index);
    void engine.goTo(match.cfi);
    list.current?.querySelector(`[data-index="${index}"]`)?.scrollIntoView({ block: 'nearest' });
    // On a small screen the panel covers the page; close it to show the result.
    if (window.innerWidth < 640) set({ panel: null });
  };
  const step = (direction: 1 | -1) => {
    if (!total) return;
    go(current < 0 ? (direction > 0 ? 0 : total - 1) : (current + direction + total) % total);
  };

  let index = -1;
  const text = query.trim();
  // Between a key press and the end of its search, the status says "Searching", never "No results".
  const status = !text
    ? ''
    : progress !== null || finished !== text
      ? t('search.searching', { percent: percent(progress ?? 0) })
      : capped
        ? t('search.capped', { count: total })
        : t('search.results', { count: total });

  return (
    <div className="flex min-h-0 flex-1 flex-col" data-testid="search-panel">
      <div className="flex h-12 shrink-0 items-center gap-1 border-b border-line pr-2 pl-3 max-sm:h-14">
        <Search size={16} strokeWidth={1.5} aria-hidden className="shrink-0 text-muted" />
        <input
          ref={input}
          type="search"
          value={query}
          aria-label={t('search.label')}
          placeholder={t('search.placeholder')}
          onChange={(event) => setQuery(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter') {
              event.preventDefault();
              step(event.shiftKey ? -1 : 1);
            }
          }}
          className="h-10 min-w-0 flex-1 bg-transparent px-2 text-[15px] text-ink placeholder:text-muted outline-offset-0 [&::-webkit-search-cancel-button]:hidden"
        />
        {query ? <IconButton icon={X} iconSize={16} label={t('search.clear')} onClick={() => setQuery('')} /> : null}
        <Dialog.Close asChild>
          <IconButton icon={X} label={t('search.close')} shortcut="Esc" className={query ? 'hidden' : undefined} />
        </Dialog.Close>
      </div>
      <div className="flex min-h-10 shrink-0 items-center justify-between gap-2 border-b border-line py-1 pr-2 pl-4">
        <p
          className={cx('text-meta text-muted tabular', capped && finished === text ? 'text-pretty' : 'truncate')}
          data-testid="search-status"
        >
          {status}
          {current >= 0 && total ? ` · ${t('search.position', { current: current + 1, total })}` : ''}
        </p>
        <div className="flex items-center">
          <IconButton
            icon={ChevronUp}
            iconSize={16}
            label={t('search.prev')}
            shortcut="⇧ ↵"
            disabled={!total}
            onClick={() => step(-1)}
          />
          <IconButton
            icon={ChevronDown}
            iconSize={16}
            label={t('search.next')}
            shortcut="↵"
            disabled={!total}
            onClick={() => step(1)}
          />
        </div>
      </div>
      <div ref={list} className="min-h-0 flex-1 overflow-y-auto py-2" data-testid="search-results">
        {groups.map((group) => (
          <section key={group.matches[0]?.cfi ?? group.sectionLabel} className="pb-2">
            <h3 className="sticky top-0 bg-paper px-4 pt-2 pb-1 text-meta font-medium text-muted">
              {group.sectionLabel || '—'}
            </h3>
            <ul>
              {group.matches.map((match) => {
                index += 1;
                const i = index;
                return (
                  <li key={match.cfi}>
                    <button
                      type="button"
                      data-index={i}
                      aria-current={i === current ? 'true' : undefined}
                      onClick={() => go(i)}
                      className={cx(
                        'block w-full px-4 py-2 text-left font-display text-[15px] leading-[22px] text-body transition-colors transition-quick hover:bg-wash',
                        i === current && 'bg-wash',
                      )}
                    >
                      <span className="line-clamp-3">
                        {match.excerpt.pre}
                        <mark className="rounded-[2px] bg-hl-gold px-px text-on-highlight">{match.excerpt.match}</mark>
                        {match.excerpt.post}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </section>
        ))}
        {!query.trim() ? <p className="px-4 py-6 text-meta text-muted text-pretty">{t('search.hint')}</p> : null}
      </div>
      <div role="status" aria-live="polite" className="sr-only">
        {announce}
      </div>
    </div>
  );
}
