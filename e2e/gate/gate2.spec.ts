import { cpSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium, test } from '@playwright/test';
import { FIXTURES } from '../paths';

const HERE = new URL('.', import.meta.url).pathname;
// Feasibility gate of SPEC 15.8. Opt-in: GATE=1 pnpm exec playwright test e2e/gate
test.skip(!process.env.GATE, 'Set GATE=1 to run the feasibility gate.');
const log = (...a: unknown[]) => console.log('[gate2]', ...a);
test('file redirect and Edge warnings', async () => {
  test.setTimeout(120_000);
  const dir = join(tmpdir(), `gate-file-${Date.now()}`);
  cpSync(join(HERE, 'ext'), dir, { recursive: true });
  const m = JSON.parse(readFileSync(join(dir, 'manifest.json'), 'utf8'));
  m.host_permissions = ['file:///*'];
  m.web_accessible_resources = [{ resources: ['page.html'], matches: ['http://*/*', 'https://*/*', 'file:///*'] }];
  writeFileSync(join(dir, 'manifest.json'), JSON.stringify(m));
  const context = await chromium.launchPersistentContext(mkdtempSync(join(tmpdir(), 'g2-')), {
    channel: 'chromium',
    headless: true,
    args: [`--disable-extensions-except=${dir}`, `--load-extension=${dir}`],
  });
  let [w] = context.serviceWorkers();
  if (!w) w = await context.waitForEvent('serviceworker');
  const id = new URL(w.url()).host;
  log(
    'rule',
    await w.evaluate(async (i) => {
      try {
        await chrome.declarativeNetRequest.updateDynamicRules({
          addRules: [
            {
              id: 2,
              priority: 1,
              condition: { regexFilter: '^file://.*\\.epub$', resourceTypes: ['main_frame'] },
              action: {
                type: 'redirect',
                redirect: { regexSubstitution: `chrome-extension://${i}/page.html#/open?url=\\0` },
              },
            },
          ],
        });
        return 'ok';
      } catch (e) {
        return String(e);
      }
    }, id),
  );
  const page = await context.newPage();
  const downloads: string[] = [];
  page.on('download', (d) => downloads.push(d.url()));
  const target = `file://${join(FIXTURES, 'plain.epub')}`;
  await page.goto(target).catch((e) => log('goto error', String(e).split('\n')[0]));
  await page.waitForTimeout(1000);
  log('file navigation URL', page.url(), 'downloads', JSON.stringify(downloads));
  await context.close();

  // Install warnings in Edge (only an API call; Edge's frame fault does not matter here).
  const store = JSON.parse(readFileSync(join(HERE, 'ext', 'manifest.json'), 'utf8'));
  store.host_permissions = ['file:///*'];
  const edge = await chromium.launchPersistentContext(mkdtempSync(join(tmpdir(), 'g2e-')), {
    channel: 'msedge',
    headless: true,
    ignoreDefaultArgs: ['--disable-extensions'],
    args: [`--disable-extensions-except=${join(HERE, 'ext')}`, `--load-extension=${join(HERE, 'ext')}`],
  });
  let [ew] = edge.serviceWorkers();
  if (!ew) ew = await edge.waitForEvent('serviceworker');
  const ep = edge.pages()[0] ?? (await edge.newPage());
  await ep.goto(`chrome-extension://${new URL(ew.url()).host}/page.html`);
  log(
    'Edge warnings proposed store manifest',
    JSON.stringify(
      await ep.evaluate(
        (mm) => new Promise((r) => chrome.management.getPermissionWarningsByManifest(JSON.stringify(mm), r)),
        store,
      ),
    ),
  );
  log(
    'Edge warnings + host <all_urls> (control)',
    JSON.stringify(
      await ep.evaluate(
        (mm) => new Promise((r) => chrome.management.getPermissionWarningsByManifest(JSON.stringify(mm), r)),
        { ...store, host_permissions: ['<all_urls>'] },
      ),
    ),
  );
  log('Edge version', edge.browser()?.version());
  await edge.close();
});
