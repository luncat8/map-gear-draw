plan: preset.1 (archive/plan-preset.1.md)
changed: preset-io.js, presets.js (feature: 8 built-in presets, JS literal I/O, partial/full apply, randomSettings)
changed: share.js, camera.js, gears.js, tools.js (feature: readable diff URLs, fitBounds, deterministic slots, split restore)
changed: index.html, style.css, gui.js (feature: preset bar, aligned Composition/Settings load buttons, Random settings)
changed: ink.js (fix: color.1 equal-sum swap dirty flag and empty-texel recolor dirty skip)
changed: tests/presets.test.js, tests/ink.test.js, tests/tools.test.js, tests/*-browser.js, AGENTS.md, plan-roadmap.md
validation: node --check *.js tests/*.js; npm test (144/144 pass); 16-script VM GUI boot smoke (pass); 0 ID/global collisions
decisions: whole preset in .js/clipboard, readable #key=val diff against built-ins in URLs; no localStorage; initial state only (no ink/particles/elapsed); deterministic flat/meander/saw default slots so base diffs stay tiny
pitfalls: memoize built-in gear snapshots with ink.tex=1 probe (~30x faster share.url); apply tints via gears.setTint([0..1]); avoid URLSearchParams (+ corruption)
next: device listening/tuning on mobile + desktop for built-in presets and color-drone balance; keep gpu.1 deferred
