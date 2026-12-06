# particles.1 particle material modes

Alternative material model: discrete colored particles. Contact and layer exchange preserve color;
optional retirement consolidation averages pairs. Ink is the default.
Mode changes clear particles, preserve dormant ink and Living sources, and route every material action
and simulation step through exactly one model. Clear affects the active model; Regenerate clears both.

## coordinates and layers

- X/Y are scene coordinates; positive Y is down. Gear array order is the Z stack, last = top,
  exactly as painting/hit selection. Mechanical graph depth is not Z or height.
- Every particle has exactly one carrier layer or is airborne. Test all gear silhouettes, not just
  mechanical neighbors: concentric, overlapped, unrelated and rim-connected gears can receive material.
- Transfers preserve position, velocity and color. No teleportation to centers or arbitrary non-overlapping gears.
- Free modes use the rotating tooth silhouette. Gravity uses hollow pitch-radius circles, without
  changing scene profiles, tooth geometry, mechanical constraints or saved settings. Picking and rims agree.

## controls

- `particles.mode`: `off` (Ink), `free` (Free / top-down), `gravity` (Gravity / side view).
- `particles.layers`: `top` (Top of stack), `random` (Random exchange); applies to free mode.
- `particles.mass`, `particles.friction`: independent checks. In gravity mode mass is inherent;
  the mass check applies only to free motion, friction still controls wall coupling.
- `particles.countPerStamp`: 1–100; brush flow scales emission; fill emits a bounded area-based batch.
- `particles.limit`: 100–20,000, step 100. The slider applies immediately, including while paused.
  New accepted emissions at the limit retire the oldest particle first, so Living sources never stall
  just because the pool is full. Lowering the limit retires excess immediately; raising it retains material.
- `particles.recycle`: on by default (Recycle oldest at limit). Off = limit spawn: at the limit new
  emissions are refused and existing particles keep living until lifetime or Clear frees slots; emission
  loops stop early instead of burning attempts. Lowering the limit still trims oldest-first in both modes.
  Shared links carry it; links without the field load with recycle on.
- A fresh scene measures one warm-up plus three 1/60-s gravity steps with 512 temporary particles on
  the generated gears. Estimate a 3 ms integration budget with 50% headroom, round down to 100 and
  clamp the suggested/default limit to 500–4,000. Clear all samples before the first rendered frame;
  do not mutate gears, brushes, ink or saved settings. Saved explicit limits bypass this calibration.
- `particles.lifetime`: 0–120 simulation seconds, default 20; zero is unlimited. Pause freezes age,
  time scale affects age and movement together, and edits apply to existing ages. Ink Fade is ink-only.
- `particles.combine`: off by default. At lifetime expiry or population-limit retirement, merge the
  retiring particle into a nearby one instead of discarding it: scan the spatial-hash cells around
  the retiring particle, own cell first then the ring, and take the first usable partner — proximity
  without a true nearest search. Partners must share the retiring particle's carrier, except that
  free mode with Random exchange accepts any nearby carrier. When no scanned cell holds a partner,
  fall back to the oldest qualifying particle anywhere. Average RGB and velocity equally, keep the
  survivor's position/layer/radius, renew its age and move it to the newest end of the queue. This
  is population consolidation, not collision mixing: gravity and Top never combine across Z, and a
  retirement batch may re-pick a renewed survivor as its cell's sink. A particle with no qualifying
  partner anywhere, or an off-scene flight, is recycled.
- Disable ink-only transfer/mix controls while particles run. Explain X/Y/Z and active layer policy in-panel.
- Share links carry settings, never particle arrays, just as ink buffers are excluded. Links without
  particle settings resolve to Ink defaults; malformed settings are rejected before changing the scene.

## free mode (no gravity)

- Top: at each position only the highest covering gear can carry a particle, even for explicitly
  targeted Living sources or random Fill. Uncovered parts of every gear remain available.
- Random: particles retain their current carrier and exchange at a time-based rate in actual overlap,
  sampling all covering gears without index bias. Targeted emissions start on their requested gear.
- Friction couples velocity to `omega × radius`. With mass enabled, inertia resists turning;
  straight-line motion plus finite drag produces outward drift and roll-off. Do not hard-clamp to the rim
  or add a second artificial centrifugal force in world coordinates.
- Without mass, friction gives exact surface advection; without friction, particles slip independently.
- Leaving a rim tries all covering gears, including non-mechanical neighbors; otherwise the particle
  keeps flying with its velocity and can be caught later. Remove airborne particles beyond scene/view bounds.

