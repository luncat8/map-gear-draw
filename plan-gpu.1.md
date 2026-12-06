# gpu.1 GPU engine with CPU fallback

Move the per-frame work that the CPU path now does in JS — additive HDR ink compositing, particle
dot rendering, and the particle integration/collision and per-pixel ink operations — onto the GPU
through WebGPU, with the existing Canvas2D/CPU path as the fallback wherever WebGPU is unavailable.
The visual result is identical (same tone-mapped output); the GPU path additionally keeps material
values above 1.0 in a true HDR buffer before tone mapping, so dense additive overlaps can pop beyond
the clamped 1.0 the CPU path is limited to.

## decision: WebGPU primary, CPU fallback — no WebGL middle tier

WebGPU ships by default in Chrome/Edge, Safari 26 and Firefox 141+ (roughly 84% of page views fully
support it), but real coverage is narrower than the version numbers: desktop Safari is partial
(works from macOS 26, off on macOS 15), Firefox still lacks Linux and Android, and Chrome on Linux
rolls out per-driver. Capability detection is therefore mandatory and must test a successful
`requestAdapter()`, not the presence of `navigator.gpu`, because the object exists on machines whose
hardware or driver will not hand over an adapter.

WebGPU is chosen over WebGL because it has a **large, structural advantage for this specific
project**, not a marginal one:

- **Compute shaders.** The project's heaviest per-frame work is the particle simulation (up to
  20,000 particles: integration, spatial-hash contacts, gravity layer transfers, retirement) and the
  per-pixel ink operations (redistribution, fade, recolor, swap). WebGL has no compute; the only
  GPU-ish path is render-to-texture ping-pong through fragment shaders, which is awkward, bound by
  draw-call and precision limits, and cannot express the scatter/gather the sim needs. WebGPU
  storage buffers (writable, large) and compute shaders express this directly. This is the dominant
  reason to go WebGPU: it accelerates the simulation, not just the pixels.
- **True HDR.** The deferred goal is additive color above 1.0. WebGPU float textures
  (`rgba16float`, with `rgba32float` where supported) hold HDR values natively; the tone map runs as
  a final present pass. WebGL2 can render to float, but linear filtering of float textures is not
  broadly available (`OES_texture_float_linear` is rare), which breaks the soft additive blending the
  ink and particle dots rely on. WebGPU sidesteps that.
- **Stateless pipelines and storage.** Per-gear ink and per-particle state map cleanly to storage
  buffers/textures; no WebGL global-state juggling or per-canvas context limits.

A WebGL middle tier is deliberately **not** built. It cannot deliver the compute acceleration that
motivates the GPU engine (it would only accelerate rendering), and maintaining a second GPU renderer
for a partial audience duplicates the WebGPU rendering work for a gain WebGPU already covers where
it exists. The honest split is one GPU backend (WebGPU) and one CPU fallback (the current, working
Canvas2D path). Where WebGPU is unavailable, users keep the current behavior; the GPU path is an
optimization, never a requirement for the product to function.

## capability detection

- On boot, attempt `navigator.gpu.requestAdapter()`; a resolved non-null adapter (then
  `adapter.requestDevice()`) selects the WebGPU backend. Any throw, null adapter, or device-limit
  rejection falls back to CPU. Detection runs once at startup and is recorded (`gpu.available`,
  `gpu.reason`) for an optional status readout; it never throws into the frame loop.
- Feature-detect the concrete formats the backend needs before committing: a float renderable
  texture format (`rgba16float`; prefer `rgba32float` when `textureFormat` reports it), storage
  buffer binding size (≥ the largest ink/particle buffer), and max storage buffer bindings. If any
  required feature is missing, stay on CPU rather than degrading silently.
- The CPU fallback is the default and always present. Switching backends mid-session is not supported
  in v1: pick at boot, then stay. A `gpu.forceCPU` debug/dev toggle (mirroring the common
  `forceWebGL` test pattern) lets the fallback be exercised on WebGPU machines during development.

## architecture

- New owner file `gpu.js` — owns backend selection, WebGPU device/pipeline/buffer lifecycle, the HDR
  compositing pass, the compute dispatches, and the CPU-fallback pass. `edit for: GPU backend, HDR
  pipelines, compute dispatch and fallback`. Add to the `index.html` script order after `ink.js` and
  `particles.js` (it needs their buffer contracts) and before `render.js`/`simulation.js` (which call
  into it).
