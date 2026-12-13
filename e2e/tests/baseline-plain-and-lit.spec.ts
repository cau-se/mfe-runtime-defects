// Baselines for the styling and routing defects without Angular:
//   01-plain-html          no framework, no build step (opened from disk)
//   02-lit-web-components  Lit 3.3.3 with Shadow DOM (served by Vite on :5173)
//
// D1  token collision: two units declare the same custom properties at :root;
//     the last declaration wins for every consumer, also inside shadow roots.
// D2  route hijack: a second hash router with a catch-all rewrites a
//     navigation that the first router owns.
// STNC (shared token namespace collisions) is counted from the declarations.

import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { expect, test } from '@playwright/test';

const here = dirname(fileURLToPath(import.meta.url));
const TEAM_A_RED = 'rgb(226, 83, 63)';
const TEAM_B_BLUE = 'rgb(43, 111, 227)';

const declaredNames = (css: string) => new Set([...css.matchAll(/(--[a-z0-9-]+)\s*:/g)].map((m) => m[1]));
const intersect = (a: Set<string>, b: Set<string>) => [...a].filter((x) => b.has(x));

test.describe('01 plain HTML', () => {
  const url = pathToFileURL(join(here, '../../01-plain-html/index.html')).href;

  test('D1: the last :root declaration decides the checkout button colour (STNC = 3)', async ({ page }) => {
    await page.goto(url);
    const [a, b] = await page.evaluate(() => [
      document.getElementById('team-a-tokens')!.textContent!,
      document.getElementById('team-b-tokens')!.textContent!,
    ]);
    expect(intersect(declaredNames(a), declaredNames(b)).sort()).toEqual(['--brand-primary', '--brand-radius', '--brand-spacing']);

    const button = page.locator('.checkout-button');
    await expect(button).toHaveCSS('background-color', TEAM_B_BLUE);
    await expect(button).toHaveCSS('border-top-left-radius', '0px');
    await expect(page.locator('#log')).toContainText('CONFLICT (last-write-wins in global scope)');

    // Counterfactual: without team B's stylesheet, team A gets its own value.
    await page.evaluate(() => document.getElementById('team-b-tokens')!.remove());
    await expect(button).toHaveCSS('background-color', TEAM_A_RED);
  });

  test('D2: router B rewrites a navigation owned by router A', async ({ page }) => {
    await page.goto(url);
    await page.locator('a[href="#/cart"]').click();
    await expect(page).toHaveURL(/#\/promo$/);
    await expect(page.locator('#log')).toContainText('[Router A] handled route: /cart');
    await expect(page.locator('#log')).toContainText('[Router B] unknown route: /cart');
  });
});

test.describe('02 Lit web components (Shadow DOM)', () => {
  const base = 'http://127.0.0.1:5173/';
  const indexHtml = readFileSync(join(here, '../../02-lit-web-components/index.html'), 'utf8');
  const scriptOrder = [...indexHtml.matchAll(/<script type="module" src="\/src\/(team-[ab])-[a-z]+\.js"><\/script>/g)].map((m) => m[1]);

  test('D1: custom properties cross the shadow boundary; the last-loaded unit wins (STNC = 2)', async ({ page }) => {
    await page.goto(base);
    await expect(page.locator('team-b-profile .card')).toBeVisible();

    const sheets = await page.evaluate(() =>
      document.adoptedStyleSheets.map((s) => [...s.cssRules].map((r) => r.cssText).join('\n')),
    );
    expect(sheets).toHaveLength(2);
    expect(intersect(declaredNames(sheets[0]), declaredNames(sheets[1])).sort()).toEqual(['--brand-primary', '--brand-radius']);

    // Playwright locators pierce open shadow roots.
    const button = page.locator('team-a-checkout button');
    const lastLoaded = scriptOrder.at(-1);
    await expect(button).toHaveCSS('background-color', lastLoaded === 'team-b' ? TEAM_B_BLUE : TEAM_A_RED);
    await expect(button).toHaveCSS('border-top-left-radius', lastLoaded === 'team-b' ? '0px' : '12px');
  });

  test('D2: router B hijacks the /cart navigation of router A', async ({ page }) => {
    const logs: string[] = [];
    page.on('console', (m) => logs.push(m.text()));
    await page.goto(base);
    await expect(page.locator('team-a-checkout')).toBeAttached();
    await page.locator('a[href="#/cart"]').click();
    await expect(page).toHaveURL(/#\/promo$/);
    expect(logs.join('\n')).toContain('[Lit Router A] handling /cart');
    expect(logs.join('\n')).toContain('[Lit Router B] "/cart" unknown to me → /promo');
  });
});
