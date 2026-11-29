# gui.1 settings — live updates

plan id: gui.1 (plan-gui.1-settings.md)
changed: gui.js — every setting applies immediately. structural -> guiRegenerate() on input, speed -> gearApplySpeeds() (no regen), sim -> live; seed regenerates on change (was input + pending gate). removed guiMarkPending and gui.pending.
changed: gears.js — item stores speedFactor/speedSign; gearApplySpeeds recomputes drivers from avg/spread keeping geometry/angles; regenerate uses it; randomizeSpeeds sets factors; removed gearDriverSpeed.
changed: render.js — concentric axis overlay uses a fixed golden-angle radius (from prototype 24cfd95) instead of the child's spinning angle.
changed: tests/browser-smoke.js — assert immediate structural update + speed change without regen; style.css — dropped dead .pending rule.
validation: node --check on touched files; node --test tests/gears.test.js -> 9/9 pass. browser smoke not run (no chromium in sandbox).
decisions: apply split by mode (regen/speed/motion) so speed edits stay smooth and non-destructive while geometry still regenerates — matches "with or without regeneration if need"; golden-angle marker shows concentric alignment without spinning.
pitfalls: full regen still resets rotation angles (seed-based) — accepted for geometry; the speed path avoids it by not regenerating.
next: material plan 0.2; teeth.1 geometry.
