// Builds the extension for Chrome, Edge, and Firefox and writes the store
// packages to build/ (SPEC section 11).
// Usage: node scripts/build-extension.mjs [--chrome-only]
import { execFileSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { zipSync } from 'fflate';

const ROOT = resolve(fileURLToPath(new URL('.', import.meta.url)), '..');
const BUILD = join(ROOT, 'build');
const OUTPUT = join(ROOT, '.output');
const { version } = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8'));
const chromeOnly = process.argv.includes('--chrome-only');

/** Files and folders that make up the Firefox source package. */
const SOURCE_ENTRIES = [
  'package.json',
  'pnpm-lock.yaml',
  'pnpm-workspace.yaml',
  'wxt.config.ts',
  'tsconfig.json',
  'biome.json',
  'README.md',
  'LICENSE',
  'ARCHITECTURE.md',
  'THIRD_PARTY_NOTICES.md',
  'entrypoints',
  'src',
  'vendor',
  'public',
  'content',
  'scripts',
];
const SOURCE_EXCLUDE = [/^public\/welcome\//, /\.test\.[cm]?[jt]sx?$/];

function run(command, args, env = {}) {
  execFileSync(command, args, { cwd: ROOT, stdio: 'inherit', env: { ...process.env, ...env } });
}

function listFiles(dir, base = dir) {
  const out = [];
  for (const name of readdirSync(dir).sort()) {
    if (name === '.DS_Store') continue;
    const path = join(dir, name);
    if (statSync(path).isDirectory()) out.push(...listFiles(path, base));
    else out.push(relative(base, path).split('\\').join('/'));
  }
  return out;
}

const MTIME = new Date('2026-11-27T00:00:00Z');

function zipFolder(dir, target) {
  const files = {};
  for (const file of listFiles(dir)) files[file] = [readFileSync(join(dir, file)), { mtime: MTIME }];
  const data = zipSync(files, { level: 9 });
  writeFileSync(target, data);
  return data.length;
}

function zipSources(target) {
  const files = {};
  for (const entry of SOURCE_ENTRIES) {
    const path = join(ROOT, entry);
    if (!existsSync(path)) continue;
    const list = statSync(path).isDirectory() ? listFiles(path).map((file) => `${entry}/${file}`) : [entry];
    for (const file of list) {
      if (SOURCE_EXCLUDE.some((pattern) => pattern.test(file))) continue;
      files[file] = [readFileSync(join(ROOT, file)), { mtime: MTIME }];
    }
  }
  files['SOURCE_BUILD.md'] = [
    new TextEncoder().encode(
      [
        '# Build from source',
        '',
        'Requirements: Node 22 or later, pnpm 10 or later.',
        '',
        '1. Run `pnpm install --frozen-lockfile`.',
        '2. Run `pnpm build`.',
        `3. The Firefox package is \`build/palingo-epub-reader-firefox-add-ons-${version}.zip\`.`,
        '',
      ].join('\n'),
    ),
    { mtime: MTIME },
  ];
  const data = zipSync(files, { level: 9 });
  writeFileSync(target, data);
  return data.length;
}

function wxtBuild(browser, env = {}) {
  run('pnpm', ['exec', 'wxt', 'build', '--browser', browser, '--mv3'], env);
  return join(OUTPUT, `${browser}-mv3`);
}

rmSync(BUILD, { recursive: true, force: true });
mkdirSync(BUILD, { recursive: true });
run('node', ['scripts/build-welcome-book.mjs']);

const results = [];
const chromeDir = wxtBuild('chrome');
cpSync(chromeDir, join(BUILD, 'chrome-mv3-local'), { recursive: true });
results.push(['chrome-mv3-local/', null]);
const chromeZip = join(BUILD, `palingo-epub-reader-chrome-web-store-${version}.zip`);
results.push([relative(ROOT, chromeZip), zipFolder(chromeDir, chromeZip)]);

if (!chromeOnly) {
  const edgeDir = wxtBuild('edge');
  const edgeZip = join(BUILD, `palingo-epub-reader-edge-add-ons-${version}.zip`);
  results.push([relative(ROOT, edgeZip), zipFolder(edgeDir, edgeZip)]);

  const firefoxDir = wxtBuild('firefox');
  const firefoxZip = join(BUILD, `palingo-epub-reader-firefox-add-ons-${version}.zip`);
  results.push([relative(ROOT, firefoxZip), zipFolder(firefoxDir, firefoxZip)]);

  const sourceZip = join(BUILD, `palingo-epub-reader-firefox-source-${version}.zip`);
  results.push([relative(ROOT, sourceZip), zipSources(sourceZip)]);
}

// The E2E-only build: the same Chrome build with site access for the local test server
// (SPEC 15.9). It is never zipped; the artifact check proves that no store output has it.
const e2eDir = wxtBuild('chrome', { E2E_HOST_ACCESS: '1' });
cpSync(e2eDir, join(BUILD, 'chrome-mv3-e2e'), { recursive: true });
results.push(['chrome-mv3-e2e/ (E2E only)', null]);

for (const [name, size] of results) {
  console.log(size === null ? `  ${name}` : `  ${name}  ${(size / 1024).toFixed(1)} kB`);
}
