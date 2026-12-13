#!/usr/bin/env node
// Static server for benchmark E1.
//
// Serves the five Angular builds produced by `npm run build:apps` from five
// origins, mirroring the deployment of the paper's E1a setup (one origin per
// application, CORS enabled on the micro-frontend origins):
//
//   http://localhost:4200   shell              (SPA fallback to index.html)
//   http://localhost:4301   micro-frontend-1   Angular 20.0.0
//   http://localhost:4302   micro-frontend-2   Angular 21.2.6  (control)
//   http://localhost:4303   micro-frontend-3   Angular 20.3.19
//   http://localhost:4304   micro-frontend-4   Angular 22.2.0
//
// Two extra files are served from the shell origin for the harness:
//   /__harness/zone.js   Zone.js 0.15.1, injected only in "with Zone.js" runs
//
// Usage: node scripts/serve-e1.mjs            (APPS_DIR defaults to e2e/.apps)

import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { extname, join, normalize, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = fileURLToPath(new URL('.', import.meta.url));
const repoRoot = resolve(here, '../..');
const appsDir = resolve(process.env.APPS_DIR ?? join(here, '../.apps'));
const zoneFile = join(
  repoRoot,
  '03-angular-elements/micro-frontend-1/node_modules/zone.js/fesm2015/zone.js',
);

const APPS = [
  { port: 4200, name: 'shell', spa: true },
  { port: 4301, name: 'micro-frontend-1' },
  { port: 4302, name: 'micro-frontend-2' },
  { port: 4303, name: 'micro-frontend-3' },
  { port: 4304, name: 'micro-frontend-4' },
];

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.map': 'application/json; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.ico': 'image/x-icon',
};

async function tryFile(path) {
  try {
    const s = await stat(path);
    return s.isFile() ? path : null;
  } catch {
    return null;
  }
}

function serve({ port, name, spa }) {
  const root = join(appsDir, name, 'browser');
  const server = createServer(async (req, res) => {
    const url = new URL(req.url ?? '/', `http://localhost:${port}`);
    const headers = {
      'Cache-Control': 'no-store',
      // Same headers as 03-angular-elements/*/nginx.conf
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET, OPTIONS',
      'Access-Control-Allow-Headers': 'Origin, Content-Type, Accept, Authorization',
    };
    if (req.method === 'OPTIONS') {
      res.writeHead(204, headers).end();
      return;
    }

    let file;
    if (spa && url.pathname === '/__harness/zone.js') {
      file = zoneFile;
    } else {
      const safe = normalize(decodeURIComponent(url.pathname)).replace(/^(\.\.[/\\])+/, '');
      file = await tryFile(join(root, safe));
      if (!file && url.pathname === '/') file = await tryFile(join(root, 'index.html'));
      // Like nginx `try_files $uri $uri/ /index.html` for routes, but a
      // missing asset (anything with an extension) is a 404, as in nginx.conf.
      if (!file && spa && !extname(url.pathname)) file = join(root, 'index.html');
    }

    if (!file) {
      res.writeHead(404, { ...headers, 'Content-Type': 'text/plain' }).end('not found');
      return;
    }
    try {
      const body = await readFile(file);
      res
        .writeHead(200, { ...headers, 'Content-Type': TYPES[extname(file)] ?? 'application/octet-stream' })
        .end(body);
    } catch (err) {
      res.writeHead(500, headers).end(String(err));
    }
  });
  server.listen(port, '127.0.0.1', () => {
    console.log(`[serve-e1] ${name.padEnd(17)} http://localhost:${port}  <- ${root}`);
  });
  return server;
}

const servers = APPS.map(serve);
for (const sig of ['SIGINT', 'SIGTERM']) {
  process.on(sig, () => {
    servers.forEach((s) => s.close());
    process.exit(0);
  });
}
