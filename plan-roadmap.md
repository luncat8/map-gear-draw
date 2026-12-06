# roadmap

source: draft.txt. plan numbers identify subjects, not version or execution order.

## core decisions (apply everywhere)

- paint is gear-local: ink is stored in each gear's rotating local frame, strokes travel with the surface.
- material = per-pixel premultiplied float buffers per gear (hex.1 slots are a deferred alternative).
- render is additive ('lighter') with per-gear tone mapping on the CPU path; the gpu.1 WebGPU path accumulates
  light (ink, particles) and body coverage in an rgba16float target, tone-maps once into the display headroom
  and presents on an extended float canvas (true HDR pop above 1.0 on HDR displays, CPU look at 1×).
- redistribution: empty-gear rule default (latched full-side drain through the lens — additive display unchanged at the swap), continuous leveling as a setting. optional rim-contact trickle (`ink.rimTrickle = false`, off by default) lets connected rims exchange a subtle trickle across mesh clearance.
- contact profiles: flat / teeth / triangles / sine teeth. 4-button switcher applies profile, module and angle changes in place without rebuilding whenever mechanically compatible; explicit Regenerate handles conflicting closed cycles and fresh compositions.
- Move has two explicit tool buttons (`Move` drags one gear to attach/detach and match speed by ratio or axis; `Move group` drags a gear with all connected/concentric gears and Living brushes) plus three adjacent random icon buttons (Living positions, gear positions, rotation speeds). tool selection is independent of random actions.
- every random Living/Fill press targets ceil(gearCount * 0.5) distinct gears freshly sampled from all gears;
	old sources and unselected material survive. random Fill replaces ink on selected gears with palette colors; optional fill flash (`render.fillFlash = false`, off by default) decays on wall-clock time.
- shared URLs include Living sources with individual sizes/settings; material arrays stay excluded and
	restored sources resume painting. gear movement and live profile edits preserve ink and sources rather than regenerating.
- Living brushes are persistent placed sources, selectable/movable and editable independently of the plain brush.
- composition: seeded deterministic tree growth, grouping factor for main-group dominance, sparse satellite
	and partial-overlap layers; bounded retries, actual counts reported. Regenerate repeats, New seed varies.
- teeth size/angle: shared scene module and flank angle, radius quantization and compatible contact phase;
	applied live in place on compatible trees, never cosmetic per-gear teeth.
- rotation: mechanical groups — rim-touch flips sign and matches ratio, concentric shares omega; the user sets one driver or attaches a gear, the group re-propagates.

- particles use X/Y world motion (+Y down); stack order is Z, not gravity. Free particles may roll off
  every gear silhouette; gravity uses separate hollow-circle occupancy per layer, with empty-space
  transfer in true overlaps. Top-only and random-exchange are explicit free-mode policies.

- sound starts muted and is enabled only by its own toggle; links carry instrument/volume, never playback consent.
  One normalized voice per rim edge: Mechanical maps motion/size; Color drone maps active material
  and stays silent when empty. Pause and hidden tabs are silent in both instruments.

## subjects

