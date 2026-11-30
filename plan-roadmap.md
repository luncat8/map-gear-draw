# roadmap

source: draft.txt. plan numbers identify subjects, not version or execution order.

## core decisions (apply everywhere)

- paint is gear-local: ink is stored in each gear's rotating local frame, strokes travel with the surface.
- material = per-pixel premultiplied float buffers per gear (hex.1 slots are a deferred alternative).
- render is additive ('lighter') with per-gear tone mapping until gpu.1 brings true HDR.
- redistribution: empty-gear rule default (latched full-side drain through the lens — additive display unchanged at the swap), continuous leveling as a setting.
- contact profiles: flat / teeth / triangles / sine teeth. flat first; teeth.1 adds actual pitch/phase-correct meshing.
- random actions use small adjacent icon buttons, not long presses. Move has three separate actions:
	Living positions, gear positions, rotation speeds. tool selection is independent of random actions.
- every random Living/Fill press targets ceil(gearCount * 0.5) distinct gears freshly sampled from all gears;
	old sources and unselected material survive. random Fill replaces ink on selected gears with palette colors.
- shared URLs include Living sources with individual sizes/settings; material arrays stay excluded and
	restored sources resume painting. gear movement preserves mechanical groups rather than regenerating.
- Living brushes are persistent placed sources, selectable/movable and editable independently of the plain brush.
- composition: seeded deterministic tree growth, grouping factor for main-group dominance, sparse satellite
	and partial-overlap layers; bounded retries, actual counts reported. Regenerate repeats, New seed varies.
- teeth size/angle: shared scene module and flank angle, radius quantization and compatible contact phase;
	structural regeneration settings, deferred with teeth.1 rather than cosmetic per-gear teeth.
- rotation: mechanical groups — rim-touch flips sign and matches ratio, concentric shares omega; the user sets one driver, the group re-propagates.

## subjects

- 0.1 — plan-0.1-gears.md — gear model, seeded grouped generation, rotation groups, fit-to-view, glass render, connection rims/axes, notch — implemented
- paint.1 — plan-paint.1-first-strokes.md — visible brush and fill on rotating local ink — implemented
- paint.2 — plan-paint.2-living.md — persistent selectable Living brushes and random placement — implemented
- 0.2 — plan-0.2-material.md — per-pixel ink, additive render + tone map, redistribution, fade, time scale — implemented (local buffers, additive display, latched overlap drain, fade, hue/reinhard/clamp tone maps)
- ui.1 — plan-ui.1-interaction.md — hover/selection, draw gating, wheel and 2-finger freq, pan/zoom — implemented
- ui.2 — plan-ui.2-attach-detach.md — drop-to-mesh and pull-off detach on Move, release-time relinking, middle-drag pan — planned
- tools.1 — plan-tools.1-brush.md — Move, brush params + preview, persistent Living sources, fill, non-destructive random actions — partially implemented (brush with animated drift, fill, movable Living sources, full random-action ico row with palette fill; brush preview ring and palette editing pending)
- gui.1 — plan-gui.1-settings.md — settings panel, four-tool row, adjacent random icon buttons + palette, regenerate — partially implemented (tool row with random icons, ink/appearance/tone/simulation groups; palette row and the gui.1 layout pass pending)
- gui.2 — plan-gui.2-feedback.md — regen debounce, fill flash, random-action feedback counts — planned
- share.1 — plan-share.1-state-url.md — copy state without ink, paste as url — implemented
- teeth.1 — plan-teeth.1-contact.md — flat / teeth / triangles / sine teeth, pitch/phase-correct contact — implemented
- teeth.2 — plan-teeth.2-tooth-surface-ink.md — ink on the tooth silhouette with a soft border, rim-contact trickle — planned (revises the teeth.1 inner-disc rule)
- particles.1 — plan-particles.1.md — particle material modes: free (top-down) and gravity (side view) — planned
- sound.1 — plan-sound.1.md — simple synth for connected gears — planned
- sound.2 — plan-sound.1.md — color-driven synth, same file, later subject — planned

## order

0.1 -> 0.2 -> ui.1 -> tools.1 -> gui.1 -> share.1 -> teeth.1 -> particles.1 -> sound.1 -> sound.2

- 0.2 needs 0.1. ui.1 needs 0.1 (selection) and 0.2 (gated painting). tools.1 needs 0.2.
- follow-up subjects ui.2, teeth.2 and gui.2 slot in after their predecessors; they do not reopen
	implemented plans.
- gui.1 lands mid-stack and binds what exists then; later subjects append groups/header controls through the
	same binding table (profile selector, particles group, sound mute). share.1 after settings settle. teeth.1
	stays after the flat-circle core, as the draft requires; particles and sound follow.

## deferred

- teeth.1 — detailed in plan-teeth.1-contact.md; deferred from early development, not omitted. optional tooth-tick accents.
- gpu.1 — WebGPU renderer: float16 HDR additive, tone map at present, color pops above 1.0.
- hex.1 — hexagonal slot material storage as a setting-selectable alternative model (low priority).
- ring-only material area — ink restricted to a rim band, exposed as a setting (whole disc stays default).
- dust/relief speckle — local-frame texture variant of the rotation aid; the notch already covers it.
- rim-contact ink transfer — rim-touching gears smearing ink at the touch point; revisit only after redistribution settles.

## remaining design choices

- palette appearance/editing affordance; initial green/blue swatches are defined in tools.1.
- brush shapes beyond circle need a supported set before exposure; world-fixed Living sources are the
	default, with explicit target gears for random placement so overlapping layers do not steal the selection.
