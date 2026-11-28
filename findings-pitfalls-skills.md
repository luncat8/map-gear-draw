# findings, pitfalls, skills

- `$ = id => document.getElementById(id)` takes a bare id. `$('#x')` fails silently: getElementById('#x')
  creates a fresh div, so boot dies later with a confusing error far from the cause ("getContext is not
  a function"). Always `$('x')`.
- `experiments/dom_smoke.js <dir-or-html>...` — boots a page's scripts in a VM stub DOM: catches load
  errors, runs rAF frames, dispatches key/canvas/click input, scans top-level names vs element ids and
  duplicate globals. This is the L1 for draft prototype ports; node --check alone only covers syntax.
- React prototype -> plain port: preset/scene gear arrays must be cloned before handing them to an
  in-place sim. React's per-frame immutability hid the aliasing; mutation corrupts the stored preset.
- Rebuilding interactive innerHTML on a fast tick eats clicks (element replaced between mousedown and
  mouseup). Rebuild list blocks only when a key derived from their data changes; update plain text in
  place every tick.
