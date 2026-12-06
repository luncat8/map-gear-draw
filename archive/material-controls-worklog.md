# material controls worklog

plan id: user request — investigate particle transfer dropdown/sliders inactive after inner-gear fix (no plan file; roadmap untouched).

changed: style.css — fix: disabled styling for range/select/checkbox/color inputs and their rows (previously only buttons dimmed, so inactive sliders/dropdowns looked active).
changed: gui.js/index.html — fix: explicit inactive hints (particle-hint, new ink-hint, brush-mix-hint) naming the Material switch that re-enables each group; no disabled-logic change.
changed: tests/particles-browser.js — test: inactive-hint text in both modes; nested inner-gear placement leaves particle controls enabled and sliders/dropdown working.

validation: node --check touched; npm test 171/171; particles-browser pass (desktop+mobile); workspace-browser pass; browser-smoke fails at checkLiving:404 on clean tree too — pre-existing, unrelated.

decisions: disabled behavior is proper, not a regression — ink.step runs only when Material is Ink and particles.step only otherwise (simulation.js), so each material's controls are meaningless in the other mode; inner-gear fix touched only point queries (hit/carrier/gravity/ink pairs), never guiSyncLive. Fix is clarity (visual + text), not enabling dead controls.

pitfalls: disabled form controls do not fire hover, so title tooltips cannot explain them; row-level :has dimming + hint text carries the explanation instead.

next: gpu.1 phase 3 (ink compute) per plan-gpu.1.md, after HDR manual pass; or hex.1 if GPU work is deferred.
