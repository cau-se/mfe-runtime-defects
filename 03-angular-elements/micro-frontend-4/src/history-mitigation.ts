// ---------------------------------------------------------------------------
// Micro-frontend-side history mitigation evaluated in E1b (paper, Sec.
// "Recommendations - Routing"). Identical copy in every micro-frontend.
//
//   uhs    UrlHandlingStrategy: the router processes only URLs under the
//          micro-frontend's own path prefix. Removes NG04002 and the URL
//          roll-back, but the router still writes the state object of the
//          shell's history entry.
//   guard  LocationStrategy that drops replaceState() while the current
//          browser URL belongs to another unit.
//   uhs+guard   both; the only combination that removed divergence, console
//               errors and foreign history writes in the paper.
//
// Both are confined to the micro-frontend; the shell is not changed.
// ---------------------------------------------------------------------------

import { APP_BASE_HREF, LocationStrategy, PathLocationStrategy, PlatformLocation } from '@angular/common';
import { Provider, inject } from '@angular/core';
import { UrlHandlingStrategy, UrlTree } from '@angular/router';

import type { Mitigation } from './harness-config';

export function ownsPath(prefix: string, path: string): boolean {
  if (!path.startsWith(prefix)) return false;
  const rest = path.slice(prefix.length);
  return rest === '' || rest[0] === '/' || rest[0] === '?' || rest[0] === '#';
}

class PrefixUrlHandlingStrategy implements UrlHandlingStrategy {
  constructor(private readonly prefix: string) {}

  shouldProcessUrl(url: UrlTree): boolean {
    return ownsPath(this.prefix, url.toString());
  }

  extract(url: UrlTree): UrlTree {
    return url;
  }

  merge(newUrlPart: UrlTree): UrlTree {
    return newUrlPart;
  }
}

class ForeignEntryGuardLocationStrategy extends PathLocationStrategy {
  constructor(private readonly prefix: string) {
    super(inject(PlatformLocation), inject(APP_BASE_HREF, { optional: true }) ?? undefined);
  }

  override replaceState(state: unknown, title: string, url: string, queryParams: string): void {
    if (!ownsPath(this.prefix, window.location.pathname)) {
      // The current history entry belongs to another unit: do not touch it.
      return;
    }
    super.replaceState(state, title, url, queryParams);
  }
}

export function provideHistoryMitigation(prefix: string, mitigation: Mitigation): Provider[] {
  const providers: Provider[] = [];
  if (mitigation === 'uhs' || mitigation === 'uhs+guard') {
    providers.push({ provide: UrlHandlingStrategy, useValue: new PrefixUrlHandlingStrategy(prefix) });
  }
  if (mitigation === 'guard' || mitigation === 'uhs+guard') {
    providers.push({
      provide: LocationStrategy,
      useFactory: () => new ForeignEntryGuardLocationStrategy(prefix),
    });
  }
  return providers;
}
