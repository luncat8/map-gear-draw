# preset.1 — preset system, partial loading, JS format and diff URLs

Presets capture and restore reproducible scene initial states across a built-in mode catalog, `.js`
files, the clipboard and compact diff URLs, without storing ink textures, particle pools or elapsed
simulation time.

## preset model and JS object syntax

- `presets.js` owns the canonical `presets.base` initial state, built-in mode presets, JS object
	formatting, a recursive-descent JS data literal parser (no `eval` or `Function`), partial/full
	application and `presets.randomSettings()`.
- every preset separates stage layout from live controls:
	- `composition`: layout generator fields (`seed`, `placement`, `grouping`, `countConnected`,
		`countConcentric`, `countOverlapped`, `radiusAvg`, `radiusSpread`), optional explicit
		`gears` snapshot (positions, radii/teeth, meshing angles, speeds, groups, cycles, gear tints),
		optional `camera` (`{x, y, scale}`, auto-fitted when omitted) and `living` sources (`x`, `y`,
		`target` and per-source brush/envelope).
	- `settings`: `gears` live tooth/speed settings (`profile`, `toothModule`, `toothAngle`,
		`speedAvg`, `speedSpread`), `particles`, `ink` (including `gearColor`, `recolorRate`,
		`recolorKeep`, `rimTrickle`, `brushMix`, `brushCap`), `render`, `sound` (`volume`,
		`instrument`, never playback consent), `sim` (`timeScale`, `resumeScale`) and `tools`
		(`active`, `slot`, `autoFlow`, `palette`, six `slots`).
- default brush slots in `tools.js` and `presets.base` are deterministic: slot 1 flat, slot 2
	meander on/off, slot 3 sawtooth ramp, followed by triangle, decay and multi-step shapes; the
	slot reroll button (`↻`) still randomizes all six slots on demand.
- clipboard copies a whole preset as a compact JS object literal (`{name, composition, settings}`)
	with unquoted identifier keys, single-quoted strings and single-line leaf records. File save
	writes `const preset = {...};\n` as a standalone `.js` file. File and clipboard import accept
	single presets or preset arrays, partial `{composition}` or `{settings}` snippets merged onto
	`presets.base`, and comments/trailing commas, validated through `shareValid` before state changes.

## whole vs partial loading and panel alignment

- the preset bar sits above the `[Tools] [Composition] [Settings]` tab bar so it stays reachable
	from every tab.
- a three-column row directly above the three tabs aligns partial-load actions with their tabs:
	column 1 (above `Tools`) holds the `Load all` checkbox; columns 2 and 3 sit directly above
	`[Composition]` and `[Settings]` with `↓ Composition` and `↓ Settings` buttons.
- with `Load all` checked (default), `↓ Composition` and `↓ Settings` are hidden and selecting a
	preset in the list (or importing from file/clipboard) immediately loads the whole preset.
- with `Load all` unchecked, `↓ Composition` and `↓ Settings` become visible and selecting a preset
	in the list leaves the live scene untouched until one of the two buttons is clicked:
	- `↓ Composition` replaces layout sliders, gears and Living brush placements while preserving
		current Settings and brush palette/slots, reshaping loaded gears in place to the current
		tooth profile when mechanically compatible.
	- `↓ Settings` applies material, ink, gear color, tooth profile/module/angle (via in-place
		`gears.applyProfile()`), appearance, speeds, sound instrument/volume and brush palette/slots
		while keeping current gears, camera and Living source positions intact.

## hybrid readable diff URLs

- `share.js` diffs the live snapshot against `presets.base` and built-in presets, picking whichever
	reference yields the shortest hash (`#p=<id>` when based on a non-default preset, `#p=base` when
	unchanged).
- changed scalar composition/settings values ride as readable `#key=value` fragment parameters
	(`seed`, `profile`, `material`, `redist`, `fade`, `gearColor`, `exposure`, `palette`, `cam`, …).
- `cam` is omitted when the camera matches `camera.fitBounds()`; `g` (gears), `b` (modified brush
	slots) and `l` (Living sources) are URL-safe encoded only when they diverge from the reference
	preset or deterministic seed layout (ignoring elapsed spin angle while motion is running).
- `share.parse` reconstructs the full snapshot against the reference preset without mutating live
	state and validates every range, palette color, envelope and gear-graph invariant before
	`share.load` applies it.

## built-in mode presets and random settings

- built-in presets cover the core modes: `Default study` (`base`), `Involute rim trickle`,
	`Gear color · pixel swap`, `Empty-gear cascade`, `Free particle inertia`,
	`Gravity hollow wells`, `Solid cover collage` and `Sine color drone`.
- `Random settings ↻` at the top of the Settings panel randomizes live Settings parameters on exact
	slider steps (material mode and physics, ink transfer/fade/rim trickle/mix, gear color, tooth
	profile/module/angle applied non-destructively in place, appearance and speeds) without replacing
	gear positions, camera, brushes or audio mute state.

## validation

manual pass:
- select each built-in mode preset with `Load all` checked: gears, Living sources and mode settings
	update cleanly, sound stays muted and material starts empty before Living sources paint.
- uncheck `Load all`: `↓ Composition` and `↓ Settings` appear directly above `[Composition]` and
	`[Settings]`; changing the preset dropdown does nothing until a button is clicked; `↓ Composition`
	keeps current material/appearance settings and `↓ Settings` keeps current gears and Living positions.
- Save `.js` -> Load `.js`, Copy JS -> Paste, and Copy link -> cold-tab open round-trip custom scenes;
	small setting edits produce short human-readable `#key=value` hashes.
- click `Random settings ↻` across ink, free-particle and gravity scenes: settings update on valid
	slider steps while gear layout and Living brushes remain in place.
