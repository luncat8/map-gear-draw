prototype features
changed: gears.js, share.js — deterministic dense placement and classic option, saved in scene links
changed: index.html, gui.js, input.js, style.css — panel navigation, gear picker, compact toolbar, automatic layout updates
changed: render.js — solid gear surfaces cover lower gear ink
changed: tests/ — dense-layout, scene-link, responsive workspace and solid-surface regressions
validation: npm test; browser smoke and workspace tests at desktop and mobile sizes
decision: preserve classic placement for existing scene links; live profile edits regenerate only on cycle conflict
next: consider direct per-gear speed controls alongside the picker
