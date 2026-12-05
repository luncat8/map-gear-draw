plan: preset.2 (archive/plan-preset.2.md)
review: previous export probe retained live array aliases and referenced obsolete links/cycles instead of edges; isolated containers and restored exact references.
changed: presets.js (fix: non-destructive reference generation; feature: blue default envelope); tools.js (feature: matching envelope).
changed: preset-diff.js (feature: explicit baseline and path/new-value parameter comparison, excluding rotation and tool selection).
changed: gui.js, index.html (feature: Skip previous / Copy difference controls, shared clipboard fallback); AGENTS.md (owner map).
changed: tests/presets.test.js, tests/workspace-browser.js (regressions: export identity/material preservation, exception cleanup, baseline lifecycle, clipboard success/denial, downloads, desktop/mobile).
changed: tests/browser-smoke.js (fix: stale flow-max assertion expected 0.2 despite existing 0.4 control).
validation: node --check touched JS; git diff --check; npm test 152/152 pass, then expanded preset tests 11/11 pass (one additional collection-edge test).
validation: browser-smoke file desktop/mobile pass; workspace desktop/mobile pass; particles desktop/mobile/links pass.
validation: sound-browser times out at voice-cleanup assertion line 92; identical timeout reproduced on untouched base commit b19a410 in a temporary export.
decisions: copied diffs retain baseline; resized arrays copied whole; null color is a meaningful value; diffs are chat text, not import patches.
pitfalls: reference regeneration clears arrays in place; restoring aliases cannot undo mutation of live gear/material identity.
next: investigate existing sound-browser voice-cleanup timeout separately; manually tune the blue envelope feel on a touch device.
