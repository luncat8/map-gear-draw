# tools.1 brush

brush parameters + preview, living brush, fill tool.
ink.js API (0.2) stays: tools prepare stamps and kernels, then call it.

## brush

- params: size (world px), flow (alpha per stamp), color, falloff, shape, animation.
- falloff 'cone' (default): kernel eases to 0 at the brush rim — transparent cone. 'flat': constant to 80% then a short edge fade.
- shape: circle (default); the kernel generator takes a shape fn, square is trivial to add later. other shapes deferred.
- animation: color drifts green -> blue -> green, period ~4 s, phase from the sim clock; off = fixed color. animated is the default.
- defaults: circle, cone, animated, size 36, flow 0.35.

## stamping
- the plain brush stamps once per sim step while the primary button is down and the ui.1 gate is open;
	stamps interpolate along pointer movement (same path as the living brush) so fast strokes leave no gaps.
- a click without movement is a single stamp — click places material, drag draws.

## preview

- ring at the cursor in world space: current size, current color, 1px, plus a faint radial gradient fill.
- drawn in the render pass (render.js hook), never DOM. hidden over background.

## living brush

- tool toggle. while on, an emitter sits at the pointer position; every sim step it stamps under itself into the
	topmost gear under it — with the surface rotating, a held emitter lays a continuous band on the gear.
- stamps interpolate along pointer movement so moved bands stay solid.
- living brush bypasses the ui.1 draw delay: it is an explicit tool, selection follows the emitter.
- when living brush is the active tool, color picking edits the emitter's own color (its state), not the brush's.

## fill

- fill tool: uniform ink over the whole selected gear — buffer channels = fill color * fillLevel (replaces), fillLevel 0.5.
- redistribution treats filled ink like painted ink (0.2 rules apply unchanged).

## tool row

- brush | living | fill (gui.1 renders the row, tools.1 owns the state).

## files

- tools.js — tool state, kernel building, stamp prep, living brush sim hook, fill. edit for tools.
- ink.js — unchanged API; add ink.fillGear if missing.
- gui.js — tool row + brush controls (keys below).
- render.js — preview hook.

## settings keys

- tool.active = 'brush' | 'living' | 'fill'
- tool.size = 36, tool.flow = 0.35, tool.falloff = 'cone', tool.shape = 'circle'
- tool.animate = true, tool.color = '#3dff9a' (start of the drift cycle)

## validation

manual pass:
- preview ring matches where ink lands, size and falloff included.
- cone vs flat: cone stroke has soft edges, flat has a hard rim.
- animated brush on a stopped gear: repeated stamps at one spot cycle green -> blue.
- living brush held over a spinning gear lays a solid arc band with no gaps; moving it draws a continuous ribbon across gears.
- living brush selected + color pick changes the emitter color live, brush color untouched.
- fill makes the whole gear glow evenly; an empty overlapped neighbor receives from it per the 0.2 rules.
