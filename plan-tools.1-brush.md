# tools.1 brush

move/select, brush parameters + preview, persistent Living brushes, fill and random actions.
ink.js API (0.2) stays: tools prepare stamps and kernels, then call it.

## brush

- params: size (world px), flow (alpha per stamp), color, falloff, shape, animation.
- falloff 'cone' (default): kernel eases to 0 at the brush rim — transparent cone. 'flat': constant to 80% then a short edge fade.
- shape: circle (default); the kernel generator takes a shape fn, square is trivial to add later. other shapes deferred.
- animation: color drifts green -> blue -> green, period ~4 s, phase from the sim clock; off = fixed color. animated is the default.
- initial slots use randomized size and 0.01–0.03 flow; manual flow is adjustable 0.001–0.2 in 0.001 increments.
- brush mix is global, not per brush, and separate from overlap transfer (0.2): see 0.2 painting.

## stamping
- the plain brush stamps once per sim step while the primary button is down and the ui.1 gate is open;
	stamps interpolate along pointer movement (same path as the living brush) so fast strokes leave no gaps.
- a click without movement is a single stamp — click places material, drag draws.

## preview

- ring at the cursor in world space: current size, current color, 1px, plus a faint radial gradient fill.
- drawn in the render pass (render.js hook), never DOM. hidden over background.

## move

- Move drags a Living brush or translates a gear and its mechanical group; background drag pans.
- gear drags magnetically align pitch-circle contacts or concentric centers with other groups.
  This is positional alignment, not an automatic mechanical connection.
- pointer capture keeps a drag active outside a marker; hit-test Living markers before gear surfaces.
- three adjacent random icon buttons have separate actions:
	- Living positions: reposition existing Living sources on randomly chosen gear surfaces; preserve their
		sizes/settings, count and selection. teleport without drawing an interpolated stroke between old/new positions.
	- gear positions: call gears.randomizePositions(), translating each mechanical group as a rigid unit so
		rim contacts and concentric centers survive. Living sources attached to moved gears travel with them;
		preserve gear ids, sizes, angles, ink and source collection.
	- rotation speeds: call gears.randomizeSpeeds(), selecting one random signed driver speed per mechanical
		group using speed settings, then propagating ratios. never randomize connected gear speeds independently.
- none of these actions regenerates the scene or clears material/sources. gear repositioning rebuilds overlap
	caches and refits the view; world-fixed Living sources stay at their world positions until explicitly moved.

## living brush

- Living is a placement tool, not an emitter that disappears when the pointer leaves. a gated canvas press
	creates a persistent source at that world position; it continues drawing after release and tool changes.
- each source owns position, size, flow, falloff, shape, animation and color. it stamps into the topmost gear
	under itself each sim step; outside all gears it stays present but produces no material.
- world-fixed sources let a rotating surface pass under them. dragging a source interpolates stamps so
	moved bands stay solid. whether a gear-attached variant is needed is an open design choice.
- Move selects/drags an existing source; clicking its marker with Living also selects it instead of duplicating it.
- Clicking empty canvas clears both gear and source selection; background dragging still pans. A slot pick after
  deselection chooses the preset for a new source instead of changing the previous source.
- Auto flow is one global switch (`tools.autoFlow`, on by default) for every Living source; brushes store no
  auto-flow state and the switch is always available. For each Living stamp it scales
  the stored flow by `abs(gear.omega) * distanceFromCenter / sampledBrushSize`, capped at 1. This normalizes
  to one brush-width of surface travel per simulation second, responding to speed, position, brush size and
  the actual target gear. A stationary gear or a source at its center produces no auto-flow stamps. Turning
  it off restores the stored manual flow; pause and simulation time scale do not modify that setting.
- the shared brush controls edit the selected source live, including its color/animation settings; with no
	source selected they edit defaults for new sources. ordinary brush settings remain separate.
- source markers show position and selection, even over background. tool switching never removes sources.
- the random icon beside Living adds one source to each of ceil(gearCount * 0.5) distinct random gears on
	every press. sample all gears, including occupied ones, anew each time; previous sources/ink stay intact.
- new sources copy current Living defaults, including size, and each receives a random palette color
	for both its base and non-off timeline segments.
- randomly placed sources explicitly target their chosen gear (targetGearId), even under overlapping gears;
	positions lie on its paintable surface. manually placed sources use topmost painting (targetGearId = null).
