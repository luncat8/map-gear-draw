### 1. Default HDR preset on GPU HDR detection (`main.js`)
- Updated startup HDR auto-selection (`!restored && gpu.available && gpu.extended && gpu.headroom > 1`) from `'hdr-pop'` to `'custom-2'` (`hdr #2`), preserving share-link restores.

### 2. Why `HDR pop` (`hdr-pop`) became very slow — and fixes
Unlike `hdr #2` and `HDR 3` (which use `redistMode: 'swap'` on the CPU path), `HDR pop` is a settings-only preset whose merged defaults set `ink.redistMode = 'level'`, `fadeRandomHalfLife = 0`, `rimTrickle = false`, and `gearColor = false`, routing every frame through the WebGPU ink compute path (`gpuStepInk`) — including when applied on top of an active scene with many gears/living brushes:

1. **Single-thread GPU compute + per-substep CPU lens rebuilds (`gpu.js`, `ink.js`)**:
   - `transferPass` previously ran on a single GPU invocation (`if (gid.x != 0u) { return; }`), executing ~593k serial storage-buffer read-modify-writes per substep (up to ~2.37M/frame across 4 substeps) and triggering a frame-time death spiral (`dt` hitting the 4-substep cap).
   - Replaced with **coarse-texel grouped, gear-disjoint DAG-batched parallel compute** (`@workgroup_size(256)`): each thread owns one `(coarseTexel, channel)` and loops over its fine sharers in register with zero atomics and exact f32 parity with sequential `inkLevel`.
   - Added `ink.pairLens` (`ink.js`) to cache pose- and mask-keyed lens maps across all substeps of a frame and across stationary frames, and recorded all 1–4 substeps onto a single `GPUCommandEncoder`.
2. **Oversized `39.32 MB` un-ranged `mapAsync` staging copies & empty-scene work (`gpu.js`)**:
   - `gpuBuildInkPipelines` initialized `gpu.inkCapacity = 64` before `gpuEnsureInkBuffers` ran, causing first allocation to double to `128` gear slots (`39.32 MB`) and `target.mapAsync(GPUMapMode.READ)` with no range to serialize the full `39.32 MB` across WebGPU IPC every frame — even on an unpainted canvas.
   - Fixed initial `inkCapacity` (`0`), added early-outs when no ink is present or pairs have no overlap, packed touched gears into contiguous dense slots `0 .. dirtyCount - 1`, and switched `copyBufferToBuffer` + `mapAsync(GPUMapMode.READ, 0, bytes)` + `getMappedRange(0, bytes)` to transfer only active gear slots.
3. **Redundant per-frame `f32 → f16` conversions, texture uploads, and blank-quad overdraw (`gpu.js`)**:
   - Untouched gears are no longer marked `surface.dirty` on readback; sub-threshold faded residue (`< 1e-4`) snaps to `0`.
   - Replaced scalar `gpuToHalf` loops in `gpuUploadMask` / `gpuUploadInk` with a 512-entry exponent/mantissa LUT over `Uint32Array` views, and skipped `inkPipeline` blended quad draws and zero-to-zero `writeTexture` uploads for gears with no ink (`!entry.hasInk`).
4. **Preset switch mask re-rasterization (`gears.js`)**:
   - `gearApplyProfile()` now returns `{applied: true, moves: []}` without re-rasterizing 160×160 masks when the target profile/module/angle already match active geometry (cutting `presets.apply('hdr-pop')` from ~15.4 ms to ~1.7 ms), and removed a duplicate `gearAttachGeometry` pass in `commit()`.

### Verification
- `node --check *.js tests/*.js`
- `npm test` — 193/193 unit tests passing (including new tests in `tests/apply-profile.test.js`, `tests/ink-gpu-math.test.js`, and `tests/ink-gpu-readback.test.js`)
- `tests/browser-smoke.js` — desktop & mobile smoke suites passing
- `tests/gpu-browser.js` — WebGPU parity, HDR `(dynamic-range: high)` boot preset (`custom-2` / `hdr #2`), `hdr-pop` WebGPU compute execution, share-link preservation, and fallback checks passing