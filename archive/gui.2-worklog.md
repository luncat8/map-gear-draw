# gui.2 feedback worklog

- Plan: `plan-gui.2-feedback.md` — live tooth-shape feedback, debounces, action counts, gear readout, fill flash.
- `gears.js`: `gearApplyProfile()` (exact-pitch in-place switch, tree quantization with concentric ≤0.65, band nudge by rigid group, pending fallback `applyPending`), `onProfileShift` hook, randomize counts, band scan fp slack.
- `render.js`: `fillFlash` flag, preallocated 64 ring slots (`flash`/`flashStep`/`flashCount`), ring draw after highlights.
- `simulation.js`: `render.flashStep(dt)` on wall-clock dt so rings decay while paused.
- `tools.js`: random actions return counts; `fillGear`/`randomFill` trigger `render.flash` (gated inside flash).
- `share.js`: `fillFlash` serialize/validate (boolean-or-absent)/load coercion — legacy links stay valid.
- `index.html`: top-level Teeth (LIVE) section with 4 SVG profile buttons + `#profile-controls`; speeds moved to Simulation; fill-flash checkbox in Appearance; `#gear-status` in stage-footer; envelope wrapped in `.timeline-panel`.
- `style.css`: profile-button grid/pressed states, tightened masthead (74px) + panel rhythm.
- `gui.js`: profile buttons apply immediately; `regen` 220 ms / `profile` 120 ms trailing debounces; count feedback into `#tool-hint`; `guiGearStatus` (id · teeth/r · signed ω); pending line distinguishes `Cycle conflict — Regenerate to apply`.
- `main.js`: `input.onSelect = guiGearStatus`.
- Tests: `apply-profile` (exact chain + angle sweep, module quantize + shift hook, odd-loop fallback, counts), `fill-flash` (gating, paused decay), tools counts, share round-trip incl. legacy/invalid flag → L2 **85/85**.
- Evidence: `node --check` all files; `npm test` 85/85; `experiments/gui.2-browser-check.js` PASS (buttons, debounces, counts, status, flash); ui.2 probe still PASS.
- Note: dense default scenes may pending-fallback (tiny gears under minTeeth at module 6) — lower the module or Regenerate; documented by probe using an exact-pitch scene.
