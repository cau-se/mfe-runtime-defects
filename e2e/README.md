# e2e — automated replication of the paper's benchmarks

Playwright suite that re-runs every benchmark of the paper in a real browser
and checks each measured value against the value reported in the paper. A
green run means the finding was reproduced on your machine; every run also
writes its raw observations as JSON, so the tables can be recomputed without
a browser.

| Project | Spec | Paper | What is measured |
|---|---|---|---|
| `e1-routing` | `tests/e1-routing.spec.ts` | E1b, Table `tab:replication`; NSDR, CAR | 15 rows × 5 runs of the scripted sequences S1–S3, plus controls |
| `e2-e3-tokens` | `tests/e2-tokens.spec.ts` | E2/E3, Table `tab:token-strategies`; RLR | 16 computed styles, isolated-vs-combined check, framework-free control |
| `baselines` | `tests/baseline-plain-and-lit.spec.ts` | plain HTML and Lit baselines; STNC | token collision across `:root` and Shadow DOM, hash-router hijack |

## Quick start

Requirements: **Node.js ≥ 24.15.0** (the Angular 22 CLI of micro-frontend-4
refuses older versions) and **Google Chrome** (the paper used 159.0.8154.58).

```bash
cd e2e
npm ci                      # Playwright 1.57.0
npm run build:apps          # npm ci + build of the 5 Angular apps, Lit deps, Tailwind CSS
npx playwright test         # ~4 minutes, 86 tests
npm run summarize           # results/SUMMARY.md: the paper's tables, recomputed from JSON
npm run archive             # optional: freeze the run into ../data/<date>/
```

Without Google Chrome, use Playwright's Chromium:

```bash
npx playwright install chromium
PW_CHANNEL=chromium npx playwright test
```

Useful variants:

```bash
npx playwright test --project=e1-routing          # routing only
npx playwright test --project=e2-e3-tokens        # tokens only
npx playwright test -g "S2-mixed"                 # one row
E1_RUNS=1 npx playwright test --project=e1-routing  # one run per row (quick check)
npx playwright show-report                        # HTML report, traces of failures
```

The test servers bind ports 4200, 4301–4304 (E1) and 5173 (Lit/Vite).

## How E1 is set up

`scripts/serve-e1.mjs` serves the five development builds from five origins,
as in a deployment: shell on `:4200`, micro-frontend N on `:430N`, with the
CORS headers from the projects' `nginx.conf`. The shell loads each
micro-frontend's `main.js` as a custom element when its route is entered.

Each test sets the benchmark configuration before any application script runs
(`window.__MFE_HARNESS__`, see `03-angular-elements/*/src/harness-config.ts`):

| Variable | Values | Meaning |
|---|---|---|
| Zone.js | on/off | Zone.js 0.15.1 is injected into the page before the applications. The Angular 21 shell does not load it. |
| `mitigation` | `none`, `uhs`, `guard`, `uhs+guard` | micro-frontend-side mitigation (`src/history-mitigation.ts`) |
| `startRouterOnMount` | `true` (default) | micro-frontend routers start when their element is first mounted |
| `scriptType` | `module` (default), `classic` | how the shell injects micro-frontend bundles |
| homogeneous control | — | the Angular 21.2.6 bundle of micro-frontend-2 is served on all four MFE origins, renamed per origin (`page.route`), so four independent 21.2.6 instances run side by side |

### What is recorded per step

`lib/e1-harness.ts` installs a recorder before any application script:

* **History writes, attributed.** `pushState`/`replaceState` are wrapped once,
  as the innermost wrapper. The applications' own instrumentation chains on
  top of it; the recorder counts these wrappers and attributes each call to
  the first stack frame below them, i.e. to the origin (and so the bundle) that
  issued it. The application labels in the apps' own console logs
  (`[RUNTIME:MFE-2] history.replaceState`) are *not* an attribution: every
  wrapper in the chain logs every call.
* **URL owner and view owner.** `/home`, `/about` → shell; `/micro-frontend-N`
  → MFE-N. The view owner is the component the shell displays. A step is
  *divergent* when the two owners differ.
* **Routers responding** to a popstate: applications that emitted a router
  event in that step (from the shared `window.__runtimeEvents` timeline).
* **Console errors** and `pageerror`s per step; bootstrap errors (`NG0908`).

### Sequences

* **S1** `/home` → `/about` → `/micro-frontend-N` → back → forward. Per
  micro-frontend, with and without Zone.js.
* **S2** initial load `/micro-frontend-1` → `/home` → `/micro-frontend-4` →
  back → back → forward. Mixed versions with and without Zone.js; homogeneous
  control; with `uhs+guard`.
* **S3** initial load `/micro-frontend-1` → `/micro-frontend-4` → back →
  forward. Mixed versions with Zone.js; homogeneous control; with `uhs+guard`.

### Metrics (`lib/e1-rows.ts`)

| Column | Definition |
|---|---|
| Rendered | MFE content displayed when an MFE route is entered by click or forward (S2: the initial load) |
| Boundary back | back navigations crossing the shell–MFE boundary in which URL owner ≠ view owner |
| MFE→MFE back | the same for back navigations between two MFE routes |
| CAR | max number of routers responding to one popstate |
| Diagnosed | failures with a console error in the same step, or a preceding bootstrap error of the affected MFE |
| Foreign writes | MFE history writes while the current or the written URL belongs to another unit |

NSDR = divergent / all boundary-crossing back navigations, over the rows in
which a micro-frontend router was started.

### Controls (single runs)

* `router never started`: with `startRouterOnMount: false` the micro-frontend
  renders but its router never subscribes to popstate: no divergence, CAR 1.
  This shows that the divergence requires a started micro-frontend router.
* `classic script`: the shell's original loader (classic `<script>`). The
  Angular 20 bundles end in `export default …` and do not parse; cross-origin
  the page only sees an opaque `Script error.`, also with Zone.js loaded.
* `exploratory: uhs alone / guard alone` (S2). UHS alone: no divergence and no
  console error, but the micro-frontends still overwrite the state of the
  shell's history entry. The guard alone: no divergence and no foreign write,
  but `NG04002` errors remain.

## Results of the reference run

`../data/2026-12-12-replication/` holds the archived run (Chrome
159.0.8154.58, Playwright 1.57.0, macOS). All 86 tests passed; the summary is
in `SUMMARY.md` there. Key numbers:

* every row of Table `tab:replication` reproduced in 5/5 runs;
* 95 routing failures, 95 with a console error; NSDR = 60/60 = 1.00;
* micro-frontend writes to foreign history entries: 1–5 per run, 0 with `uhs+guard`;
* token matrix 16/16 as in Table `tab:token-strategies`; isolated vs combined
  16/16 identical; RLR = 6/16; static classification from the generated CSS
  equals the browser counterfactual in all 8 (strategy, element) pairs.

## Layout

```
e2e/
├── playwright.config.ts       projects, web servers (E1 origins, Vite for Lit)
├── lib/e1-harness.ts          recorder, step classification, JSON records
├── lib/e1-rows.ts             paper rows, expected values, metric definitions
├── tests/                     the three spec files
├── scripts/build-apps.mjs     installs and builds every artifact
├── scripts/serve-e1.mjs       five-origin static server for E1
├── scripts/summarize.mjs      results/*.json -> results/SUMMARY.md
└── scripts/archive-results.mjs  results/ -> ../data/<date>/ (+ environment, generated CSS)
```
