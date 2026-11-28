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

- ink.paint(gear, worldX, worldY, brush) — additive stamp into the selected gear's local buffer only:
	dst += kernel * brush.color * brush.flow, then cap channels at 1.
- kernel: preallocated Float32Array rebuilt per brush change (tools.1); cone falloff to 0 at the brush rim.
- no allocations in the stamp path.

## redistribution

- overlapped pairs recomputed only when the layout changes (kinds from 0.1).
- per pair per sim step (fixed 30 Hz, decoupled from render), work inside the overlap lens only
	(world-space lens rect -> local rects in both buffers):
	- empty-gear rule (default): transfers only while the receiver is empty. for each lens pixel present in both
		gears: move m = transferRate * dstA from A to B — premultiplied channels move as-is, so the additive sum
		in the lens is unchanged and the overlap keeps showing the same color while ink spreads.
		after the first successful transfer the receiver is non-empty -> the pair freezes.
	- leveling mode (setting): continuous exchange while overlapped, flux m = transferRate * (a - b) per pixel
		per step, both directions, conserved. colors slowly blend.
- rim-touch gears do not exchange ink (deferred, roadmap).

## fade

- one clock: sim.timeScale scales rotation, redistribution and fade together.
- fadeHalfLife setting (seconds, 0 = off): per step multiply every buffer by exp(-dt * ln2 / halfLife); one scalar computed once per step.

## render

- per gear per frame: buffer -> preallocated scratch canvas (ImageData) with tone map applied per pixel,
	then drawImage rotated by angle into the gear clip with globalCompositeOperation 'lighter'.
- tone map modes (gui.1): 'clamp' — c*255; 'reinhard' (default) — c*e/(1+c*e)*255, exposure e = 1.6.
	reinhard compresses before the 8-bit additive composite, so saturated overlaps keep hue instead of blowing to white.
- glass vs opaque base (0.1) unchanged: ink draws after the disc fill, before the rim.

## files

- ink.js — buffers, paint API, redistribution, fade, scratch canvases. edit for ink behavior.
- render.js — draws buffers; tone map lives here.
- ui.1 / tools.1 call ink.paint; gui.1 binds the settings below.

## settings keys

- ink.tex = 160
- ink.redistMode = 'empty' | 'level'
- ink.transferRate = 0.5
- ink.fadeHalfLife = 0 (seconds, off)
- render.toneMap = 'reinhard', render.exposure = 1.6
- sim.timeScale (0.1)

## validation

manual pass:
- stroke a spinning gear: stroke lands in arcs, travels with the surface, returns to the same map spot each revolution.
- paint one of an overlapped pair, other empty: the empty gear lights up in the lens within one sim step,
	overlap color stays constant, ink outside the lens stays on the painted gear.
- leveling: colors creep between both gears while overlapped, total glow conserved.
- fade slider: all ink decays together; timeScale 0 freezes rotation, redistribution and fade.
- reinhard vs clamp on a hot overlap: reinhard keeps hue longer, clamp goes white earlier.
