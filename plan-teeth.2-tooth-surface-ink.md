# teeth.2 tooth-surface ink and optional rim trickle

material covers each gear's full tooth silhouette instead of stopping at the root circle, and an
optional setting (off by default) lets meshed rims exchange a conservative trickle across their
contact clearance.

## silhouette coverage

- every gear caches a `Float32Array(tex * tex)` coverage `mask` mapped over `[-extent, +extent]`
	where `extent = item.outerR` (`item.r` for `flat`): `1` inside the contour, anti-aliased across
	~1 texel at the outline, and `0` outside `outerR` (values `< 0.02` clamp to `0`).
- masks rasterize once when geometry attaches or updates in place (`gearAttachGeometry`); moving or
	rotating gears never invalidates masks.
- because `mask` is strictly `0` outside the gear outline, `renderInk` draws `[-extent, +extent]`
	with `lighter` and needs no per-frame `ctx.clip()` and produces no outer halo past the glass rim.
- `ink.paint`, `ink.fill` and overlap transfers gate texels on `mask > 0` and weight stamps/fills by
	`mask`; area-conservation ratios use `k = (extent_fine / extent_coarse)^2`.
- when a live profile, angle or module change (`gui.2`) updates `extent` on an existing gear,
	`ink.reframe(item, oldExtent, newExtent)` resamples `surface.data` by `newExtent / oldExtent`
	through a single preallocated scratch `Float32Array(tex * tex * 3)` and multiplies by the new
	`mask`, keeping existing strokes at their world radii without clearing ink.

## optional rim-contact trickle

- `ink.rimTrickle = false` (boolean, **disabled by default**): exposed as a `Rim-contact trickle`
	checkbox in the `Ink` panel, applied live via `ink.rebuild()` without regenerating the scene.
- when `ink.rimTrickle` is `false` (default):
	- `ink.pairs` includes only overlapping-surface pairs (`distance < extent_a + extent_b` and not a
		connected `'connected'` edge, whose contours stay separated by mesh clearance).
	- meshed trains carry ink on their teeth right through the mesh zone with zero cross-gear bleed.
- when `ink.rimTrickle` is `true`:
	- every `'connected'` edge in `gears.edges` joins `ink.pairs` with `kind: 'rim'`.
	- rim pairs build a narrow contact map near the pitch point: boundary body texels (`mask > 0`) on
		the finer gear find opposing body texels (`mask > 0`) on the coarser gear across `<= 2.5` world
		px of tooth/rim clearance.
	- transfer stays strictly inside `mask > 0` body texels (no ink stored in empty air outside a
		gear) and conserves area-weighted totals (`sum(data) * extent^2`):
		- `level` mode runs bidirectional flux at `0.15 * ink.transferRate * min(maskA, maskB)`.
		- `empty` mode drains the latched full side into the empty partner through the contact map at a
			capped trickle fraction (`0.15` per step) so ink seeps gradually across spinning teeth rather
			than vanishing in a single tick.

## share and integration

- `share.js` serializes `settings.ink.rimTrickle` (boolean) and accepts `undefined` as `false` so
	existing `v: 1` links remain valid and load with rim trickle disabled.
- `ui.2` release relinking and `gui.2` live profile switches call `ink.rebuild()` so rim pairs track
	active `'connected'` edges immediately.

## files

- `gears.js` — contour coverage raster helper attached with gear geometry.
- `ink.js` — `ink.rimTrickle = false`, `mask`-weighted paint/fill/overlap, `ink.reframe`, rim-contact
	pair map and conservative trickle step.
- `render.js` — draw ink at `item.outerR ?? item.r`; `Fill` preview ring matches `outerR`.
- `gui.js`, `index.html` — `Rim-contact trickle` checkbox under `Ink` (unchecked by default).
- `share.js` — round-trip and validate `settings.ink.rimTrickle`.

## validation

- node: mask is `1` inside `rootR`, nonzero on tooth crests, and `0` beyond `outerR`; deterministic
	for a fixed profile/module/angle.
- node: with `ink.rimTrickle === false` (default), a painted meshed pair transfers `0` ink across a
	full revolution while deep-overlap conservation and empty-latch tests still pass.
- node: with `ink.rimTrickle === true`, a painted meshed pair exchanges ink only through the contact
	zone while area-weighted total ink across both gears stays conserved within `1e-5`; toggling
	`rimTrickle` off mid-run stops transfer immediately without altering existing buffers.
- node: `ink.reframe` preserves world-radius ring positions across `flat` -> `teeth` -> `sine`.
- manual: paint and fill cover teeth cleanly to the glass rim with no halo outside; enabling
	`Rim-contact trickle` produces a subtle bleed across meshing teeth, off by default on boot.
