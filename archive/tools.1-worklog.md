# tools.1 + gui.1 tool controls worklog

## changed
- tools.js — new: tool state, Living sources, stamps, fill, random actions, edit-target routing
- input.js — feature: route down/move/stamp/step by tools.active (move/brush/living/fill), source drag
- simulation.js — feature: tools.step() in the 30 Hz fixed-step loop
- ink.js — feature: inkEnsureKernel + inkEffectiveColor; paint rebuilds kernel and computes color at stamp time
- render.js — feature: brush/fill/living cursor preview ring + living source markers
- gui.js — feature: guiSelect/guiCheck/guiColor binding helpers, tool row, brush controls, palette, guiSyncTools
- index.html — feature: tools.js script, tool-row/brush containers; migrated hardcoded selects to setting-${key}
- style.css — feature: tool-btn/tool-icon/active/edit-target/palette styles (min-height 28px)
- tests/ — feature: tools.test.js (13 cases); updated selectors to setting-*; VM mock gains style + createRadialGradient
- AGENTS.md, plan-roadmap.md — docs: tools.js ownership, tools.1/gui.1 marked implemented

## validation
- L0 node --check on all touched sources — pass
- L1 npm test — 33/33 pass (gears 10, ink 10, tools 13)
- L2 browser-smoke — unrunnable (chromium binary unavailable); selectors updated for next run

## decisions
- ordinary brush stays ink.brush; Living defaults and selected sources are separate objects so editing one never overwrites another
- animate computes color at paint time from phase (no base-color mutation) so the color picker shows the user's base color
- randomizeLivingPositions re-evaluates explicit targets (plan); brush settings preserved
- fill is single-shot per gated press; living placement stamps once immediately then each sim step while running
- ported old-branch guiSelect/guiCheck as the binding-table foundation for all select/check controls

## pitfalls
- inkMask makes texture corner texels zero — sample center texel in fill tests, not data[0]

## next
- share.1 (URL state without ink) or continue gui.1 polish (palette editor affordance remains open)
