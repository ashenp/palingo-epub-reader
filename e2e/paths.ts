import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(fileURLToPath(new URL('.', import.meta.url)), '..');

export const EXTENSION_PATH = process.env.EXTENSION_PATH ?? resolve(ROOT, 'build/chrome-mv3-local');
/** The E2E-only build with site access for the local test server (SPEC 15.9). */
export const E2E_EXTENSION_PATH = resolve(ROOT, 'build/chrome-mv3-e2e');
export const FIXTURES = resolve(ROOT, 'test-results/fixtures');
export const SCREENSHOTS = resolve(ROOT, 'test-results/screenshots');

export function fixture(name: string): string {
  return resolve(FIXTURES, name);
}
