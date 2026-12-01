## comparison task

read

draft/prototype/deepseek41-b2b-geometry.html

draft/prototype/deepseek41-b3.html

compare with current implementation. make plan to get good ideas.

#### rim-contact trickle
rims exchange a trickle through the tooth gaps
- mark this as optional, disable by default in settings

#### fill flash
- mark this as optional, disable by default in settings

#### Add to plan:

Move drags one gear
Another move button to  drag a gear with all connected gears and living brushes
GUI improvements, i like buttons for switch teeth shape and better usability. And in cases when possible - apply change without rebuild
attach/unattach gears, match speed to gear according ratio, and to axis

---

## Overall architecture comparison (`deepseek41-b2b` / `deepseek41-b3` vs. current repo)

| Layer | Prototypes (`b2b` / `b3`) | Current implementation | Architectural verdict |
|---|---|---|---|
| **Code & state ownership** | Single-file IIFE (~1,660 / ~2,260 lines); script-wide mutable globals (`gears`, `pairs`, `comps`, `livingBrushes`, `cfg`, pointer state); inline CSS and DOM handlers; untestable in Node. | Zero-build classic `<script>` modules ordered in `index.html` (`gears`, `camera`, `ink`, `tools`, `brush-editor`, `input`, `render`, `simulation`, `gui`, `share`, pure composer `main.js`) with guarded `module.exports` and 60+ Node unit tests. | **Keep current modular ownership.** All adopted prototype features must route through owner APIs and hooks (`gears.onGroupMoved`, `tools.onChange`), never cross-file state pokes. |
| **Hot-path performance** | Allocates every frame (`gears.slice().sort(...)`, `createRadialGradient` per living brush, `rgba(...)`/`hsla(...)` strings, `pathGear` + `ctx.clip()` per painted gear, 120 ms `innerHTML` HUD). | Preallocated typed arrays/scratch buffers (`ink.mapFine`, `ink.sharers`, `render.toneOut`, `toolsStampBrush`), cached `Path2D` contours, dirty-gated offscreen `ImageData`, unclipped contour alpha, event-driven DOM updates. | **Keep current zero-allocation loop.** Precompute static contour masks once on geometry change; animate optional `fillFlash` with preallocated floats on wall-clock `dt`. |
| **Topology & meshing graph** | **Implicit position-derived graph:** `buildLinks()` recomputes a greedy Kruskal forest from distances (`MESH_TOL = 9`, coaxial `< 2.5`) on every release/load, then `settleGears()` iteratively embeds subtrees and pushes bystander gears apart, and `alignPhases()` snaps angles. Rejects all closed loops (even valid even-gear cycles) and mutates saved layouts on share load. | **Explicit persistent graph:** `gears.edges`, `item.neighbors`, `gears.groups` (`driver`, rooted `parent` tree, `depth`), conjugate/clearance-adjusted involute/triangle/sine contours, and cycle-aware `gearConnect()` validation. **Gap:** graph topology is frozen after `regenerate()` (`gearConnect` is never called at runtime). | **Hybridize:** keep the explicit validated graph and lossless share trees, but make topology live-editable on Move release (`detach` + magnetic snap + `gearConnect` with spanning-tree re-rooting + local interleave-band nudge on moved items only). |
| **Tooth geometry & live switching** | Shared `MODULE` across every gear even in `flat` mode (`r = teeth * m / 2`), and identical tooth crest/valley phase across `sine`, `tri`, `sq`, `flat` — so clicking shape radio buttons (`∿ △ □ ○`) switches live with zero rebuild. | `teeth`, `triangles`, and `sine` already share `r = module * teeth / 2`, `minTeeth(angle)`, and tooth-0-at-angle-0 phase, yet GUI treats profile, `toothModule`, and `toothAngle` as pending-only destructive `Regenerate` inputs. | **Adopt live shape buttons + non-destructive `gears.applyProfile()`.** Exact pitch matches (`teeth` ↔ `triangles` ↔ `sine` ↔ `flat` and `toothAngle` within `minTeeth`) update contours in place; unquantized `flat` → toothed or `toothModule` edits re-quantize trees in place; only conflicting closed loops defer to `Regenerate`. |
| **Material grid & rim trickle** | Variable-size world-texel RGBA (`TS = 2`), analytical `silhouette(g, lx, ly)` (`atan2`/`cos`/`hypot`) inside per-frame `transfer()`, `SIL_PAD = 2.5` outer bleed hidden by `ctx.clip()`, non-conservative alpha mixes (`average`/`hue-keep`/`dominant`). | Fixed `160×160` normalized premultiplied linear RGB per gear, area-weighted `(r_f / r_c)^2` conservative empty-drain & leveling, HDR-like tone maps (`hue`/`reinhard`/`clamp`). Ink is currently restricted to `rootR`, leaving teeth bare. | **Extend ink to cached contour masks (`outerR`) with zero outer bleed** (no `ctx.clip()`), resample buffers in world space on live profile edits, and add **optional** conservative `ink.rimTrickle` (**off by default**) across connected pitch clearances. |
| **Interaction, tools & GUI** | `Move` drags one gear (natural attach/detach); compact top bar with `∿ △ □ ○` shape buttons, middle-drag pan, dynamic `grab`/`grabbing`/`crosshair` cursors, `Delete`/`Escape` on Living brushes, 220 ms regen debounce, fill-flash ring. Downsides: hidden 550 ms long-presses, no group-move tool, `window.prompt` share paste. | Explicit adjacent random action buttons (keyboard/touch safe), 6 universal brush slots + SVG envelope editor, inline validated share panel. Downsides: `Move` only drags rigid groups, no single-gear move button, `<select>` profile buried in destructive `Composition`, live speed sliders mixed into `Composition`, static `crosshair` cursor, tall uncollapsible SVG plot. | **Add two explicit Move buttons** (`Move` one gear + `Move group` connected gears & Living brushes), promote 4 tooth-shape buttons + live tooth/speed controls out of destructive `Composition`, add dynamic cursors, shortcuts, debounce, and **optional** `render.fillFlash` (**off by default**). |

