import { existsSync } from 'node:fs';
// @ts-expect-error The generator is a plain ES module script.
import { generateAll } from './fixtures/generate.mjs';
import { EXTENSION_PATH } from './paths';

export default function globalSetup(): void {
  if (!existsSync(`${EXTENSION_PATH}/manifest.json`)) {
    throw new Error(`Build the extension first (pnpm build). Missing: ${EXTENSION_PATH}`);
  }
  generateAll();
}
