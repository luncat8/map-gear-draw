# Agent findings, pitfalls and skills

## Reading files from an arbitrary commit

The sandbox allows only github.com, api.github.com and codeload.github.com. To read files from a
commit that is not checked out, use the contents API (`/repos/<owner>/<repo>/contents/<path>?ref=<sha>`,
base64 `content`) or the codeload tarball; `curl https://raw.githubusercontent.com/...` fails with
SSL error 35.

## Chromium NSS libraries in minimal sandboxes

The `@sparticuz/chromium` npm package includes `al2023.tar.br` with NSS libraries. When its Chromium
executable reports missing `libnspr4.so`/`libnss3.so`, inflate that archive with the package's `inflate`
function and run Playwright with `LD_LIBRARY_PATH=/tmp/al2023/lib` and `CHROMIUM_PATH=/tmp/chromium`.
The package is only a local test aid; do not add it to runtime dependencies. Pitfall: in this sandbox
`inflate()` resolved to `/tmp/al2023` but left it empty, so the recipe does not reliably produce the
lib dir — `ls /tmp/al2023/lib` before relying on it, and fall back to node/stubbed-ctx validation when
the libs are absent rather than blocking on a broken browser run.

## WebGPU vs WebGL for a compute-heavy sim

WebGPU is the right GPU backend when the per-frame work includes a real simulation (particle
integration/contacts, per-pixel material ops) because compute shaders and writable storage buffers
express scatter/gather that WebGL cannot (no compute; render-to-texture ping-pong is awkward and
precision/draw-call bound). WebGL is only a rendering API here, so a WebGL middle tier would not
accelerate the sim and duplicates WebGPU rendering for a partial audience — prefer one GPU backend
(WebGPU) plus the always-present CPU fallback. Detect the backend by a successful
`adapter.requestAdapter()` + `requestDevice()`, never by the presence of `navigator.gpu`: the object
exists on machines whose driver/hardware returns null, so `navigator.gpu` alone lets through devices
that render nothing. WebGPU ships by default in Chrome/Edge, Safari 26 and Firefox 141+ (~84% of page
views) but desktop Safari is partial and Firefox still lacks Linux/Android, so a CPU fallback is a
primary path, not a contingency. Float `rgba16float` textures give true HDR additive (values above
1.0) with a tone-map present pass; WebGL2 float textures lack broad linear filtering, which breaks
the soft additive blending ink and particle dots need.

## Headless glyph fonts

Minimal containers ship almost no fonts, so unicode icon codepoints (⌖ ⇄ ↻ ◫ ✳) render as tofu
squares in headless screenshots while real desktops fall back to symbol fonts. Do not replace UI
glyphs because a sandbox screenshot shows squares — verify via aria-label/title assertions or a
font with coverage. In-page canvas drawing is unaffected.

## Per-gear ink sums saturate at the receiver

