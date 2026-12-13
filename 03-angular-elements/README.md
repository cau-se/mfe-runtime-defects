# 03 — Angular Elements: framework-version heterogeneity and routing (benchmark E1)

One shell and four micro-frontends, each an independent Angular application
with its own framework runtime, router and `Location` service. The shell
renders a micro-frontend as a custom element (`@angular-extensions/elements`)
when its route `/micro-frontend-N` is entered; all applications share the
browser's URL, `history` object and `popstate` events.

| Application | Angular | Port | Zone.js | Router |
|---|---|---|---|---|
| `shell` | 21.2.6 | 4200 | no (zoneless) | `/home`, `/about`, `/micro-frontend-1..4` |
| `micro-frontend-1` | 20.0.0 | 4301 | required | owns `/micro-frontend-1` |
| `micro-frontend-2` | 21.2.6 (control) | 4302 | no | owns `/micro-frontend-2` |
| `micro-frontend-3` | 20.3.19 | 4303 | required | owns `/micro-frontend-3` |
| `micro-frontend-4` | 22.2.0 | 4304 | no | owns `/micro-frontend-4` |

## Files that matter for the benchmark

| File | Purpose |
|---|---|
| `*/src/runtime-debug.ts` | instrumentation: errors, popstate, history writes, router events -> `window.__runtimeEvents` (identical in all apps) |
| `*/src/harness-config.ts` | benchmark switches: router start, mitigation, script type (identical in all apps) |
| `micro-frontend-*/src/main.ts` | `createApplication` + `createCustomElement`; starts the router when the element is first mounted |
| `micro-frontend-*/src/history-mitigation.ts` | `UrlHandlingStrategy` restricted to the own prefix, and a `LocationStrategy` that drops `replaceState` on foreign entries |
| `shell/src/app/micro-frontend-N-rendering/` | loads `http://localhost:430N/main.js` and renders `<micro-frontend-N>` |

## Run

Manually (E1a), see the [main README](../README.md#running-example-03-angular-elements).
Automated (E1b), see [`../e2e`](../e2e/README.md):

```bash
cd ../e2e && npm ci && npm run build:apps && npx playwright test --project=e1-routing
```

Use Node.js ≥ 24.15.0: the Angular 22 CLI of micro-frontend-4 refuses older
versions.
