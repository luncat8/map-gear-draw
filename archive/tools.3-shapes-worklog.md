# tools.3 shapes worklog
plan id: tools.3 — direct-edit element studies on the Atelier layout.
review: tools.2 compared panel arrangements instead of editing instruments; retain that entry point and compare ramp, envelope and pencil interactions separately.
changed: prototypes/brush-shapes/profiles.js — feature: independent ramps, joined envelopes, sparse/reverse pencil sampling and 1 ms duration geometry.
changed: prototypes/brush-shapes/plot.js — feature: draggable SVG corners/dividers/END, snapping, precision keys, cancellation and playhead.
changed: prototypes/brush-shapes/editor.js + index.html + style.css + main.js — feature: Atelier shell, per-study curves, shared colors, stroke preview, undo and JSON export without numeric size/time inputs.
changed: prototypes/brush-lab/model.js + stage.js — feature: size interpolation shared by manual/Living stamping; original constant-size presets retain behavior.
changed: tests/brush-shapes* + package.json — feature: six model regressions and desktop/mobile, HTTP, pencil undo, precision keys and real touch-drag checks.
changed: README.md + AGENTS.md + plan-tools.3-shapes.md — docs: entry point, ownership, semantics, tradeoffs and manual pass list.
validation: npm test 41/41; new browser file desktop/mobile + HTTP desktop + touch/reduced-motion pass; earlier brush-lab and original app browser smoke pass.
validation: JS syntax and whitespace checks; screenshots reviewed for three instruments and phone; widths 340/390/620/768/900/1024/1280/1920 fit without horizontal overflow.
decisions: pencil stores editable linear spans rather than raw events; expose resolution and Refine mode. Point envelope is the recommended default, pencil an optional input method.
next: choose an instrument or combine envelope precision with pencil sketch input, then integrate with the main application.