- The existing modules keep their contracts and become backend-agnostic at the call sites that change:
  - `render.js` stops owning the additive compositing of ink/particles; it delegates the material
    composite + tone-map + present to `gpu.present(...)` when the GPU backend is active, and keeps
    its own Canvas2D composite on CPU. Gear rims, connections, highlights, fill-flash, the brush
    preview and the new full marker stay on the Canvas2D layer drawn over the GPU present (they are
    thin UI overlays, not the heavy per-pixel material).
  - `simulation.js` routes the per-frame material step: `particles.step` / `ink.step` dispatch to a
    GPU compute dispatch when active, and keep the CPU loop on fallback. The sim clock, pause and
    time-scale are unchanged.
  - `ink.js` and `particles.js` expose read/write access to their backing typed arrays for the GPU
    to bind as storage buffers, but keep their CPU algorithms intact as the fallback and as the
    reference the GPU compute is validated against.
- Backend interface: `gpu.present` (phase 1) and `gpu.stepMaterial` (phases 2-3). Per-gear GPU
  resources follow `gears.items` and `ink.surfaces` on their own (created on first sight, pruned when
  a gear leaves, cleared when its surface disappears), so no reset/resize call is exposed. Callers
  branch once (`gpu.available && gpu.present()`) and otherwise run the current CPU paths.

## data mapping

- **Ink**: each gear's `ink.surfaces` entry already owns a `tex × tex` `Float32Array(tex*tex*3)`
  (RGB additive energy). It maps to an `rgba16float` texture per gear (no filterable rgb16 format),
  the contour mask to a separate `r16float` texture. Ink data is already zero past the silhouette,
  matching the CPU path's "hard zero past the rim, no clip needed" rule; the mask drives the body.
  A dirty surface always uploads from its texel data — the running `surface.total` can drift slightly
  negative after drains and must never decide whether the texture refreshes.
- **Particles**: the existing typed arrays (`x, y, vx, vy, r, g, b, gearId, age, cooldown`) map
  1:1 to a packed storage buffer (one `Float32`/`Float64`-backed buffer, interleaved or strided).
  Compute shaders read it, integrate, resolve contacts via a GPU spatial hash (or a coarse grid
  pass), and write it back. Retirement/swap-compaction stays on the CPU side of the buffer (cheap
  index bookkeeping) unless a GPU scatter proves worth it; the FIFO links already live in JS.
- **Reuse, no per-frame allocation**: buffers, textures and pipeline objects are created once at
  setup and mutated in place; no `new`/object/string literals in the frame path (same rule as the
  CPU hot path). Device loss / context change recreates buffers from the authoritative CPU-side
  typed arrays, which stay the source of truth.

## rendering

- HDR target (`rgba16float`): rgb = additive light (ink, particles), alpha = disc-body coverage.
  Bodies carry no color in the target because their color is uniform per mode (glass white at 0.05,
  opaque rgb(10,12,16), none in gravity); the tone pass rebuilds `bodyColor × coverage`.
- Blends: body = coverage source-over in alpha and `dst × (1 − a)` on rgb, so an opaque disc hides
  light beneath it; light = rgb `one + one`, alpha untouched.
- Draw order mirrors `render.draw`: opaque ink mode interleaves body + ink per gear (later discs hide
  earlier ink); glass and particle modes draw all bodies, then all ink or the particle sprites.
  Particles are instanced quads with a one-device-pixel edge falloff (WebGPU has no point size).
- Tone pass: light `e` folds into the display headroom `H`, then composites like the 2D `lighter`
  op: `rgb = bodyColor × cover + t`, `alpha = min(1, cover + max(t))`. Alpha follows brightness, so
  faint ink (leveling halos, fades, partial transfers) stays translucent over the stage instead of
  turning into an opaque dark film. Curves, all equal to `renderTone` at `H = 1`:
  - hue `t = e / (1 + (r+g+b)/H)`; reinhard `x = e·exposure, t = x / (1 + x/H)` (above `H = 1`
    reinhard scales luminance only, one factor for all channels, so mixed hues survive the shoulder);
    clamp `min(e, H)`;
  - peak (particle modes, where the 2D path draws raw colors): `t = e · min(1, H / max(e))` — single
    particles unchanged, dense overlaps scale every channel by one ratio, so hue never drifts to white.
