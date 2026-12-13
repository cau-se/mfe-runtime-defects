// ---------------------------------------------------------------------------
// Benchmark configuration shared by the shell and all micro-frontends.
//
// Identical copy in every application of 03-angular-elements. The values are
// read once at startup from (later wins):
//   1. the defaults below,
//   2. localStorage['mfe-harness'] (JSON) - for manual runs, set it in DevTools
//      and reload, e.g.
//        localStorage.setItem('mfe-harness', JSON.stringify({ mitigation: 'uhs+guard' }))
//   3. window.__MFE_HARNESS__ - set by the Playwright harness (e2e/) before
//      any application script runs.
// ---------------------------------------------------------------------------

export type Mitigation = 'none' | 'uhs' | 'guard' | 'uhs+guard';

export interface HarnessConfig {
  /**
   * Micro-frontends start their router (initial navigation and popstate
   * subscription) when their custom element is first mounted. This is the
   * E1b configuration. With `false`, the router is provided but never started,
   * because neither createApplication nor createCustomElement runs the
   * router's bootstrap listener.
   */
  startRouterOnMount: boolean;
  /** Micro-frontend-side history mitigation evaluated in E1b. */
  mitigation: Mitigation;
  /**
   * How the shell injects micro-frontend bundles. The Angular application
   * builder emits ES modules; Angular 20 bundles built with Zone.js end in
   * `export default ...` and therefore fail to parse as classic scripts.
   */
  scriptType: 'module' | 'classic';
}

declare global {
  interface Window {
    __MFE_HARNESS__?: Partial<HarnessConfig>;
  }
}

export const DEFAULT_HARNESS_CONFIG: HarnessConfig = {
  startRouterOnMount: true,
  mitigation: 'none',
  scriptType: 'module',
};

export function harnessConfig(): HarnessConfig {
  let stored: Partial<HarnessConfig> = {};
  try {
    stored = JSON.parse(window.localStorage.getItem('mfe-harness') ?? '{}');
  } catch {
    stored = {};
  }
  return { ...DEFAULT_HARNESS_CONFIG, ...stored, ...(window.__MFE_HARNESS__ ?? {}) };
}
