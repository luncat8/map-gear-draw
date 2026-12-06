# save.2 — saved-file HDR preview: open and decode an Ultra HDR JPEG in-page

status: implemented

## goal

Close the save loop. The exported `map-gears-hdr.jpg` carries its HDR pop only where a
decoder meets three conditions at once — spec-valid container, gain-map-aware app, HDR
display. On anything else it silently shows the SDR base, which reads as "wrong tone map".
The app therefore previews the file's own decode: open any Ultra HDR JPEG and inspect what
each class of viewer will show, without an HDR display and without leaving the page.

## viewer (hdr-view.js)

- Container parsing stays off-GPU: JPEG segment walk for the base APP1 XMP (`hdrgm:*`
  decode metadata: gainMapMin/Max, hdrCapacityMin/Max, offsets, gamma), MPF TIFF parse
  (0xb001 count, 0xb000 attributes, 0xb002 child IFD with 16-byte entries) to locate the
  gain map image; secondary offsets are relative to the MP Endian (TIFF) start. Base
  image = everything before the gain map's byte offset.
- Decode mirrors ISO 21496-1 / Ultra HDR v1: rec = gain^1/gamma, log boost = mix(min, max, rec),
  weight W = clamp((headroom - capacityMin)/(capacityMax - capacityMin), 0, 1), pixel =
  (srgbToLinear(base) + offsetSDR) * 2^(boost·W) - offsetHDR. Headroom slider 1–16 drives W.
- Own `requestAdapter/requestDevice` (never the app's gpu object); preview canvas is
  `rgba16float` extended-sRGB like the stage canvas. Views: HDR decode (encoded,
  may exceed 1.0), SDR base (raw base JPEG), Gain map, SDR proof (Reinhard shoulder
  pinned at 1.0 — the SDR rendition of the same decode). No adapter or failed setup
  falls back to 2D drawImage of base/gain (HDR decode and proof unavailable there).
- Diagnostics: non-JPEG, missing hdrgm XMP and missing MPF gain map each state why in the
  panel; a gain MP entry whose attribute word lacks the JPEG format bits (0x030000) gets a
  "legacy" note — files saved before save.2 have attrs 0; verified on device that Chrome
  headless decodes them identically, the note warns about strict parsers only.

## plugin deltas (vendored hdr-gainmap-plugin.js)

- `showUI()` boots the full menu (button, panel, canvas list, editor) on demand for hosts
  that run `init({autoUI: false})`; exported.
- The MPF secondary entry attribute now carries 0x030000 (two primary-image bits were
  already there; the format bits were missing). New files are strict-parser clean.
- Also exposed via the save menu as "HDR plugin menu" so the upstream capture/editor flow
  is reachable without auto-UI.

## UI

- Drawer "Save & share": `Open HDR .jpg` next to the save items (not gated — previewing
  works on any display).
- Canvas right-click menu: `Preview saved HDR file…` (file picker) and `HDR plugin menu`.
- Panel: preview canvas, view buttons, headroom slider, one-line metadata (stops, capacity,
  gamma, image sizes, MPF count), status line.

## validation

- L0 node --check on touched files.
- `npm run test:hdr-view` (headless SwiftShader WebGPU): save → open round trip, MPF attrs
  0x30000, metadata line, all four views, headroom slider, legacy-attr file opens with note,
  plain JPEG rejected with reason, plugin menu opens with canvas list; no page errors.
- `npm run test:save`, `npm test` (193/193), `npm run test:gpu` parity unchanged.
- screenshots: all four views render (gain map disc over the painted gear, proof shoulder).

## manual pass list

- Open the just-saved file: HDR decode pops on an HDR display; SDR base/proof match what
  SDR viewers show; gain map is black with a bright disc over painted light.
- Headroom slider at 1 flattens the decode to the base; at 16 it lifts fully.
- Open a phone/HDR-Tools photo: legacy ISO files (binrary ISO 21496-1 metadata, no hdrgm
  XMP) are out of scope — the panel says why.
- GPU-less machine or blocked adapter: base/gain still preview via 2D fallback.
