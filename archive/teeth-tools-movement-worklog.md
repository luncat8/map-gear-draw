# teeth.1 / tools.1 / ui.1

- gears.js: increase angle range; shallow steep teeth and clamp contour flanks; translate and snap groups.
- tools.js / main.js: move attached Living sources with groups; randomize source base and timeline colors.
- input.js / gui.js: Move tool drags gears with positional contact/axis snapping.
- share.js: validate the expanded active-angle range in shared scenes.
- tests: cover angle sweeps, meshing, sharing, group motion, snapping and random source colors.
- decision: magnetic alignment is positional, so it does not silently alter mechanical relationships.
- validation: node regressions pass; browser smoke requires Chromium libraries unavailable in this sandbox.
- next: check drag feel and snapping thresholds interactively in a browser.
