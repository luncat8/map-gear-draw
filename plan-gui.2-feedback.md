# gui.2 scene feedback

make one-shot actions legible and regeneration cheap during slider drags.
source: draft/prototype/deepseek41-b2b-geometry.html and draft/prototype/deepseek41-b3.html
(regen debounce, fill flash ring, action feedback text).

## regeneration debounce

- sliders bound with mode 'regen' regenerate at most once per 220 ms while a drag continues, with a
	trailing edge so the final value always regenerates. form submit, New seed and share load stay
	immediate. regeneration semantics unchanged — it still clears ink and sources.

## fill flash

- every fill path (tool fill, random palette fill) flashes each filled gear: an expanding ring,
	~0.3 s decay, group-hue tinted. flash state lives on the ink surface and decays in ink.step;
	render reads it. no per-frame allocation.

## action feedback

- random actions return counts and gui renders them in the existing status elements: random fill
	"painted N of M gears", add-random-living "added N (total T)", random gear positions "moved N
	groups", random speeds "respun N drivers". no new overlays or toasts.

## deferred

- selected-gear readout (id, ω, fill %) waits for a selection-change hook between input and gui.
- living-source halo pulse and a draw-gate progress arc bundle with a future appearance pass.

## files

- gui.js — debounce wiring, status rendering.
- tools.js, gears.js — random actions return counts.
- ink.js — fill flash state; render.js — flash ring.

## validation

- node: random actions return expected counts on fixed-seed scenes; the flash decays to 0 within the
	window under ink.step ticks.
- browser: dragging a relation slider regenerates at most once per 220 ms; flash and feedback text
	appear for each action; a share round-trip is unaffected.
