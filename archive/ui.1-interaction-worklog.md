# ui.1 interaction worklog

plan id: ui.1 (plan-ui.1-interaction.md) + gui.1/ink review fixes (transfer default, fade range, panel side).
changed: input.js — feature: new owner for pointer/touch/wheel dispatch, topmost hover/selection, 180 ms draw gate, wheel/pinch speed, pan dispatch.
changed: camera.js — feature: fitScale plus pan/zoomAt clamped to fit*0.5..12. tools.js — refactor: listeners and pointer state removed; stroke/strokeEnd/hitSource/selectSource/placeSource/fillGear API; hold-stamp gated by input.drawOpen.
changed: render.js, simulation.js, main.js, index.html, gui.js — feature: hover/select highlights, per-frame input.step, input boot + script order, regenerate resets input; ink.js/style.css/plan-gui.1 — fix: default Level both ways, fade max 4 s, panel moved left.
changed: tests/ — input.test.js (gate, wheel clamps, pan, touch hold) plus tools/browser-smoke reworked around the gate (move + 200 ms + click).
validation: node --check all; npm test 29/29; browser smoke file desktop+mobile pass (sparticuz chromium, recipe in findings); probe: panel left, ink defaults, hover rim alpha, wheel speed/zoom, pan, gate drop/dwell.
decisions: gate is wall-clock so a hold acts while paused — one-shots run from input.step, the running brush hold stays in tools.step at 30 Hz (plan-tools.1); mouse selection follows hover in every tool, touch selection persists after release.
decisions: the tools+main+index+tests swap is one commit — the cross-file API change cannot be split without a red intermediate.
pitfalls: gate tests must drive input.now, never sleep on assertions; browser clicks need move + 200 ms or the first press intentionally paints nothing.
next: share.1 copy/paste state url; tools.1 brush-preview ring and gui.1 palette row stay open in their subjects.
