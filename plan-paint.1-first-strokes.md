# paint.1 first strokes

A usable drawing slice on flat gears, before the rest of 0.2 and tools.1.

## Interaction

- Brush and Fill are separate buttons. Brush is selected initially; hovering does not paint.
- Click or drag on the topmost circle to paint, including while paused. Stamps interpolate during drags;
  holding a brush on a moving gear continues to stamp at 30 Hz of simulation time.
- Brush diameter, flow, color and soft/firm edges are adjustable. A colored outline previews the brush
  or the Fill target. Touch uses the same pointer path; the canvas does not scroll during painting.
- Fill replaces the target disc with the chosen color at half strength. Clear all ink clears every gear.
- Regeneration or structural layout controls clear ink; the panel warns about this before the controls.

## Material and display

- Lazily allocate a 160-square, three-channel float buffer for each painted gear. Stamps are additive,
  capped, circularly masked, and transformed from world coordinates into the gear's rotating local frame.
- Convert dirty buffers to transparent canvas textures, preserving premultiplied channel intensities;
  draw them in gear-local coordinates with additive blending. Ink rotates with its gear.
- Redistribution, fade, tone-map selection and advanced navigation remain in their
  respective plans. The current drawing slice intentionally does not implement selection-delay gating.

## Manual pass

- Paint a stroke and a click on a spinning circle; marks rotate with it. Pause and paint again.
- Change size, color, flow and edge; paint quickly and check for gaps. Hover alone leaves no ink.
- Fill a gear, clear the scene, and verify changing a composition slider clears the ink as warned.
- Try painting and filling on a touch screen and on overlapping circles (topmost circle wins).
