# roadmap

source: draft.txt. plan numbers identify subjects, not version or execution order.

## core decisions (apply everywhere)

- paint is gear-local: ink is stored in each gear's rotating local frame, strokes travel with the surface.
- material = per-pixel premultiplied float buffers per gear (hex.1 slots are a deferred alternative).
- render is additive ('lighter') with per-gear tone mapping until gpu.1 brings true HDR.
- redistribution: empty-gear rule default (full per-lens-pixel swap — additive display unchanged), continuous leveling as a setting.
- rotation: mechanical groups — rim-touch flips sign and matches ratio, concentric shares omega; the user sets one driver, the group re-propagates.

## subjects

- 0.1 — plan-0.1-gears.md — gear model, generation, rotation groups, fit-to-view, glass render, connection rims/axes, notch — planned
- 0.2 — plan-0.2-material.md — per-pixel ink, additive render + tone map, redistribution, fade, time scale — planned
- ui.1 — plan-ui.1-interaction.md — hover/selection, draw gating, wheel and 2-finger freq, pan/zoom — planned
- tools.1 — plan-tools.1-brush.md — brush params + preview, living brush, fill — planned
- gui.1 — plan-gui.1-settings.md — settings panel, regenerate — planned
- share.1 — plan-share.1-state-url.md — copy state without ink, paste as url — planned
- particles.1 — plan-particles.1.md — particle material modes: free (top-down) and gravity (side view) — planned
- sound.1 — plan-sound.1.md — simple synth for connected gears — planned
- sound.2 — plan-sound.1.md — color-driven synth, same file, later subject — planned

## order

0.1 -> 0.2 -> ui.1 -> tools.1 -> gui.1 -> share.1 -> particles.1 -> sound.1 -> sound.2

- 0.2 needs 0.1. ui.1 needs 0.1 (selection) and 0.2 (gated painting). tools.1 needs 0.2.
- gui.1 lands mid-stack and binds what exists then; later subjects append groups/header controls through the
	same binding table (particles group, sound mute). share.1 after settings settle. particles and sound last.

## deferred

- teeth.1 — gear teeth, meshing visuals, teeth-tick sound accents. after the core loop is fun.
- gpu.1 — WebGPU renderer: float16 HDR additive, tone map at present, color pops above 1.0.
- hex.1 — hexagonal slot material storage as a setting-selectable alternative model (low priority).
- ring-only material area — ink restricted to a rim band, exposed as a setting (whole disc stays default).
- dust/relief speckle — local-frame texture variant of the rotation aid; the notch already covers it.
- rim-contact ink transfer — rim-touching gears smearing ink at the touch point; revisit only after redistribution settles.
