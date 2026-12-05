# gui.2 usability, live teeth controls and feedback

promote tooth-shape selection to live buttons, apply geometry edits without rebuilding whenever
mechanically possible, separate live controls from layout regeneration, debounce heavy sliders, and
add optional fill-flash and action feedback.

## teeth shape buttons and live in-place apply

- replace the `<select>` profile control inside `Composition` with a 4-button segmented group
	(`#profile-flat`, `#profile-teeth`, `#profile-triangles`, `#profile-sine` — `Flat`, `Teeth`,
	`Triangles`, `Sine` with inline SVG icons/glyphs, `aria-pressed` and tooltips) in a top-level
	`Teeth` (`LIVE`) section alongside `Tooth module` and `Tooth angle` (disabled when `flat` is
	active while preserving their values).
- `gears.configure(key, value)` remains a pure state setter (used by `share.js` and staging tests);
	interactive GUI controls call `gears.applyProfile()`, which updates the live scene without
	clearing ink or Living sources whenever compatible:
	- **exact pitch path (zero movement)**: when all gears already satisfy `r = toothModule * teeth / 2`
		with `teeth >= minTeeth(toothAngle)` and every group admits valid ratios and phases
		(`gearPropagatePhases`), update `activeProfile`/`activeModule`/`activeAngle`, rebuild contours
		and masks in place, align phases if entering a toothed mode from `flat`, and call `ink.reframe`
		+ `ink.rebuild()`. Covers all switches among `teeth`, `triangles`, `sine`, `toothed -> flat`,
		quantized `flat -> toothed`, and `toothAngle` edits within `minTeeth`.
	- **in-place tree quantization path**: when switching an unquantized `flat` scene to toothed,
		changing `toothModule`, or lowering `toothAngle` past a small gear's tooth count, if every
		group re-embeds without cycle contradiction: quantize `teeth = max(minTeeth, round(2 * r / toothModule))`
		and `r = toothModule * teeth / 2` (keeping concentric ratios `<= 0.65`), re-seat connected
		children along their existing axis angles from each group's stationary driver, shift Living
		brushes on moved gears by each gear's `(dx, dy)`, nudge any unlinked interleave-band pair clear,
		re-propagate speeds (`gearSetSpeed`) and phases (`gearPropagatePhases`), and reframe existing
		ink buffers in world coordinates.
	- **pending fallback**: if a closed mechanical cycle rejects the new tooth counts or phases, keep
		the active geometry running untouched and display `Cycle conflict — Regenerate to apply` in
		`#pending-status`.

## panel usability and honest live vs. layout grouping

- `.tool-row` includes both `Move` (single gear) and `Move group` (connected gears + Living brushes)
	from `ui.2` with distinct labels/icons and contextual `#tool-hint` copy.
- move `Average speed` (`speedAvg`) and `Speed variation` (`speedSpread`) out of the destructive
	`Composition` form into `Simulation` (`LIVE`) beside `Time scale` and `Pause motion`, so
	`Composition` (`LAYOUT`) contains only controls that genuinely regenerate the layout (`Seed`,
	`New seed`, `Grouping`, `Connected`/`Concentric`/`Overlapped` counts, `Average radius`,
	`Size variation`, `Regenerate`).
- wrap the tall envelope editor (`#brush-preview`, `#brush-plot`, `.plot-tools`, `#brush-swatches`,
	readouts) in a collapsible `<details open class="timeline-panel">` and tighten masthead/panel
	vertical spacing so `Tools`, `Teeth`, `Brush slots`, `Ink`, `Simulation` and `Composition` are
	reachable without scrolling past the entire SVG editor.

## slider debounce

- generative `Composition` sliders (`mode = 'regen'`) debounce at `220 ms` with a trailing edge so
	continuous drags do not regenerate on every pointer tick; form submit, `New seed` and `share.load`
	stay immediate.
- live `toothModule` and `toothAngle` sliders update their `<output>` readout immediately and
	debounce `gears.applyProfile()` contour/mask rasterization at `120 ms` with a trailing edge.

## optional fill flash

- `render.fillFlash = false` (boolean, **disabled by default**): exposed as a `Fill flash` checkbox
	in `Appearance` settings and serialized in `share.js` (`settings.render.fillFlash`, defaulting to
	`false` when absent in older `v: 1` links).
- when enabled, tool Fill and random palette Fill trigger an expanding ring (`~0.3 s` duration) per
	filled gear. Flash timers live in `render.js` using preallocated numeric slots (zero per-frame
	object or string allocations) and decay by unscaled wall-clock `dt` in `simulation.js` so flashes
	animate and clear cleanly even when `sim.timeScale === 0` (paused).

## action and selection feedback

- random actions return counts and `gui.js` renders concise feedback in existing status elements:
	random Fill `"Painted N of M gears"`, add-random-Living `"Added N sources (T total)"`, random
	Living positions `"Moved N sources"`, random gear positions `"Moved N groups"`, random speeds
	`"Respun N drivers"`.
- stage status updates on selection/speed/profile change (never per-frame `innerHTML`) to show the
	selected or hovered gear (`#id`, `r` or `teeth`, signed `ω`).

## files

- `gears.js` — `applyProfile()` (exact pitch path + tree quantization path + cycle fallback) and
	action return counts.
- `gui.js`, `index.html`, `style.css` — 4 tooth-shape buttons, live `Teeth` section, speed controls
	moved to `Simulation`, collapsible timeline panel, slider debounce, `Fill flash` checkbox, status
	readouts.
- `render.js`, `simulation.js`, `tools.js` — optional `render.fillFlash` trigger and wall-clock
	decay; random-action return counts.
- `share.js` — round-trip and validate `settings.render.fillFlash`.

## validation

- node: `gears.applyProfile()` switches `flat` -> `teeth` -> `triangles` -> `sine` -> `flat` and
	sweeps `toothAngle` / `toothModule` on painted trees while preserving gear IDs, speed ratios,
	`phaseError < 1e-4`, painted ink totals and Living source positions; conflicting odd/phase cycles
	leave active geometry intact and report pending state.
- node: random actions return exact affected counts; `render.fillFlash` defaults to `false`, triggers
	only when enabled, and decays to `0` under wall-clock `dt` even when `sim.timeScale === 0`.
- browser: clicking the 4 tooth-shape buttons updates rendered contours live without clearing ink or
	sources; dragging a `Composition` slider regenerates at most once per `220 ms`; `share.url()`
	preserves both active and pending profile settings plus `fillFlash`.
