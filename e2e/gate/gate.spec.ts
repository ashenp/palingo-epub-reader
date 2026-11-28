import { cpSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium, expect, test } from '@playwright/test';
import { FIXTURES } from '../paths';
// @ts-expect-error js
import { start } from './server.mjs';

const HERE = new URL('.', import.meta.url).pathname;
// Feasibility gate of SPEC 15.8. Opt-in: GATE=1 pnpm exec playwright test e2e/gate
test.skip(!process.env.GATE, 'Set GATE=1 to run the feasibility gate.');
const EXT = join(HERE, 'ext');
const log = (...a: unknown[]) => console.log('[gate]', ...a);

async function launch(extDir: string, profile = mkdtempSync(join(tmpdir(), 'gate-'))) {
  const context = await chromium.launchPersistentContext(profile, {
    channel: 'chromium',
    headless: true,
    args: [`--disable-extensions-except=${extDir}`, `--load-extension=${extDir}`],
  });
  let [w] = context.serviceWorkers();
  if (!w) w = await context.waitForEvent('serviceworker');
  return { context, worker: w, id: new URL(w.url()).host, profile };
}

function variant(name: string, patch: (m: Record<string, unknown>) => void) {
  const dir = join(tmpdir(), `gate-ext-${name}-${Date.now()}`);
  cpSync(EXT, dir, { recursive: true });
  const m = JSON.parse(readFileSync(join(dir, 'manifest.json'), 'utf8'));
  patch(m);
  writeFileSync(join(dir, 'manifest.json'), JSON.stringify(m));
  return dir;
}

