# preset.2 — preset descriptions, live hint and layer presets

Extends the preset.1 catalog: every preset carries a one-line `description`,
shown live under the preset select, and four built-ins recreate the
a1-ergo-1.0 noise layers (Undertow, Veil, Bloom, Dust) as scenes.

## Description field

- Top-level `description: string` on preset objects, next to `name`.
- `presetMergeDefaults` passes it through; absent → `''`.
- JS export emits it after `name` when non-empty; the eval-free parser already
  accepts arbitrary safe keys, so files round-trip it unchanged.
- Catalog metadata only: never part of scenes, snapshots, diff URLs or
  `shareValid`. `capture()` leaves it empty.

## Live hint

- `<p id="preset-hint" class="preset-hint" role="status" aria-live="polite">`
  sits in `.preset-bar` between the preset select row and the share panel;
  the select references it with `aria-describedby="preset-hint"`.
- `guiPresetSync` sets its text from the selected preset's description
  (fallback `Saved scene preset.` for captures/imports without one) and only
  writes when the text changed, so routine settings refreshes do not re-announce
  through the live region.
- Hint height is absorbed by the preset-bar grid; the Composition/Settings load
  row and the panel tabs below shift together, preserving their alignment.

## Layer presets

Four entries in `presetBuiltins`, each with its own six-color palette (four
layer colors + ink + background mid-tone), gear profile and speeds matched to
the layer's motion, ink transfer/fade matched to its opacity, and three Living
brushes whose ring colors are baked to the palette slot they paint — the full
apply path keeps stored ring colors rather than re-deriving them.

| id | profile | speeds | ink (transfer / fade / mix) | render |
|---|---|---|---|---|
| undertow | flat | 0.40 ±30% | level · 0.4 · 3s · add/cap | reinhard 1.5, rims |
| veil | sine 6/20 | 0.10 ±40% | level · 0.3 · 2.5s · add/cap | hue 1.45, rims |
| bloom | teeth 6/20 | 0.60 ±15% | level · 0.24 · 1.5s · add/no-cap, rim trickle | hue 1.75, fill flash, rims |
| dust | triangles 6/20 | 0.30 ±30% | level · 0.15 · 2s · add/cap | clamp 1.35, links off |

- Palettes: undertow `#79d0bd #477f8c #d5b58a #947fb5 #d2fff3 #0b2529`,
  veil `#e2a273 #a46358 #e2c892 #668d91 #ffe6c7 #2b1716`,
  bloom `#aa9bec #6862a5 #80c7cf #d29ac2 #e5ddff #19152e`,
  dust `#a8ba7b #628668 #d0b97c #809e99 #eff5cf #182419`.
- Layouts are pinned by seed + placement + grouping + counts + radii + profile
  (speeds do not affect placement; toothed radii quantize to module·teeth/2,
  minimum r 54 at angle 20°).
- Out of scope: HOLE_PRESETS, the ui/ widget kit, scene-v2.

## Validation

- L0 `node --check` on presets.js, preset-io.js, gui.js, tests/presets.test.js.
- L1 `npm test`: every preset passes shareValid, full apply, toothed phase
  alignment (≤1e-4), Living-target containment, plus description assertions
  and a 12-entry catalog count.
- L2 (index.html touched): full suite, real-browser workspace alignment
  desktop + mobile, particles browser pass, and the pass list below.

### Manual pass list

- Boot: hint shows the base description; select lists twelve entries.
- Cycle every preset: hint matches it; preset bar does not jump; load buttons
  stay above the panel tabs (desktop and mobile width).
- With Load all unchecked, the hint still follows the select.
- Copy JS of a builtin → file contains `description:`; paste back → hint returns.
- Layer looks: undertow reads as slow teal drift, veil as warm settling haze,
  bloom as fast violet flash, dust as fine moss grain with drifting motes.
- No live-region chatter when dragging ordinary settings sliders.
