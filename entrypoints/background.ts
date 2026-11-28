import { browser } from 'wxt/browser';
import { defineBackground } from 'wxt/utils/define-background';
import { watchAutoOpen } from '../src/links/auto-open';
import { issueToken } from '../src/links/open-token';
import { sessionArea } from '../src/links/platform';
import { openRoute } from '../src/links/url';
import { FOCUS_READER_MESSAGE, type FocusReaderReply } from '../src/messages';

export const MENU_OPEN_LINK = 'open-link';

/** Open the reader tab at a route. */
function openReaderTab(hash = ''): Promise<unknown> {
  return browser.tabs.create({ url: browser.runtime.getURL(`/reader.html${hash}` as '/reader.html') });
}

/** The context menu entry on links (SPEC 15.3 A). Its title follows the browser language. */
async function createMenus(): Promise<void> {
  await browser.contextMenus.removeAll();
  browser.contextMenus.create({
    id: MENU_OPEN_LINK,
    title: browser.i18n.getMessage('menuOpenLink'),
    contexts: ['link'],
  });
}

export default defineBackground(() => {
  // A click on the toolbar button opens the reader tab. If a reader tab is open, that page focuses
  // its own tab. This needs no `tabs` permission.
  browser.action.onClicked.addListener(async () => {
    let reply: FocusReaderReply | undefined;
    try {
      reply = (await browser.runtime.sendMessage({ type: FOCUS_READER_MESSAGE })) as FocusReaderReply | undefined;
    } catch {
      // No reader page is open: sendMessage rejects when no listener answers.
      reply = undefined;
    }
    if (reply?.focused) return;
    await openReaderTab();
  });

  browser.runtime.onInstalled.addListener(() => void createMenus());
  browser.runtime.onStartup.addListener(() => void createMenus());
  watchAutoOpen();
  browser.contextMenus.onClicked.addListener((info) => {
    if (info.menuItemId !== MENU_OPEN_LINK || !info.linkUrl) return;
    const url = info.linkUrl;
    // A one-time token marks this as a trusted arrival: the user chose the link in the menu (SPEC 15.7).
    void issueToken(sessionArea(), url).then((token) => openReaderTab(openRoute(url, token)));
  });
});
