# data — archived benchmark observations

Each sub-folder is one complete, unedited run of the Playwright suite in
[`../e2e`](../e2e), frozen with `npm run archive`.

```
<run>/
├── ENVIRONMENT.json        browser and channel, Playwright, Node.js, OS, Angular, Zone.js, Tailwind, Lit
├── SUMMARY.md              tables recomputed from the records below
├── e1/<row>/run-<n>.json   E1b timelines
└── tokens/
    ├── matrix.json         E2/E3 computed styles, consistency check, RLR, control
    └── generated-css/      Tailwind output the token measurements were taken on
```

## E1 record (`e1/<row>/run-<n>.json`)

| Field | Content |
|---|---|
| `config` | sequence, Zone.js, homogeneous control, mitigation, row label of the paper table |
| `angularVersions` | running `VERSION.full` per application, read from the page (verifies MVD) |
| `bootstrapErrors` | Angular error codes raised while a micro-frontend bootstrapped (e.g. `NG0908`) |
| `steps[]` | per navigation step: URL and its owner, displayed view and its owner, `mfeRendered`, `divergent`, popstates, routers responding, attributed history writes (`issuer`, URL before, written URL, state object), foreign writes, console errors |
| `metrics` | per-run values of the table columns (see `e2e/lib/e1-rows.ts`) |
| `runtimeEvents` | the applications' own timeline (`window.__runtimeEvents`) |

Recompute the tables from an archived run without a browser:

```bash
cp -r data/2026-12-12-replication/e1 data/2026-12-12-replication/tokens e2e/results/
node e2e/scripts/summarize.mjs
```

## Runs

| Folder | Browser | Result |
|---|---|---|
| `2026-12-12-replication` | Google Chrome 159.0.8154.58 (headless), Playwright 1.57.0 | 86/86 tests passed; all rows of `tab:replication` and `tab:token-strategies` reproduced |
