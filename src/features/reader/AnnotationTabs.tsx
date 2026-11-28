import { Bookmark, Trash2 } from 'lucide-react';
import { useMemo } from 'react';
import { useT } from '../../i18n/provider';
import type { AnnotationRecord } from '../../library/db';
import { cx, IconButton } from '../../ui/primitives';
import { removeAnnotation } from './annotations-actions';
import { useReader } from './reader-store';

const DOT: Record<NonNullable<AnnotationRecord['color']>, string> = {
  gold: 'bg-hl-gold',
  rose: 'bg-hl-rose',
  sage: 'bg-hl-sage',
  sky: 'bg-hl-sky',
};

export function highlightDotClass(color: AnnotationRecord['color']): string {
  return DOT[color ?? 'gold'];
}

function useSorted(type: AnnotationRecord['type']) {
  const annotations = useReader((state) => state.annotations);
  const engine = useReader((state) => state.engine);
  return useMemo(
    () =>
      annotations
        .filter((item) => item.type === type)
        .sort((a, b) => (engine ? engine.compare(a.cfi, b.cfi) : 0) || a.createdAt - b.createdAt),
    [annotations, engine, type],
  );
}

function useGoTo() {
  const engine = useReader((state) => state.engine);
  const set = useReader((state) => state.set);
  return (cfi: string) => {
    set({ panel: null });
    void engine?.goTo(cfi);
  };
}

export function BookmarksTab() {
  const { t, percent } = useT();
  const bookmarks = useSorted('bookmark');
  const goTo = useGoTo();
  const lang = useReader((state) => state.book?.language);
  if (!bookmarks.length) return <p className="px-5 py-8 text-muted text-pretty">{t('panel.bookmarks.empty')}</p>;
  return (
    <ul className="flex flex-col py-2" data-testid="bookmark-list">
      {bookmarks.map((item) => (
        <li key={item.id} className="group relative">
          <button
            type="button"
            onClick={() => goTo(item.cfi)}
            className="flex w-full gap-3 px-4 py-2.5 pr-12 text-left transition-colors transition-quick hover:bg-wash"
          >
            <Bookmark size={16} strokeWidth={1.5} aria-hidden className="mt-0.5 shrink-0 fill-accent text-accent" />
            <span className="min-w-0 flex-1">
              <span className="flex items-baseline justify-between gap-3">
                <span dir="auto" className="truncate text-menu font-medium text-ink">
                  {item.sectionLabel || '—'}
                </span>
                <span className="shrink-0 text-meta text-muted tabular">{percent(item.fraction)}</span>
              </span>
              {item.text ? (
                <span
                  lang={lang || undefined}
                  className="mt-0.5 line-clamp-2 font-display text-[14px] leading-5 text-muted"
                >
                  {item.text}
                </span>
              ) : null}
            </span>
          </button>
          <IconButton
            icon={Trash2}
            iconSize={16}
            label={t('panel.bookmark.delete')}
            tooltipSide="left"
            onClick={() => void removeAnnotation(item.id)}
            className="absolute top-2 right-2 opacity-0 group-hover:opacity-100 focus-visible:opacity-100 max-sm:opacity-100"
          />
        </li>
      ))}
    </ul>
  );
}

export function HighlightsTab() {
  const { t } = useT();
  const highlights = useSorted('highlight');
  const goTo = useGoTo();
  const lang = useReader((state) => state.book?.language);
  if (!highlights.length) return <p className="px-5 py-8 text-muted text-pretty">{t('panel.highlights.empty')}</p>;
  let chapter: string | null = null;
  return (
    <ul className="flex flex-col py-2" data-testid="highlight-list">
      {highlights.map((item) => {
        const heading = item.sectionLabel !== chapter;
        chapter = item.sectionLabel;
        return (
          <li key={item.id}>
            {heading ? (
              <p dir="auto" className="px-4 pt-3 pb-1 text-meta font-medium text-muted">
                {item.sectionLabel || '—'}
              </p>
            ) : null}
            <button
              type="button"
              onClick={() => goTo(item.cfi)}
              className="flex w-full gap-3 px-4 py-2 text-left transition-colors transition-quick hover:bg-wash"
            >
              <span
                aria-hidden
                className={cx('mt-1 w-0.5 shrink-0 self-stretch rounded-full', highlightDotClass(item.color))}
              />
              <span className="min-w-0 flex-1">
                <span
                  lang={lang || undefined}
                  className="line-clamp-4 font-display text-[15px] leading-[22px] text-body"
                >
                  {item.text}
                </span>
                {item.note ? <span className="mt-1 line-clamp-3 text-meta text-muted">{item.note}</span> : null}
              </span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}
