// Harness for benchmark E1 (framework-version heterogeneity and routing).
//
// Every step of a scripted sequence is classified from three observations:
//   - the URL in the address bar and the unit that owns it,
//   - the view displayed by the shell and the unit that owns it,
//   - every history.pushState / replaceState call, attributed to the bundle
//     that issued it through the call stack (one origin per application).
// Router events come from the applications' own instrumentation
// (window.__runtimeEvents, src/runtime-debug.ts) and give the number of
// routers that responded to a popstate (CAR).

import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Page, TestInfo } from '@playwright/test';

const here = dirname(fileURLToPath(import.meta.url));
export const RESULTS_DIR = join(here, '..', 'results', 'e1');
export const SHELL = 'http://localhost:4200';
export const ZONE_JS = join(
  here,
  '../../03-angular-elements/micro-frontend-1/node_modules/zone.js/fesm2015/zone.js',
);

export type Unit = 'SHELL' | 'MFE-1' | 'MFE-2' | 'MFE-3' | 'MFE-4';
export type Mitigation = 'none' | 'uhs' | 'guard' | 'uhs+guard';

export interface RunConfig {
  /** Row identifier, also the results sub-folder. */
  id: string;
  /** Row of the paper's table this configuration replicates. */
  label?: string;
  sequence: 'S1' | 'S2' | 'S3';
  /** Load Zone.js on the page before any application script. */
  zone: boolean;
  /** Serve the Angular 21.2.6 bundle (MFE-2) on all four MFE origins. */
  homogeneous?: boolean;
  /** For S1: which micro-frontend is entered. */
  mfe?: 1 | 2 | 3 | 4;
  mitigation?: Mitigation;
  startRouterOnMount?: boolean;
  scriptType?: 'module' | 'classic';
}

export interface HistoryWrite {
  kind: 'pushState' | 'replaceState';
  issuer: Unit | 'unknown';
  beforePath: string;
  url: string | null;
  state: unknown;
  step: number;
}

export interface StepRecord {
  index: number;
  label: string;
  action: 'load' | 'click' | 'back' | 'forward';
  /** For back/forward: the unit owning the view before and after the step. */
  crossesBoundary: boolean;
  path: string;
  urlOwner: Unit | 'unknown';
  view: string | null;
  viewOwner: Unit | 'unknown';
  /** For micro-frontend views: element defined and content rendered. */
  mfeRendered: boolean | null;
  divergent: boolean;
  popstates: number;
  routersResponding: Unit[];
  historyWrites: HistoryWrite[];
  foreignWrites: number;
  consoleErrors: string[];
}

export interface RunRecord {
  config: RunConfig;
  run: number;
  startedAt: string;
  browser: string;
  angularVersions: Record<string, string>;
  bootstrapErrors: Record<string, string>;
  steps: StepRecord[];
  metrics?: unknown;
  runtimeEvents: unknown[];
}

const PORT_OWNER: Record<string, Unit> = {
  '4200': 'SHELL',
  '4301': 'MFE-1',
  '4302': 'MFE-2',
  '4303': 'MFE-3',
  '4304': 'MFE-4',
};

