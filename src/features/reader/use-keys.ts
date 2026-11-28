import { useEffect } from 'react';
import { FONT_SIZE } from '../../settings/schema';
import { useSettings } from '../../settings/store';
import { toggleBookmark } from './annotations-actions';
import { layerOpen, useReader } from './reader-store';
import type { Bars } from './use-bars';

/** Keys that turn pages. They do not bring the bars back. */
const PAGE_KEYS = new Set(['ArrowLeft', 'ArrowRight', ' ', 'PageUp', 'PageDown', 'Home', 'End']);

export function isTextField(target: EventTarget | null): boolean {
  const el = target as HTMLElement | null;
  if (!el || typeof el.closest !== 'function') return false;
  return Boolean(el.closest('input, textarea, select, [contenteditable=""], [contenteditable="true"]'));
}

export function toggleFullscreen(): void {
  if (document.fullscreenElement) void document.exitFullscreen().catch(() => undefined);
  else void document.documentElement.requestFullscreen().catch(() => undefined);
}

/**
 * Radix `onCloseAutoFocus` handler: a layer that a shortcut key opened gives
 * focus back to the page, so the bars can hide again while the user reads.
 */
export function returnFocusAfterKey(event: Event): void {
  const state = useReader.getState();
  if (!state.openedByKey) return;
  event.preventDefault();
  state.set({ openedByKey: false });
  (document.activeElement as HTMLElement | null)?.blur?.();
}

export function changeFontSize(step: number): void {
  const { settings, update } = useSettings.getState();
  const next = Math.min(FONT_SIZE.max, Math.max(FONT_SIZE.min, settings.fontSize + step));
  if (next !== settings.fontSize) update({ fontSize: next });
}

/**
 * Reader keyboard shortcuts (SPEC section 8). The engine forwards key presses
 * from the book frame, so the shortcuts work wherever the focus is. Shortcuts
 * do not fire while focus is in a text field.
 */
export function useReaderKeys(bars: Bars): void {
  useEffect(() => {
    const handle = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.isComposing) return;
      if (isTextField(event.target)) return;
      const state = useReader.getState();
      const engine = state.engine;
      if (!engine) return;
      const { key } = event;
      const mod = event.metaKey || event.ctrlKey;

      if (!PAGE_KEYS.has(key) && !['Shift', 'Meta', 'Control', 'Alt'].includes(key)) bars.poke();

      // Cmd/Ctrl+F opens search instead of the browser find bar.
      if (mod && key.toLowerCase() === 'f') {
        event.preventDefault();
        state.set({ panel: 'search', openedByKey: true });
        return;
      }
      if (mod || event.altKey) return;

      // Radix layers handle their own keys; page keys must not turn pages under them.
      const blocking =
        state.panel || state.appearanceOpen || state.shortcutsOpen || state.exportOpen || state.detailsOpen;
      if (key === 'Escape') {
        if (layerOpen(state)) {
          state.set({ footnote: null, selection: null, highlightHit: null, noteEditor: null });
          engine.clearSelection();
        }
        return;
      }
      if (blocking || state.openMenus > 0) return;

      let handled = true;
      switch (key) {
        case 'ArrowLeft':
          void engine.goLeft();
          break;
        case 'ArrowRight':
          void engine.goRight();
          break;
        case ' ':
          void (event.shiftKey ? engine.prev() : engine.next());
          break;
        case 'PageDown':
          void engine.next();
          break;
        case 'PageUp':
          void engine.prev();
          break;
        case 'Home':
          void engine.goToFraction(0);
          break;
        case 'End':
          void engine.goToFraction(1);
          break;
        case 't':
        case 'T':
          state.set({ panel: 'contents', panelTab: 'contents', openedByKey: true });
          break;
        case '/':
          state.set({ panel: 'search', openedByKey: true });
          break;
        case 'b':
        case 'B':
          void toggleBookmark();
          break;
        case 'a':
        case 'A':
          state.set({ appearanceOpen: true, openedByKey: true });
          break;
        case 'f':
        case 'F':
          toggleFullscreen();
          break;
        case '[':
          changeFontSize(-1);
          break;
        case ']':
          changeFontSize(1);
          break;
        case '?':
          state.set({ shortcutsOpen: true, openedByKey: true });
          break;
        default:
          handled = false;
      }
      if (handled) {
        event.preventDefault();
        if (PAGE_KEYS.has(key)) state.set({ footnote: null });
      }
    };
    window.addEventListener('keydown', handle);
    const offEngine = (() => {
      let off: (() => void) | null = null;
      const attach = () => {
        const engine = useReader.getState().engine;
        off?.();
        off = engine ? engine.on('keydown', handle) : null;
      };
      attach();
      const unsubscribe = useReader.subscribe((state, previous) => {
        if (state.engine !== previous.engine) attach();
      });
      return () => {
        unsubscribe();
        off?.();
      };
    })();
    return () => {
      window.removeEventListener('keydown', handle);
      offEngine();
    };
  }, [bars]);
}
