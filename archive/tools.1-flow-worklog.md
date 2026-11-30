# tools.1 flow worklog
plan id: tools.1 — Living flow and canvas deselection.
review: previous brush editor's animation clock uses a fixed-step remainder as the timeline clock; follow up separately.
changed: tools.js — lower initial flow and add per-source surface-speed scaling.
changed: gui.js + index.html + brush-editor.js — precise flow controls, auto-flow toggle and fractional slot labels.
changed: input.js — empty canvas clears source and gear selections while preserving pan.
changed: tests/tools.test.js + tests/input.test.js + tests/browser-smoke.js — scaling, selection, slot and UI regressions.
changed: plan-tools.1-brush.md — scaling semantics and manual checks.
validation: npm test 48/48 before touch regression; targeted input 5/5; browser smoke file desktop/mobile and touch pass; JS syntax and diff checks pass.
decisions: use actual target tangential speed divided by sampled diameter; auto mode preserves manual flow and stops at zero travel.
next: exercise auto flow on slow and fast gears, then repair the separate brush animation clock.
