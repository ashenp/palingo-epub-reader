import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { strFromU8, unzipSync } from 'fflate';
import { expect, test } from './extension';
import { E2E_EXTENSION_PATH } from './paths';

const ROOT = resolve(import.meta.dirname, '..');
const { version } = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8'));

function zipManifest(name: string): Record<string, unknown> {
  const files = unzipSync(new Uint8Array(readFileSync(join(ROOT, 'build', name))));
  const manifest = files['manifest.json'];
  if (!manifest) throw new Error(`no manifest in ${name}`);
  return JSON.parse(strFromU8(manifest));
}

/**
 * SPEC 15.6: the installation shows no permission warning. Chromium computes the install warnings of a
 * manifest with chrome.management.getPermissionWarningsByManifest (no permission needed).
 */
test('install: the Chrome and Edge store manifests give no permission warning', async ({ openReader }) => {
  const page = await openReader();
  const warnings = (manifest: Record<string, unknown>) =>
    page.evaluate(
      (text) =>
        new Promise<string[]>((resolve) =>
          (
            globalThis as unknown as {
              chrome: { management: { getPermissionWarningsByManifest(m: string, cb: (w: string[]) => void): void } };
            }
          ).chrome.management.getPermissionWarningsByManifest(text, resolve),
        ),
      JSON.stringify(manifest),
    );
  const chrome = zipManifest(`palingo-epub-reader-chrome-web-store-${version}.zip`);
  const edge = zipManifest(`palingo-epub-reader-edge-add-ons-${version}.zip`);
  expect(await warnings(chrome)).toEqual([]);
  expect(await warnings(edge)).toEqual([]);
  // Control: the E2E-only build has site access for the test server, and the browser warns about it.
  const e2e = JSON.parse(readFileSync(join(E2E_EXTENSION_PATH, 'manifest.json'), 'utf8'));
  expect(await warnings(e2e)).toEqual(['Read and change your data on 127.0.0.1']);
  console.log(
    `[install] Chrome permissions ${JSON.stringify(chrome.permissions)}; optional hosts ${JSON.stringify(chrome.optional_host_permissions)}; hosts ${JSON.stringify(chrome.host_permissions)}; warnings []`,
  );
});
