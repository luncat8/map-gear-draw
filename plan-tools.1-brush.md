# tools.1 brush

Brush parameters and preview, living brush and fill, using ink.js rather than writing its buffers directly. Provide a small temporary tool control panel now; gui.1 replaces it with unified controls.

## brush

- Parameters: diameter in world px, flow (amount per unit stroke distance or simulated time), color, falloff, shape and animation. Default circle, cone falloff to zero at rim, diameter 36, flow 0.35, animated green to blue and back with a 4 simulated-second period. Flat falloff is constant to 80% then fades at the edge; other shapes deferred.
- A click deposits one stamp; drag samples at spacing no greater than one quarter of diameter, with normalized flow so event rate does not change deposition. Convert selected sRGB color to linear at the ink boundary. Rebuild and reuse the kernel when parameters change. Animation off uses the chosen color; when on, specify the green-blue cycle independently of the color picker and show the current effective color.
- Draw a world-space preview at the pointer, with current diameter, color and falloff. Hide it outside a gear and during gestures.

## living brush

- Selecting living mode does not immediately paint: click/tap a gear to place one persistent emitter at that world position, then drag it to move. It continues emitting while the pointer is released and simulation runs. Another placement moves the same emitter; leaving living mode suspends it, returning resumes it. Regeneration removes it.
- Each simulated step stamps the topmost gear under the emitter; interpolation along its moved path avoids gaps. It bypasses ui.1 selection delay because placement is explicit. Color controls edit the emitter's own color/animation, leaving ordinary brush settings unchanged. Show an emitter marker even when the pointer is elsewhere.

## fill

- Click a gear with fill selected: replace its entire disc's material with a uniform chosen linear color times fill level 0.5, update cached totals, and apply normal redistribution. Fill is an explicit replacement, not a conserved transfer.

## ownership and settings

- tools.js owns tool state, reusable kernels, emitter and fill action; ink.js exposes paint and fill. input.js dispatches tool gestures; render.js draws preview/marker. Temporary DOM controls are replaced by gui.js.
- Defaults: tool.active = 'brush', size = 36, flow = 0.35, falloff = 'cone', shape = 'circle', animate = true, color = '#3dff9a'. Keep separate emitter color/animation settings.

## validation

- Automated: equal stroke distances at different pointer sampling rates produce comparable material; fill updates totals and disc mask; emitter starts only on placement, follows moves, pauses with simulation, and is removed on regeneration.
- Manual: preview matches size and falloff; animated brush cycles on a paused vs running simulation; emitter makes a continuous band after release and can be moved; emitter color edits leave brush settings intact; fill covers a gear and transfers normally.
