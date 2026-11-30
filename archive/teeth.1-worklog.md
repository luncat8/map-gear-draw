# teeth.1 contact profiles worklog

plan id: teeth.1 — conjugate/clearance-adjusted contact profiles and phase-locked meshing.
changed: gears.js — feature: flat/teeth/triangles/sine contours, pitch/root/outer bounds, phase lock and cycle checks.
changed: render.js + camera.js + input.js — feature: cached Path2D/contour rendering, outer-bound fit and contour hit-testing.
changed: ink.js + tools.js — feature: root-disc material masks/lenses so meshing teeth never transfer ink.
changed: gui.js + index.html + share.js + main.js — feature: pending profile/module/angle controls and active/pending scene links.
changed: tests/gears.test.js + tests/ink.test.js + tests/input.test.js + tests/browser-smoke.js — feature: profile/cycle/share checks.
changed: plan-teeth.1-contact.md + plan-roadmap.md + AGENTS.md + findings-pitfalls-skills.md — docs: ownership and status.
review: synced restored swatch labels, single restore notification, address-bar hash updates and cold-boot share tests.
validation: npm test 62/62; browser smoke file desktop/mobile and HTTP pass; visual close-up pass on all 4 profiles.
decisions: keep straight-triangle and harmonic-sine flanks inside the conjugate envelope so uniform pitch rotation never collides.
pitfalls: preallocated Float32Array contours spike to (0,0) on count mismatch; test cold-boot hash links in a fresh page.
next: particles.1 particle material modes (free top-down and side-view gravity with flat-rim override).
