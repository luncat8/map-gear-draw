# teeth.2 tooth-surface ink worklog

plan id: teeth.2 (plan-teeth.2-tooth-surface-ink.md).
changed: gears.js — feature: gearRasterMask rasterizes the contour coverage mask (AA ~1 texel, hard 0 past the extent circle) in gearAttachGeometry; attachGeometry exported for in-place re-frames.
changed: ink.js — feature: inkExtent (outerR ?? r) replaces rootR mapping, mask-gated/weighted paint and fill, lens map gated on both masks, pairs = extent overlaps minus 'connected' edges, kind 'rim' pairs with per-step contact map (2.5 px, 0.15 * transferRate * min-mask level flux, 0.15 per-texel empty trickle), ink.reframe through a preallocated scratch.
changed: render.js, tools.js — feature: renderInk draws at outerR with no clip (mask kills the halo), fill preview ring matches outerR.
changed: gui.js, index.html — feature: Rim-contact trickle checkbox under Ink (default off) rebuilds pairs live; share.js — validation: settings.ink.rimTrickle boolean, missing key loads false, snapshot coerces to boolean.
changed: tests/ink.test.js — rootR² → outerR² conservation, edges wired into the mock, 4 new tests (mask silhouette/determinism, zero bleed across a full revolution, contact-zone-only exchange + toggle-off, reframe world radii flat→teeth→sine) plus mask-gated fill/stamp assertions.
validation: node --check all; npm test 77/77; browser smoke desktop+mobile pass; ui.2 probe passes; share round-trip checked (false/true/missing-key/non-boolean).
decisions: rim contact map rebuilds each step from world positions (rotation moves teeth through a fixed zone); connected edges are excluded from lens pairs entirely — mask gating also keeps unconnected clearance pairs bleed-free; ink.js + tests switch together because rootR→extent conservation cannot be split without a red intermediate.
pitfalls: test mocks need gears.edges wired for the connected-edge exclusion; snapshots must coerce rimTrickle or undefined keys break JSON round-trip deepEquals; stamps must zero item.angle before world-position assertions.
next: gui.2 feedback plan (profile buttons, applyProfile reframe hook, timeline panel, debounce, fillFlash).
