# gui.1 settings — live updates

plan id: gui.1 (plan-gui.1-settings.md)
changed: gui.js — feature: immediate structural regen, live speed updates without regen, live sim updates.
changed: gears.js — feature: per-item speedFactor/speedSign and gearApplySpeeds for non-regenerating speed edits.
changed: render.js — fix: concentric axis overlay uses a fixed golden-angle radius instead of spinning with the child.
changed: tests/browser-smoke.js — validation: assert immediate structural update and speed update without regen.
changed: style.css — fix: drop dead .pending rule.
validation: node --check on touched files; node --test tests/gears.test.js -> 9/9 pass; browser smoke skipped (no chromium).
decisions: split slider modes into regen/speed/motion so speed edits preserve pose and ink while layout edits regenerate immediately; golden-angle marker keeps concentric link readable.
pitfalls: full regen resets seed-based angles; non-root drivers need speedSign synced on setSpeed (findings).
next: material plan 0.2; teeth.1 geometry.
