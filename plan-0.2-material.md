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

- overlapped pairs recomputed only when the layout changes (kinds from 0.1: non-concentric intersecting discs).
- because TEX is fixed across radii, texel world area scales as (2r / TEX)^2; conservation across differing gear
	sizes means conserving area-weighted ink mass sum(c * texelArea) while preserving intensive color density c.
- per pair per sim step (fixed 30 Hz, decoupled from render), work inside the overlap lens only
	(world-space lens rect -> local rects in both buffers):
	- empty-gear rule (default): the side holding ink is the source, the empty side the receiver; both full or
		both empty -> nothing. each lens point moves in full, in one step: (a, 0) -> (0, a), with mask-normalized
		sampling (supersampled when the receiver has coarser texels). intensive color density moves as-is, so
		area-weighted mass is conserved and the displayed overlap color is unchanged under every tone map.
		the pair idles while both hold ink, and holds after a full swap that emptied the source until the new
		receiver empties or both hold ink again (avoiding 30 Hz back-and-forth resampling blur). source ink
		outside the lens joins in as rotation carries it into the lens.
	- leveling mode (setting): continuous exchange while overlapped on a fine world-space lens grid (step <= 0.5 *
		min texel size), area-weighted flux dM = rate * (a - b) * dS applied symmetrically to both buffers so
		area-weighted mass sum(c * texelArea) is conserved per sample without overshoot. colors slowly blend;
		the displayed split shifts as ink moves (non-linear tone map) — intended for this mode.
- rim-touch and concentric gears do not exchange ink (deferred, roadmap).

## fade

- one clock: sim.timeScale scales rotation, redistribution and fade together.
- fadeHalfLife setting (seconds, 0 = off): per step multiply every buffer by exp(-dt * ln2 / halfLife); one scalar computed once per step.

## render

- per gear per frame: buffer -> preallocated scratch canvas (ImageData) with tone map applied per pixel,
	then drawImage rotated by angle into the gear clip with globalCompositeOperation 'lighter'.
- ImageData stores straight RGBA over a transparent CSS-backed canvas, so scratch alpha uses max(R, G, B)
	and divides RGB by alpha; unpainted texels remain (0, 0, 0, 0) and never darken glass discs.
- tone map modes (gui.1), applied per gear buffer before the 8-bit additive composite:
	'hue' (default) — max-channel Reinhard: t = e / (1 + max(r, g, b) * e), out = c * t; channel ratios never
	change and pure blue never clips on a single gear, so hot overlaps grow brighter without drifting toward white.
	'reinhard' — per channel c*e/(1+c*e)*255, exposure e = 1.6; gentle saturation instead of clipping.
	'clamp' — c*255; exact linear add while sums stay <= 1, blows to white above it.
- pass order: all disc fills (glass or opaque) -> all non-empty ink buffers ('lighter') -> all rims, notches,
	connection overlays and interaction highlights, so upper disc fills never attenuate lower ink in overlaps.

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
