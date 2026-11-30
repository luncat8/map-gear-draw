# tools.4 brush editor worklog

plan id: tools.4 — point-envelope brush editing in the main application, compact editor.
review: tools.3 built three study instruments in a prototype shell; the envelope study is the
recommended default, so main integrates that instrument alone rather than a study switcher.
changed: tools.js — feature: envelope timeline model, sim-clock sampling, timeline stamping
replacing the 4 s color drift, envelope ops (boundary/resize/point/split/remove), source timeline copies.
changed: brush-editor.js (new) — feature: compact editor owning rotating-circle preview, SVG envelope
plot, swatches, plot tools and readouts; calls tools ops only.
changed: index.html + style.css + gui.js + simulation.js + main.js — feature: editor markup and
wiring; Soft/Firm segmented replaces the falloff select; editor refreshes on brush selection.
changed: tests/tools.test.js + tests/browser-smoke.js — feature: sampling/ops/independence
regressions; editor checks (element count, swatch, point drag, loop toggle, undo) in the main smoke.
changed: plan-tools.4-brush-editor.md + AGENTS.md — docs: plan artifact and ownership map.
validation: npm test 44/44 (10 tools tests incl. 5 new). Browser smoke could not run in this sandbox
(no root, chromium missing libnspr4/libnss3); replaced with a jsdom boot+interaction pass: plot
renders 4 elements/5 handles, swatch/split/remove/undo/reset/animate/edge all verified, pointer drag
and END resize verified with stubbed DOMPoint/getScreenCTM, no page errors.
decisions: palette stays the existing two colors — segment colors reference palette indices, so the
editor stays compact and random-fill behavior is unchanged. The palette lives on `tools`, not on
brush objects; `tools.set` does not notify, so editor controls refresh explicitly. Animate repurposes
the existing checkbox to toggle the loop; off paints the constant base color.
next: run the playwright smoke in a browser-capable environment; then share.1 state url.
