# particles.1 worklog

plan id: particles.1 — layered particle material and draft/roadmap alignment.
review: corrected stale roadmap statuses and the fill-flash checkbox's mismatch with its off default.
changed: plan-particles.1.md + plan-roadmap.md — design: explicit X/Y/Z, layer policies, inertia, occupancy and lifecycle.
changed: particles.js — feature: capped arrays, packed emission, finite-drag roll-off, spatial hash, layer-local contacts, gravity transfer, fade and dots.
changed: tools.js + simulation.js — feature: all brush/Living/fill actions dispatch material; mutually exclusive ink/particle stepping.
changed: render.js + input.js — feature: hollow gravity circles, matching picking, opaque-safe particle overlay.
changed: gui.js + index.html + share.js — feature: live controls, clear/reset, preserved ink/sources, settings-only links and validated restoration.
changed: tests/particles* + existing share fixtures + package.json — regressions: physics, desktop/mobile controls, routing, rendering, malformed/old/cold links.
changed: AGENTS.md + findings-pitfalls-skills.md — ownership, next subject and layered-occupancy pitfalls.
validation: node --check touched JS; npm test 102/102; npm run test:browser desktop/mobile/file/HTTP/workspace/particle links PASS; git diff --check PASS.
validation: gravity screenshot inspected (piles, hollow rims, no page overflow); benchmark seed 123, 33 gears: free 4,867 / 3.309 ms, gravity 4,607 / 12.155 ms per 1/60-s step.
decisions: preserve dormant ink on mode switch; Y determines deeper space, not Z index; reject crowded emissions instead of allowing quadratic clusters; two contact passes bound CPU cost.
next: sound.1 connected-gear synth; high-count/high-time-scale particle CPU optimization remains a separate performance follow-up.
