# gui.1 settings

one collapsible DOM panel on the left; binds plain settings objects owned by feature files.
no framework, file:// friendly. the panel sits left so the color picker popup opens toward the
canvas instead of off-screen.

## panel

- header row: title + regenerate + copy/share (share.1); later subjects append header toggles (sound.1 mute).
- groups render as details/summary: gears, render, sim, ink, tools.
- later subjects append groups through the same binding table (particles.1) — no new binding mechanism.
- binding is a flat table at boot: [object, key, kind, label, min, max, step] — kinds: range, number, check, select, color.
	one apply per input event; owners re-validate their own keys on write.
- seed number input (0..4294967295), New seed button and grouping slider (0..1, default 0.8).
	Regenerate repeats the seed; New seed chooses a new seed and regenerates. show actual/requested counts.
- regenerate: gears.regenerate() with current settings; clears all ink and Living sources, refits view.
	this explicit reset is separate from non-destructive random actions.
- collapse state lives in a local variable only (not persisted).

## groups

- gears: contact profile select (flat / teeth / triangles / sine teeth) arrives with teeth.1; flat only before
	then, no nonfunctional selector. counts overlapped / connected / concentric (0..12 each), radius avg (40..240), radius spread (0..1),
	speed avg (0.05..1.5 rad/s), speed spread (0..1).
	With teeth.1, shared tooth module (2..12 world px, default 6) and flank/pressure angle
	(15..30 degrees, default 20); disabled for flat. all structural controls apply on explicit regeneration.
- render: glass check, notch check, links select (off / rims / rims+axes), tone map select (hue / reinhard / clamp), exposure (0.5..3).
- sim: time scale (0..8, default 1) — one slider scaling rotation, redistribution and fade together.
- ink: redistribution select (empty / leveling, default leveling), transfer rate, leveling only (0.01..0.5),
	fade half-life (0..4 s, 0 = off).
- tools: tool row (Move / Brush / Living / Fill), size (4..160), flow (0.001..0.2), falloff (cone / flat), animate check, color picker.

## tool controls

- use small random icon buttons adjacent to their tool, not long press or a hidden context menu:
	- Move: three separate buttons for Living positions, gear positions and rotation speeds.
	- Living: Add random Living to 50% of gears on each press.
	- Fill: Random palette fill on 50% of gears on each press.
- each is a native button with a distinct icon/detail, visible tooltip and accessible action name. small
	icons keep adequately sized touch targets (at least 24 CSS px); keyboard focus stays clearly visible.
- clicking/tapping/keyboard activation runs one action without selecting a different tool. no hold timers,
	progress indicators or long-press shortcuts. gui.js calls the owning tools/gears action directly.
- palette swatches expose the colors random Fill samples; keep palette settings independent of the current
	brush color. disable random Fill for an empty palette and scene-target actions when there are no gears.
- show the edit target: Brush defaults, New Living defaults, or Selected Living source. changing a selected
	source's settings must not overwrite ordinary brush settings.
- shape control: circle initially; additional brush shapes need a supported implementation before exposure.
- regeneration is the only one of these controls that clears the scene; distinguish its reset behavior visibly.

## files

- gui.js — owns panel DOM, binding table, regenerate wiring. edit for panel.
- feature files keep owning their settings objects and expose actions (gears.regenerate, share.copy);
	gui.js only writes keys and calls actions — no reaching into internals.

## validation

manual pass:
- live controls change behavior immediately, no reload; seed/grouping, layout counts/sizes and teeth.1 geometry apply only
	with Regenerate, with pending values clearly distinguished from the active scene.
- regenerate reproduces the seed; New seed produces a fresh fitted layout with the new counts and empty ink.
- counts 0/0/0 + regenerate: empty map, no errors; restoring counts recovers a layout.
- panel collapsed: canvas gets the full window, no layout shift.
- tool buttons select each of four tools; five adjacent random buttons invoke their distinct actions by
	mouse, touch and keyboard without changing the active tool.
- repeated random Living/Fill actions preserve prior content; regenerate intentionally removes it.
- selecting a Living marker switches editor target; edits affect it without changing ordinary brush defaults.
