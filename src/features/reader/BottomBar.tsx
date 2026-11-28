import { Slider } from 'radix-ui';
import { useMemo, useState } from 'react';
import { useT } from '../../i18n/provider';
import { useReader } from './reader-store';
import { SectionTitle } from './SectionTitle';
import { BarFrame } from './TopBar';

const STEPS = 1000;

/** The progress scrubber: a 2 px track, accent fill, and at most 40 chapter tick marks. */
function Scrubber() {
  const { t, percent } = useT();
  const engine = useReader((state) => state.engine);
  const fraction = useReader((state) => state.location?.fraction ?? 0);
  const ticks = useReader((state) => state.ticks);
  const [drag, setDrag] = useState<number | null>(null);
  const value = drag ?? fraction;
  const preview = useMemo(() => (drag !== null && engine ? engine.labelAtFraction(drag) : null), [drag, engine]);
  const previewLabel =
    drag !== null ? t('reader.scrubber.preview', { chapter: preview?.label || '…', percent: percent(drag) }) : '';

  return (
    <Slider.Root
      min={0}
      max={STEPS}
      step={1}
      value={[Math.round(value * STEPS)]}
      onValueChange={([next]) => setDrag((next ?? 0) / STEPS)}
      onValueCommit={([next]) => {
        const target = (next ?? 0) / STEPS;
        setDrag(null);
        void engine?.goToFraction(target);
      }}
      className="group relative flex h-8 flex-1 touch-none select-none items-center max-sm:h-10"
      data-testid="scrubber"
    >
      <Slider.Track className="relative h-0.5 flex-1 rounded-full bg-line">
        {ticks.map((tick) => (
          <span
            key={tick}
            aria-hidden
            data-testid="scrubber-tick"
            className="absolute top-1/2 h-1.5 w-px -translate-y-1/2 bg-line-strong"
            style={{ left: `${tick * 100}%` }}
          />
        ))}
        <Slider.Range className="absolute h-full rounded-full bg-accent" />
      </Slider.Track>
      <Slider.Thumb
        aria-label={t('reader.scrubber')}
        aria-valuetext={t('reader.scrubber.value', { percent: percent(value) })}
        className="relative block size-3 rounded-full border-2 border-paper bg-accent opacity-0 shadow-1 transition-opacity transition-quick group-hover:opacity-100 focus-visible:opacity-100 data-[dragging]:opacity-100"
        data-dragging={drag !== null ? '' : undefined}
      >
        {drag !== null ? (
          <span
            data-testid="scrubber-preview"
            className="pointer-events-none absolute bottom-full left-1/2 mb-3 flex w-max max-w-[280px] -translate-x-1/2 whitespace-nowrap rounded-xs bg-ink px-2 py-1 text-meta text-page shadow-2 tabular"
          >
            <SectionTitle parent={preview?.label ? preview.parent : ''} label={previewLabel} />
          </span>
        ) : null}
      </Slider.Thumb>
    </Slider.Root>
  );
}

export function BottomBar({ visible }: { visible: boolean }) {
  const { t, percent } = useT();
  const location = useReader((state) => state.location);
  const page = location?.page && location.pages ? t('reader.page', { page: location.page, pages: location.pages }) : '';
  return (
    <BarFrame visible={visible} edge="bottom">
      <div className="flex h-10 items-center gap-4 px-4 max-sm:h-12 max-sm:gap-3">
        <p
          className="flex min-w-0 max-w-[38%] shrink-0 items-baseline gap-2 text-meta text-muted"
          data-testid="bottom-chapter"
        >
          {location?.sectionLabel ? (
            <SectionTitle parent={location.sectionParent} label={location.sectionEntry} className="min-w-0" />
          ) : null}
          {page ? <span className="shrink-0 tabular max-md:hidden">{page}</span> : null}
        </p>
        <Scrubber />
        <p className="w-10 shrink-0 text-right text-meta text-ink tabular" data-testid="percent">
          {location ? percent(location.fraction) : ''}
        </p>
      </div>
    </BarFrame>
  );
}