- True HDR output: the canvas is configured `rgba16float` + `toneMapping: {mode: 'extended'}` +
  premultiplied alpha. Its values are extended-sRGB encoded (0.5 shows as 128, as on 8-bit), so the
  SDR range is byte-identical to the CPU look and only values above 1.0 use the HDR display range.
  `H` defaults to 4× when `(dynamic-range: high)` matches and 1× otherwise, follows that media
  query, and is adjustable (HDR headroom slider, 1-6×; disabled without an extended canvas). It is a
  device setting: not in presets or share links. The backend readout shows `GPU · WebGPU HDR n×` or
  `GPU · WebGPU SDR`.
- Two stacked canvases: `#gpu-canvas` (WebGPU present, behind, no pointer events) and `#gear-canvas`
  (Canvas2D overlays, input target). DOM order — not z-index — keeps the stage captions above both.
  The GPU canvas copies the 2D canvas's device-pixel size each frame; WGSL `toScreen` mirrors the
  camera world→screen transform so both layers register exactly.
- Gear rims, connection overlays, hover/selection highlights, fill-flash rings, brush preview and the
  full marker remain Canvas2D, drawn over the GPU present. In opaque mode each disc first punches its
  silhouette out of the 2D layer (`destination-out`), so rims of covered gears stay hidden as on CPU.
  No CPU readback of the HDR target (no `getImageData`-style stall in the frame).
- Frame path is allocation-free apart from the browser's per-frame texture view: pass descriptors and
  the submit array are preallocated; stale gear entries are pruned only when the entry count exceeds
  the gear count.

## simulation on GPU (compute)

- Phase the compute work by cost/risk, each phase independently shippable and validated against the
  CPU reference:
  1. **Render** (HDR additive composite + tone-map present). Visual win, lowest risk, no behavior
     change to the sim. Ship first.
  2. **Particle integration + contacts** (free and gravity). The 20k-particle physics moves to
     compute; the CPU path stays as fallback and reference. This is the largest per-frame win.
  3. **Ink per-pixel ops** (redistribution drain, fade, recolor, swap). Port the per-texel loops to
     compute over the gear textures.
- Each phase keeps the CPU implementation as the fallback and the golden reference: GPU and CPU
  must agree within a stated tolerance on deterministic fixtures (seeded RNG, fixed scene, fixed dt),
  tested in node/browser.

## fallback

- The CPU path is the baseline and is never removed. When WebGPU is unavailable or a required feature
  is missing, `gpu.available` is false and every `gpu.*` call is a no-op passthrough to the existing
  Canvas2D / JS-sim behavior. The product is fully functional on CPU; the GPU path is transparent.
- No silent degradation: the chosen backend and (on fallback) the reason are recorded and exposed for
  a status readout, so a WebGPU machine that falls back is diagnosable.
- Pipeline validation runs inside a `validation` error scope at init; an invalid pipeline, device
  loss (also while init is still awaiting), an uncaptured GPU error or a present exception switches
  to CPU for the session:
  the GPU canvas is hidden, every ink surface is re-dirtied (the GPU path consumed `surface.dirty`)
  so the CPU image cache rebuilds, and `gpu.onChange` refreshes the readout.
- Dev toggle: the "Force CPU renderer" checkbox reloads with `?forcecpu=1`, which sets
  `gpu.forceCPU` before init.

## ownership

- gpu.js — backend selection, WebGPU device/pipeline/buffer lifecycle, HDR present, compute
  dispatch, CPU-fallback adapter.
- render.js — delegates material composite/present to gpu when active; keeps Canvas2D overlays.
- simulation.js — routes the material step through gpu.stepMaterial when active.
- ink.js + particles.js — expose buffer access for GPU binding; keep CPU algorithms as fallback and
  reference.
- gui.js + index.html — backend status readout, HDR headroom slider and the `gpu.forceCPU` dev toggle.
- share.js — unchanged (backend is a device capability, not scene state; no backend field in links).

## validation

Automated:
- Capability detection: resolves to WebGPU only on a real adapter; every failure mode (no
  `navigator.gpu`, null adapter, device rejection, missing float format) lands on CPU with a reason.
- Backend parity: seeded fixed scene + fixed dt, GPU and CPU produce the same tone-mapped frame
  within tolerance; particle positions/colors and ink texel sums match within tolerance over N steps.
- Phase regressions: render-only parity; particle sim parity (roll-off, top-stack occlusion, gravity
  transfer, cap/retirement); ink ops parity (redistribution, fade, recolor, swap).