## gravity mode (multilayer side view)

- Gravity accelerates along +Y, not along Z or array indices. Rotating hollow walls mix their contents
  through contact friction. Gravity does not rigidly advect particles with a filled disc.
- Each layer has its own particle occupancy: projected particles on different layers do not collide.
  Particles on the same layer collide and pile, so “empty space” has a measurable physical meaning.
- In a real overlapping interior, transfer to a layer with free space at the particle and immediately
  below it. Prefer a deeper available bottom at that X; if the current pile blocks descent, an empty
  overlapping layer can also receive it. A cooldown prevents frame-by-frame ping-pong.
- Z transfer does not move X/Y or turn the entire overlap into a merged vessel. Test candidate occupancy
  before transferring; a full neighboring layer is not an open passage. Touching circles with no
  particle-width overlap cannot pass particles through walls.
- When no valid passage exists, the current circular wall contains the particle. Concentric layers
  can exchange through shared interiors rather than being ignored as non-overlap graph edges.

## storage, integration and rendering

- `particles.js` owns capped typed arrays (20,000): world position/velocity, RGB, carrier index,
  age and transfer cooldown. The active prefix is a reusable pool: retirement swap-compacts the
  prefix and returns the final slot for the next emission, without allocating particle objects.
  Typed-array doubly linked FIFO indices preserve birth/renewal order across arbitrary swap-removals.
  Remove both affected indices from a valid spatial hash before compaction and reinsert the moved slot;
  do not rebuild the entire hash on every emission at capacity. Random actions preserve sources and
  unaffected material, subject to the same explicit population/lifetime budget as all emissions. Occupancy-checked emission
  with bounded attempts prevents coincident clusters from overwhelming the contact solver.
- Bounded small substeps, a reusable spatial hash (cell = diameter), same-layer pair separation/impulses,
  and circular wall constraints. Rebuild spatial occupancy after movement and layer changes.
- No allocations in particle integration, collision or dot rendering. Precompute render colors;
  keep color channels unchanged except for explicit consolidation. Dots are additive and drawn once over all gear rims, including opaque mode.
- Gravity renders empty, brighter circles with rotation marks. Camera stays in X/Y; this is the side
  interpretation of the same coordinates, not a destructive camera/scene projection rewrite.
- Brush, auto-flow, persistent Living, manual Fill and random Fill use the same material dispatch.
  Pause/time scale control both emission and motion; no ink redistribution/fade runs in particle modes.

## ownership

- particles.js — settings, reusable storage, spawning, layer policies, contacts, lifecycle, startup sizing and drawing.
- tools.js — material dispatch, retaining brush timeline/flow, source and random-action rules.
- simulation.js — mutually exclusive ink/particle scheduling.
- render.js + input.js — matching hollow-circle rendering and picking in gravity.
- gui.js + index.html — controls, mode switches, clear/regenerate behavior and feedback.
- share.js — particle settings validation, snapshot and reset on scene load.

## validation

Automated: inertial roll-off versus massless retention; friction off; top-stack occlusion;
unbiased overlap-only random exchange; capture by unrelated and toothed gears; layer-local collisions;
gravity stacking/rotating walls; deeper/empty-layer transfer, full-layer rejection, concentric exchange;
cap, FIFO recycling, age/lifetime, averaging, nearby-cell consolidation with cross-layer partners
under Random exchange, layer-isolated consolidation otherwise, startup sizing and pause; tools/GUI/share regression and cold-load behavior.

Manual pass:
- Paint and Fill in both free policies; top stays on visible surfaces, random changes carriers only in overlap.
- Fast isolated gear sheds massive particles; massless friction-coupled particles stay attached.
- Gravity shows toothless hollow rims, particles pile at +Y bottoms and spinning walls mix them.
- Overlapping/concentric circles accept particles only when there is room; no fall caused by Z order.
- Lower/raise the count limit while paused: excess retires oldest-first and new paint reuses the slots.
- Recycle off at the limit: painting adds nothing and the oldest particles stay; recycle on resumes replacement.
- Lifetime 1 expires old particles; lifetime 0 persists; pause freezes ages. Ink Fade does not change particles.
- Combine merges each retiree into a nearby same-layer survivor; with Random exchange a nearby
  particle on another covering gear qualifies; a lone particle expires normally.
- Toggle controls, pause/speed, Move, profile edits, clear, regenerate and share; no stale particles or ink updates.
- Return to Ink: original tooth silhouette, Living sources and ink tools work without reloading.

Next subject: sound.1 (simple connected-gear synth); GPU acceleration remains separate.
