# preset hdr #2 worklog

plan: user-requested catalog preset (no plan file) — literal added as `name: 'hdr #2'`, `id: 'custom-2'`.
changed: presets.js (feature: presetHdr2Gears 16-row mapper, custom-2 builtin after hdr-pop, customSeq 2).
changed: presets.js (fix: presetToScene tint normalization to null — the literal carries no tint key).
changed: tests/presets.test.js (feature: custom-2 accepted by the builtin id list).
validation: node --check both; presets tests 12/12; npm test 162/162; literal-vs-applied compare
1e-6 PASS — 16 gears, 19 living sources, seed 55102, camera {92.411819, 51.316503, 1.188093}.
decisions: skippability verified against engine defaults before omission (placement dense,
sound/particles equal base, profile/toothAngle/speedAvg/speedSpread, ink/render default rates,
sim.resumeScale, tools palette/autoFlow/slot); kept seed, grouping 0.9, counts 10/4/5, radiusAvg 86,
radiusSpread 0.5, toothModule 5.5 angle 20, active 'move', 6 slots; floats rounded to 6 decimals.
decisions: shareGearsMatch compares tints with `?? null` so absent and null both round-trip.
pitfalls: tint deepEqual failed until normalization lived in presetToScene; next capture is
'Custom #3' / 'custom-3' (customSeq 2).
next: gpu.1 phase 2 (particle compute) continues from plan-gpu.1.md.
