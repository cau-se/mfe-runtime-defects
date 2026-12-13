// Benchmarks E2 (Tailwind CSS 4 token strategies) and E3 (framework-free
// control). Pages from 04-tailwind-css are opened from disk; they write their
// measurements (computed background-color per box) to <pre id="out"> as JSON.
//
// Prerequisite: `npm run build` in 04-tailwind-css (done by `npm run build:apps`).

import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { expect, test, type Page } from '@playwright/test';

const here = dirname(fileURLToPath(import.meta.url));
const tw = join(here, '../../04-tailwind-css');
const OUT = join(here, '../results/tokens');

const RED = 'rgb(226, 83, 63)'; //       the consuming element's own declaration
const PURPLE = 'rgb(106, 76, 147)'; //   the design system's build-time constant
const GREEN = 'rgb(10, 125, 63)'; //     another unit, written at the document root
const NONE = 'rgba(0, 0, 0, 0)'; //      declaration discarded, invalid at computed-value time
const NAMES: Record<string, string> = { [RED]: 'red', [PURPLE]: 'purple', [GREEN]: 'green', [NONE]: 'transparent' };

type Cfg = 'A' | 'B' | 'C' | 'D';
type Scope = 'global' | 'local';

// Paper, Table tab:token-strategies. Columns: [root+own, root+nothing, local+own, local+nothing]
const PAPER: Record<Cfg, [string, string, string, string]> = {
  A: [GREEN, GREEN, NONE, NONE],
  B: [GREEN, GREEN, PURPLE, PURPLE],
  C: [PURPLE, PURPLE, PURPLE, PURPLE],
  D: [RED, GREEN, RED, NONE],
};
const VARIANT: Record<Cfg, string> = {
  A: 'a-indirection',
  B: 'b-indirection-fallback',
  C: 'c-direct',
  D: 'd-theme-inline',
};

interface Cell {
  configuration: Cfg;
  declaresLocally: boolean;
  backgroundColor: string;
}

async function probe(page: Page, file: string, query = ''): Promise<any> {
  await page.goto(pathToFileURL(join(tw, 'src', file)).href + query);
  await expect(page.locator('#out')).not.toHaveText('running…');
  return JSON.parse(await page.locator('#out').innerText());
}

/**
 * Resolution locality from the generated stylesheet alone (no browser): a
 * condition is local when the utility's value is decided on the consuming
 * element (it references the inner variable directly and the element declares
 * it) or by a concrete build-time value.
 */
function staticLocality(cfg: Cfg, declaresLocally: boolean): boolean {
  const css = readFileSync(join(tw, 'dist', `${VARIANT[cfg]}.css`), 'utf8');
  const utility = /\.bg-[a-z-]+\s*\{\s*background-color:\s*var\((--[a-z-]+)\)/.exec(css);
  if (!utility) throw new Error(`no bg utility in ${VARIANT[cfg]}.css`);
  const ref = utility[1];
  if (ref === '--app-color-primary') return declaresLocally;
  const decl = new RegExp(`${ref}:\\s*([^;]+);`).exec(css)?.[1] ?? '';
  return !decl.includes('var(');
}

test.describe('E2/E3 token resolution (paper Table tab:token-strategies)', () => {
  test.describe.configure({ mode: 'serial' });
  const combined: (Cell & { scope: Scope })[] = [];
  const isolated: (Cell & { scope: Scope })[] = [];

  test('combined document: all 16 conditions match the paper', async ({ page }) => {
    for (const scope of ['global', 'local'] as Scope[]) {
      const obs = await probe(page, 'probe.html', `?scope=${scope}`);
      for (const c of obs.cells) combined.push({ ...c, scope });
    }
    expect(combined).toHaveLength(16);
    for (const c of combined) {
      const col = (c.scope === 'global' ? 0 : 2) + (c.declaresLocally ? 0 : 1);
      expect.soft(c.backgroundColor, `${c.configuration}, ${c.scope}, declaresLocally=${c.declaresLocally}`).toBe(PAPER[c.configuration][col]);
    }
  });

  test('each strategy in isolation gives the same 16 values', async ({ page }) => {
    for (const scope of ['global', 'local'] as Scope[]) {
      for (const v of Object.values(VARIANT)) {
        const obs = await probe(page, 'probe.html', `?v=${v}&scope=${scope}`);
        for (const c of obs.cells) isolated.push({ ...c, scope });
      }
    }
    expect(isolated).toHaveLength(16);
    for (const c of isolated) {
      const twin = combined.find((x) => x.configuration === c.configuration && x.scope === c.scope && x.declaresLocally === c.declaresLocally);
      expect.soft(c.backgroundColor, `${c.configuration} ${c.scope} ${c.declaresLocally}`).toBe(twin?.backgroundColor);
    }
  });

  test('RLR = 6/16: the static classification equals the counterfactual', async ({ page }, testInfo) => {
    // A condition is non-local exactly when its colour changes once another
    // unit writes the shared name at :root (global vs local scope).
    let local = 0;
    for (const cfg of ['A', 'B', 'C', 'D'] as Cfg[]) {
      for (const declaresLocally of [true, false]) {
        const at = (scope: Scope) =>
          combined.find((x) => x.configuration === cfg && x.scope === scope && x.declaresLocally === declaresLocally)!.backgroundColor;
        const moves = at('global') !== at('local');
        expect.soft(staticLocality(cfg, declaresLocally), `${cfg} declaresLocally=${declaresLocally}`).toBe(!moves);
        if (!moves) local += 2; // the condition is stable in both scopes
      }
    }
    expect(local).toBe(6);

    // E3: framework-free control, no Tailwind and no build step.
    const control = await probe(page, 'index-plain.html');
    const [indirect, direct] = control.cells.map((c: { backgroundColor: string }) => c.backgroundColor);
    expect(indirect).toBe(NONE);
    expect(direct).toBe(RED);

    const twPkg = JSON.parse(readFileSync(join(tw, 'node_modules/tailwindcss/package.json'), 'utf8'));
    mkdirSync(OUT, { recursive: true });
    const matrix = {
      browser: `${page.context().browser()?.browserType().name()} ${page.context().browser()?.version()}`,
      tailwind: twPkg.version,
      measuredAt: new Date().toISOString(),
      cells: combined.map((c) => ({ ...c, colourName: NAMES[c.backgroundColor] ?? c.backgroundColor })),
      isolated,
      consistency: {
        identical: isolated.filter((c) =>
          combined.some((x) => x.configuration === c.configuration && x.scope === c.scope && x.declaresLocally === c.declaresLocally && x.backgroundColor === c.backgroundColor),
        ).length,
        total: isolated.length,
      },
      rlr: { local, total: 16 },
      control: { indirect: NAMES[indirect] ?? indirect, direct: NAMES[direct] ?? direct },
    };
    writeFileSync(join(OUT, 'matrix.json'), JSON.stringify(matrix, null, 2));
    await testInfo.attach('matrix.json', { path: join(OUT, 'matrix.json'), contentType: 'application/json' });
  });
});
