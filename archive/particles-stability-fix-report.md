## initial state

particle collision engine somehow works, no particles pass borders, but in case of overcrowded - it looks like very fast motion inside deep lakes of particles

## Diagnosis

The engine substeps at a fixed `h = dt/ceil(dt·120)` (≤1/120 s), so raw velocity physics was already frame-rate independent — I verified mean speed was *identical* at 144 Hz–20 fps. The "dt instability" was something else:

**`particlesContact` projected overlapping particles apart *without touching their velocities*.** The approach speed survived every pass, so deep piles re-penetrated each substep, and the projection "pop" rendered as multi-pixel position jumps. An energy audit of a settled omega=0 lake showed a hot equilibrium: gravity injected +53 KE/substep, contacts+wall removed −53 — it never froze.

Measured symptoms (1500 particles, gravity lake, settled 3 s):
- churn at **~36 px/s mean** with omega = 0 (should be at rest)
- **full-diameter overlaps** (penetration = 3.999/4.0 px — coincident particles)
- per-frame jumps dominated by corrections, growing with substeps-per-frame: max **17 → 32 → 51 px** as dt went 1/120 → 1/30 — the frame-rate dependence you saw

## Fix (`particles.js`, +11 lines)

Velocity now absorbs the projection **before** the restitution impulse: `v += n·correction/h` with `particleInvH = 1/h`. The impulse then runs on consistent velocities and only mops up residual approach (near no-op in piles, still a fast-impact limiter). I tested the reverse order too — it double-counts separation (effective e≈1) and leaves lakes warm at 6 px/s, so ordering matters.

## Results

| metric (1500, ω=0, dt 1/60) | before | after |
|---|---|---|
| disp/frame mean | 1.61 px | **0.078 px** |
| disp/frame max | 22.9 px | **1.26 px** |
| pen mean / max | 1.17 / 3.99 px | **0.069 / 0.54 px** |

- Jitter is now purely velocity-driven and scales **linearly with dt** (correct frame-rate independence, verified 144 Hz–20 fps)
- ω=2 design churn stays (wall friction still spins contents) but with pen 0.87→0.08 — laminar, not boiling
- **Perf neutral-to-better**: benchmark free 3.95→3.83 ms, gravity 14.44→14.54 ms per frame (the variant probes ran ~2× faster on overcrowded lakes; the 33-gear benchmark is within noise)
