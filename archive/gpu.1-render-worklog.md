# gpu.1 phase 1 (render) worklog

plan id: gpu.1 (plan-gpu.1.md), phase 1 — HDR material composite + tone-map present.
changed: gpu.js — feature: new owner; WebGPU init with validation error scope, rgba16float HDR target, body/ink/particle material pipelines + tone pass (WGSL), half-float mask/ink upload, gpuFallback (hide canvas, re-dirty surfaces, onChange).
changed: render.js — feature: renderDraw calls gpu.present(); on success draws only 2D overlays (rims/notch, links, highlights, flash, preview, full marker); renderDisc drops its fill when the GPU owns bodies.
changed: index.html/style.css — feature: #gpu-canvas behind #gear-canvas, gpu.js load before tools.js, backend readout + Force CPU checkbox; main.js — wiring: ?forcecpu=1, gpu.onChange = gui.backendStatus, gpu.init; gui.js — feature: guiBackendStatus, force-cpu reload toggle.
changed: tests/gpu.test.js — new: half-float bits/round-trip, tone parity with renderTone (3 modes × 4 exposures), CPU status before init, fallback contract.
validation: L0 node --check all touched; npm test 158/158; naga WGSL validation both modules pass; browser smoke file desktop+mobile pass, workspace pass, particles pass; sound-browser times out identically on the base commit (headless audio, pre-existing).
validation: browser probe with SwiftShader WebGPU: init succeeds, device lost at ~0.7 s, fallback renders; frame vs ?forcecpu=1 differs in 48/60000 samples (readout text only).
decisions: bodies move into the GPU material (mask-sampled, source-over) so ink adds over an opaque disc in one HDR target; tone output alpha = max(coverage, brightest channel) keeps premultiplied output valid.
decisions: fallback is permanent per session (plan: no backend switch mid-session); naga-wasi-cli not added as a dependency (unvetted 0.1.0 package) — used ad hoc, recorded in findings.
pitfalls: z-index on stage canvases hid the captions and broke the smoke click test; draw(6, 1, 0, i) — a fifth argument is silently ignored.
next: manual pass + GPU/CPU parity on a real WebGPU machine, then gpu.1 phase 2 (particle compute) or device listening/tuning.
