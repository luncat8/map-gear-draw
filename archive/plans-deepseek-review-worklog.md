# deepseek architecture comparison and plan review worklog

plan ids: ui.2, teeth.2, gui.2, roadmap
changed: archive/comparison-prototype-deepseek.md — architecture comparison (modules, hot path, graph, ink, GUI) and revised verdicts.
changed: plan-ui.2-attach-detach.md — two Move buttons (single gear vs. group + Living), attach/detach, ratio & axis speed match, share tree re-rooting.
changed: plan-teeth.2-tooth-surface-ink.md — strict inside-contour masks, world-space ink reframing, optional `ink.rimTrickle` (off by default).
changed: plan-gui.2-feedback.md — 4 tooth-shape buttons, live in-place `gears.applyProfile()`, live/layout panel split, debounce, optional `render.fillFlash` (off by default).
changed: plan-roadmap.md, AGENTS.md, findings-pitfalls-skills.md — execution order, status and share/mask/pause pitfalls.
validation: `git diff --check`, line-budget checks (`AGENTS.md` < 150, worklog <= 15) and cross-plan settings/share contract audit; no runtime files changed.
decisions: replace right-click detach with explicit `Move` + `Move group` for touch/mouse parity; keep ink strictly inside `outerR` so rim trickle toggles cleanly without halo bleed; decay `fillFlash` on wall-clock `dt` so paused fills still clear.
pitfalls: merging trees at non-root gears breaks `shareGearsValid` unless the incoming tree re-roots and `gearSnapshot` matches unordered parent edges.
next: implement `plan-ui.2-attach-detach.md`, then `plan-teeth.2-tooth-surface-ink.md`, then `plan-gui.2-feedback.md`.
