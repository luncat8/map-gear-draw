# share.1 state url

copy the full scene state (minus ink arrays) as a URL; paste a URL to rebuild it.

## copy

- payload: {v: 1, settings: {gears, render, sim, ink, tools}, gears: {items, drivers, actual},
	camera: {x, y, scale}, living: [...sources]}. Gear items include stable IDs, angles, group and
	parent relationships, contact kinds, speed factors and signs; drivers preserve the last edited group driver.
	Tool settings include the palette, six independent brush slots and the shared animation clock.
	Each source stores its own brush settings, timeline, position and target gear ID (or null).
- retain numeric precision for source sizes/positions and scene geometry; do not round-trip sizes through
	GUI slider steps. material arrays are never included (ink buffers, particle state). palette is in settings.
- a shared scene starts with empty material but restored Living sources resume drawing at the saved sizes
	and with their per-source settings; sim.timeScale = 0 keeps them paused. new namespaces join settings,
	but source objects are serialized explicitly rather than inferred from tool defaults.
- json -> base64url -> location.hash = 's=...' -> full URL to clipboard.
- if the clipboard is unavailable or rejects access, select the URL in the share field for manual copy.
- copy and load controls live in a Share scene section near the top of the settings panel.

## paste

- on boot: if location.hash holds s=..., rebuild from it instead of generating — settings applied, gears placed,
	camera restored, ink empty, Living collection restored once before simulation starts.
- panel input: paste a URL any time -> apply immediately, same path as boot.
- unknown v: ignore the hash, generate normally, one console line. Validate the complete payload before
	changing state; malformed links leave the existing scene untouched. Guard graph references and cycles.

## persistent sources and contact profiles

- settings include seed/grouping for reproducible regeneration; saved geometry remains authoritative when
	positions or speeds have been randomized. pending seed/settings must not overwrite the saved scene.
- teeth.1 extends scene data with active profile, tooth module/angle, pitch geometry and angles/contact phase, separately from
	settings for the next regeneration. restore actual contact geometry instead of requantizing copied radii.
- the flat prototype's two-decimal rounding is not suitable for meshing angles/geometry: retain sufficient
	precision for ratio and tooth-gap phase round-trips; encode those fields without lossy rounding.
- Living sources are included scene objects, not excluded material arrays. preserve every source's world
	position, explicit target (or null for topmost), size, flow, shape/falloff, color and animation state.
- restore each source from its own data, never the current brush defaults. loading replaces the current
	source collection rather than appending it; repeated paste must not multiply sources.

## files

- share.js — serialize/parse/apply. edit for the payload.
- gears.js — snapshot and rebuild actual gear order, edges, groups and drivers.
- tools.js — restore independent brush slots and source instances.
- camera.js — preserve restored view on the initial unchanged resize notification.
- gui.js — copy button, paste input and control refresh.

## validation

manual pass:
- copy -> reload -> paste the same URL: identical layout, ratios and speeds (0.1 notch check), camera restored, no saved ink; Living sources resume from an initially empty surface.
- copy -> tweak counts -> paste: settings revert to the copied ones.
- round-trips on file:// and on served http.
- once teeth.1 is enabled: profile, pitch ratios and contact phases survive copy/paste without tooth snapping.
- share several Living sources with distinct sizes/colors: positions, sizes, target ids and settings match
	after reload, and each resumes painting; ordinary brush defaults stay independent.
- paste the same URL twice: source count does not grow. pause before copy: restore stays paused and ink empty.
- palette round-trip: random Fill after import samples only restored palette colors.
