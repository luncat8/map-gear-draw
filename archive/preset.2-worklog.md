plan: preset.2 (archive/plan-preset.2.md)
changed: presets.js (feature: description passthrough, descriptions on 8 built-ins, undertow/veil/bloom/dust layer presets)
changed: preset-io.js (feature: description emitted in JS literal export)
changed: index.html, style.css, gui.js (feature: live preset hint under the preset select, aria-describedby wiring)
changed: tests/presets.test.js (feature: 12-entry catalog count, new preset ids, non-empty description assertions)
changed: archive/plan-preset.2.md, plan-roadmap.md
validation: node --check presets.js preset-io.js gui.js tests/presets.test.js; npm test 144/144; real browser: workspace desktop+mobile pass, particles pass, hint text/aria/ring-color pass, 0 id/global collisions; browser-smoke checkShare and sound-browser AudioContext gesture timeout reproduce at clean HEAD in this sandbox (pre-existing, not preset.2)
decisions: description is catalog metadata only (never scenes/URLs/snapshots); bake Living ring colors = palette[timeline slot] because full apply skips the settings-only palette resync; tune speeds to layer motion since layout is pinned by seed/composition/profile alone; 6th palette color = background mid-tone
pitfalls: toothed radii quantize to module*teeth/2 (min r54 at angle 20) so profile/module/angle must match layout probes; update the hint only when text changes or aria-live re-announces on every guiRefresh; workspace alignment survives the added hint row because load row and panel tabs shift together
next: device pass on the four layer presets (look, sound, feel); consider a description on capture() if saved scenes should describe themselves
