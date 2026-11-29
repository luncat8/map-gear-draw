# paint.2 Living brushes

World-fixed sources paint onto rotating gear-local material without a held pointer.

## Interaction

- Living places a source on the topmost gear; clicking a marker selects it instead of creating a duplicate.
  Move selects and drags markers, including over empty background. Markers stay visible in every tool.
- Sources continue painting after release and tool switches, at 30 Hz of simulation time. Pause stops their
  stamping; moving a source while paused repositions it without painting. Dragging while running interpolates
  stamps along the path and paints only on gear surfaces.
- Each source owns its color, diameter, flow and edge. Living and Move edit the selected source, or the new
  source defaults when nothing is selected. Brush and Fill keep their independent brush settings.
- Edit new Living defaults deselects the source and opens Living settings. Sources can be removed individually
  or all at once without clearing ink. Clear ink leaves sources in place and warns that they continue painting.
- Add random Living adds one source to each of ceil(gear count / 2) distinct, freshly sampled gears. Each new
  source copies the Living defaults and targets its chosen gear even in overlaps; existing sources, selection
  and active tool are unchanged. A dragged targeted source retargets the topmost gear at its new position.
- Regeneration and structural layout changes clear both ink and sources; the panel states this explicitly.

## Timing and display

- Markers are screen-sized rings in their own color, with a stronger ring for the selected source.
- Sources outside all gears remain visible but do not paint. Manual sources select the topmost gear at each
  stamp; random sources stamp only their explicit target until moved.
- The drawing clock retains all elapsed fixed steps at high time scales; paused simulation does not stamp.
- Animated colors, remaining random actions, background navigation, selection gating, and material exchange
  remain in tools.1, ui.1 and 0.2.

## Manual pass

- Choose Living and click off-center on two moving gears. Switch to Brush: both continue making arcs.
- Choose Move, drag one marker, and change its color and size. The other source and Brush settings stay intact.
- Pause and drag a marker: no new ink appears until resumed. Drag it off all gears and check it stays visible.
- Add random Living twice; the count grows by ceil(N/2) each time and the current tool stays selected.
- Clear ink while sources run, then remove all sources and clear again. Regenerate and check sources are gone.
- Repeat placement and selection with touch; use keyboard to activate the toolbar and removal buttons.
