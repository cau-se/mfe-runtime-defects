import { provideHttpClient, withInterceptorsFromDi } from '@angular/common/http';
import { createCustomElement } from '@angular/elements';
import { createApplication } from '@angular/platform-browser';
import { Router } from '@angular/router';

import { App } from './app/app';
import { appConfig } from './app/app.config';
import { harnessConfig } from './harness-config';
import { provideHistoryMitigation } from './history-mitigation';
import { installRuntimeDebug } from './runtime-debug';

const APP_NAME = 'MFE-1';
const ELEMENT_TAG = 'micro-frontend-1';
// Shell route that hosts this micro-frontend; the URLs this unit owns.
const ROUTE_PREFIX = '/micro-frontend-1';

installRuntimeDebug(APP_NAME);
const harness = harnessConfig();

(async (): Promise<void> => {
  const app = await createApplication({
    providers: [
      ...appConfig.providers,
      provideHttpClient(withInterceptorsFromDi()),
      ...provideHistoryMitigation(ROUTE_PREFIX, harness.mitigation),
    ],
  }).catch((err) => console.error(err));

  if (!app) return;

  // NgElement is declared abstract; it is a concrete HTMLElement subclass at
  // runtime, so it is typed as one to be extended below.
  type ElementConstructor = new () => HTMLElement & { connectedCallback(): void };
  const BaseElement = createCustomElement(App, {
    injector: app.injector,
  }) as unknown as ElementConstructor;
  const router = app.injector.get(Router);

  // createApplication + createCustomElement never run the router's bootstrap
  // listener, so the router would stay idle. Start it once, when the element
  // is first mounted (E1b). From then on it reacts to every popstate on the
  // page, also after its element has been removed.
  let routerStarted = false;
  class MicroFrontendElement extends BaseElement {
    override connectedCallback(): void {
      super.connectedCallback();
      if (harness.startRouterOnMount && !routerStarted) {
        routerStarted = true;
        router.initialNavigation();
      }
    }
  }

  customElements.define(ELEMENT_TAG, MicroFrontendElement);
})();
