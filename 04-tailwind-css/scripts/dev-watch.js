#!/usr/bin/env node
/*
  TEMPORARY talk helper — delete after the demo.

  Watches src/index.css. When you flip line 26 between

      @theme inline {          (Configuration D — box renders red)
      @theme        {          (Configuration A — box renders transparent)

  it recompiles the CSS and pushes a reload to every open browser via SSE.

  Start:   node scripts/dev-watch.js      (or: npm run dev)
  Open:    http://localhost:5173/src/dev.html
*/
const fs = require('fs');
const http = require('http');
const path = require('path');
const { execFileSync } = require('child_process');

const ROOT = path.join(__dirname, '..');
const ENTRY = path.join(ROOT, 'src', 'index.css');
const HTML = path.join(ROOT, 'src', 'dev.html');
const GEN = path.join(ROOT, 'dist', 'dev-entry.css');
const OUT = path.join(ROOT, 'dist', 'output.css');
const TW_BIN = path.join(ROOT, 'node_modules', '.bin', 'tailwindcss');
const PORT = 1212;

let currentMode = 'unknown';
const sseClients = new Set();

function readThemeBlock() {
  const css = fs.readFileSync(ENTRY, 'utf8');
  const m = css.match(/@theme\s*(inline)?\s*\{[^}]*\}/m);
  if (!m) throw new Error('No @theme block found in src/index.css');
  return { block: m[0], mode: m[1] ? 'inline' : 'plain' };
}

function rebuild() {
  let block, mode;
  try {
    ({ block, mode } = readThemeBlock());
  } catch (e) {
    console.error('  !', e.message);
    return;
  }
  // Deterministic entry: no auto content detection, only the demo page.
  fs.writeFileSync(
    GEN,
    `@import "tailwindcss" source(none);\n@source "../src/dev.html";\n\n/* copied live from src/index.css by scripts/dev-watch.js */\n${block}\n`,
  );
  const t0 = Date.now();
  try {
    for (const f of WATCHED) {
      try {
        lastMtimes.set(f, fs.statSync(f).mtimeMs); // don't re-trigger for this same save
      } catch {}
    }
    execFileSync(TW_BIN, ['-i', GEN, '-o', OUT], { cwd: ROOT, stdio: 'pipe' });
    currentMode = mode;
    const label = mode === 'inline' ? '@theme inline' : '@theme';
    console.log(`  ✓ rebuilt in ${Date.now() - t0} ms → ${label}`);
    sseClients.forEach((res) => res.write('event: reload\ndata: rebuild\n\n'));
  } catch (e) {
    console.error('  ! tailwind build failed:', e.stderr?.toString() || e.message);
  }
}

// Poll mtime: editors (and `sed -i`) replace the file, which kills inode-based
// fs.watch handles. Polling survives that; 250 ms is imperceptible on stage.
// We watch BOTH the CSS entry and the demo HTML (Tailwind scans dev.html for
// utility classes, so editing classes there also needs a rebuild).
const WATCHED = [ENTRY, HTML];
const lastMtimes = new Map(WATCHED.map((f) => [f, 0]));
setInterval(() => {
  let changed = false;
  for (const file of WATCHED) {
    let mtime;
    try {
      mtime = fs.statSync(file).mtimeMs;
    } catch {
      continue; // editor mid-write, file momentarily gone
    }
    if (mtime !== lastMtimes.get(file)) {
      lastMtimes.set(file, mtime);
      changed = true;
    }
  }
  if (changed) rebuild(); // sets lastMtimes to current, no double-trigger
}, 250);

const MIME = {
  '.html': 'text/html',
  '.css': 'text/css',
  '.js': 'text/javascript',
  '.json': 'application/json',
};

const server = http.createServer((req, res) => {
  if (req.url === '/__reload') {
    res.writeHead(200, {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache',
      Connection: 'keep-alive',
    });
    res.write('data: connected\n\n');
    sseClients.add(res);
    req.on('close', () => sseClients.delete(res));
    return;
  }
  if (req.url === '/__mode') {
    res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
    res.end(JSON.stringify({ mode: currentMode }));
    return;
  }
  const file = path.join(ROOT, decodeURIComponent(req.url.split('?')[0]));
  if (!file.startsWith(ROOT) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) {
    res.writeHead(404);
    return res.end('not found');
  }
  res.writeHead(200, {
    'Content-Type': MIME[path.extname(file)] || 'application/octet-stream',
    'Cache-Control': 'no-store', // always serve the freshly built CSS
  });
  fs.createReadStream(file).pipe(res);
});

server.listen(PORT, () => {
  console.log(`\n  Tailwind @theme demo watcher`);
  console.log(`  Open: http://localhost:${PORT}/src/dev.html`);
  console.log(`  Edit line 26 of src/index.css: "@theme inline" <-> "@theme"\n`);
  rebuild();
});