- moving/randomizing an existing source re-evaluates its explicit target if it has one; a source whose
	target moves away remains present but does not stamp outside that target's surface.

## fill

- short press selects Fill; a gated canvas press fills the selected gear, not the entire scene.
- ordinary fill applies the current brush color uniformly over the selected gear with weight 0.5,
	using the same global brush mix and cap as strokes. redistribution treats filled ink like painted ink.
- the random icon beside Fill chooses ceil(gearCount * 0.5) distinct random gears from all gears on every
	press. resample each time, including already painted gears; do not use a cumulative 50% occupancy target.
- each target independently draws a random color from tool.palette and replaces all existing ink on that
	gear with a uniform fill at weight 0.5, regardless of brush mix or cap.
	unchosen gears and all Living sources are untouched.
- palette is an explicit shared list of color swatches, not unrestricted random RGB. empty palettes disable
	random Fill. random Fill does not change the current brush color, palette or Living editor settings.

## tool row and random buttons

- Move | Brush | Living | Fill (gui.1 renders the row, feature owners implement actions).
- beside Move: Random Living positions / Random gear positions / Random rotation speeds.
- beside Living: Add random Living (50%). beside Fill: Random palette fill (50%). Brush has no random action.
- tool buttons only select tools; adjacent icon buttons only run their named action, without changing the
	active tool. native click/tap/keyboard activation calls the action once; holding has no special meaning.
- public actions: tools.select (move | brush | living | fill), tools.randomizeSources, tools.addRandom,
	tools.randomFill, gears.randomizePositions, gears.randomizeSpeeds,
	gears.randomizePositions, gears.randomizeSpeeds. gui.js calls owners, never edits their arrays.
- 50% uses ceil so one gear still responds; zero gears is a no-op. repeated Living presses add sources rather
	than moving/replacing old ones; only the separate Living-position action moves existing sources.

## remaining design choices

- palette contents and palette-editing affordance need a final visual choice; default palette can reuse the
	green/blue brush theme. additional brush shapes beyond circle remain deferred.

## files

- tools.js — tool state, source collection/selection, kernel building, stamps, fill and random actions. edit for tools.
- ink.js — unchanged API; add ink.fillGear if missing.
- gui.js — tool row + brush controls (keys below).
- render.js — preview hook.

## settings keys

- tool.active = 'move' | 'brush' | 'living' | 'fill' (default 'brush')
- tool.size = 36, tool.flow = 0.35, tool.falloff = 'cone', tool.shape = 'circle'
- tool.palette = ['#3dff9a', '#3d9aff'] (initial green/blue swatches, shared as settings)
- tool.animate = true, tool.color = '#3dff9a' (start of the drift cycle)

## validation

manual pass:
- preview ring matches where ink lands, size and falloff included.
- cone vs flat: cone stroke has soft edges, flat has a hard rim.
- animated brush on a stopped gear: repeated stamps at one spot cycle green -> blue.
- place two Living sources, release and switch tools: both keep drawing; Move drags sources or gear groups depending on the hit target.
- Living source over a spinning gear lays a solid arc; dragging it leaves a continuous ribbon.
- click/tap/keyboard-activate each random icon: one action, active tool unchanged, no canvas event leakage.
- repeat Living/Fill presses: ceil(N/2) distinct targets every time for N = 0, 1, 3, 4; Living source count grows
	by ceil(N/2) per press; old sources remain unchanged. random Fill replaces the selected gears regardless of mix and cap.
- random Fill colors belong to the palette; an empty palette disables it without altering the scene.
- random Living positions moves only existing sources, with no teleport stroke or size/color changes.
- random gear positions preserves contact geometry, ids and ink buffers; attached sources follow their gears; view/cache update.
- random speeds changes only group drivers/propagated speeds; ratios, concentric coupling and angles remain valid.
- living brush selected + color pick changes the emitter color live, brush color untouched.
- auto flow starts on for all Living sources: vary the gear speed and source distance from its center, then turn
  it off: every source responds to surface travel, then restores its manual value. Center or zero speed yields no paint.
- click empty space, choose a different slot and place a new source: the original remains unchanged.
- fill makes the whole gear glow evenly; an empty overlapped neighbor receives from it per the 0.2 rules.
