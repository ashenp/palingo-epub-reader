window.gate = {
  async fetchBook(url, credentials) {
    try {
      const r = await fetch(url, { credentials, referrerPolicy: 'no-referrer' });
      const b = new Uint8Array(await r.arrayBuffer());
      return { ok: r.ok, status: r.status, bytes: b.length, zip: b[0] === 0x50 && b[1] === 0x4b };
    } catch (e) {
      return { error: String(e) };
    }
  },
  xhr(url) {
    return new Promise((resolve) => {
      const x = new XMLHttpRequest();
      x.open('GET', url);
      x.responseType = 'arraybuffer';
      x.onload = () => {
        const b = new Uint8Array(x.response || new ArrayBuffer(0));
        resolve({ status: x.status, bytes: b.length, zip: b[0] === 0x50 });
      };
      x.onerror = () => resolve({ error: 'xhr error' });
      x.send();
    });
  },
  warnings(manifest) {
    return new Promise((r) => chrome.management.getPermissionWarningsByManifest(JSON.stringify(manifest), r));
  },
  fileAccess() {
    return new Promise((r) => chrome.extension.isAllowedFileSchemeAccess(r));
  },
};
document.getElementById('ask').addEventListener('click', () => {
  window.__askResult = 'pending';
  chrome.permissions.request({ origins: [document.getElementById('ask').dataset.origin] }).then(
    (v) => {
      window.__askResult = String(v);
    },
    (e) => {
      window.__askResult = 'error: ' + e;
    },
  );
});
