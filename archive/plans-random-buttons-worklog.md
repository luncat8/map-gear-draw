# random buttons worklog

plan ids: roadmap, 0.1, ui.1, tools.1, gui.1, share.1
changed: plan-tools.1-brush.md, plan-gui.1-settings.md, plan-ui.1-interaction.md — replace hold gestures with five adjacent random buttons, palette fill, per-press 50% selection.
changed: plan-0.1-gears.md — separate non-destructive position/speed actions, mechanical-group invariants.
changed: plan-share.1-state-url.md, plan-roadmap.md — include Living source collection, individual sizes/settings and resume semantics.
validation: documentation whitespace, local plan links and stale-contract checks; no runtime files changed.
decisions: ceil(N/2) targets per press; additive random Fill preserves old channels; rigid group translation preserves contacts.
pitfalls: fixed literal escaped newline in prior GUI validation text; removed the obsolete hold recognizer design.
next: implement flat-circle 0.1, then interaction/tools and the adjacent-button GUI.
