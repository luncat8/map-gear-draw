# gui.1 settings

A collapsible DOM panel, file:// friendly. Replace temporary tool controls; feature owners keep state and validate writes. Do not create controls for future features until they exist.

## panel and behavior

- Header: title, collapse, regenerate; share and mute controls arrive with their subjects. Groups: gears, render, ink/time and tools. A flat binding table describes labels, types, ranges and owner callbacks; GUI does not mutate feature internals.
- Counts, radius and initial speed are generation settings: changes are pending until regenerate, clearly labelled. Regenerate creates a fresh layout using them, clears material and emitter, cancels interaction, reports actual vs requested relation counts and refits. All-zero counts produce an empty scene.
- Glass, notch, links, tone map, exposure, redistribution, transfer rate, fade, time scale and tools update immediately. Collapsing overlays the canvas without resizing or shifting it. Keep controls keyboard accessible and label ranges/units.

## controls

- Gears: counts for overlapped / connected / concentric 0..12 each; radius average 40..240 world px, radius spread 0..1, speed average 0.05..1.5 rad/s and speed spread 0..1.
- Render: glass, notch, links off/rims/rims+axes, tone map Reinhard/clamp, exposure 0.5..3.
- Ink/time: empty/level redistribution, transfer rate 0.05..0.95 per simulated second, fade half-life 0..30 seconds (0 off), time scale 0..8.
- Tools: brush/living/fill, diameter 4..160 world px, flow 0.05..1, cone/flat, animation and color. Color and animation edit the selected emitter in living mode.

## validation

- Automated: binding validation, owner callbacks, pending vs immediate changes, all-zero regeneration and emitter/material cleanup.
- Manual: exercise each control and keyboard access; verify generation settings apply only on regenerate, actual counts are visible if placement fails, empty scene can be recovered, and collapsing causes no canvas layout shift.
