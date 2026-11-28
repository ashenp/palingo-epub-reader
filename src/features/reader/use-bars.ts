import { useEffect, useMemo, useRef } from 'react';
import { layerOpen, useReader } from './reader-store';

export const BARS_HIDE_DELAY = 2500;

export interface Bars {
  visible: boolean;
  /** Show the bars and restart the hide timer. */
  poke: () => void;
  hide: () => void;
  toggle: () => void;
}

function focusInBar(): boolean {
  return Boolean(document.activeElement?.closest('[data-reader-bar]'));
}

/**
 * Reader bars: hide after 2.5 s with no pointer movement; stay while a panel,
 * popover, or menu is open, and while keyboard focus is in a bar (SPEC 6.6).
 */
export function useBars(): Bars {
  const visible = useReader((state) => state.barsVisible);
  const keep = useReader(layerOpen);
  const timer = useRef(0);
  const keepRef = useRef(keep);
  keepRef.current = keep;

  const bars = useMemo<Omit<Bars, 'visible'>>(() => {
    const set = useReader.getState().set;
    const schedule = () => {
      window.clearTimeout(timer.current);
      timer.current = window.setTimeout(() => {
        if (keepRef.current || focusInBar()) {
          schedule();
          return;
        }
        set({ barsVisible: false });
      }, BARS_HIDE_DELAY);
    };
    return {
      poke: () => {
        if (!useReader.getState().barsVisible) set({ barsVisible: true });
        schedule();
      },
      hide: () => {
        if (keepRef.current || focusInBar()) return;
        window.clearTimeout(timer.current);
        set({ barsVisible: false });
      },
      toggle: () => {
        if (useReader.getState().barsVisible) {
          window.clearTimeout(timer.current);
          set({ barsVisible: false });
        } else {
          set({ barsVisible: true });
          schedule();
        }
      },
    };
  }, []);

  // A layer keeps the bars on screen; when it closes, the timer starts again.
  useEffect(() => {
    if (keep) {
      window.clearTimeout(timer.current);
      useReader.getState().set({ barsVisible: true });
    } else {
      bars.poke();
    }
  }, [keep, bars]);

  useEffect(() => () => window.clearTimeout(timer.current), []);

  return useMemo(() => ({ ...bars, visible }), [bars, visible]);
}
