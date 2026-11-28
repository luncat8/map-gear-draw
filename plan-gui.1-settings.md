# gui.1 settings

one collapsible DOM panel on the right; binds plain settings objects owned by feature files.
no framework, file:// friendly.

## panel

- header row: title + regenerate + copy/share (share.1).
- groups render as details/summary: gears, render, ink, tools, links.
- binding is a flat table at boot: [object, key, kind, label, min, max, step] — kinds: range, check, select, color.
	one apply per input event; owners re-validate their own keys on write.
- regenerate: gears.regenerate() with current settings; clears all ink (buffers reset), refits view.
- collapse state lives in a local variable only (not persisted).

## groups

- gears: counts overlapped / connected / concentric (0..12 each), radius avg (40..240), radius spread (0..1),
	speed avg (0.05..1.5 rad/s), speed spread (0..1).
- render: glass check, notch check, links select (off / rims / rims+axes), tone map select (reinhard / clamp), exposure (0.5..3).
- ink: redistribution select (empty / leveling), transfer rate (0.05..0.95), fade half-life (0..30 s, 0 = off),
	time scale (0..8, default 1).
- tools: tool row (brush / living / fill), size (4..160), flow (0.05..1), falloff (cone / flat), animate check, color picker.

## files

- gui.js — owns panel DOM, binding table, regenerate wiring. edit for panel.
- feature files keep owning their settings objects and expose actions (gears.regenerate, share.copy);
	gui.js only writes keys and calls actions — no reaching into internals.

## validation

manual pass:
- every control changes behavior immediately, no reload.
- regenerate produces a fresh fitted layout with the new counts and empty ink.
- counts 0/0/0 + regenerate: empty map, no errors; restoring counts recovers a layout.
- panel collapsed: canvas gets the full window, no layout shift.
