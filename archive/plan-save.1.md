# save.1 — image export: Ultra HDR JPEG and transparent PNG

status: implemented

## goal

Save the composed frame as an image. The HDR file carries the same pop an HDR display shows:
SDR base equals the screen, the gain map holds the light above SDR white. Works offline,
file:// friendly, one file out.

## sources

- HDR-gainmap-toys `plugin/hdr-gainmap-plugin.js` is vendored verbatim at the repo root.
  It patches `HTMLCanvasElement.getContext` before the app configures its swapchain, ORs
  `COPY_SRC | TEXT_BINDING` into the configure usage, copies the swapchain texture into a
  staging buffer on the next queue submit and decodes it (half-float aware, 256-aligned rows).
  Local deltas keep it usable headless: `init({autoUI: false})` skips panel/buttons/scan
  timers entirely, auto-init only runs from a `DOMContentLoaded` listener so a defer script
  can call `init()` first, and `srgbToLinearData` is exported.
- the Ultra HDR container (XMP hdrgm + GContainer, MPF APP2, SDR JPEG + gain-map JPEG) is
  built by the plugin's `buildUltraHDR`; metadata: `HDRCapacityMin = max(GainMapMin, 0)`,
  `HDRCapacityMax = GainMapMax`, offsets 0, no gamma (ISO 21496-1 defaults).

## availability

HDR save requires the extended float canvas AND headroom to pop into:
`gpu.available && gpu.extended && gpu.headroom > 1` (`save.ready()`), re-evaluated on every
backend/display change (`gpu.onChange` -> `save.sync`). Without it only the PNG items show.

## export composition

Both saves start from one plugin readback of `gpu-canvas` (premultiplied extended-sRGB
float) plus the 2D overlay pixels of `gear-canvas` (premultiplied straight 8-bit).

- PNG (transparent): material layer converted premultiplied -> straight, alpha clamped to
  1, then the 2D overlay is `drawImage`d over it. Empty pixels stay empty.
- Ultra HDR JPEG (what-you-see): three layers in encoded sRGB space —
  1. backdrop (mirror of `.stage`: base fill, radial highlight, dot pattern at devicePixelRatio),
  2. material over it (premultiplied over; the SDR rendition clamps the material at 1.0,
     the HDR screen keeps it unclamped),
  3. the 2D overlay on top.
  The gain map is `log2(linearLuma(hdr) / linearLuma(sdr))` per pixel, box-averaged at
  1/4 resolution, normalized to [GainMapMin, GainMapMax] stops. The SDR denominator runs
  the full overlay stack so rims and highlights lift equally on an HDR display.
  Base quality 92, gain quality 85.

## UI

- canvas right-click menu (`#save-menu`): "Save HDR image" (gated) + "Save image (PNG)";
  clamped to the viewport, dismissed by click-outside, Escape or activation; the canvas
  swallow is owned here, so input.js keeps no contextmenu handler.
- drawer "Save & share": `Save HDR .jpg` (same gating) + `Save PNG` beside the preset
  file actions; progress and results go to `#share-status`.
- downloads: `map-gears-hdr.jpg`, `map-gears.png`.

## validation

- L0 node --check on touched files.
- `npm run test:save` (headless SwiftShader WebGPU): COPY_SRC patched into the swapchain
  usage, menu gating at headroom 1 vs 4, menu-driven PNG (signature, width, RGBA color
  type), HDR file structure (SOI, MPF, gain map JPEG after the primary EOI, XMP
  GainMapMax carries the authored pop), no page errors.
- `npm run test:gpu` parity unchanged (the usage OR must not alter present).
- manual on a real HDR display: pop in the saved JPEG matches the screen (open in Chrome),
  PNG re-imports with empty background intact.

## manual pass list

- right-click menu on the canvas opens inside the stage and never paints a stroke.
- save while paused still produces the current frame.
- SDR display: no HDR item anywhere, PNG still offered.
- CPU fallback (?forcecpu=1): PNG is the 2D canvas, no HDR item.