---

## Feature & plan mapping

- **`plan-ui.2-attach-detach.md`** — Two explicit Move tools (`Move` drags one gear; `Move group` drags a gear with all connected/concentric gears and Living brushes), release-time unattach and magnetic attach to rim or axis, speed matching by gear ratio (`-ω · N_a / N_b` or `-ω · r_a / r_b`) and to concentric axis (`ω_b = ω_a`), spanning-tree re-rooting so `share.js` stays valid, concentric z-ordering, interleave-band clearance nudge, middle-drag pan, dynamic canvas cursors, and `Delete`/`Escape` Living shortcuts.
- **`plan-teeth.2-tooth-surface-ink.md`** — Per-gear contour coverage masks up to `outerR` (strictly inside the outline so unclipped additive rendering never halos outside rims), world-space buffer reframing on live geometry edits, and **optional** rim-contact trickle (`ink.rimTrickle = false`, disabled by default in settings and saved in share links).
- **`plan-gui.2-feedback.md`** — 4-button tooth-shape switcher (`Flat`, `Teeth`, `Triangles`, `Sine`) + live in-place `gears.applyProfile()` without rebuild whenever compatible (exact pitch path + tree re-quantization path), panel usability pass (honest live vs. layout-rebuild separation, collapsible timeline plot, compact vertical rhythm), 220 ms regen debounce, **optional** fill flash (`render.fillFlash = false`, disabled by default in settings, decayed on wall-clock `dt` in `render.js` so it works while paused), and action/selection status readouts.

Suggested implementation order: **`ui.2` → `teeth.2` → `gui.2`** (`ui.2` lands the two Move tools, tree re-rooting, and live relinking; `teeth.2` adds contour masks, world-space ink reframing, and optional rim trickle; `gui.2` wires the 4 tooth-shape buttons, live in-place profile/module/angle application, panel layout improvements, debounce, and optional fill flash).
