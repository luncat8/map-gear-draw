# tools.3 — Brush shape elements

## Surface and ownership

`prototypes/brush-shapes/index.html` uses the Atelier library / playground / dedicated-editor layout. Three switchable controls compare different editing interactions, not different themes. **02 Point envelope** is the default, including when the study parameter is invalid. The original app and earlier layout studies remain separate entry points. HTTP links accept `?study=ramps`, `?study=envelope` or `?study=pencil`.

Both prototype pages version their script/style URLs as one matching release. Updating the shared model/stamping contract requires a new asset version so cached code cannot mix incompatible APIs.

Library colors and brush properties are shared across studies. Each brush has a separate curve for each study, retained in memory when switching. Reload starts fresh; Export includes the active library and all three studies. Undo stores up to 30 snapshots for the current brush/study; switching brush or study clears its undo stack, not its geometry.

## Universal sampling

Each segment stores `{duration, sizeStart, sizeEnd, color}`. Size is a linearly interpolated diameter in pixels; color is a shared palette index or null for no paint. A discontinuity between ramp elements is intentional. Zero size emits no stamp. Off segments emit no stamp regardless of their stored corner sizes. Segments repeat on the shared simulation clock, with hard color transitions. The last size need not equal the first; the loop seam can jump.

Both manual and Living stamping sample the same color and size at the same elapsed time. Older brush-lab segments without size endpoints retain their base size. Geometry lives in profiles.js; the existing brush-lab model owns allocation-free playback sampling; the existing stage owns stamping and rotation.

## Three instruments

### 01 — Ramp blocks

Each element is a filled polygon. Drag its two upper corners vertically to set independent start/end sizes; a rectangle holds size, a triangle grows from/to zero, and a trapezoid ramps between nonzero sizes. Drag its lower divider horizontally to retime adjacent elements while preserving total duration. Color/off is selected with palette buttons for the selected element.

Best fit: pulses, holds, silence and abrupt jumps. The cost is two corner handles per element and possible size jumps at boundaries.

### 02 — Point envelope

Shared corner points connect adjacent spans. Drag an interior point in X for time and Y for size; both neighboring spans update. The first and last points are size-only; END changes the whole loop duration. Split element or double-click a span to insert a midpoint without changing the sampled curve. Remove merges time into a neighbor and reconnects the remaining spans.

Best fit: a compact, precise default editor. The cost is that adjacent segments cannot have independent boundary sizes; color is still piecewise constant, not blended.

### 03 — Pencil score

Pencil mode maps X to time and Y to size over the full plot. The active paint color/off applies to swept spans. Sparse pointer events interpolate across every crossed sample node, including right-to-left strokes. A whole pointer gesture is one undo step; pointer cancellation restores it.

The initial curve has 12 linear spans, 100 ms each. This is an editable approximation, not raw freehand storage. Sample dots and the shortest span duration expose its resolution. Refine reveals the same connected control points as the envelope editor. Splitting adds finer local detail, bounded at 16 spans; span minimum remains 50 ms. Color changes stay explicit and discrete.

Best fit: discovery followed by correction. Pencil is an input method, not the preferred final precision representation.

## Direct precision controls

- END is an on-plot draggable duration cap, not a separate input. Dragging rescales segment durations while retaining 50 ms minimums; total duration is bounded by segment count × 50 ms and 30,000 ms. The axis stays fixed during a gesture, then refits.
- Pointer snapping: 20 ms and 5 px. Snap off or Alt uses 1 ms and 1 px. Endpoint size range is 0–100 px.
- Keyboard: focus a corner/divider/END. Up/down changes size by 1 px; left/right changes supported times by 10 ms. Shift uses 10 px / 100 ms. Alt uses 1 ms. Ramp corners are size-only.
- Selected corner labels show exact sizes; selected-element readout shows duration, start/end size and color. Live readout and playhead show sampled time/size. There are no numeric size/duration input fields.
- Preview toggles the shared playground playback. Reduced motion starts paused. Static stroke preview depicts one complete cycle, including gaps and size changes.

## Validation

Automated: constant-size compatibility, size interpolation, off/zero behavior, independent versus linked corners, exact 1 ms duration edits and limits, split continuity, sparse/reversed pencil strokes and colors; desktop/mobile file and HTTP boot, pointer/keyboard geometry, per-study retention, pencil undo, export, touch handle dragging and reduced motion.

Manual pass: compare handle clutter and predictability across all three controls; shape a triangle, rectangle and fade-to-zero; drag END across short/long durations; refine a pencil stroke in both directions; inspect sample resolution and off zones; test keyboard focus and phone touch target accuracy. Check all studies at widths 340–1920 px for overflow.
