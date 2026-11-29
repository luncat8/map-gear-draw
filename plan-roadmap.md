# roadmap

Design for the prototype described in draft.txt. Plan numbers identify subjects, not versions.

## shared decisions

- Gears are circles in world coordinates. Mechanical links are explicit, generated as a forest: rim links reverse angular velocity in proportion to radii; concentric links share angular velocity. Positive-area geometric overlaps exchange material; overlap alone does not transmit motion.
- Ink is stored in rotating gear-local textures over the full disc. Redistribution moves linear RGB material, not display colors. The default starts a transfer when a gear is empty; continuous leveling is optional.
- Composite ink additively in linear light, then tone-map the combined result once. Canvas 2D is the initial display target, not true HDR output. Keep teeth, GPU/HDR, hex slots, and rim-only material deferred.
- Simulation time drives rotation, redistribution, fade and animated tools. Camera and interaction use real time. A zero time scale pauses simulation.
- Feature files own their state and expose APIs; main.js wires them. Classic scripts work from file:// without a build or network access.

## subjects and delivery order

1. 0.1 — plan-0.1-gears.md: generation, explicit links, motion and initial view.
2. 0.2 — plan-0.2-material.md: ink storage, compositing, transfer, fade and a minimal painting interaction to exercise them.
3. ui.1 — plan-ui.1-interaction.md: selection, gated drawing, speed and camera gestures; replaces the temporary input.
4. tools.1 — plan-tools.1-brush.md: brush, living brush and fill, with minimal controls usable before gui.1.
5. gui.1 — plan-gui.1-settings.md: unified settings and regeneration; replaces temporary tool controls.
6. share.1 — plan-share.1-state-url.md: validated scene URLs without material.
7. particles.1 — plan-particles.1.md: alternative particle materials; resolve its design gates before implementation.
8. sound.1, then sound.2 — plan-sound.1.md: simple connected-gear sound, then color-driven experiments.

Each subject is independently usable and testable at its handoff. Later controls are only added when their owning feature exists.

## deferred

- teeth.1 — teeth, meshing visuals and teeth-tick accents.
- gpu.1 — GPU renderer and true HDR output.
- hex.1 — hexagonal material storage as an alternative to textures.
- ring-only material — material restricted to a rim band instead of the full disc.
- rim-contact transfer — ink exchange at rim contacts; revisit after overlap transfer is satisfactory.
