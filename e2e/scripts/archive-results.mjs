#!/usr/bin/env node
// Freezes the last run into the version-controlled dataset:
//
//   data/<YYYY-MM-DD>/
//     ENVIRONMENT.json          browser, Playwright, Node.js, OS, framework and tool versions
//     SUMMARY.md                tables recomputed from the records (scripts/summarize.mjs)
//     e1/<row>/run-<n>.json     E1b timelines: steps, attributed history writes,
//                               router events, console errors, metrics
//     tokens/matrix.json        E2/E3 computed styles, consistency check, RLR
//     tokens/generated-css/     the Tailwind output the measurements were taken on
//
// Usage: npm run archive [-- <folder-name>]

import { cpSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { release, type } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = fileURLToPath(new URL('.', import.meta.url));
const e2e = resolve(here, '..');
const repo = resolve(e2e, '..');
const results = join(e2e, 'results');
const name = process.argv[2] ?? new Date().toISOString().slice(0, 10);
const target = join(repo, 'data', name);

if (!existsSync(join(results, 'e1')) || !existsSync(join(results, 'tokens', 'matrix.json'))) {
  console.error('No complete run in e2e/results. Run `npx playwright test` first.');
  process.exit(1);
}

const pkgVersion = (dir, pkg) => {
  try {
    return JSON.parse(readFileSync(join(repo, dir, 'node_modules', pkg, 'package.json'), 'utf8')).version;
  } catch {
    return null;
  }
};

const anyRun = JSON.parse(readFileSync(join(results, 'e1', 'S1-mfe2-nozone', 'run-1.json'), 'utf8'));
const tokens = JSON.parse(readFileSync(join(results, 'tokens', 'matrix.json'), 'utf8'));

const env = {
  archivedAt: new Date().toISOString(),
  // Playwright reports the engine name ("chromium"); the channel says which build.
  browser: {
    channel: process.env.PW_CHANNEL ?? 'chrome',
    e1: anyRun.browser,
    tokens: tokens.browser,
    headless: true,
  },
  playwright: pkgVersion('e2e', '@playwright/test'),
  node: process.versions.node,
  os: `${type()} ${release()}`,
  angular: {
    shell: pkgVersion('03-angular-elements/shell', '@angular/core'),
    'micro-frontend-1': pkgVersion('03-angular-elements/micro-frontend-1', '@angular/core'),
    'micro-frontend-2': pkgVersion('03-angular-elements/micro-frontend-2', '@angular/core'),
    'micro-frontend-3': pkgVersion('03-angular-elements/micro-frontend-3', '@angular/core'),
    'micro-frontend-4': pkgVersion('03-angular-elements/micro-frontend-4', '@angular/core'),
  },
  zoneJs: pkgVersion('03-angular-elements/micro-frontend-1', 'zone.js'),
  angularBuildMode: 'development (ng build --configuration development), one origin per application',
  tailwindcss: pkgVersion('04-tailwind-css', 'tailwindcss'),
  tailwindCli: pkgVersion('04-tailwind-css', '@tailwindcss/cli'),
  lit: pkgVersion('02-lit-web-components', 'lit'),
};

mkdirSync(target, { recursive: true });
writeFileSync(join(target, 'ENVIRONMENT.json'), JSON.stringify(env, null, 2) + '\n');
cpSync(join(results, 'e1'), join(target, 'e1'), { recursive: true });
cpSync(join(results, 'tokens'), join(target, 'tokens'), { recursive: true });
if (existsSync(join(results, 'SUMMARY.md'))) cpSync(join(results, 'SUMMARY.md'), join(target, 'SUMMARY.md'));
mkdirSync(join(target, 'tokens', 'generated-css'), { recursive: true });
for (const f of ['a-indirection', 'b-indirection-fallback', 'c-direct', 'd-theme-inline', 'compare']) {
  cpSync(join(repo, '04-tailwind-css', 'dist', `${f}.css`), join(target, 'tokens', 'generated-css', `${f}.css`));
}
console.log(`Archived to ${target.replace(repo + '/', '')}`);
