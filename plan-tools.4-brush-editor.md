# tools.4 — Brush shape editor in the main application

## Surface and ownership

The main `index.html` gains a compact brush editor inside the Paint settings group, implementing the
point-envelope direct-manipulation study from `prototypes/brush-shapes` (plan tools.3) directly on the
application's brush. The editor is the envelope instrument only — the recommended default study — with
no study switcher. The prototype pages remain separate entry points for comparing instruments.

Ownership:

- `tools.js` owns brush state, the envelope timeline model, sampling and stamping.
- `brush-editor.js` owns the editor DOM: rotating-circle preview, SVG envelope plot, color swatches,
  plot tools and readouts. It calls `tools` ops and never reaches into other files' internals.
- `gui.js` binds the settings panel and refreshes the editor when the edited brush changes.
- `simulation.js` ticks the editor preview and playhead on the animation frame.

## Brush model

Every brush (the manual brush, Living defaults and each Living source) carries a `timeline` of
segments: `{duration, sizeStart, sizeEnd, color}`. Size is a linearly interpolated diameter in pixels;
`color` is an index into the shared `tools.palette` or `null` for no paint. Segments repeat on the sim
clock (`tools.elapsed`) with hard color transitions; the loop seam can jump. Off segments emit no
stamp regardless of their stored corner sizes; zero size emits no stamp.

The default timeline is the envelope profile: four connected points, 400/300/300/200 ms, sizes
10→80→30→65→10 px, colors cycling through the palette. The base `size` is the fallback for segments
without size endpoints and the paint size when animation is off.

Sampling lives in `tools.js`: `toolsBrushDuration`, `toolsBrushColor` (palette index or null),
`toolsBrushSize` (interpolated px or 0), and `toolsBrushPaintSize` (base size when the loop is off).
`toolsStampFor` builds the preallocated stamp wrapper from the sampled color and size; an unanimated
brush stamps with itself, preserving the previous constant-paint behavior. The old 4 s color-drift
animation is replaced by the timeline.

Living sources copy the living defaults' timeline on creation, so each source stays an independent
preset: editing one source never reaches the manual brush, the defaults or other sources.

## The editor

Compact and label-light: no section titles, no verdict notes, no numeric input fields. The existing
`BRUSH SETTINGS` / `SELECTED LIVING BRUSH` / `NEW LIVING BRUSH` heading reflects which brush is being
edited. The editor edits `tools.editor()` — the manual brush, the selected Living source, or the
Living defaults — so manual strokes and Living sources share one preset semantics.

- **Rotating-circle preview** — a single canvas showing a circle that rotates on the sim clock with
  the brush dab on its rim, sampled at the current phase. It resembles the gear stage itself, so no
  second rectangular stroke preview is needed.
- **Envelope plot** — an SVG size-over-time graph. Drag a point in X for time and Y for size; both
  neighboring spans stay joined. The first and last points are size-only; the END cap on the plot
  rescales the whole loop. Double-click a span to insert a midpoint without changing the sampled
  curve.
- **Swatches** — the shared palette circles plus an Off swatch paint the selected element.
- **Plot tools** — Snap (20 ms / 5 px; Free or Alt uses 1 ms / 1 px), Undo (30 snapshots), Reset
  (restore the default envelope), Split element, Remove element.
- **Readouts** — the selected element's duration, size range and color, and the live phase
  (time / size) with a playhead on the plot.
- **Edge** — Soft/Firm segmented control replacing the previous select (cone/flat mapping).
- **Animate** — the existing checkbox now toggles the brush loop; off paints the constant base
  color and size.

Keyboard: focus a point or the END cap. Up/down changes size by 1 px (Shift 10); left/right changes
time by 10 ms (Shift 100, Alt 1). Endpoint size range is 0–100 px; loop length is bounded by
segment count × 50 ms and 30,000 ms.

## Validation

Automated: node regressions for sampling, off/zero behavior, continuity, boundary and resize bounds,
split/remove reconnection, source independence and stamping; the main-app browser smoke gains editor
checks (element count, swatch paint, point drag with joined neighbors, loop toggle, undo).

Manual pass: shape a triangle, rectangle and fade-to-zero; drag END across short/long durations;
split and remove elements; check swatch paint and Off; toggle Animate; drag the preview circle;
verify the painted gears follow the edited loop at widths 340–1920 px with no horizontal overflow.