With the empty-gear rule, a painted gear that overlaps an empty one keeps its own buffer sum near
zero while a Living source feeds it: the drain forwards everything the step after it lands. Any
check that "ink is growing" must sum across all surfaces (or watch the feeding source's output),
never the painted gear alone.

## Driving the 180 ms draw gate in tests

ui.1's gate reads wall-clock time through the overridable `input.now` property. Node tests set
`input.now = () => clock` and step the clock instead of sleeping. Browser tests hover, then wait
200 ms before clicking: a click issued right after the hover move lands inside the gate and
intentionally paints nothing, which looks like a flaky test until the wait is there.

## Shared prototype scripts and browser caches

A shared model can be cached from an earlier prototype while a newer editor expects new methods
such as `sizeAt`. Version script/style URLs together in both prototype HTML entry points; bump
that version when changing their runtime contract. The brush-shapes browser regression primes
an aggressively cached model without `sizeAt`, then verifies startup and playback through the
versioned URLs. Do not hide this mismatch with a constant-size fallback.

## Preallocated contour buffers and fragment-only boot tests

When preallocating a `Float32Array` for polar contour vertices, an over-counted vertex budget leaves
trailing `(0, 0)` entries that draw radial spikes to the gear center without crossing a neighbor's
outer contour; assert `rootR <= hypot(x, y) <= outerR` for every vertex in geometry tests.
In Playwright, calling `page.goto(urlWithHash)` from a page already at the same document path only
changes the URL fragment without re-running boot scripts — open a fresh `browser.newPage()` to test
cold-boot hash restoration.

## Live graph edits, share tree invariants and paused UI feedback

`gearSnapshot()` originally looked up each child's parent edge with `link.b === item`, which only
holds while edges keep creation direction; re-rooting a merged tree in `gearConnect` flips existing
edges so `gearSnapshot` must match `{item.id, item.parent}` unordered, and `gearConnect(a, b)` must
re-root `b`'s component at `b` so `shareGearsValid` continues seeing `roots[group] === 1`.
Transient UI feedback such as `fillFlash` must decay on unscaled wall-clock `dt` in `render` rather
than `ink.step(dt * sim.timeScale)`, because Fill and random actions run while paused (`timeScale = 0`).
Contour ink masks must stay inside `outerR` (`0` outside) so unclipped additive `drawImage` never
bleeds a halo past the glass rim; optional rim-contact trickle couples boundary body texels across
the contact clearance instead of storing ink in an outer `SIL_PAD` band.

## Particle layers, occupancy and dense emission

Gear array order is render/picking Z order; `depth` is mechanical tree depth, and positive world Y is
physical down. Gravity walls must use pitch-radius circles in rendering, hit tests and containment,
without rebuilding tooth geometry. Projected particles on different Z layers must not collide.
Keep spatial hash chains position-based and filter by live carrier index: a layer transfer then changes
occupancy immediately without rehashing. Rebuild after movement/contact corrections. Insert accepted
emissions incrementally and reject occupied same-layer positions with bounded attempts; a count cap alone
still permits quadratic coincident clusters. World-space tangent velocity relaxation already produces
inertial roll-off: adding explicit centrifugal acceleration would double-count the same effect.

## FIFO retirement in a dense particle pool

Dense swap-removal does not preserve age order. Keep independent older/newer typed-array links and
remap both neighbors when the final dense slot moves. A renewed combine survivor must move to the
FIFO tail, otherwise it can expire again in the same retirement batch. With a valid spatial hash,
unlink both removed/moved indices before compaction, then reinsert the moved slot; rebuilding on
every at-cap emission turns cheap pool reuse into O(emissions × capacity) work.

## Position projection must be absorbed into velocity

A contact solver that projects overlapping particles apart without touching their velocities leaves
the approach speed intact: the next substep re-penetrates, and the projection pop renders as
multi-pixel jumps — a settled gravity pile boils at ~35 px/s with full-diameter overlaps while the
borders still hold, so the symptom reads as "dt instability" (jumps grow with substeps-per-frame)
rather than as a solver bug. After integrating, apply `v += n·correction/h` (PBD velocity update)
*before* any restitution impulse; the impulse then sees consistent velocities and only mops up
residual approach — near no-op in resting piles, still a fast-impact limiter. Applying the impulse
first and the projection second double-counts the separation and behaves like e≈1. With the substep
h bounded (`dt/ceil(dt·120)`), projection and velocity stay consistent across frame rates: frame
jitter becomes purely velocity-driven and scales linearly with dt. The math is per-pair and
allocation-free, so the WebGPU compute port carries it unchanged with `invH` as a uniform.

## Web Audio consent and rim topology

A group-change callback is not a complete topology signal: closing a rim cycle inside the same
mechanical group adds an edge without changing groups. Compare cached edge references while audio
is enabled; keep surviving voices and allocate/stop nodes only when topology changes. Smooth cached
parameter targets, normalize per-connection envelopes, and silence pause separately from a zero-Hz LFO.
Create/resume audio only from explicit Sound consent, never from shared state. A pending resume needs
an activation generation: a later mute/dispose must win over stale promise resolution or rejection.
Fade before suspending the context, and stop/disconnect retired oscillator chains after their tail.

## Active-material audio analysis

Use read-only summary APIs owned by ink/particles rather than reading another feature's buffers from
an audio file. Sum exact material at a bounded cadence: striding can miss narrow strokes or add
sampling noise as material moves between cells. Ignore dormant ink when particle mode is active, and
exclude airborne particles from gear voices. Measure per-gear deltas before combining rim endpoints,
otherwise redistribution can cancel out and sound inactive. Aggregate concentric stacks separately
from rim topology so painting a concentric child drives its parent's existing voice, not an extra one.
The 33-gear/4,867-particle benchmark supports ten-Hz exact analysis (2.187/0.045 ms per pass here).

## Range defaults must sit on the slider step

An `<input type=range>` snaps its value to `min + n*step`, so a default off that grid (0.25 with min/step 0.02)
displays and writes back a different number (0.26). Pick min/step so every default is reachable.

## Statistical material tests

Recolor and swap use Math.random. Assert invariants that hold for every sample (every converted texel is exactly
the tint, a swap keeps the multiset of texel values) or saturate the chance (rate·dt ≫ 1); asserting one fixed
texel was sampled is flaky.

## Preset gear probing and diff URL parsing

- `gears.regenerate()` rasterizes `ink.tex × ink.tex` masks inside `gearAttachGeometry`, which dominates runtime if called per preset during URL diffing. Memoize built-in preset gear snapshots and temporarily set `ink.tex = 1` when probing snapshot-only gears (`gears.snapshot()` never reads `.mask`).
- Live `item.tint` is a `Float32Array` in `[0..1]` paired with `item.tintStyle`, whereas `gears.snapshot()` serializes `[0..255]` integers. Always apply preset tints via `gears.setTint(item, rgb.map(c => c / 255))`, never raw assignment.
- Never parse URL diff fragments with `URLSearchParams`: it decodes `+` as space and corrupts values like `links=rims+axes`. Split on `&`/`=` and use `decodeURIComponent`.



## Temporary gear generation must replace containers, not restore their aliases

`gears.regenerate()` clears `items`, `edges`, `groups` and `actual` in place. A reference-layout probe
must install temporary containers before regeneration and restore the original references in
`finally`. Saving array references alone restores already-mutated containers, invalidating ink maps,
selected gears and Living targets. The mechanical connection container is `edges`, not `links` or
`cycles`; cycles are derived by `gears.snapshot()`. See `presetBuildGears` and export-preservation tests.

## WebGPU validation without a GPU

- WGSL can be validated offline with naga compiled to WASI: `npx naga-wasi-cli shader.wgsl` (extract the
  template string first). It catches unknown identifiers, uniformity errors (textureSample in non-uniform
  control flow) and type errors that would otherwise surface only as async pipeline errors in the browser.
- Host-side mistakes naga cannot see: a vertex `@location` input needs a `buffers` layout in the pipeline;
  a storage binding read in a fragment shader needs FRAGMENT visibility; a `vec3` pad aligns to 16 and grows
  a struct (use scalar pads to keep a 48-byte stride).
- Headless Chromium here (@sparticuz build) presents real WebGPU canvases on CPU when ANGLE runs on
  Vulkan: `--enable-unsafe-webgpu --use-angle=vulkan --enable-features=Vulkan,DefaultANGLEVulkan,VulkanFromANGLE`
  with `VK_ICD_FILENAMES=/tmp/vk_swiftshader_icd.json` (the ICD and `libvk_swiftshader.so` land in /tmp
  when the binary self-extracts). `--use-webgpu-adapter=swiftshader` alone gets a device but canvas
  presentation fails ("Could not find SharedImageBackingFactory ... WebgpuSwapChainTexture") and the
  device dies — that, not the adapter, was the old "device lost in milliseconds". Screenshots then
  carry GPU pixels, so GPU-vs-CPU frame parity is testable (`tests/gpu-browser.js`, ~90 s).
- The @sparticuz chromium needs its bundled libs: brotli-decompress `bin/al2023.tar.br`, untar, and run with
  `LD_LIBRARY_PATH=<untarred>/lib:/tmp CHROMIUM_PATH=/tmp/chromium` (the binary self-extracts to /tmp).
- Pin gear angles before comparing two page loads: frames run before the pause differ, and the notch
  marks alone push the frame diff past tolerance.
- When a CPU solver ports to compute with per-slot atomic deltas, keep the slots semantically split:
  a contact impulse that also lands in the position slot reads as a one-step multi-hundred-px
  teleport the moment the wall pass engages, while velocities stay plausible — naga type-checks
  atomics but cannot see wrong slots. Bisect by dispatch (walls off / contacts off) and diff
  per-step snapshots of all particles to find the first diverging frame; also note WGSL reserves
  identifiers like `meta` and `target`, which naga reports at parse time.

## HDR additive material over a transparent stage

- Coverage alpha must follow brightness, like the 2D `lighter` composite (`alpha = max channel`).
  Setting alpha to 1 wherever material is "present" turns faint ink (leveling halos, fades, partial
  transfers) into an opaque near-black film over the stage background.
- Keep body coverage and light apart in the HDR target (alpha vs rgb): with a uniform body color per
  mode the tone pass can rebuild `bodyColor × coverage` and add tone-mapped light like `lighter`.
- A `rgba16float` canvas with `colorSpace: 'srgb'` and `toneMapping: {mode: 'extended'}` is
  extended-sRGB *encoded* (0.5 → 128, measured), not linear: the existing gamma-space tone curves pass
  through unchanged and only values above 1.0 use the HDR range. Premultiplied alpha composites over
  the page as expected (0.25 red at a = 0.5 over white → 191,128,128).
- Generalize each SDR curve with a white level H (`x / (1 + x/H)`, `min(x, H)`) so H = 1 is
  byte-identical to the CPU path; scale all channels by one ratio (peak or channel sum) so dense
  overlaps keep hue instead of going white.

## Stacking a second canvas in the stage

Giving stage canvases `z-index` lifts them above the absolutely positioned captions/empty-scene text, which then
intercept nothing but disappear under painted pixels — and the browser smoke click test failed. Keep z-index auto:
`#gpu-canvas` absolute first in DOM, `#gear-canvas` `position: relative`, overlays after them.

## The hidden attribute loses to author display rules

The UA sheet's `[hidden] { display: none }` has lower priority than any author rule that sets `display`
(`.color-row { display: flex }`, button grids), so `el.hidden = true` silently keeps the element visible.
style.css carries one global `[hidden] { display: none !important; }` near the base rules — use it, and
never re-add per-selector `[hidden]` patches or new `display:` rules will outrank them again.

## Nested gears: fix at point queries, not array order

A smaller gear fully inside a bigger one (deep-overlap Move drop, place tool) stays where the user
put it, but stack order (creation order) decides render/hit priority, so the inner gear can end up
unpickable under its container — selection, wheel speed and particle carriers all misfire. Do NOT
reorder gears.items: particle gearId stores the items index and ink surfaces key on the item. Give
nested pairs an "innermost wins" rule at every point query instead: inputHitGear (hover/click/wheel),
particlesCarrier top policy, a container-takeover skip in particlesGravityLayer, and no overlap pair
in inkRebuild when one extent disc fully contains the other. Full containment = distance + inner.r
<= outer.r on pitch radii; the gravity skip needs a distance > 1 exemption so coaxial stacks keep
their designed shared-interior exchange.

## Regenerate-while-paused leaves stale ink pairs (test fixtures must mark them dirty)

`ink.pairs` only rebuilds when `pairsDirty` flips (inkReset, reframe, UI handlers); `gears.regenerate()`
while `sim.timeScale === 0` replaces `gears.items` without touching ink, so pairs still reference the
boot-scene gears. The CPU path silently no-ops (surfaces keyed by new items, pairs read old ones); the
GPU path skips every pair on its slot lookup. Harmless in the app (nothing transfers while paused and
unpausing rebuilds), but a fixture that steps ink manually while paused must set
`ink.pairsDirty = true` after regenerating or GPU/CPU parity checks measure nothing on either side.

## WebGPU readback: never submit into a staging buffer with an unsettled map

`mapAsync` + `unmap` per readback is the only spec-legal GPU→CPU copy pattern (copying into a mapped
buffer is a validation error — the "persistent-map + onSubmittedWorkDone" shortcut is NOT legal WebGPU).
On impls that wedge map state after device errors the resubmit fails with "used in submit while pending
map" / "outstanding map pending" and, via the uncaptured-error handler, kills the whole backend. Guard
with an in-flight flag (skip the readback instead of resubmitting), unmap before discarding a
stale-epoch frame, and retry a failed map once on a fresh staging buffer before falling back. Label
buffers — the error message names the culprit. Also: a rejected `mapAsync` can leave the buffer
unmapped-but-wedged, so unmap defensively (it is a no-op when unmapped) before retrying.

## Debugging headless WebGPU failures: counters + timeline wraps

"GPU page uses WebGPU" passing does NOT mean the GPU path ran — a lazy pipeline build failure falls
back to CPU with `available` still true, so parity asserts pass trivially on CPU-vs-CPU. Keep step
counters in the backend (gpu.inkGpuSteps/inkCpuSteps) and assert gpu > 0 in the fixture. For interleaving
mysteries wrap `GPUBuffer.prototype.mapAsync` and `device.queue.submit` from the fixture to log a
timestamped timeline (start/ok/reject per label) plus stepInk entry/exit — it separates device-death
noise (map rejected with "external Instance reference no longer exists" 30ms in) from real races.

## Async material readback must validate CPU mutations, not just device lifetime

A GPU fallback epoch detects device loss, not Clear/Fill/paint/reset/reframe while `mapAsync` yields.
Keep a material-owned mutation epoch and snapshot ordered gear identities before awaiting readback;
check both before committing. Count-only checks miss same-size regeneration and gear reorder. Clear
must invalidate even an absent receiver surface, since pending transfer can create it. Preview-only
surface helpers should not advance the scene epoch. A map retry must retain the original backend
epoch and stop after device loss; never relabel old data with a fresh epoch. Use `finally` for unmap
on apply/discard/failure. Deferred map promises plus real ink mutators reproduce these races in Node
without an adapter (`tests/ink-gpu-readback.test.js`).

## Scatter transfers with shared destinations: sequential beats Jacobi + fixed point

Deferring the destination side of a transfer (Jacobi style, one thread per source) breaks when several
sources share one destination texel: the deferred moves each use the stale destination value, so shared
destinations overshoot and oscillate — and quantizing the deferred deltas to make them atomic (i32
fixed point) rounds differently per sharer, biasing the conserved total by tens of units per frame
(probe: -19.78/60 steps at scale 1024; still -0.65 at 16384; only 1M approaches tolerance). Direct
sequential updates in source order are exact and reproduce the CPU semantics bit for bit in f64; a
single thread over the pair maps (~70k channel moves per substep here) is still cheap. Reach for
atomics only when the destination side is independent per source (contact impulses), never for
conserved redistribution.

## Copying an ImageBitmap into a WebGPU texture

`queue.copyExternalImageToTexture` presents internally, so the destination texture needs
`TEXT_BINDING | COPY_DST | RENDER_ATTACHMENT` — with only the first two the copy
validation-fails on Dawn ("Destination texture needs to have CopyDst and RenderAttachment
usage"), the queue keeps rejecting later work and the canvas draws nothing. Measured on
SwiftShader headless; the error surfaces only on the console, not as an exception.

## MPF multi-picture offsets and attributes

- Secondary image offsets in an MPF index are relative to the MP Endian (TIFF) field
  start, not the file start; the primary entry's offset stays 0. Entry records are 16 bytes
  (attributes, size, offset, dependent-list) pointed to by tag 0xb002.
- Chrome (as of 2026-12) decodes Ultra HDR gain maps without checking the MP entry
  attribute word: files saved with attrs 0 (missing JPEG format bits 0x30000) render their
  full pop identically to attrs-0x30000 files. Fix the writer anyway — strict parsers do
  validate it — and let a viewer note legacy files instead of refusing them.

## Reproducing the HDR save chain headless

`npm run test:save` / `test:hdr-view` need the sparticuz chromium libs AND the Vulkan ICD:
inflate `node_modules/@sparticuz/chromium/bin/al2023.tar.br` (zlib brotliDecompressSync +
tar, the package's own inflate() leaves /tmp/al2023 empty here) and run Playwright with
`LD_LIBRARY_PATH=/tmp/al2023/lib:/tmp CHROMIUM_PATH=/tmp/chromium VK_ICD_FILENAMES=/tmp/vk_swiftshader_icd.json`.
Without the ICD the device dies ("A valid external Instance reference no longer exists"),
`gpu.reason` shows it, and `save.ready()` stays false — it looks like a save bug but is a
missing loader env.

## Ultra HDR from a composed screen (save.1)

- To save what an extended-sRGB canvas shows as Ultra HDR, author the gain map from the whole
  stack, not just the HDR layer: SDR base = the composed screen with the HDR layer clamped at
  1.0, HDR term = the same stack unclamped, gain = log2(linearLuma(hdr)/linearLuma(sdr)) per
  pixel, box-averaged at 1/4 res (save.js encode). The SDR denominator must run through every
  later overlay (2D rims, highlights) or those pixels lift twice on an HDR display.
- All 2D-canvas reads (`getImageData`, drawImage sources) are premultiplied: an unclamped
  float layer has to be written straight-alpha (rgb/alpha) for drawImage to re-premultiply it
  exactly, and overlay rgb must be multiplied by its alpha again when folded into a gain term.
- html `hidden` loses to any CSS `display` rule on the element; menu items hidden per frame
  need an explicit `[hidden]{display:none}` in the menu's own styles.
- A right-click menu owned by a feature file replaces a `contextmenu` preventDefault in
  input.js — keep the swallow with the menu so the menu can open.
- Playwright `waitForEvent('download')` must run concurrently with the trigger (Promise.all);
  a click that closes the menu and a save that fires inside the same handler still race the
  listener unless both start before the click.
