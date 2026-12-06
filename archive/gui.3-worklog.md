# gui.3 animate/ink worklog

- Plan: `plan-gui.3-animate-ink.md` — Animate checkbox swaps envelope editor ↔ Ink color row; palette circles set ink color for static brushes.
- `index.html`: `#envelope-panel` id on the timeline details, `#brush-color-row` id on the ink row, `#brush-swatches` moved out of the details so both modes reach the circles.
- `gui.js`: `guiAnimateStatus()` (checkbox reflect + panel/row visibility); the animate change handler and `guiToolStatus` share it.
- `brush-editor.js`: static-mode circle click sets ink color (`brushSwatchPick`); refresh relabels circles (Paint element ↔ Set ink color) and hides the Off circle statically; tick skips hidden-panel preview; preview snaps forward after a >1 s tick gap.
- `tools.js`: the brush cursor circle rides the live sampled element color (`toolsStampFor`); off zones and fills fall back to the slot's static color.
- `style.css`: one global `[hidden] { display: none !important; }` replaces the per-selector patches (`.preset-load-row`, `.panel section`) that author display rules kept outranking.
- Tests: browser-smoke — undo moved before uncheck, static-mode visibility + circle→ink assertions, share-load label now `Set ink color` (restored slot is static).
- Validation: `node --check` touched files; `npm test` 162/162; browser-smoke, workspace, particles desktop+mobile PASS; sound-browser and gpu-browser fail in this sandbox identically on pristine a854bbd (no audio device / no WebGPU adapter) — pre-existing, not blocking. Cursor color change: `npm test` + browser-smoke rerun PASS.
- Decisions: circles stay in one row for both modes (one muscle memory, no duplicate controls); fill keeps the brush's static color in animate mode (slot chip shows it); a global hidden rule beats future display-rule collisions.
- Pitfall: author `display:` rules outrank the UA `[hidden]` sheet — the global `!important` rule in style.css is the fix, don't reintroduce per-selector patches.
- Next: gpu.1 phase 3 (ink compute) or the manual HDR pass on a real HDR display.
