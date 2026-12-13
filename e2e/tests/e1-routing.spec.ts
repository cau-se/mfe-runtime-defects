// Benchmark E1b: automated replication of the routing benchmark.
//
// One test per (row of the paper's E1b table x run). Every run uses a fresh
// browser context. A passing test means the run reproduced the row exactly;
// the JSON timeline of every run is written to e2e/results/e1/<row>/ and
// aggregated by `npm run summarize`.

import { expect, test } from '@playwright/test';

import { E1Run, preparePage, type RunConfig } from '../lib/e1-harness';
import { ROWS, metrics, type RowExpectation } from '../lib/e1-rows';

const RUNS = Number(process.env.E1_RUNS ?? 5);

async function runSequence(run: E1Run, cfg: RunConfig) {
  switch (cfg.sequence) {
    case 'S1':
      await run.load('/home');
      await run.click('/about');
      await run.click(`/micro-frontend-${cfg.mfe}`);
      await run.back();
      await run.forward();
      break;
    case 'S2':
      await run.load('/micro-frontend-1', 'initial load /micro-frontend-1');
      await run.click('/home');
      await run.click('/micro-frontend-4');
      await run.back();
      await run.back();
      await run.forward();
      break;
    case 'S3':
      await run.load('/micro-frontend-1', 'initial load /micro-frontend-1');
      await run.click('/micro-frontend-4');
      await run.back();
      await run.forward();
      break;
  }
}

function check(m: ReturnType<typeof metrics>, e: RowExpectation) {
  expect.soft(m.rendered[0], 'MFE content rendered on every entry').toBe(e.rendered ? m.rendered[1] : 0);
  if (e.bootstrapError) expect.soft(m.bootstrapErrors, 'bootstrap error').toContain(e.bootstrapError);
  if (e.boundaryBackDivergent !== undefined) {
    expect.soft(m.boundaryBack[1], 'boundary-crossing back navigations').toBeGreaterThan(0);
    expect.soft(m.boundaryBack[0], 'divergent boundary back navigations').toBe(e.boundaryBackDivergent ? m.boundaryBack[1] : 0);
  }
  if (e.mfeToMfeBackDivergent !== undefined) {
    expect.soft(m.mfeToMfeBack[1], 'MFE -> MFE back navigations').toBeGreaterThan(0);
    expect.soft(m.mfeToMfeBack[0], 'divergent MFE -> MFE back navigations').toBe(e.mfeToMfeBackDivergent ? m.mfeToMfeBack[1] : 0);
  }
  expect.soft(m.car, 'CAR (routers responding to one popstate)').toBe(e.car);
  if (e.allFailuresDiagnosed !== null) expect.soft(m.diagnosed, 'failures with a console error').toBe(m.failures);
  if (e.foreignWrites !== undefined) {
    if (e.foreignWrites) expect.soft(m.foreignWrites, 'MFE writes to foreign history entries').toBeGreaterThan(0);
    else expect.soft(m.foreignWrites, 'MFE writes to foreign history entries').toBe(0);
  }
  if (e.noConsoleErrors) expect.soft(m.consoleErrors, 'console errors').toBe(0);
}

test.describe('E1b routing replication (paper Table tab:replication)', () => {
  for (const row of ROWS) {
    test.describe(row.paper, () => {
      for (let r = 1; r <= RUNS; r++) {
        test(`${row.config.id} run ${r}`, async ({ page }, testInfo) => {
          const cfg = { ...row.config, label: row.paper };
          await preparePage(page, cfg);
          const run = new E1Run(page, cfg, r);
          await runSequence(run, cfg);
          const record = await run.finish(testInfo, metrics);
          const m = metrics(record);
          testInfo.annotations.push({ type: 'metrics', description: JSON.stringify(m) });

          // MVD is verifiable from the data: the running framework versions.
          if (!row.config.homogeneous) expect.soft(record.angularVersions['SHELL']).toBe('21.2.6');

          check(m, row.expect);
        });
      }
    });
  }
});

// ---------------------------------------------------------------------------
// Controls and exploratory probes (single runs, not rows of the paper table)
// ---------------------------------------------------------------------------

test.describe('E1 controls', () => {
  test('router never started: no second router, no divergence', async ({ page }, testInfo) => {
    // Precondition of the divergence: an MFE router that has been started.
    // Without startRouterOnMount the MFE is rendered, but its router never
    // subscribes to popstate.
    const cfg: RunConfig = { id: 'control-S1-mfe2-router-not-started', sequence: 'S1', mfe: 2, zone: false, startRouterOnMount: false };
    await preparePage(page, cfg);
    const run = new E1Run(page, cfg, 1);
    await runSequence(run, cfg);
    const m = metrics(await run.finish(testInfo, metrics));
    expect(m.rendered).toEqual([2, 2]);
    expect(m.boundaryBack).toEqual([0, 1]);
    expect(m.car).toBe(1);
  });

  test('Angular 20 bundle loaded as classic script fails before bootstrap', async ({ page }, testInfo) => {
    // As-shipped loader of the shell (scriptType 'classic'): the Angular 20
    // bundles end in `export default ...` and do not parse. Cross-origin, the
    // page only sees an opaque "Script error." - even with Zone.js loaded.
    const cfg: RunConfig = { id: 'control-S1-mfe1-classic-script', sequence: 'S1', mfe: 1, zone: true, scriptType: 'classic' };
    await preparePage(page, cfg);
    const run = new E1Run(page, cfg, 1);
    await runSequence(run, cfg);
    const record = await run.finish(testInfo, metrics);
    const m = metrics(record);
    expect(m.rendered).toEqual([0, 2]);
    const errors = record.steps.flatMap((s) => s.consoleErrors).join('\n');
    expect(errors).toContain('Script error.');
    expect(errors).not.toContain('NG0908');
  });

  for (const mitigation of ['uhs', 'guard'] as const) {
    test(`exploratory: ${mitigation} alone (S2, all four, Zone.js)`, async ({ page }, testInfo) => {
      const cfg: RunConfig = { id: `explore-S2-mixed-zone-${mitigation}`, sequence: 'S2', zone: true, mitigation };
      await preparePage(page, cfg);
      const run = new E1Run(page, cfg, 1);
      await runSequence(run, cfg);
      const m = metrics(await run.finish(testInfo, metrics));
      testInfo.annotations.push({ type: 'metrics', description: JSON.stringify(m) });
      if (mitigation === 'uhs') {
        // Paper: URL kept correct and console silent, but the MFE still
        // overwrote the state object of the shell's history entry.
        expect.soft(m.boundaryBack[0], 'divergent boundary back navigations').toBe(0);
        expect.soft(m.consoleErrors, 'console errors').toBe(0);
        expect.soft(m.foreignWrites, 'MFE writes to foreign history entries').toBeGreaterThan(0);
      }
    });
  }
});