- No per-frame allocation on the GPU hot path (buffer/texture/pipeline reuse); cold-load and
  resize behavior; fallback path exercises the full CPU app unchanged.
- Real-browser (`npm run test:gpu`): GPU vs forced-CPU frame parity on a paused scene with strong
  and faint ink, glass/hue and opaque/reinhard (mean delta < 0.5/255, < 0.1% pixels off by > 24);
  extended canvas accepted; particle mode presents through the GPU with HDR headroom; destroying the
  device falls back to CPU with the reason shown. Runs headless on SwiftShader via ANGLE-on-Vulkan.

Manual pass:
- On a WebGPU machine: paint/fill/random actions feel smooth at the top particle limit; dense
  additive overlaps show HDR pop above 1.0 under the chosen tone map; toggling tone-map modes and
  exposure changes the look as on CPU.
- On an HDR display: headroom defaults to 4×, the slider visibly trades highlight brightness; faint
  leveled/faded ink stays translucent; Level both ways, Fill empty gear and fade read like on CPU.
- Force CPU (dev toggle): identical look and behavior to the current app, no HDR pop.
- Resize, regenerate, attach/detach, profile edits, clear, share and a fresh link on both backends:
  no stale material, no backend switch mid-session, no readback stalls.
- A WebGPU-capable machine that falls back (simulate via the dev toggle / blocked adapter) shows the
  reason and still works fully on CPU.

## next

Phase 1 (render) and phase 2 (particle integration + contacts in compute) are in place (worklogs:
gpu.1-render, gpu.1-compute). Phase 2 keeps the CPU arrays as the source of truth: pre-step
bookkeeping (retire/spawn/FIFO) runs on CPU, compute mutates values only, and the awaited readback
re-syncs every frame; the parity fixtures in tests/gpu-browser.js pin free and toothed orbits at
<= 0.0001 px and the gravity pile at radial mean 0.37 / max 3.78 px against the stated mean<1 max<5
tolerance. Ink compute covers the deterministic subset described below; the remaining CPU-only
operations are open, alongside the manual pass on a real HDR display
(headroom feel, 4x default, HDR pop of dense overlaps per tone map). The deferred `hex.1` slot
storage and ring-only material area remain independent subjects.

## phase 3 — ink material in compute (incremental)

Shipped: GPU compute for the deterministic ops — exponential **fade** and **level** redistribution —
over a per-gear `f32` ink buffer (slot = index in `gears.items`), following the phase-2 pattern
(CPU arrays stay the source of truth; compute mutates values; awaited readback re-syncs each frame;
the ink-owned mutation epoch and ordered gear-identity snapshot discard readback after CPU edits or scene changes). The lens maps are built
CPU-side by the same `ink.lensMap` the CPU path uses, so the transfer is parity-by-construction; the
transfer pass runs one sequential thread over the pairs in CPU order applying each move straight to
both sides (the `inkLevel` math verbatim) — a deferred (Jacobi) coarse update overshoots whenever
several fine texels share one coarse texel, and quantizing those deferred deltas (i32 fixed-point,
scale 1024) biased the shared total by tens of units per frame. The sequential f32 form conserves
exactly and matches `ink.step` bit for bit in f64 (tests/ink-gpu-math.test.js). `gpu.stepInk` falls
back to the CPU `ink.step` for any stochastic or not-yet-ported op: `swap` mode, `gearColor`
recolor, random fade, or a `rim` contact pair.

Deferred to later increments (still CPU, same fallback): `empty`/`rim` redistribution drains (the
latched source/receiver state and the bilinear splat need per-substep readback of totals), and bringing
`swap`/`recolor` onto the device. The on-device check is `tests/gpu-browser.js -> checkInkParity`;
`tests/ink-gpu-math.test.js` validates the ported algorithm against `ink.step` in plain Node.

Readback uses a reusable staging buffer and retries a rejected map once on a fresh buffer only while
the original backend epoch/device is still live. The retry keeps the original epoch. The ink-owned
mutation epoch covers reset, clear (including a receiver without a surface), paint, fill, CPU stepping
and reframing; preview-only surface helpers do not invalidate scene material. Before applying results,
the readback checks that epoch and the ordered gear identities captured before awaiting the map. Any
mismatch discards the whole material result so CPU edits win. All mapped-result exits unmap in a
`finally` block, including application failure; transient retry buffers are also destroyed.
`gpu.inkGpuSteps`/`gpu.inkCpuSteps` counters distinguish executed compute from CPU fallback.
