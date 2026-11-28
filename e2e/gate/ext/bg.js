chrome.runtime.onInstalled.addListener(() => {
  chrome.contextMenus.create({ id: 'open', title: 'Open in EPUB Reader', contexts: ['link'] }, () => {
    self.__menuError = chrome.runtime.lastError ? chrome.runtime.lastError.message : null;
  });
});
function onMenu(info) {
  chrome.tabs.create({ url: chrome.runtime.getURL('page.html') + '#/open?url=' + encodeURIComponent(info.linkUrl) });
}
chrome.contextMenus.onClicked.addListener(onMenu);
