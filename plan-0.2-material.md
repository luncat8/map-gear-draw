# 0.2 material

Gear-local paint, additive display, overlap transfer and fade. This subject includes a minimal press-and-drag brush so it is usable before ui.1; ui.1 replaces that temporary input, not the ink API.

## storage and painting

- Each gear owns a 160 x 160 Float32 RGB texture over local [-r, r]², masked to its disc. Values are nonnegative linear-light material density, not alpha or display RGB. Color-picker sRGB values are converted to linear before painting. Paint adds density; do not clamp stored channels to 1, so bright material and transfers are not silently lost.
- World-to-local uses rotation by -angle around the center; local texture rotates with the gear. `ink.paint(gear, worldX, worldY, brush)` adds the brush kernel times linear color and flow. Cache the integrated RGB amount per gear, weighted by texel world area and disc coverage; update it on paint, transfer, fade and fill. Empty means total amount below a documented small tolerance. Recompute for tests to catch cache drift.
- Supply a simple fixed soft green brush and temporary pointer input here; paint only the topmost disc under a press. Later input owns selection and tools own kernel generation.

## simulation

- Fixed real-time steps at 1/60 s; simulated dt = step * timeScale. Subdivide simulated steps if necessary for bounded transfer and rotation, and cap accumulated real time after a long pause to avoid a catch-up spiral. timeScale 0 freezes rotation, transfer, fade and tool animation. Fade multiplies material by exp(-simulatedDt * ln(2) / halfLife); halfLife 0 disables fade.
- Rebuild positive-area overlap pairs when layout changes, including concentric pairs. Ignore tangencies. Transfers operate on co-located areas in world space, mapped through each gear's current angle. Process pairs in stable id order, with no negative channels.
- Default empty mode: when exactly one gear is empty, initiate a directed pair session from the nonempty gear. Continue it after the first transfer until there is no positive source-to-target difference in their overlap, or the pair/layout is removed. A session moves only from its original source, never reverses; a later session can start when one whole gear is empty again. This avoids a one-step freeze while limiting exchange to initially empty receivers.
- Level mode: exchange in either direction according to the local density difference. Both modes use a time-based fraction `1 - exp(-transferRate * simulatedDt)`; rate is per simulated second, not per frame. For every transferred region subtract and add equal RGB * world area. Rasterization must account for different texel sizes, rotation, clipping and multiple samples to the same texel; no writes outside disc masks. Cache totals reflect actual writes. Paint, fade and explicit fill are the only allowed sources/sinks.
- A reference implementation may intersect source and destination texel footprints inside the overlap and transfer by intersection area, using preallocated scratch and bounded work; an optimized approximation is acceptable only if its conservation and visual error are measured against that reference. Do not assume one local pixel maps to one pixel on the other gear. Establish and document a resolution/step budget before optimizing; never block the UI indefinitely for the default scene.

## display

- Sum visible gear ink in linear light in a common screen-space accumulation buffer, then apply exposure and tone mapping once to the sum and convert to sRGB for Canvas 2D. Per-gear tone mapping followed by Canvas `lighter` is not equivalent and can clip or shift hue; it is not the conservation guarantee. For opaque discs define a consistent z-order occlusion mask; in glass mode all gear ink contributes. Draw rims and highlights after ink.
- Modes: clamp, or Reinhard c*exposure/(1+c*exposure), default exposure 1.6. Both display to 8-bit SDR; hue preservation and exact brightness through redistribution are approximate after rasterization, tone mapping and quantization, not HDR. Avoid per-frame allocations where practical; measure frame time for default and maximum supported settings.

## ownership and settings

- ink.js owns buffers, totals, stamping, transfer and fade; render.js owns accumulation and presentation. Remove temporary input when input.js takes ownership. tools.js later supplies brush kernels and fill.
- Defaults: ink.tex = 160, ink.redistMode = 'empty', ink.transferRate = 0.5 per simulated second, ink.fadeHalfLife = 0 seconds; render.toneMap = 'reinhard', render.exposure = 1.6.

## validation

- Automated: transforms round-trip; cached totals match recomputation; transfer conserves each RGB integral within a stated numerical tolerance with different radii, angles, partial pixels, multiple overlaps and both modes. Test empty-session continuation, no transfers at rim tangencies, transfer across concentric overlaps, positivity, fade half-life, fixed-step/timeScale behavior and additive sum before tone mapping.
- Manual: paint while spinning and verify ink travels with the surface. An empty overlapped neighbor gradually receives color; the shared lens has no obvious brightness jump. Level mode exchanges both ways. Pause and fade work. Compare hot overlaps in clamp and Reinhard; check glass and opaque layering. Record frame time at default settings and behavior at the supported limit.
