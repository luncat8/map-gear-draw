# save.2 worklog

plan: archive/plan-save.2.md

changed:
- hdr-view.js — new owner: saved-file HDR preview (MPF/XMP parse, decode views on its own WebGPU device, 2D fallback)
- hdr-gainmap-plugin.js — deltas: showUI() on-demand full menu, MPF secondary entry attribute 0x030000 (both entries now)
- save.js — feature: menu items "Preview saved HDR file…" and "HDR plugin menu"
- index.html — feature: drawer "Open HDR .jpg" + hdr-view.js script tag, hint reworded
- main.js — feature: hdrView.init() boot
- style.css — feature: #hdr-view-panel block
- package.json, tests/hdr-view-browser.js — feature: test:hdr-view round-trip suite
- experiments/hdr-file-probe.js — new: saved-bytes container dump + spec reconstruction check
- AGENTS.md, plan-roadmap.md, archive/plan-save.2.md — docs

validation:
- npm run test:hdr-view: open pass views=4 headroom=pass legacy-note=pass plain-rejected=pass plugin-menu=pass
- experiments/hdr-file-probe.js: xmp 0…2.764 stops, MPF 2 images, gain at primary EOI, reconstruction maxLinear 6.79 vs 1.00 SDR
- npm test 193/193; npm run test:save unchanged (67KB png, 45KB hdr, 2.76 stops); npm run test:gpu parity unchanged (glass 0.071, opaque 0.034)

decisions:
- the saved file was never wrong: probe proves spec-valid container with the full pop; the missing piece was a decode
  preview, so the feature is a viewer, not a re-encode. Reported to the user with that diagnosis.
- decode lives in the app (hdr-view.js), not the vendored plugin: the plugin has no file-open path and its editor is
  for authoring; a viewer is a host feature. Own device per findings (never steal the app's).
- extended-sRGB canvas for the HDR view: the encode step outputs extended values exactly like the stage canvas,
  so >1.0 pops on HDR displays; screenshots on SDR clamp them by construction.
- MPF attribute fixed in the vendored builder and the viewer notes legacy files instead of refusing them: measured
  Chrome decoding attrs-0 files identically, so old saves stay usable; the note covers strict parsers.
- SDR proof pins the Reinhard shoulder at 1.0 (upstream's version maps into [0..headroom], an HDR-preview semantics);
  headroom stays in the uniform for future use of the fs_present-style switch.

pitfalls:
- copyExternalImageToTexture destination needs RENDER_ATTACHMENT usage (Dawn presents internally); TEXT_BINDING|COPY_DST
  validation-fails the copy and the canvas silently draws nothing. findings entry.
- MPF secondary offsets are relative to the MP Endian (TIFF) field start, not the file start; primary offset is 0.
- headless repro env: LD_LIBRARY_PATH=/tmp/al2023/lib:/tmp CHROMIUM_PATH=/tmp/chromium VK_ICD_FILENAMES=/tmp/vk_swiftshader_icd.json
  — without the ICD the device dies ("external Instance reference") and save.ready() stays false.

next step suggestion: ISO 21496-1 binary-metadata read support in the viewer (Apple/phone exports), and upstream
the showUI/MPF-attr deltas to HDR-gainmap-toys.