test('gate', async () => {
  test.setTimeout(180_000);
  const server = await start();
  const port = server.address().port;
  const base = `http://127.0.0.1:${port}`;
  const requests: string[] = [];

  // --- Point 1 and 2 with the store-like manifest (no host access).
  const a = await launch(EXT);
  a.context.on('request', (r) => requests.push(r.url()));
  const menu = await a.worker.evaluate(async () => {
    await new Promise((r) => setTimeout(r, 300));
    const ev = chrome.contextMenus.onClicked as unknown as { dispatch?: unknown; hasListeners(): boolean };
    return {
      error: (self as unknown as { __menuError: unknown }).__menuError,
      dispatch: typeof ev.dispatch,
      hasListeners: ev.hasListeners(),
    };
  });
  log('point1 menu registration', JSON.stringify(menu));
  const page = a.context.pages()[0] ?? (await a.context.newPage());
  await page.goto(`chrome-extension://${a.id}/page.html`);
  const warn = async (m: Record<string, unknown>) => page.evaluate((mm) => (window as any).gate.warnings(mm), m);
  const baseManifest = JSON.parse(readFileSync(join(EXT, 'manifest.json'), 'utf8'));
  log('warnings store-like', JSON.stringify(await warn(baseManifest)));
  log(
    'warnings + optional file:///*',
    JSON.stringify(
      await warn({
        ...baseManifest,
        optional_host_permissions: [...baseManifest.optional_host_permissions, 'file:///*'],
      }),
    ),
  );
  log('warnings + host file:///*', JSON.stringify(await warn({ ...baseManifest, host_permissions: ['file:///*'] })));
  log('warnings + host <all_urls>', JSON.stringify(await warn({ ...baseManifest, host_permissions: ['<all_urls>'] })));
  log(
    'warnings + WAR <all_urls>',
    JSON.stringify(
      await warn({
        ...baseManifest,
        web_accessible_resources: [{ resources: ['page.html'], matches: ['<all_urls>'] }],
      }),
    ),
  );
  log(
    'warnings declarativeNetRequest',
    JSON.stringify(await warn({ ...baseManifest, permissions: ['declarativeNetRequest'] })),
  );
  log(
    'warnings + host 127.0.0.1',
    JSON.stringify(await warn({ ...baseManifest, host_permissions: ['http://127.0.0.1/*'] })),
  );

  log(
    'point2 CORS omit',
    JSON.stringify(await page.evaluate((u) => (window as any).gate.fetchBook(u, 'omit'), `${base}/cors/book.epub`)),
  );
  log(
    'point2 CORS include',
    JSON.stringify(await page.evaluate((u) => (window as any).gate.fetchBook(u, 'include'), `${base}/cors/book.epub`)),
  );
  log(
    'point2 no CORS, no access',
    JSON.stringify(await page.evaluate((u) => (window as any).gate.fetchBook(u, 'include'), `${base}/plain/book.epub`)),
  );
  const noGesture = await page.evaluate(() =>
    Promise.race([
      chrome.permissions.request({ origins: ['http://127.0.0.1/*'] }).then(String, (e) => 'error: ' + e.message),
      new Promise((r) => setTimeout(() => r('no answer in 3 s'), 3000)),
    ]),
  );
  log('point2 permissions.request without a click', noGesture);
  await page.evaluate(() => {
    (document.getElementById('ask') as HTMLElement).dataset.origin = 'http://127.0.0.1/*';
  });
  await page.click('#ask');
  await page.waitForTimeout(1500);
  log('point2 permissions.request after click', await page.evaluate(() => (window as any).__askResult));

  if (menu.dispatch === 'function') {
    const [tab] = await Promise.all([
      a.context.waitForEvent('page'),
      a.worker.evaluate(
        (u) => (chrome.contextMenus.onClicked as any).dispatch({ menuItemId: 'open', linkUrl: u }, { id: 1 }),
        `${base}/plain/book.epub`,
      ),
    ]);
    log('point1 dispatch opened', tab.url());
  }
  await a.context.close();

  // --- Points 2 (after grant) and 3, with host access for 127.0.0.1 in the manifest (E2E-only build).
  const hostDir = variant('host', (m) => {
    m.host_permissions = ['http://127.0.0.1/*'];
  });
  const b = await launch(hostDir);
  const p2 = b.context.pages()[0] ?? (await b.context.newPage());
  await p2.goto(`chrome-extension://${b.id}/page.html`);
  log(
    'point2 after grant, no CORS, include',
    JSON.stringify(await p2.evaluate((u) => (window as any).gate.fetchBook(u, 'include'), `${base}/plain/book.epub`)),
  );
  const rule = await b.worker.evaluate(async (id) => {
    try {
      await chrome.declarativeNetRequest.updateDynamicRules({
        removeRuleIds: [1],
        addRules: [
          {
            id: 1,
            priority: 1,
            condition: {
              regexFilter: '^https?://127\\.0\\.0\\.1(:[0-9]+)?/.*\\.epub([?#].*)?$',
              resourceTypes: ['main_frame'],
              requestDomains: ['127.0.0.1'],
            },
            action: {
              type: 'redirect',
              redirect: { regexSubstitution: `chrome-extension://${id}/page.html#/open?url=\\0` },
            },
          },
        ],
      });
      return 'ok';
    } catch (e) {
      return String(e);
    }
  }, b.id);
  log('point3 rule', rule);
  const downloads: string[] = [];
  b.context.on('page', (pg) => pg.on('download', (d) => downloads.push(d.url())));
  const nav = await b.context.newPage();
  nav.on('download', (d) => downloads.push(d.url()));
  await nav.goto(`${base}/page.html`);
  await nav.click('#l');
  await nav.waitForTimeout(1500);
  log('point3 after link click URL', nav.url(), 'downloads', JSON.stringify(downloads));
  const typed = await b.context.newPage();
  typed.on('download', (d) => downloads.push(d.url()));
  await typed.goto(`${base}/plain/book.epub`).catch((e) => log('point3 typed goto error', String(e).split('\n')[0]));
  await typed.waitForTimeout(1000);
  log('point3 typed URL', typed.url(), 'downloads', JSON.stringify(downloads));
  // Frame-ancestors: a web page cannot frame the reader.
  const framer = await b.context.newPage();
  const fa: string[] = [];
  framer.on('console', (m) => fa.push(m.text()));
  await framer.setContent(`<iframe src="chrome-extension://${b.id}/page.html"></iframe>`);
  await framer.waitForTimeout(800);
  log('frame-ancestors console', JSON.stringify(fa));
  await b.context.close();

  // --- Point 4: file access. Chromium turns on "Allow access to file URLs" for an extension that it loads
  // with --load-extension, so this checks which manifest entry the read needs while file access is on.
  const fileTarget = `file://${join(FIXTURES, 'plain.epub')}`;
  for (const [name, patch] of [
    ['no-file-entry', (_m: Record<string, unknown>) => {}],
    [
      'optional-file-not-granted',
      (m: Record<string, unknown>) => {
        m.optional_host_permissions = ['http://*/*', 'https://*/*', 'file:///*'];
      },
    ],
    [
      'host-file',
      (m: Record<string, unknown>) => {
        m.host_permissions = ['file:///*'];
      },
    ],
  ] as const) {
    const c = await launch(variant(name, patch));
    const pg = c.context.pages()[0] ?? (await c.context.newPage());
    await pg.goto(`chrome-extension://${c.id}/page.html`);
    const [access, xhr, fetched] = await pg.evaluate(
      (u) =>
        Promise.all([
          (window as any).gate.fileAccess(),
          (window as any).gate.xhr(u),
          (window as any).gate.fetchBook(u, 'omit'),
        ]),
      fileTarget,
    );
    log(`point4 ${name}: file access ${access}; XHR ${JSON.stringify(xhr)}; fetch ${JSON.stringify(fetched)}`);
    await c.context.close();
  }
  log(
    'requests other than 127.0.0.1 and extension',
    JSON.stringify(requests.filter((u) => !u.startsWith(base) && !u.startsWith('chrome-extension:'))),
  );
  server.close();
  expect(true).toBe(true);
});
