# gear place/remove worklog

plan id: user request — gear-place tool, remove controls, nested non-coaxial fixes (no plan file; roadmap untouched).

changed: gears.js — feature: gearNextId (ids survive removal), gearAdd (standalone root gear of an explicit radius, profile quantization, random speed identity), gearRemove (particle layer shift, ink surface drop, edge teardown, source target nulling, group rebuild), gearRemoveAll; exports add/remove/removeAll/shapeFor.
changed: particles.js — feature: particlesRemoveLayer; fix: top-policy carrier prefers a disc fully inside the current pick; gravity transfer never drops a non-coaxial nested carrier into its container (distance > 1 keeps the designed concentric exchange).
changed: ink.js — fix: a fully contained extent disc forms no overlap pair (nested layers keep their ink).
changed: input.js — feature: 'place' tool dispatch (press-drag draws, radius = drag distance, min 8), crosshair cursor, dropGear; fix: hit testing prefers the fully contained inner gear of a nested pair.
changed: tools.js — feature: toolsPlaceGear (gears.add + relink + ink.rebuild), place preview showing the quantized radius.
changed: gui.js/index.html/main.js — feature: ⚙ Gear tool button, x/xx remove cluster under ❖ Move group (selected → hovered → last-placed; xx mirrors the regenerate orchestration), onGroupsChanged wiring so the gear list follows place/remove/attach.
changed: tests — attach-detach (add/remove/ids/particle shift, place tool incl. band-clear and min-teeth quantize), input (nested hit preference), particles (nested carrier + gravity floor), ink (nested pair skip).

validation: node --check all touched; npm test 171/171; browser-smoke file_desktop+mobile pass; workspace + particles browser pass; live probe: place/remove/nested hit/wheel/remove-all pass with no page errors. sound-browser times out at the audio-context wait on base 8937ffe too — environment, pre-existing.

decisions: nested fixes are read-side "innermost wins" point queries, not items reordering — reordering would invalidate particle gearId layer indices and ink surfaces. place runs the same relink a Move release gets, so drawn-tangent gears attach and interleave-band drops clear; toothed profiles quantize the drag radius up to the minimum tooth count.

pitfalls: playwright drag lengths are screen px — world radius is length/camera.scale. Full nested-pair rule in findings.

next: optional follow-up — tool-hint feedback naming the placed/removed gear, and a share round-trip test for scenes with placed gears.
