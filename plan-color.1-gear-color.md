# color.1 — gear color and swap transfer

Gears can own a color. A gear with its own color shows it on its rim and, over time, recolors the material it
carries — random ink texels or particles — to that color. A new overlap transfer, Swap pixels, trades whole
texels between overlapping gears, so foreign colors ride around on a gear until its recolor wins them back.
Together they make a living flux: crisp speckle that keeps moving and resettling instead of blurring to one blend.

## model

- `item.tint`: Float32Array rgb (0..1) or null; `item.tintStyle`: cached css string for the rim stroke.
- gears start without a color. With Gear color on, every fill (Fill tool and random fill) assigns the fill color.
	Clear gear colors resets all to null. Regenerate creates fresh uncolored gears.
- tints ride share links as `[r, g, b]` ints 0..255 per gear (`null` = none); links without the field stay valid.

## recolor

- settings (owned by ink.js, read by particles.js): `gearColor` (default off), `recolorRate` 0.01–2 /s (default
	0.25), `recolorKeep` (default off).
- ink: each 1/30 s tick samples `rate * tex² / 30` uniform texels per tinted gear, so each painted texel converts
	with probability `rate` per second whatever the coverage. Texels with channel sum below 0.03 are empty and
	never change — recolor reshapes existing ink, it is not a source.
	- full (default): texel = tint × mask coverage. Faint ink becomes full gear color.
	- keep brightness: texel = tint × (sum / tint sum). Hue only; total material conserved.
- particles: per step, chance `1 − e^(−rate·dt)` per particle on a tinted carrier gear. Full sets the tint; keep
	scales it to the particle's channel sum, clamped per channel to 1 because dot colors quantize within 0..1.
	Particle transfer between gears is unchanged.
- rim: with Gear color on, a tinted gear strokes its trace in its color at 2.5 px; untinted gears keep the
	white rim. Connection overlays still draw on top when enabled.

## swap transfer

- `redistMode: 'swap'`, labelled Swap pixels, beside Fill empty gear and Level both ways.
- per tick, every lens texel pair (from the shared lens map) swaps all three channels with probability
	Transfer rate. A swap is a permutation, so no value is blended or created and each surface's cached total
	moves by exactly the swapped difference.
- rim trickle in swap mode swaps across the rim contact map at `inkRimRate × rate`.
- Transfer rate applies to level and swap.

## why separate toggle

Gear color is orthogonal to the overlap transfer: it works with ink and particles and with any of the three
transfers. Swap is the natural partner (conservative, crisp), level spreads faint halos that full recolor
ignores below the floor, fill empty hands whole stamps to uncolored neighbors.

## manual pass list

- Settings → Gear color on, Overlap transfer = Swap pixels; random fill: half the gears get colored rims.
- paint white across overlaps: painted texels turn each gear's color within a few seconds at rate 0.25–0.6;
	speckle of a neighbor's color keeps appearing in overlap lenses and fades back as the gear turns.
- Keep brightness: soft brush edges stay soft while the hue changes.
- uncolored gears never change color by themselves.
- Free particles + Random exchange: particles take the color of the gear carrying them; white ones on
	uncolored gears stay white.
- copy and load a link: rim colors and gear-color settings come back.
