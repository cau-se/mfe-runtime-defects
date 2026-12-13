# Measured results — Tailwind v4 token configurations

Tables come from `npm run verify` (= `npm run build && npm run probes`).
Re-run it and commit the new numbers; the interpretation sections are
hand-written.

```
browser:  Google Chrome 154.0.8037.93
tailwind: 4.2.2 (@tailwindcss/cli)
node:     24.0.0
date:     2026-10-02T10:07:01Z
```

## Reading the colours

Each possible outcome is a different colour on purpose, so a rendered value
names the scope that decided it. No cell is ambiguous.

| computed colour | source of the value |
|---|---|
| `rgb(226, 83, 63)` red | the consuming element's own declaration |
| `rgb(106, 76, 147)` purple | the design system's build-time constant: the fallback in B, the concrete value in C |
| `rgb(10, 125, 63)` green | another unit writing the shared name at the document root |
| `rgba(0, 0, 0, 0)` transparent | the declaration was discarded as invalid at computed-value time, with no build warning and no console message |

## The headline: `@theme` vs `@theme inline`

Same element, same local declaration `--app-color-primary: #e2533f`, nothing at
`:root`. The two token declarations differ by one keyword.

```css
@theme         { --color-indirect: var(--app-color-primary); }
@theme inline  { --color-inline:   var(--app-color-primary); }
```

Tailwind emits:

```css
.bg-indirect { background-color: var(--color-indirect);     /* chain resolved at :root   */ }
.bg-inline   { background-color: var(--app-color-primary);  /* chain resolved on element */ }
```

Measured on `src/index.html`:

| utility | computed background colour | decided by |
|---|---|---|
| `.bg-indirect` (`@theme`) | `rgba(0, 0, 0, 0)` | nothing — declaration discarded |
| `.bg-inline` (`@theme inline`) | `rgb(226, 83, 63)` | the element's own declaration |

`inline` is not a cosmetic modifier. It moves where the `var()` chain is
evaluated, and that decides whether the component renders at all.

## Full matrix

`inner var = global` means `--app-color-primary` is defined at `:root`.
`inner var = local` means it exists only on the consuming element.
`element declares = True` marks the box that declares
`--app-color-primary: #e2533f` inline.

| inner var | config | element declares | computed background colour | decided by |
|-----------|--------|------------------|-----------------------------|------------|
| global | A indirect | True | `rgb(10, 125, 63)` green | another unit at `:root` |
| global | A indirect | False | `rgb(10, 125, 63)` green | another unit at `:root` |
| global | B indirect + fallback | True | `rgb(10, 125, 63)` green | another unit at `:root` |
| global | B indirect + fallback | False | `rgb(10, 125, 63)` green | another unit at `:root` |
| global | C direct | True | `rgb(106, 76, 147)` purple | the design system's constant |
| global | C direct | False | `rgb(106, 76, 147)` purple | the design system's constant |
| global | D `@theme inline` | True | `rgb(226, 83, 63)` red | the element's own declaration |
| global | D `@theme inline` | False | `rgb(10, 125, 63)` green | another unit at `:root` |
| **local** | **A indirect** | **True** | `rgba(0, 0, 0, 0)` | **nothing — discarded** |
| local | A indirect | False | `rgba(0, 0, 0, 0)` | nothing — discarded |
| local | B indirect + fallback | True | `rgb(106, 76, 147)` purple | the fallback, not the element |
| local | B indirect + fallback | False | `rgb(106, 76, 147)` purple | the fallback |
| local | C direct | True | `rgb(106, 76, 147)` purple | the design system's constant |
| local | C direct | False | `rgb(106, 76, 147)` purple | the design system's constant |
| local | D `@theme inline` | True | `rgb(226, 83, 63)` red | the element's own declaration |
| **local** | **D `@theme inline`** | **False** | `rgba(0, 0, 0, 0)` | **nothing — discarded** |

Framework-free control (`src/index-plain.html`, local scope, no Tailwind, no
build step): the indirect rule computed to `rgba(0, 0, 0, 0)`, the direct rule
to `rgb(226, 83, 63)`.

