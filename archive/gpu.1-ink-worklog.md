# gpu.1 phase 3 ink compute worklog

plan id: gpu.1 (plan-gpu.1.md) phase 3 — ink material in compute; CPU path stays fallback and golden
reference, deterministic ops only (level transfer + exponential fade) on the device.

changed: ink.js (feature: expose extent/lensMap/rimMap so the GPU step builds the same contact maps the CPU path uses — parity by construction).
changed: gpu.js (feature: gpuInkWGSL — fadePass/transferPass/applyDelta; per-gear f32 storage + i32 atomic delta at scale 1024; gpu.stepInk = buildStep → dispatch → readback; lazy pipeline build in its own error scope so a WGSL failure degrades only GPU ink; gpuSteps/cpuSteps counters; readback: in-flight guard, stale-epoch unmap, failed-map retry on a fresh staging buffer).
changed: simulation.js (feature: particles off routes the material step to await gpu.stepInk).
changed: tests/gpu-browser.js (feature: checkInkParity — seeded 2-gear level fixture, sequential pages, device-executed assert (gpuSteps>0), exchange, conserved totals, frame diff; fix: ink.pairsDirty after regenerate-while-paused — stale boot-scene pairs otherwise no-op BOTH backends).
changed: tests/ink-gpu-math.test.js (feature: plain-Node replica of the WGSL math matches ink.step on overlapping discs — mean<0.01/max<0.06, fade exact).
validation: node --check touched; npm test 173/173. gpu-browser unverifiable here: sandbox WebGPU dies mid-run (device lost mid-map; stashed baseline reproduces); prior env numbers stood at glass 0.077 / opaque 0.034.
decisions: swap/recolor/random-fade/rim stay CPU via guards; empty/rim drains deferred (per-substep totals readback); lens maps stay CPU (same ink.lensMap); no per-frame staging allocation in healthy paths.
pitfalls: in findings-pitfalls-skills.md — stale pairs after regenerate-while-paused, never submit into an unsettled-map staging buffer, assert gpuSteps>0 or parity passes trivially via silent CPU fallback.
next: rerun gpu-browser on a live WebGPU browser for the ink parity numbers; then HDR manual pass or hex.1.
