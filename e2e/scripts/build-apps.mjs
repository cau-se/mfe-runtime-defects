#!/usr/bin/env node
// Prepares every artifact the Playwright suite needs:
//
//   03-angular-elements/*   npm ci (if needed) + `ng build --configuration development`
//                           into e2e/.apps/<app>/browser
//   02-lit-web-components   npm ci (if needed), served by Vite during the tests
//   04-tailwind-css         npm ci (if needed) + `npm run build` (dist/*.css)
//
// Development builds keep the full text of Angular error messages (NG0908,
// NG04002, ...); production builds shorten them to the code. The router and
// history logic does not depend on the build mode.
//
// Requires Node.js >= 24.15.0 (or >= 22.22.3): the Angular 22 CLI used by
// micro-frontend-4 refuses older versions.

import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = fileURLToPath(new URL('.', import.meta.url));
const repo = resolve(here, '../..');
const out = resolve(here, '../.apps');
const only = process.argv.slice(2);

const [major, minor] = process.versions.node.split('.').map(Number);
const nodeOk = (major === 22 && minor >= 22) || (major === 24 && minor >= 15) || major >= 26;
if (!nodeOk) {
  console.error(
    `Node.js ${process.versions.node} is too old for the Angular 22 CLI (micro-frontend-4).\n` +
      'Use Node.js 24.15.0 or newer (e.g. `nvm install 24.15.0 && nvm use 24.15.0`).',
  );
  process.exit(1);
}

function run(cmd, args, cwd) {
  console.log(`\n$ (cd ${cwd.replace(repo + '/', '')} && ${cmd} ${args.join(' ')})`);
  const r = spawnSync(cmd, args, {
    cwd,
    stdio: 'inherit',
    env: { ...process.env, NG_CLI_ANALYTICS: 'false', CI: process.env.CI ?? '1' },
  });
  if (r.status !== 0) {
    console.error(`\nFailed: ${cmd} ${args.join(' ')} in ${cwd}`);
    process.exit(r.status ?? 1);
  }
}

function install(dir) {
  if (!existsSync(join(dir, 'node_modules'))) run('npm', ['ci', '--no-audit', '--no-fund'], dir);
}

const angularApps = ['shell', 'micro-frontend-1', 'micro-frontend-2', 'micro-frontend-3', 'micro-frontend-4'];
const want = (name) => only.length === 0 || only.includes(name);

for (const app of angularApps.filter(want)) {
  const dir = join(repo, '03-angular-elements', app);
  install(dir);
  run('npx', ['ng', 'build', '--configuration', 'development', '--output-path', join(out, app)], dir);
}

if (want('lit')) install(join(repo, '02-lit-web-components'));

if (want('tailwind')) {
  const dir = join(repo, '04-tailwind-css');
  install(dir);
  run('npm', ['run', 'build'], dir);
}

console.log('\nAll artifacts built. Run `npx playwright test` in e2e/.');
