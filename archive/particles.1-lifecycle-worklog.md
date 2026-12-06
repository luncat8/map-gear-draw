# particles.1 lifecycle worklog

plan id: particles.1 — population budget, reusable slots, lifetime and optional pair consolidation.
review: dense swap-removal already reused buffers but could not identify oldest; Fade half-life was not a lifetime.
changed: particles.js — feature: FIFO-linked dense pool, oldest eviction, live limit, simulation age, pair averaging and startup sizing.
changed: gui.js + index.html — feature: limit/lifetime sliders, Combine 2 → 1 check, suggested budget and ink-only Fade.
changed: main.js — wiring: calibrate fresh scenes before animation; restored explicit settings stay authoritative.
changed: share.js — feature: validated lifecycle settings and defaults for earlier particle links.
changed: tests/particles* — regressions: oldest order after swaps, pool reuse, lifetime/pause, same-layer averaging, calibration, live controls and links.
changed: plan-particles.1.md + findings-pitfalls-skills.md — design and FIFO/hash invariants; benchmark keeps the uncapped comparison fixture.
validation: node --check touched JS; npm test 108/108; test:browser desktop/mobile/file/workspace/particle links PASS; HTTP boot and screenshot/no-overflow PASS.
validation: browser calibration 512 samples, 1.533 ms/step → suggested 500; full-count comparison free 4,867 / 3.191 ms, gravity 4,607 / 11.025 ms per step.
decisions: lifetime 20 s (0 unlimited), limit 100–20,000; startup defaults 500–4,000 with conservative 3 ms estimate; same-layer oldest-pair consolidation renews survivor without moving it.
pitfalls: maintain hash membership incrementally during compacting retirement; clear all calibration particles before the first visible frame.
next: sound.1; optionally tune the startup sizing heuristic against a broader set of devices and dense piles.

particles.1 — limit spawn option
changed: particles.js feature (particles.recycle; spawn refuses at limit when off, emit loop exits early)
changed: index.html/gui.js feature (Recycle oldest at limit checkbox, budget hint follows mode), share.js feature (optional recycle)
changed: tests particles.test.js + particles-browser.js cases
validation: npm test 137/137; particles-browser and browser-smoke pass
decisions: default recycle on keeps prior behavior; lowering the limit still trims in both modes because the limit is a hard cap
next: none required; a "full" indicator on the stage when spawning is blocked could help users notice the cap

particles.1 — full marker on canvas
changed: particles.js feature (particlesFull predicate: limit-spawn mode at the cap)
changed: render.js feature (screen-space FULL badge, count cached per draw, gentle pulse), wired in renderDraw after world drawing
changed: tests particles.test.js regression (particlesFull states)
validation: node --check touched JS; node --test tests/particles.test.js 25/25; marker draw path exercised against a stubbed ctx (draws when full, returns early otherwise)
decisions: marker is screen-space (reset transform to pixelRatio) so it stays pinned to the canvas corner regardless of camera; only shown in limit-spawn mode at the cap, not when recyclining or in ink mode
pitfalls: label/width depend only on count, so cache them and rebuild only on count change to stay allocation-free in the frame loop
next: none; GPU acceleration (gpu.1) is the next deferred subject

particles.1 — contact stability in overcrowded lakes
changed: particles.js fix — contact projection absorbed into velocity (particleInvH, v += correction/h) before the e=0.08 impulse; settled piles no longer boil and full-diameter overlaps are gone
changed: experiments/ — settle/dt-sweep stability script + machine log; pruned the one-off solver-variant probes
validation: node --check; node --test tests/particles.test.js 25/25; particles-browser desktop/mobile/links pass; benchmark free 3.83 ms / gravity 14.54 ms per frame (before 3.95 / 14.44)
validation: stability (1500 in r127, omega 0, dt 1/60): disp/frame mean 1.61→0.078 px, max 22.9→1.26, pen mean 1.17→0.069, pen max 3.99→0.54; omega 2 pen mean 0.87→0.080; disp now scales linearly with dt at 144 Hz–20 fps
decisions: velocity absorbs the position projection before the impulse — impulse-first double-counts (effective e≈1, lakes stay warm at 6 px/s); the impulse stays as the fast-approach limiter and no-ops on consistent velocities
pitfalls: position-only projection looks converged (borders hold) yet the phantom approach speed re-penetrates every substep; the frame-rate dependence showed as correction jumps growing with substeps-per-frame, not as velocity divergence
next: gpu.1 compute port carries the same per-pair math (invH as a uniform); sweep pen_max in overcrowding if contact iterations are ever retuned

particles.1 — combine consolidates into nearby particles
changed: particles.js feature (partner scan over the spatial-hash ring, own cell first, first hit wins; Random exchange in free mode accepts any nearby carrier; FIFO same-layer walk stays as fallback; retire refreshes a stale hash once per batch)
changed: index.html/gui.js docs (combine tooltip + budget hint wording only)
changed: tests particles.test.js nearby-preference and cross-Z gating cases
validation: node --check touched files; npm test 164/164; particles-browser desktop/mobile/links pass; browser-smoke + workspace-browser pass; sound-browser times out on pristine tree too (headless audio context never reaches running — environmental)
decisions: near partner keeps merged color local instead of jumping to the oldest anywhere, and is faster than the old FIFO walk on big queues; cross-Z stays forbidden except free+Random where carriers exchange anyway; fallback preserves never-discard consolidation when no cell holds a partner
next: none; if double-average darkening in one cell ever bothers, add a per-batch renewed stamp