export function urlOwner(path: string): Unit | 'unknown' {
  const m = /^\/micro-frontend-([1-4])(?:[/?#]|$)/.exec(path);
  if (m) return `MFE-${m[1]}` as Unit;
  if (path === '/' || /^\/(home|about)(?:[/?#]|$)/.test(path)) return 'SHELL';
  return 'unknown';
}

export function viewOwner(tag: string | null): Unit | 'unknown' {
  if (!tag) return 'unknown';
  const m = /^app-micro-frontend-([1-4])-rendering$/.exec(tag);
  if (m) return `MFE-${m[1]}` as Unit;
  if (tag === 'app-home' || tag === 'app-about') return 'SHELL';
  return 'unknown';
}

/**
 * Installed with page.addInitScript before any application script. Wraps
 * pushState/replaceState once, as the innermost wrapper; the applications'
 * own instrumentation later chains on top of it (one stack frame per
 * wrapper). The number of wrappers installed after this one is counted
 * through an accessor, so the first frame below them is the real caller.
 */
function recorderInitScript(portOwner: Record<string, string>) {
  Error.stackTraceLimit = 200;
  const w = window as unknown as Record<string, any>;
  const rec = (w.__e1 = { step: 0, writes: [] as unknown[], popstates: [] as number[], wrappers: {} as Record<string, number> });
  window.addEventListener('popstate', () => rec.popstates.push(rec.step), true);

  const clone = (v: unknown) => {
    try {
      return structuredClone(v);
    } catch {
      return String(v);
    }
  };

  for (const kind of ['pushState', 'replaceState'] as const) {
    const native = History.prototype[kind];
    rec.wrappers[kind] = 0;
    let top: (...a: unknown[]) => unknown = function (this: History, state: unknown, unused: string, url?: string | URL | null) {
      const frames = (new Error().stack ?? '').split('\n').slice(1);
      // frames[0] is this function, frames[1..k] the application wrappers.
      const callerFrames = frames.slice(1 + rec.wrappers[kind]);
      let issuer = 'unknown';
      for (const f of callerFrames) {
        const m = /https?:\/\/(?:localhost|127\.0\.0\.1):(\d+)\//.exec(f);
        if (m) {
          issuer = portOwner[m[1]] ?? 'unknown';
          break;
        }
      }
      rec.writes.push({
        kind,
        issuer,
        beforePath: location.pathname,
        url: url == null ? null : String(url),
        state: clone(state),
        step: rec.step,
      });
      return native.call(this, state, unused, url as string);
    };
    Object.defineProperty(history, kind, {
      configurable: true,
      get: () => top,
      set: (fn) => {
        rec.wrappers[kind] += 1;
        top = fn;
      },
    });
  }
}

export async function preparePage(page: Page, cfg: RunConfig): Promise<void> {
  await page.addInitScript(recorderInitScript, PORT_OWNER);
  await page.addInitScript((harness) => {
    (window as unknown as { __MFE_HARNESS__: unknown }).__MFE_HARNESS__ = harness;
  }, {
    mitigation: cfg.mitigation ?? 'none',
    startRouterOnMount: cfg.startRouterOnMount ?? true,
    scriptType: cfg.scriptType ?? 'module',
  });
  if (cfg.zone) {
    // Neutral sourceURL: keeps local paths out of recorded stack traces and
    // cannot be mistaken for an application origin by the attribution.
    await page.addInitScript({ content: `${readFileSync(ZONE_JS, 'utf8')}\n//# sourceURL=harness:///zone.js` });
  }

  if (cfg.homogeneous) {
    // Homogeneous control: every micro-frontend origin serves the Angular
    // 21.2.6 bundle of micro-frontend-2, renamed to its own element tag,
    // route prefix and instrumentation label. Each copy is a separate script
    // URL and therefore a separate Angular instance with its own router.
    for (const n of [1, 3, 4]) {
      await page.route(`http://localhost:430${n}/main.js`, async (route) => {
        const res = await route.fetch({ url: 'http://localhost:4302/main.js' });
        const body = (await res.text())
          .replaceAll('micro-frontend-2', `micro-frontend-${n}`)
          .replaceAll('"MFE-2"', `"MFE-${n}"`)
          .replaceAll("'MFE-2'", `'MFE-${n}'`);
        await route.fulfill({ response: res, body });
      });
    }
  }
}

/**
 * Waits until no request is in flight and, for 400 ms, the page has not
 * changed its URL, history writes, recorded events or displayed view.
 */
async function settle(page: Page, inFlight: () => number): Promise<void> {
  let last = '';
  let stableSince = Date.now();
  const deadline = Date.now() + 15000;
  while (Date.now() < deadline) {
    if (inFlight() > 0) {
      last = '';
      await page.waitForTimeout(50);
      continue;
    }
    const now = await page.evaluate(() => {
      const w = window as unknown as Record<string, any>;
      return `${location.href}|${w.__e1?.writes.length}|${w.__runtimeEvents?.length}|${document.querySelector('app-root main')?.innerHTML.length}`;
    });
    if (now !== last) {
      last = now;
      stableSince = Date.now();
    } else if (Date.now() - stableSince >= 400) {
      return;
    }
    await page.waitForTimeout(50);
  }
}

export class E1Run {
  readonly steps: StepRecord[] = [];
  private consoleErrors: { step: number; text: string }[] = [];
  private stepIndex = 0;
  private lastViewOwner: Unit | 'unknown' = 'unknown';
  private pending = new Set<unknown>();

  constructor(
    readonly page: Page,
    readonly cfg: RunConfig,
    readonly run: number,
  ) {
    page.on('request', (req) => this.pending.add(req));
    page.on('requestfinished', (req) => this.pending.delete(req));
    page.on('requestfailed', (req) => this.pending.delete(req));
    page.on('console', (msg) => {
      if (msg.type() === 'error') this.consoleErrors.push({ step: this.stepIndex, text: msg.text() });
    });
    page.on('pageerror', (err) => {
      this.consoleErrors.push({ step: this.stepIndex, text: `pageerror: ${err.message}` });
    });
  }

  async load(path: string, label = `load ${path}`) {
    await this.step(label, 'load', async () => {
      await this.page.goto(SHELL + path);
    });
  }

  async click(path: string, label = `-> ${path}`) {
    await this.step(label, 'click', async () => {
      await this.page.locator(`app-header a[href="${path}"]`).click();
    });
  }

  async back(label = 'back') {
    await this.step(label, 'back', async () => {
      await this.page.goBack();
    });
  }

  async forward(label = 'forward') {
    await this.step(label, 'forward', async () => {
      await this.page.goForward();
    });
  }

  private async step(label: string, action: StepRecord['action'], perform: () => Promise<void>) {
    const index = this.steps.length;
    this.stepIndex = index;
    const eventsBefore =
      action === 'load' ? 0 : await this.page.evaluate(() => (window as any).__runtimeEvents?.length ?? 0);
    if (action !== 'load') await this.page.evaluate((i) => ((window as any).__e1.step = i), index);

    await perform();
    await settle(this.page, () => this.pending.size);

    const snap = await this.page.evaluate(
      ({ index, eventsBefore }) => {
        const w = window as unknown as Record<string, any>;
        const main = document.querySelector('app-root main');
        const view = main ? [...main.children].find((c) => c.tagName !== 'ROUTER-OUTLET') : undefined;
        const tag = view?.tagName.toLowerCase() ?? null;
        const m = tag ? /^app-micro-frontend-([1-4])-rendering$/.exec(tag) : null;
        let mfeRendered: boolean | null = null;
        if (m) {
          const el = document.querySelector(`micro-frontend-${m[1]}`);
          mfeRendered = !!el && !!customElements.get(`micro-frontend-${m[1]}`) && (el.textContent ?? '').trim().length > 0;
        }
        const events = (w.__runtimeEvents ?? []).slice(eventsBefore) as { application: string; event: string }[];
        const responding = [
          ...new Set(events.filter((e) => e.event.startsWith('router.')).map((e) => e.application)),
        ];
        return {
          path: location.pathname,
          tag,
          mfeRendered,
          writes: (w.__e1.writes as { step: number }[]).filter((x) => x.step === index),
          popstates: (w.__e1.popstates as number[]).filter((s) => s === index).length,
          responding,
        };
      },
      { index, eventsBefore },
    );

    const uOwner = urlOwner(snap.path);
    const vOwner = viewOwner(snap.tag);
    const writes = snap.writes as HistoryWrite[];
    const foreignWrites = writes.filter(
      (x) =>
        x.issuer !== 'SHELL' &&
        x.issuer !== 'unknown' &&
        (urlOwner(x.beforePath) !== x.issuer || (x.url !== null && urlOwner(x.url) !== x.issuer)),
    ).length;

    this.steps.push({
      index,
      label,
      action,
      crossesBoundary: (action === 'back' || action === 'forward') && this.lastViewOwner !== vOwner,
      path: snap.path,
      urlOwner: uOwner,
      view: snap.tag,
      viewOwner: vOwner,
      mfeRendered: snap.mfeRendered,
      divergent: uOwner !== vOwner,
      popstates: snap.popstates,
      routersResponding: snap.responding as Unit[],
      historyWrites: writes,
      foreignWrites,
      consoleErrors: this.consoleErrors.filter((e) => e.step === index).map((e) => e.text),
    });
    this.lastViewOwner = vOwner;
  }

  async finish(testInfo: TestInfo, computeMetrics?: (r: RunRecord) => unknown): Promise<RunRecord> {
    const runtimeEvents = await this.page.evaluate(() => (window as any).__runtimeEvents ?? []);
    const angularVersions: Record<string, string> = {};
    for (const e of runtimeEvents as { application: string; angularVersion: string }[]) {
      angularVersions[e.application] ??= e.angularVersion;
    }
    const bootstrapErrors: Record<string, string> = {};
    for (const e of this.consoleErrors) {
      const code = /NG0\d{3,4}/.exec(e.text)?.[0];
      if (code && code !== 'NG04002') bootstrapErrors[`step-${e.step}`] = code;
    }
    const record: RunRecord = {
      config: this.cfg,
      run: this.run,
      startedAt: new Date().toISOString(),
      browser: `${this.page.context().browser()?.browserType().name()} ${this.page.context().browser()?.version()}`,
      angularVersions,
      bootstrapErrors,
      steps: this.steps,
      runtimeEvents,
    };
    if (computeMetrics) record.metrics = computeMetrics(record);
    const dir = join(RESULTS_DIR, this.cfg.id);
    mkdirSync(dir, { recursive: true });
    const file = join(dir, `run-${this.run}.json`);
    writeFileSync(file, JSON.stringify(record, null, 2));
    await testInfo.attach(`${this.cfg.id}-run-${this.run}.json`, { path: file, contentType: 'application/json' });
    return record;
  }
}
