# gpu.1 phase 2 compute worklog

plan id: gpu.1 (plan-gpu.1.md) phase 2 — particle integration + contacts on WebGPU compute; CPU path
stays fallback and golden reference, parity within stated tolerance on seeded fixtures.
changed: particles.js (feature: particlesStep split into preStep — recolor/fade/age/lifetime/OOB,
CPU-owned index rules — and physics, value-only substeps; particles.epoch on spawn/remove/reset/physics;
particles.sync copies readback fields and invalidates the hash).
changed: gpu.js (feature: gpuSimWGSL compute module — clearHeads/buildList/integrate/transferLayer/
contactsAccum/contactsApply/walls; sim params/gears/contour/upload buffers; gpu.stepMaterial =
preStep → upload → dispatch → copy → await mapAsync → sync, with epoch-conflict discard; render
struct P grown to the shared 48-byte record; gpuWriteParticles deleted, present binds simBuffer).
changed: simulation.js (fix: async frame awaiting gpu.stepMaterial between tools and sound; next rAF
scheduled only at the end, so exactly one frame is in flight).
changed: AGENTS.md (owner map: gpu.js compute step, simulation.js await, particles.js sync).
changed: tests/gpu-browser.js (feature: checkSimParity — flat free orbit, tooth-band ray-cast orbit,
gravity pile as sorted-radial spread, random-layer smoke; per-page usedGpu assertions so a silent
fallback fails instead of passing trivially).
validation: npm test 162/162; naga offline — material/tone/sim WGSL valid; gpu-browser: free
mean/max 0.0000 px, teeth 0.0001 px, gravity radial mean 0.365 max 3.776 px (tolerance mean<1
max<5), glass 0.077 / opaque 0.034 unchanged, particles+fallback pass; particles, workspace,
browser-smoke pass.
decisions: CPU arrays remain the source of truth — retirement/spawn/FIFO stay on CPU (preStep runs
before every upload), compute mutates values only; an epoch bump during the awaited readback discards
the download so DOM mutations during the ~1 ms gap cannot be overwritten.
decisions: contacts are Jacobi (thread owns pairs j>i) with summed fixed-point deltas (scale 1024,
i32 atomics); gravity layer transfer and walls run as GPU passes with CPU-equivalent guards; layers
'random' has no cross-backend RNG parity by design — fixtures pin 'top'/'gravity'.
pitfalls: the pair impulse initially wrote the position delta slots too — a ~130 px one-step teleport
the moment the wall pass engaged (naga cannot see wrong slots; bisect by dispatch and diff per-step
snapshots); WGSL reserves `meta` and `target`.
next: phase 3 (ink material in compute) per plan-gpu.1.md; manual HDR-display pass still pending.
