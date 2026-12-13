// The rows of the paper's E1b table (tab:replication) and the value each
// run must produce for the row to count as replicated. Every row in the paper
// is all-or-nothing over five runs (0/5 or 5/5), so the per-run expectation
// is the row expectation.

import type { RunConfig, RunRecord, StepRecord } from './e1-harness';

export interface RowExpectation {
  /** MFE content displayed whenever an MFE route is entered (S2: initial load). */
  rendered: boolean;
  /** Bootstrap error expected when not rendered. */
  bootstrapError?: string;
  /** Every boundary-crossing back navigation diverges (S1, S2). */
  boundaryBackDivergent?: boolean;
  /** The back navigation between two MFE routes diverges (S3). */
  mfeToMfeBackDivergent?: boolean;
  /** Max number of routers responding to one popstate. */
  car: number;
  /** Every failure is accompanied by a console error. null = no failures expected. */
  allFailuresDiagnosed: boolean | null;
  /** Micro-frontend routers write to history entries owned by another unit. */
  foreignWrites?: boolean;
  /** No console error in the whole run. */
  noConsoleErrors?: boolean;
}

export interface Row {
  config: RunConfig;
  paper: string;
  expect: RowExpectation;
}

const s1 = (mfe: 1 | 2 | 3 | 4, version: string, zone: boolean, expect: RowExpectation): Row => ({
  config: { id: `S1-mfe${mfe}-${zone ? 'zone' : 'nozone'}`, sequence: 'S1', mfe, zone },
  paper: `S1 & ${version} & ${zone ? 'yes' : 'no'}`,
  expect,
});

const bootFail: RowExpectation = {
  rendered: false,
  bootstrapError: 'NG0908',
  boundaryBackDivergent: false,
  car: 1,
  allFailuresDiagnosed: true,
};
const works = (car: number): RowExpectation => ({
  rendered: true,
  boundaryBackDivergent: true,
  car,
  allFailuresDiagnosed: true,
  foreignWrites: true,
});

export const ROWS: Row[] = [
  s1(1, '20.0.0', false, bootFail),
  s1(1, '20.0.0', true, works(2)),
  s1(3, '20.3.19', false, bootFail),
  s1(3, '20.3.19', true, works(2)),
  s1(2, '21.2.6 (control)', false, works(2)),
  s1(2, '21.2.6 (control)', true, works(2)),
  s1(4, '22.2.0', false, works(2)),
  s1(4, '22.2.0', true, works(2)),
  {
    config: { id: 'S2-mixed-nozone', sequence: 'S2', zone: false },
    paper: 'S2 & all four & no',
    expect: { rendered: false, bootstrapError: 'NG0908', boundaryBackDivergent: true, car: 2, allFailuresDiagnosed: true },
  },
  {
    config: { id: 'S2-mixed-zone', sequence: 'S2', zone: true },
    paper: 'S2 & all four & yes',
    expect: { rendered: true, boundaryBackDivergent: true, car: 3, allFailuresDiagnosed: true, foreignWrites: true },
  },
  {
    config: { id: 'S2-homogeneous-nozone', sequence: 'S2', zone: false, homogeneous: true },
    paper: 'S2 & four x 21.2.6 & no',
    expect: { rendered: true, boundaryBackDivergent: true, car: 3, allFailuresDiagnosed: true, foreignWrites: true },
  },
  {
    config: { id: 'S3-mixed-zone', sequence: 'S3', zone: true },
    paper: 'S3 & all four & yes',
    expect: { rendered: true, mfeToMfeBackDivergent: true, car: 3, allFailuresDiagnosed: true, foreignWrites: true },
  },
  {
    config: { id: 'S3-homogeneous-nozone', sequence: 'S3', zone: false, homogeneous: true },
    paper: 'S3 & four x 21.2.6 & no',
    expect: { rendered: true, mfeToMfeBackDivergent: true, car: 3, allFailuresDiagnosed: true, foreignWrites: true },
  },
  {
    config: { id: 'S2-mixed-zone-uhs+guard', sequence: 'S2', zone: true, mitigation: 'uhs+guard' },
    paper: 'S2, UHS+guard & all four & yes',
    expect: {
      rendered: true,
      boundaryBackDivergent: false,
      car: 3,
      allFailuresDiagnosed: null,
      foreignWrites: false,
      noConsoleErrors: true,
    },
  },
  {
    config: { id: 'S3-mixed-zone-uhs+guard', sequence: 'S3', zone: true, mitigation: 'uhs+guard' },
    paper: 'S3, UHS+guard & all four & yes',
    expect: {
      rendered: true,
      mfeToMfeBackDivergent: false,
      car: 3,
      allFailuresDiagnosed: null,
      foreignWrites: false,
      noConsoleErrors: true,
    },
  },
];

// ---------------------------------------------------------------------------
// Metrics computed from one run (also used by scripts/summarize.mjs through
// the JSON records).
// ---------------------------------------------------------------------------

export interface RunMetrics {
  /** Entries into an MFE route that rendered / all entries counted. */
  rendered: [number, number];
  boundaryBack: [number, number];
  mfeToMfeBack: [number, number];
  car: number;
  failures: number;
  diagnosed: number;
  foreignWrites: number;
  consoleErrors: number;
  bootstrapErrors: string[];
}

const isMfe = (owner: string) => owner.startsWith('MFE-');

export function renderedSteps(rec: RunRecord): StepRecord[] {
  const { sequence } = rec.config;
  if (sequence === 'S2') return rec.steps.filter((s) => s.index === 0);
  return rec.steps.filter((s) => (s.action === 'click' || s.action === 'forward') && isMfe(s.urlOwner) && s.view !== null && isMfe(s.viewOwner));
}

export function metrics(rec: RunRecord): RunMetrics {
  const rendered = renderedSteps(rec);
  const backs = rec.steps.filter((s) => s.action === 'back');
  const prevOwner = (s: StepRecord) => rec.steps[s.index - 1]?.viewOwner;
  const boundary = backs.filter((s) => (prevOwner(s) === 'SHELL') !== (s.viewOwner === 'SHELL'));
  const mfeToMfe = backs.filter((s) => isMfe(prevOwner(s) ?? '') && isMfe(s.viewOwner) && prevOwner(s) !== s.viewOwner);
  const popSteps = rec.steps.filter((s) => s.action === 'back' || s.action === 'forward');
  const bootstrapErrors = [...new Set(Object.values(rec.bootstrapErrors))];

  let failures = 0;
  let diagnosed = 0;
  const failed = [
    ...rendered.filter((s) => s.mfeRendered === false),
    ...boundary.filter((s) => s.divergent),
    ...mfeToMfe.filter((s) => s.divergent),
  ];
  for (const s of failed) {
    failures += 1;
    const earlierBootError = Object.keys(rec.bootstrapErrors).some((k) => Number(k.split('-')[1]) <= s.index);
    if (s.consoleErrors.length > 0 || (s.mfeRendered === false && earlierBootError)) diagnosed += 1;
  }

  return {
    rendered: [rendered.filter((s) => s.mfeRendered === true).length, rendered.length],
    boundaryBack: [boundary.filter((s) => s.divergent).length, boundary.length],
    mfeToMfeBack: [mfeToMfe.filter((s) => s.divergent).length, mfeToMfe.length],
    car: Math.max(0, ...popSteps.map((s) => s.routersResponding.length)),
    failures,
    diagnosed,
    foreignWrites: rec.steps.reduce((n, s) => n + s.foreignWrites, 0),
    consoleErrors: rec.steps.reduce((n, s) => n + s.consoleErrors.length, 0),
    bootstrapErrors,
  };
}
