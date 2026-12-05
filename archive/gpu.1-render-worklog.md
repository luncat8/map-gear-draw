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

## gpu.1 phase 1 fixes + real HDR output

plan id: gpu.1 (plan-gpu.1.md), phase 1 review + HDR.
changed: gpu.js — fix: HDR alpha = body coverage only, tone alpha = min(1, cover + max(t)) (faint ink was opaque black: Level both ways, fade, Fill empty gear); fix: opaque mode interleaves body+ink per gear; fix: dirty surfaces always upload (total drift no longer leaves stale textures); feature: rgba16float canvas + extended tone mapping, headroom H (4× on `dynamic-range: high`, follows the query), curves generalized with H, peak curve for particles, AA particle sprites, r16float masks, preallocated pass descriptors, uncaptured-error fallback; removed unused gpu.reset/resize from the interface.
changed: render.js — fix: on GPU opaque discs punch out earlier 2D rims (destination-out), matching CPU occlusion. gui.js — feature: HDR headroom slider + readout `GPU · WebGPU HDR n×` / `SDR`.
changed: tests/gpu.test.js — tone parity at H = 1, HDR hue/ratio invariants, status strings; tests/gpu-browser.js — new real-WebGPU parity/fallback test (`npm run test:gpu`).
validation: npm test 159/159; test:gpu glass mean=0.077 over=0.00008, opaque mean=0.034 over=0.00008, particles+fallback pass; same test on base 7769d27 fails (mean=2.81 over=0.066); browser-smoke/workspace/particles pass on CPU; browser-smoke also passes with WebGPU live.
decisions: body color is uniform per mode, so the HDR alpha carries body coverage and rgb carries light; the tone pass composites like `lighter`, keeping SDR byte-identical to CPU at H = 1.
decisions: extended canvas values are sRGB-encoded (measured 0.5 → 128), so curves pass through unchanged; headroom is a device setting, not share/preset state.
pitfalls: `--use-webgpu-adapter=swiftshader` cannot present canvases — ANGLE-on-Vulkan + SwiftShader ICD can (findings).
next: manual pass on a real HDR display (headroom default, overlap pop per tone map), then gpu.1 phase 2 particle compute.