- 0.1 — archive/plan-0.1-gears.md — gear model, seeded grouped generation, rotation groups, fit-to-view, glass render, connection rims/axes, notch — implemented
- paint.1 — archive/plan-paint.1-first-strokes.md — visible brush and fill on rotating local ink — implemented
- paint.2 — archive/plan-paint.2-living.md — persistent selectable Living brushes and random placement — implemented
- 0.2 — archive/plan-0.2-material.md — per-pixel ink, additive render + tone map, redistribution, fade, time scale — implemented (local buffers, additive display, latched overlap drain, fade, hue/reinhard/clamp tone maps)
- ui.1 — archive/plan-ui.1-interaction.md — hover/selection, draw gating, wheel and 2-finger freq, pan/zoom — implemented
- ui.2 — archive/plan-ui.2-attach-detach.md — two Move buttons (single gear vs. connected group + Living brushes), release-time attach/detach, ratio & axis speed matching, cursors, middle-drag pan — implemented
- tools.1 — archive/plan-tools.1-brush.md — Move, brush params + preview, persistent Living sources, fill, non-destructive random actions — implemented (with tools.4 universal brush slots and timelines)
- gui.1 — archive/plan-gui.1-settings.md — settings panel, tool row, adjacent random icon buttons, regenerate — implemented
- gui.2 — archive/plan-gui.2-feedback.md — 4 tooth-shape buttons, live in-place profile/module/angle apply without rebuild, panel usability & live/layout separation, regen debounce, optional fill flash (off by default), action/selection readouts — implemented
- share.1 — archive/plan-share.1-state-url.md — copy state without ink, paste as url — implemented
- teeth.1 — archive/plan-teeth.1-contact.md — flat / teeth / triangles / sine teeth, pitch/phase-correct contact — implemented
- teeth.2 — archive/plan-teeth.2-tooth-surface-ink.md — ink on the tooth silhouette, world-space reframing on live profile edits, optional rim-contact trickle (off by default) — implemented
- particles.1 — archive/plan-particles.1.md — particle material modes: free (top-stack or random overlap exchange, inertial roll-off) and gravity (Y-down hollow circles, occupancy-aware Z transfers) — implemented
- sound.1 — archive/plan-sound.1.md — gesture-gated rim-contact synth, size pitch, speed tremolo, volume-only links — implemented
- sound.2 — archive/plan-sound.1.md — optional color drone: active ink/particles, amount gain, color timbre, change-rate modulation — implemented
- color.1 — archive/plan-color.1-gear-color.md — fill-assigned gear colors on rims, random-texel/particle recolor (full or keep brightness), Swap pixels overlap transfer — implemented
- preset.1 — archive/plan-preset.1.md — built-in mode presets, JS file/clipboard save & load, partial Composition/Settings loading, readable diff URLs, deterministic brush slots, Random settings — implemented
- gui.3 — archive/plan-gui.3-animate-ink.md — Animate checkbox swaps envelope editor ↔ Ink color row, palette circles pick ink color for static brushes, global hidden-display rule — implemented
- save.1 — archive/plan-save.1.md — image export via vendored hdr-gainmap-plugin: Ultra HDR JPEG of the composed screen (gain map = pop above SDR white), transparent PNG, canvas right-click menu + drawer actions, gated on GPU HDR — implemented
- save.2 — archive/plan-save.2.md — saved-file HDR preview: open any Ultra HDR JPEG and decode it in-page (HDR/SDR base/gain map/SDR proof, headroom slider), on-demand plugin capture menu, MPF gain-entry format bits — implemented

## order

0.1 -> 0.2 -> ui.1 -> tools.1 -> gui.1 -> share.1 -> teeth.1 -> ui.2 -> teeth.2 -> gui.2 -> particles.1 -> sound.1 -> sound.2 -> color.1 -> preset.1 -> gui.3 -> save.1 -> save.2

- 0.2 needs 0.1. ui.1 needs 0.1 (selection) and 0.2 (gated painting). tools.1 needs 0.2.
- follow-up subjects ui.2, teeth.2 and gui.2 slot in after teeth.1 without reopening implemented plans:
	ui.2 lands single/group Move and live graph relinking, teeth.2 adds contour masks, ink reframing and
	optional rim trickle, and gui.2 wires live tooth-shape buttons, in-place profile apply, layout polish and
	optional fill flash before particles.1 and sound.1.

## deferred

- gpu.1 — plan-gpu.1.md — GPU engine with CPU fallback. Decision: WebGPU primary (compute shaders
  accelerate the particle sim and per-pixel ink ops; float HDR textures give true additive pop above
  1.0), CPU/Canvas2D as the always-present fallback; no WebGL middle tier. Phased: render first, then
  particle compute, then ink compute. Phases 1–2 (render, particle compute) implemented; phase 3
  increment implements deterministic level/fade, with other ink operations on CPU; conservation parity
  resolved via a sequential transfer pass that mirrors inkLevel (Node-validated; on-device checkInkParity
  rerun pending). The real-HDR-display manual pass remains open.
- hex.1 — hexagonal slot material storage as a setting-selectable alternative model (low priority).
- ring-only material area — ink restricted to a rim band, exposed as a setting (whole disc stays default).
- dust/relief speckle — local-frame texture variant of the rotation aid; the notch already covers it.

## remaining design choices

- additional brush shapes beyond circle need a supported set before exposure; world-fixed Living sources are the
	default, with explicit target gears for random placement so overlapping layers do not steal the selection.
