plan id: roadmap review (0.1, 0.2, ui.1, tools.1, gui.1, share.1, particles.1, sound.1/2)
changed: plan-roadmap.md — align sequence and shared contracts
changed: plan-0.1-gears.md — explicit acyclic links, count semantics, testable generation
changed: plan-0.2-material.md — conservative transfer and linear composite contracts
changed: plan-ui.1-interaction.md — gesture, selection and speed contracts
changed: plan-tools.1-brush.md — usable controls and persistent emitter lifecycle
changed: plan-gui.1-settings.md — pending generation controls and owner bindings
changed: plan-share.1-state-url.md — validated, atomic scene round-trip
changed: plan-particles.1.md — lifecycle and gravity design gates
changed: plan-sound.1.md — units, voice lifecycle and autoplay
validation: git diff --check passed; document-only changes, no runtime tests
decisions: explicit links avoid contradictory inferred cycles; display is not a proxy for conserved material
next: implement and validate 0.1 gears
