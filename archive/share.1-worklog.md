# share.1 state url worklog

plan id: share.1 — versioned scene links without ink.
changed: share.js — feature: validated, bounded URL serialization and transactional import.
changed: gears.js + tools.js — feature: restore group topology, drivers, brush slots and Living sources.
changed: camera.js — fix: unchanged initial resize cannot overwrite a restored camera.
changed: gui.js + index.html + style.css + main.js — feature: copy/load UI, boot import and control sync.
changed: tests/browser-smoke.js — feature: file/HTTP round-trips, empty and invalid scenes, resumed painting.
changed: plan-share.1-state-url.md + plan-roadmap.md + AGENTS.md — docs: format and ownership.
review: fixed tone-map exposure control not updating its disabled state on selection.
validation: npm test 56/56; browser smoke file desktop/mobile and HTTP pass; node --check and git diff --check pass.
decisions: preserve actual gear order, group drivers and the shared brush clock; validate all input before mutation.
decisions: select the editable link field when clipboard access fails, so the same field supports paste and manual copy.
next: teeth.1 contact geometry; extend scene payload with active profile and pitch/phase data.