Consistency check performed by the script on every run:

```
combined vs one-config-at-a-time: 16/16 identical -> combined view is faithful
```

Each configuration is measured twice, once inside the combined comparison
document and once with only its own stylesheet loaded. All sixteen cells match.
This check has already earned its keep once: after a change to one configuration
that was not mirrored in the combined stylesheet, it reported 12/16 and pointed
straight at the stale file.

## The counterfactual test

Comparing each configuration and element type across the two scopes shows
whether writing the shared name at the document root changes the outcome:

| config | element declares | local scope | global scope | changes? |
|---|---|---|---|---|
| A | True | transparent | green | yes |
| A | False | transparent | green | yes |
| B | True | purple | green | yes |
| B | False | purple | green | yes |
| C | True | purple | purple | **no** |
| C | False | purple | purple | **no** |
| D | True | red | red | **no** |
| D | False | transparent | green | yes |

Ten of the sixteen cells move when another unit writes the shared name at
`:root`. Six do not, and they are exactly the cells where the consuming element's
own declaration or a build-time constant decides the value. That split is the
validity evidence for the resolution locality indicator in the paper: the
indicator identifies the movable cells without exception, and it is computed
from the generated stylesheet before any browser is involved.

## What the numbers say

1. **`inline` decides the outcome.** With the concrete value declared only on
   the element, `@theme` renders transparent and `@theme inline` renders the
   intended colour. One keyword.
2. **Indirection without a fallback fails silently** (A/local). The failing box
   declares the value itself and still renders transparent, because `var()` is
   substituted where the custom property is *declared*, not where it is *used*.
3. **The same failure occurs with no framework at all** (control, identical
   computed value). It is CSS, not Tailwind.
4. **Under global scope the indirection inverts ownership** (A/global): a
   component that declares its own value renders another unit's green instead of
   the red it asked for. Whoever writes the shared name at `:root` decides the
   look of every consumer. A wrong value is harder to notice than a missing one.
5. **A fallback hides the failure and keeps the dependency** (B/local): the box
   renders purple, the design system's fallback, not the red the element
   declared. Nothing is missing, nothing is correct, and nothing is reported.
6. **Direct declaration is decided at build time and nowhere else** (C): purple
   in all four cells, unmoved by the element and unmoved by another unit's
   `:root` write. Stable, and unthemeable.
7. **`@theme inline` moves the failure rather than removing it** (D): it fixes
   A/local, but any element without a local declaration now fails (D/local), and
   every utility on the page references the shared name directly, which widens
   the surface for finding 4.

## Mapping to the paper

These rows replace the current Table III (`tab:token-configs`), which lists
three configurations and reports no per-stage numbers. Suggested changes:

- four configurations, not three — `@theme inline` is missing from the text
- report computed colours instead of the words *resolved* / *invalid*, with the
  colour-to-scope legend, so each cell names the scope that decided it
- add the framework-free control row as the baseline
- add the counterfactual table: it is the validity evidence for the resolution
  locality indicator
- add findings 4 and 7, neither of which is in the current draft
- state the cost of configuration C: it is stable precisely because it cannot be
  re-themed from outside

## Caveats

- One browser, one version (Chrome 154). The paper's environment table says
  Chromium 136; record the version actually used.
- One tooling version, 4.2.2. The generated stylesheet, not the source,
  determines the outcome, so a different version could inline differently.
- The probe measures `background-color` on a plain element. Shadow DOM
  behaviour is covered by `02-lit-web-components`, not here.
- The three colours are chosen to be mutually distinct so that every outcome
  identifies its cause. Earlier runs used the same value for the element, the
  fallback, and the concrete token, which made some outcomes coincide by
  construction; that confound is gone, and the counterfactual table above is
  what replaced the weaker claim it supported.
- `postcss.config.js` uses `export default` while `package.json` declares
  `"type": "commonjs"`. The Tailwind CLI ignores that file, so the build works,
  but a PostCSS pipeline would fail to load it. Rename to
  `postcss.config.mjs` if you wire Tailwind through PostCSS.
