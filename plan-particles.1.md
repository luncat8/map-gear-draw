# particles.1 particle material modes

Alternative discrete material: no ink color exchange in particle modes. This subject follows the core visual loop and requires the design gates below to be decided and documented before implementation; the draft does not specify enough to pretend the gravity-layer physics is settled.

## mode and lifecycle

- Mode = ink / free / gravity; only the active material simulation runs. On switching, clear both particle and ink material after an explicit warning/confirmation; no implicit conversion. Regeneration also clears material. Tools spawn colored particles instead of writing ink; define bounded count per stamp and fill behavior, respecting a documented cap. Fade removes particles according to a lifetime policy, rather than fading their color into another particle.
- Store position, velocity, color, owner gear id and other necessary state in reusable typed arrays; use a spatial index only if measured workloads need it. Simulation uses the shared fixed clock, bounded substeps and a seeded test path.

## free mode (top-down)

- Each particle belongs to at most one gear or is free. Friction couples its world velocity toward the local rotating surface velocity. Provide an explicit mass/friction toggle as requested: off locks particles to the gear-local surface; on integrates inertia and friction, permitting slip and escape across a rim. Mass and friction values have units and bounded ranges chosen by prototype.
- In a positive-area overlap a particle can transfer ownership without changing its color; define deterministic tie-breaking and a cooldown to avoid oscillation. Escaped particles can be captured by an overlapping gear or travel freely. Define a world-space removal boundary independent of camera pan/zoom; no off-view despawning. No particle color mixing.

## gravity mode (side view)

- The same map coordinates become horizontal position and height; render hollow circular rims and particles. Gravity pulls particles downward. Wall collision and tangential friction with the rotating rim produce washing-machine-like motion; gears remain mechanically linked as in 0.1.
- Layers are gear memberships, not a single merged vessel. Overlap must permit transfer to another layer only when there is space. Before implementation decide and record: passage geometry; how lower layer is defined for coincident centers; occupancy/collision checks; tie-breaking and anti-oscillation; wall behavior at a passage; and bounded time stepping. Prototype particle-particle collisions and retain them if needed for a stable pile. These are acceptance gates, not silently assumed behavior.

## ownership and validation

- particles.js owns simulation and mode state; tools.js dispatches spawn actions; render.js draws particles and gravity-mode rims; gui.js exposes mode, mass/friction and spawn controls.
- Automated: deterministic mode switching and clearing, cap enforcement, no unintended color changes, fixed-step/pause, no ownership oscillation, collision and conservation except explicitly removed particles. Test a particle crossing an overlap and a coincident-center case once passage rules are chosen.
- Manual: free mode with mass off rides a gear; mass on and high speed slips/escapes and can transfer. Gravity mode forms a pile in a stationary gear, stirs when spinning, and transfers through a defined overlap passage when space exists. Returning to ink mode gives a clean usable brush.
