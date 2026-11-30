# teeth.2 tooth-surface ink

material covers the tooth silhouette with a soft border, and meshed rims pass a trickle of ink
through their contact clearance. amends the teeth.1 rule that reserved the inner disc for ink —
teeth stay mechanical geometry, they simply carry material now.
source: draft/prototype/deepseek41-b2b-geometry.html and draft/prototype/deepseek41-b3.html
(silhouette with a SIL_PAD soft border, pair transfer across the clearance).

## coverage

- every ink surface gains a mask: per-texel body coverage, 1 inside the contour, falling linearly to
	0 across SIL_PAD = 2.5 world px outside the outline. flat gears keep a disc mask at the pitch
	radius with the same soft border. mask values below a 0.02 floor never hold or move ink.
- masks derive once per geometry from the cached contour path (rasterize, soften the edge, clamp the
	interior to 1). geometry is static between regenerations, so masks rebuild only on Regenerate and
	profile apply; drags never invalidate them because gear-local geometry never changes.
- the ink grid maps [-1,1] to tip + SIL_PAD instead of rootR; texels grow accordingly — an accepted
	resolution tradeoff, uniform in world scale with the current 160² grid.
- painting, fill and overlap transfer multiply their weight by the mask value; brush falloff, flow
	and mix semantics unchanged.
- rendering scales the ink image to the mask extent; alpha already carries the outline, no clipping.

## exchange

- ink.pairs keep the overlapping-disc pairs (root discs intersect) and add every toothed connected
	edge (rim contact).
- rim pairs flow only through the interleave zone: a tip's soft border against a gap's soft border.
	lens bounds derive from the mask extents, texels gate on both masks, flux weights multiply
	min(maskA, maskB). deep-overlap pairs keep the current lens with mask gating instead of the disc
	test.
- conservation math unchanged: the empty-gear latch and leveling run on the same totals with the
	wider texel set; texel area ratios use the mask extent radii where they used root radii.
- displayed additive sums behave as before outside the contact zone.

## decisions

- no setting toggles the mask: teeth.1's inner-disc rule is replaced. flat scenes change only by a
	2.5 px soft rim where a partner overlaps.
- tone maps, fade, brush editor timelines and share payloads are unaffected; storage stays per-gear
	float buffers; no new settings or URL fields.

## files

- gears.js — cache a mask raster with the attached geometry (from item.path), rebuilt on geometry
	change only.
- ink.js — mask per surface, weighted paint/fill, pair building with rim edges, mask-gated lens,
	extents and area ratios.
- render.js — ink drawn at the mask extent.

## validation

- node: mask bounds — nonzero texels lie within tip + SIL_PAD, coverage is 1 under rootR; masks are
	identical across rebuilds for the same seed.
- node: fill a toothed gear and sample a tip texel — ink present; existing ink tests (conservation,
	latch, fade) keep passing through the mask-gated paths.
- node: a meshed painted pair exchanges ink only through the interleave zone while stepping; totals
	move by the trickle only.
- manual: paint over teeth — strokes ride the outline; a painted meshed train shows a faint smear at
	rim contacts that levels slowly; flat scenes look as before apart from the soft rim.
