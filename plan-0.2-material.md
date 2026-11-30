# 0.2 material

ink stored per gear as a per-pixel buffer; tools.1 builds the drawing tools on ink.js API;
render is additive; overlapped gears redistribute ink; global fade; time scale comes from 0.1.

## storage

- one Float32Array per gear: TEX*TEX*3, TEX = 160. premultiplied linear RGB, channels capped at 1.
- buffer maps the gear's local square [-r, +r]^2, circle mask. local frame rotates with the gear:
	world -> local: p' = rot(-angle) * (p - center); uv = (p'/r * 0.5 + 0.5) * TEX.
- paint therefore rotates with the surface — strokes smear into arcs on spinning gears.
- inkTotal per gear (sum over channels) cached on every write; empty = inkTotal < 1e-4. O(1) checks for redistribution.
- material area is the whole disc; a rim-band-only variant is deferred (roadmap).

## painting (ink.js API)

- ink.paint(gear, worldX, worldY, brush) — stamp into the selected gear's local buffer only; w = kernel * brush.flow.
- ink.fill(gear, brush) — apply a uniform whole-disc weight of 0.5 through the same mixing operation;
	random fill uses the replacement option to discard previous ink.
- brush mix (`ink.brushMix`, global for all paint and fill operations, independent of overlap transfer):
	- 'add' (default): dst += w * brush.color, capped at 1. with `ink.brushCap` (default on) the cap per channel is
		max(dst, brush.color): repeats stop at the brush color instead of washing toward white; brighter ink is kept.
	- 'cover': dst += w * (brush.color - dst) — blends toward the brush color, removing channels it lacks. cap n/a.
- manual pass: repeat a dim stroke and fill with cap on (holds the applied color), off (saturates), cover over another color.
- kernel: preallocated Float32Array rebuilt per brush change (tools.1); cone falloff to 0 at the brush rim.
- no allocations in the stamp path.

## redistribution

- overlapped pairs recomputed only when the layout changes (kinds from 0.1).
- per pair per sim step (fixed 30 Hz, decoupled from render), work inside the overlap lens only
	(world-space lens rect -> local rects in both buffers):
		- empty-gear rule (default): the side holding ink latches as the source and drains through the lens
			every step until empty — a one-shot swap would strand ink that only later rotates into the lens.
			the fed receiver also latches (both sides then hold ink: no echo refill) and releases the pair when
			fade or clearing empties it. premultiplied
		channels move as-is, so the buffer sum is conserved — and because the swap pushes the same value through
		the same tone map on both sides, the displayed overlap color is exactly unchanged under every tone map.
		the pair idles while the receiver holds ink (inkTotal test each step); fade or paint emptying a side
		re-arms it. source ink outside the lens joins in as rotation carries it into the lens.
	- leveling mode (setting): continuous exchange while overlapped, flux m = transferRate * (a - b) per pixel
		per step, both directions, buffer sum conserved per pixel. colors slowly blend; the displayed split
		shifts as ink moves (non-linear tone map) — intended for this mode.
- rim-touch gears do not exchange ink (deferred, roadmap).
- gears differ in radius, so texels differ in area: the lens is walked on the smaller gear's grid and ink is
	conserved area-weighted (value * r^2); equal radii reduce to the plain buffer sum. smaller -> larger moves
	bilinear-splat (no holes), larger -> smaller split each texel among the fine texels that sample it.
- ink.rebuild() refreshes the pair cache; ink.reset() marks it dirty. callers of gears.randomizePositions() call it.

## fade

- one clock: sim.timeScale scales rotation, redistribution and fade together.
- fadeHalfLife setting (seconds, 0 = off): per step multiply every buffer by exp(-dt * ln2 / halfLife); one scalar computed once per step. The brush preview follows the same fade clock. Ink fades to transparent, revealing the original gear.

## render

- per gear per frame: buffer -> preallocated scratch canvas (ImageData) with tone map applied per pixel,
	then drawImage rotated by angle into the gear clip with globalCompositeOperation 'lighter'.
- tone map modes (gui.1), applied per gear buffer before the 8-bit additive composite:
	'hue' (default) — luminance-preserving: t = reinhard(lum) / lum, out = c * t; channel ratios never
	change, so hot overlaps grow brighter without drifting toward white.
	'reinhard' — per channel c*e/(1+c*e)*255, exposure e = 1.6; gentle saturation instead of clipping.
	'clamp' — c*255; exact linear add while sums stay <= 1, blows to white above it.
- glass vs opaque base (0.1) unchanged: ink draws after the disc fill, before the rim.

## files

- ink.js — buffers, paint API, redistribution, fade, scratch canvases. edit for ink behavior.
- render.js — draws buffers; tone map lives here.
- ui.1 / tools.1 call ink.paint; gui.1 binds the settings below.

## settings keys

- ink.tex = 160
- ink.redistMode = 'empty' | 'level'
- ink.transferRate = 0.5 (leveling mode only — the empty rule transfers in full)
- ink.fadeHalfLife = 0 (seconds, off)
- render.toneMap = 'hue', render.exposure = 1.6
- sim.timeScale (0.1)

## validation

manual pass:
- stroke a spinning gear: stroke lands in arcs, travels with the surface, returns to the same map spot each revolution.
- paint one of an overlapped pair, other empty: the empty gear takes the ink within one sim step while the
	overlap shows no color change at the swap instant (any tone map); ink outside the lens stays on the painted gear.
- leveling: colors creep between both gears while overlapped, buffer sum conserved.
- fade slider: all ink decays together; timeScale 0 freezes rotation, redistribution and fade.
- hue vs reinhard vs clamp on a hot overlap: hue keeps channel ratios (brightness only), reinhard drifts
	toward white as channels saturate, clamp clips to white first.
