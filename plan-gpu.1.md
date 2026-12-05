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
- One backend interface, two implementations: `gpu.present`, `gpu.stepMaterial`, `gpu.resize`,
  `gpu.reset`. The CPU implementation is a thin adapter over the current `render.draw`/`ink.step`/
  `particles.step` paths so callers do not branch on backend at every site.

## data mapping

- **Ink**: each gear's `ink.surfaces` entry already owns a `tex × tex` `Float32Array(tex*tex*3)`
  (RGB, premultiplied-ish additive) plus a contour mask. Map the RGB channels to an `rgba16float`
  texture per gear (RGBA to keep the format renderable; alpha reused for the contour mask so a single
  texture carries both). The CPU path's offscreen-canvas `drawImage` composite is replaced by a
  fullscreen additive blend of each gear texture in Z order into an HDR accumulation target. The
  contour mask (zero outside the silhouette) is baked into the texture, matching the CPU path's
  "hard zero past the rim, no clip needed" rule.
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

- Accumulation target is a float texture (`rgba16float`), additive (`lighter`) blending, one fullscreen
  quad per gear in Z order for ink, then particles as additive points (or a point-sprite pass).
- Tone mapping runs as the final present pass from the HDR target to the canvas: the existing
  `renderTone` modes (hue / reinhard / clamp) and exposure are ported to a WGSL fragment shader so
  the GPU and CPU paths produce the same tone-mapped output. The HDR-only "color pops above 1.0" is
  the visible difference: on the GPU path, dense overlaps may exceed 1.0 in the accumulation buffer
  before tone mapping, then fold back per the chosen curve; on CPU they clamp at 1.0 as today.
- Disc bodies join the material pass on the GPU path: each gear quad samples its contour mask
  (`item.mask`, same `ink.tex` grid as the ink) and blends source-over (opaque fill, 0.05 white in
  glass mode, none in gravity mode) before ink and particles add on top. HDR alpha carries coverage
  (body alpha, ink/particle presence with `max`), and the tone pass writes premultiplied output with
  alpha = max(coverage, brightest tone-mapped channel).
- Two stacked canvases: `#gpu-canvas` (WebGPU present, behind, no pointer events) and `#gear-canvas`
  (Canvas2D overlays, input target). DOM order — not z-index — keeps the stage captions above both.
  The GPU canvas copies the 2D canvas's device-pixel size each frame; WGSL `toScreen` mirrors the
  camera world→screen transform so both layers register exactly.
- Particle modes mirror the CPU path: the ink pass is skipped while particles replace the painted
  material. Ink/mask textures are rgba16float, uploaded (half-float converted) only when a surface
  is dirty or a mask changes; per-gear textures are created on first sight and destroyed when the
  gear leaves `gears.items`.
- Gear rims, connection overlays, hover/selection highlights, fill-flash rings, brush preview and the
  full marker remain Canvas2D, drawn over the GPU present. They are low-overlap UI and must not
  force a CPU readback of the HDR target (no `getImageData`-style stall in the frame).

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
  loss (also while init is still awaiting) or a present exception switches to CPU for the session:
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
- gui.js + index.html — optional backend status readout and the `gpu.forceCPU` dev toggle.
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
- Real-browser: WebGPU present path and forced-CPU path both boot, paint, fill, toggle modes and
  share without errors.

Manual pass:
- On a WebGPU machine: paint/fill/random actions feel smooth at the top particle limit; dense
  additive overlaps show HDR pop above 1.0 under the chosen tone map; toggling tone-map modes and
  exposure changes the look as on CPU.
- Force CPU (dev toggle): identical look and behavior to the current app, no HDR pop.
- Resize, regenerate, attach/detach, profile edits, clear, share and a fresh link on both backends:
  no stale material, no backend switch mid-session, no readback stalls.
- A WebGPU-capable machine that falls back (simulate via the dev toggle / blocked adapter) shows the
  reason and still works fully on CPU.

## next

Phase 1 (render) is in place. Run its manual pass on a real WebGPU machine (headless sandboxes
expose a SwiftShader adapter whose device is lost immediately, so only the fallback path is
automated there), add a GPU-vs-CPU frame parity check on such a machine, then start phase 2
(particle integration + contacts in compute). The deferred
`hex.1` slot storage and ring-only material area remain independent subjects.
