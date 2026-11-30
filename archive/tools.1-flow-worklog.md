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

plan id: tools.1 global auto flow + 0.2 brush mix.
review: previous entry's per-source auto flow replaced by request; no compliance fixes needed.
changed: tools.js — feature: `tools.autoFlow` global, default on; sources no longer carry autoFlow.
changed: ink.js — feature: `brushMix` add/cover and `brushCap` (default on) via inkMix in the stamp loop.
changed: gui.js + index.html — ALL BRUSHES group (auto flow, brush mix, cap), flow slider max 0.2, cap disabled in cover.
changed: tests/tools.test.js, tests/ink.test.js, tests/browser-smoke.js — default/global switch, mix modes, UI.
changed: plan-tools.1-brush.md, plan-0.2-material.md, plan-gui.1-settings.md — semantics.
validation: npm test 51/51; test:browser file_desktop=pass file_mobile=pass.
decisions: auto flow stays Living-only (manual strokes are user-driven); cap is per channel max(dst, brush) so it
  never darkens existing ink; cover is a separate mode rather than a cap variant so brush mix stays apart from transfer.
next: consider a brush-mix preview in the brush editor dab and whether random Fill should honor the brush mix.

plan id: tools.1 fill mix and tools.4 rotating preview.
review: previous mix bypassed fill; the prior worklog already identified the broken timeline clock.
changed: ink.js — shared mix for fill and stamps, independent preview surfaces, tone cache invalidation.
changed: tools.js — separate fixed-step accumulator and millisecond timeline; random fill uses ordinary fill.
changed: brush-editor.js — real sampled stamps accumulate on a rotating, isolated preview disc.
changed: index.html, plan-tools.1-brush.md, plan-tools.4-brush-editor.md, plan-0.2-material.md — semantics and manual checks.
changed: tests/ink.test.js, tests/tools.test.js, tests/browser-smoke.js — mixing, clock and preview regressions.
validation: npm test 53/53; browser smoke file desktop/mobile/touch pass with bundled Chromium libraries.
decisions: both fills use weight 0.5 and the global add/cap or cover mix; preview shares the actual ink pipeline.
next: manually inspect rotating trails, pause, and mix changes with a variety of brush envelopes.
