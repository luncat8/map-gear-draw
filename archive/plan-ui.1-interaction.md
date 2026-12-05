# ui.1 interaction

hover, selection, press-to-draw gating, freq control, pan/zoom.
this plan owns everything between pointer events and gear/ink calls; painting itself is 0.2/tools.1.

## selection

- hover highlights the topmost gear under the cursor (brighter rim + faint fill) and selects it — mouse selection follows hover.
- touch/press selects the topmost gear under the finger; selection persists after the pointer leaves.
- topmost = last in the gears array under the point (0.1 z order).
- selection change starts the draw delay below; selecting the same gear again does not restart it.

## draw gating

- painting happens only while the primary button (mouse) or finger (touch) is down; hover never paints.
- after a selection change, strokes are dropped for D = 180 ms — a press inside that window paints nothing.
- touch: first press selects, drawing begins only after D with the pointer still down on the same gear.
- prevents accidental strokes while brushing across several gears.

## tool dispatch and toolbar actions

- canvas events dispatch through the active tool: Move selects/drags Living sources or gear groups, Brush paints, Living
	places/selects sources, Fill fills. source marker hits precede gear hits; background drag pans in every tool.
- selection-change delay gates user-created paint, source placement and fill. an already placed Living source
	continues stamping independently of pointer state and selection delay.
- toolbar uses native buttons with click activation for mouse, touch, Enter and Space. no long-press timer,
	hold-progress state, pointer-repeat behavior or alternative hold gesture is needed.
- tool buttons select tools; adjacent random icon buttons invoke one named action without selecting a tool.
	gui.js owns DOM button handlers; input.js owns canvas interaction, not toolbar gesture recognition.
- toolbar events never reach the canvas: activating a control must not paint, pan, place a source or fill
	underneath it. canceled pointer activation performs no action. toolbar actions work while simulation is paused.

## freq control

- wheel over a hovered gear: driver omega *= 1.12^notch (sign kept), re-propagate the group (0.1); the hovered gear becomes the driver.
- wheel over background: zoom at cursor.
- two-finger gesture over a gear: pinch delta scales the driver omega the same way.
- two-finger over background: pinch zoom + pan.
- clamp |omega| to [0.05, 4] rad/s — gears stay readable and the sim stays stable.

## pan/zoom

- drag on background pans; wheel on background zooms at cursor.
- camera.js gains gesture handling; transforms unchanged from 0.1. min scale = fit scale * 0.5, max = fit * 12.
- canvas events only: preventDefault on canvas touch, no scroll, no context menu.

## files

- input.js — pointer/touch/wheel dispatch, hover/selection state, draw gating. edit for interaction.
- camera.js — pan/zoom gestures live here.
- render.js — hover/selection highlight hooks.

## validation

manual pass:
- hover follows the topmost gear: two overlapping gears, hover picks the drawn-on-top one.
- sweep the pointer across three gears while pressed: nothing paints (each selection restarts the delay); dwell on one gear and it paints.
- wheel over a gear speeds it up smoothly, its rim-touch partner compensates so the ratio holds; wheel over background zooms.
- pinch on background zooms and pans; two-finger over a gear changes its speed without moving the view.
- each random icon works with mouse, touch, Enter and Space; holding does not trigger a second action.
- canceled toolbar activation produces no action or canvas stroke; random buttons leave the active tool unchanged.
- sim paused: toolbar randomization still works, while ongoing source stamping remains paused.
