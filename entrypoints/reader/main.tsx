import '../../src/styles/theme.css';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { browser } from 'wxt/browser';
import { isTopWindow } from '../../src/frame-guard';
import { activeLocale, loadCatalog } from '../../src/i18n/provider';
import { useLibrary } from '../../src/library/store';
import { type FocusReaderReply, isFocusReaderMessage } from '../../src/messages';
import { loadSettings, watchSettings } from '../../src/settings/storage';
import { useSettings } from '../../src/settings/store';
import { installFontFaces } from '../../src/styles/fonts';
import { App } from './App';

/** The toolbar button asks an open reader page to focus its own tab. */
function listenForFocusRequests(): void {
  browser.runtime.onMessage.addListener((message: unknown) => {
    if (!isFocusReaderMessage(message)) return undefined;
    return (async (): Promise<FocusReaderReply> => {
      const tab = await browser.tabs.getCurrent();
      if (tab?.id === undefined) return { focused: false };
      await browser.tabs.update(tab.id, { active: true });
      if (tab.windowId !== undefined) await browser.windows.update(tab.windowId, { focused: true });
      return { focused: true };
    })();
  });
}

async function start(): Promise<void> {
  listenForFocusRequests();
  installFontFaces();
  const [settings] = await Promise.all([loadSettings(), useLibrary.getState().refresh()]);
  useSettings.getState().hydrate(settings);
  watchSettings((next) => useSettings.getState().hydrate(next));
  await loadCatalog(activeLocale(settings.locale));
  const root = document.getElementById('root');
  if (!root) return;
  createRoot(root).render(
    <StrictMode>
      <App />
    </StrictMode>,
  );
}

// In a frame the reader renders nothing and starts nothing (SPEC 4).
if (isTopWindow(window)) void start();
