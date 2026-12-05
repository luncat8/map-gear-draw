# gpu.1 hdr pop follow-up worklog

plan id: gpu.1 (plan-gpu.1.md) follow-up — HDR pop preset with boot auto-select, paint energy above
SDR white, hue-preserving reinhard shoulder.
changed: presets.js — feature: 'HDR pop' builtin (settings-only: reinhard 2.5, brushCap off,
paintCeiling 4), base ink paintCeiling, settings apply and random-settings wiring.
changed: ink.js — feature: ink.paintCeiling (default 1). Uncapped add stores up to the ceiling so one
gear can hold energy above SDR white; pop follows the brush, not only the overlap lenses. A lowered
ceiling never darkens stored ink.
changed: gpu.js — feature: above headroom 1 reinhard compresses luminance with one scale factor
(WGSL select + gpuTone mirror), so hot mixed overlaps keep their hue; at 1 it stays per-channel and
byte-identical to render.renderTone.
changed: main.js — feature: on boot with an extended canvas and headroom > 1 (HDR display) the HDR
pop preset applies automatically unless a share link restored its own tone settings.
changed: gui.js — feature: paint ceiling slider, disabled for particle modes and cover mix; guiRefresh
sync. share.js — feature: ceiling param, snapshot field, validation (1-4, undefined tolerated for old
links).
changed: tests/gpu.test.js — feature: HDR shoulder keeps ratios and headroom bounds, SDR stays
per-channel. tests/ink.test.js — feature: ceiling accumulation and never-darkens. tests/presets.test.js
— feature: hdr-pop settings-only apply + share round-trip with ceiling. tests/browser-smoke.js —
feature: preset apply syncs slider/select without moving the preset bar.
validation: npm test 162/162; test:gpu glass mean=0.077 over=0.00008, opaque mean=0.034 over=0.00008,
particles+fallback pass (numbers match the phase-1 baseline; the reinhard parity scene ran at headroom
1); browser smoke, workspace, particles pass. Ad-hoc probe on SwiftShader WebGPU: preset applies
settings-only (scene kept), 25 dim stamps store 2.25× SDR white paint energy, share links with and
without tone settings restore correctly, GPU stays live after apply.
decisions: the intersection-only pop was structural, not a tone-curve issue — per-gear ink was clamped
at 1.0, so only overlap lenses could exceed SDR white; paint energy gets its own ceiling instead of an
exposure bump. The preset carries the device-independent scene settings; headroom stays the device
slider it already was.
decisions: the HDR reinhard shoulder uses the unweighted channel sum as luminance (the same measure as
the hue mode) with one scale factor; because the sum dominates every channel, output stays bounded by
the headroom and channel ratios are exact.
pitfalls: preset apply left the new slider stale — guiRefresh must sync every range it creates (now
includes paintCeiling). share diff URLs pick the shortest builtin reference per state, so tests must
assert round-trips, not the chosen reference (a flat scene can carry a stale activeAngle from an
earlier toothed preset inside the g= blob — pre-existing).
next: manual pass on a real HDR display (auto-select feel, paint pop against headroom 4-5), then
gpu.1 phase 2 (particle compute).
