#!/usr/bin/env node
// Aggregates the recorded runs into the tables reported in the paper.
//
//   results/e1/<row>/run-<n>.json   ->  E1b table (tab:replication), NSDR, CAR
//   results/tokens/*.json           ->  E2/E3 matrix (tab:token-strategies), RLR
//
// Writes results/SUMMARY.md and prints it. Every number in the summary is
// recomputed from the JSON records, so the summary can be regenerated from an
// archived results/ folder without a browser.

import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const results = fileURLToPath(new URL('../results/', import.meta.url));
if (!existsSync(join(results, 'e1')) && !existsSync(join(results, 'tokens'))) {
  console.error('No results in e2e/results: the test run did not produce any. Nothing to summarize.');
  process.exit(1);
}
mkdirSync(results, { recursive: true });
const out = [];
const p = (s = '') => out.push(s);

// ---------------------------------------------------------------- E1 -------
const e1Dir = join(results, 'e1');
if (existsSync(e1Dir)) {
  const rows = readdirSync(e1Dir)
    .map((id) => {
      const runs = readdirSync(join(e1Dir, id))
        .filter((f) => /^run-\d+\.json$/.test(f))
        .map((f) => JSON.parse(readFileSync(join(e1Dir, id, f), 'utf8')));
      return { id, runs };
    })
    .filter((r) => r.runs.length > 0);

  const order = (id) =>
    (id.startsWith('S1') ? 0 : id.startsWith('S2') ? 1 : id.startsWith('S3') ? 2 : 4) +
    (id.includes('uhs+guard') ? 3 : 0) +
    (id.startsWith('control') || id.startsWith('explore') ? 10 : 0);
  rows.sort((a, b) => order(a.id) - order(b.id) || a.id.localeCompare(b.id));

  const sum = (runs, f) => runs.reduce((acc, r) => [acc[0] + f(r)[0], acc[1] + f(r)[1]], [0, 0]);
  const frac = ([a, b]) => (b === 0 ? '--' : `${a}/${b}`);

  const first = rows[0]?.runs[0];
  p('# Replication summary');
  p();
  p(`Generated ${new Date().toISOString()} from \`e2e/results/\`.`);
  if (first) p(`Browser: ${first.browser}.`);
  p();
  p('## E1b: routing (paper Table `tab:replication`)');
  p();
  p('| Row | Runs | Angular versions observed | Rendered | Boundary back divergent | MFE->MFE back divergent | CAR | Diagnosed | Foreign history writes | Bootstrap errors |');
  p('|---|---|---|---|---|---|---|---|---|---|');

  let nsdr = [0, 0];
  for (const { id, runs } of rows) {
    const m = runs.map((r) => r.metrics);
    const versions = [...new Set(runs.flatMap((r) => Object.entries(r.angularVersions).map(([k, v]) => `${k} ${v}`)))].sort();
    const rendered = sum(m, (x) => x.rendered);
    const boundary = sum(m, (x) => x.boundaryBack);
    const mm = sum(m, (x) => x.mfeToMfeBack);
    const car = Math.max(...m.map((x) => x.car));
    const failures = m.reduce((n, x) => n + x.failures, 0);
    const diagnosed = m.reduce((n, x) => n + x.diagnosed, 0);
    const foreign = m.map((x) => x.foreignWrites);
    const boot = [...new Set(m.flatMap((x) => x.bootstrapErrors))].join(', ') || '--';
    const renderedLabel = runs[0].config.sequence === 'S2' ? `initial load ${frac(rendered)}` : frac(rendered);
    const label = runs[0].config.label ?? id;
    p(
      `| ${label} (\`${id}\`) | ${runs.length} | ${versions.join('; ')} | ${renderedLabel} | ${frac(boundary)} | ${frac(mm)} | ${car} | ${failures ? `${diagnosed}/${failures}` : '--'} | ${Math.min(...foreign)}-${Math.max(...foreign)} per run | ${boot} |`,
    );
    if (!id.includes('uhs') && !id.includes('guard') && !id.startsWith('control') && !id.startsWith('explore')) {
      // NSDR over runs in which a micro-frontend router was started.
      if (car >= 2) nsdr = [nsdr[0] + boundary[0], nsdr[1] + boundary[1]];
    }
  }
  p();
  p(
    `NSDR (boundary-crossing back navigations that diverged, rows with a started MFE router): ${frac(nsdr)}` +
      (nsdr[1] ? ` = ${(nsdr[0] / nsdr[1]).toFixed(2)}` : ''),
  );
  p();
}

// ------------------------------------------------------------- tokens ------
const tokDir = join(results, 'tokens');
if (existsSync(tokDir) && existsSync(join(tokDir, 'matrix.json'))) {
  const t = JSON.parse(readFileSync(join(tokDir, 'matrix.json'), 'utf8'));
  p('## E2/E3: token resolution (paper Table `tab:token-strategies`)');
  p();
  p(`Browser: ${t.browser}. Tailwind CSS: ${t.tailwind}.`);
  p();
  p('| Strategy | Root, declares own | Root, declares nothing | Local, declares own | Local, declares nothing | Moves when another unit writes at root? |');
  p('|---|---|---|---|---|---|');
  for (const cfg of ['A', 'B', 'C', 'D']) {
    const c = (scope, local) => t.cells.find((x) => x.configuration === cfg && x.scope === scope && x.declaresLocally === local);
    const name = (x) => x?.colourName ?? '?';
    const moves = [true, false].map((l) => (c('global', l)?.backgroundColor !== c('local', l)?.backgroundColor ? 'yes' : 'no'));
    p(`| ${cfg} | ${name(c('global', true))} | ${name(c('global', false))} | ${name(c('local', true))} | ${name(c('local', false))} | own: ${moves[0]}, nothing: ${moves[1]} |`);
  }
  p();
  p(`Combined vs isolated stylesheet: ${t.consistency.identical}/${t.consistency.total} identical.`);
  p(`RLR = ${t.rlr.local}/${t.rlr.total} = ${(t.rlr.local / t.rlr.total).toFixed(3)} (cells that do not move under a foreign root declaration).`);
  p(`Framework-free control (index-plain.html): indirect ${t.control.indirect}, direct ${t.control.direct}.`);
  p();
}

const text = out.join('\n');
writeFileSync(join(results, 'SUMMARY.md'), text + '\n');
console.log(text);
