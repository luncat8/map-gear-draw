# save.1 worklog

plan: archive/plan-save.1.md

changed:
- hdr-gainmap-plugin.js — vendored from HDR-gainmap-toys plugin/ (feature), deltas: autoUI opt-out, DOMContentLoaded-only auto-init, srgbToLinearData export
- save.js — new owner: readback compose (straight-alpha PNG, WYSIWYG gain map), canvas context menu, drawer actions, availability gating
- input.js — move: contextmenu swallow to save.js
- main.js — feature: save.init() boot, save.sync() on backend change
- index.html — feature: plugin+save script tags, drawer save buttons + hint
- style.css — feature: #save-menu styling
- package.json — feature: test:save
- tests/save-browser.js — new: headless WebGPU export checks
- archive/plan-save.1.md, archive/save.1-worklog.md — docs
- findings-pitfalls-skills.md — sandbox chromium libs, gain-map-from-screen recipe
- AGENTS.md, plan-roadmap.md — map + roadmap entries

validation:
- node --check on all touched js
- npm test: 193/193
- npm run test:save: save_png=67KB hdr=45KB gain=2.76stops menu=pass (SwiftShader WebGPU)
- npm run test:gpu: parity unchanged (glass mean 0.071, opaque 0.034)
- npm run test:browser: workspace+particles pass; sound-browser timeout is pre-existing on
  bare-minimum chromium (no audio device), reproduced on a pristine tree
- screenshots: menu + drawer render as designed

decisions:
- reuse the plugin's capture chain (getContext/configure/submit patch) instead of a second
  readback implementation in gpu.js; the swapchain usage OR is proven parity-neutral by test:gpu.
- WYSIWYG gain map from three encoded-space layers rather than re-tonemapping on CPU: the
  saved SDR base is pixel-identical to the screen by construction, and the pop comes from the
  same values the display showed.
- PNG transparent (user choice), HDR always composited (viewers expect a full image).
- HDR gated on gpu.extended AND headroom > 1: below that a gain map has nothing to gain.
- plugin kept verbatim apart from a headless opt-out so the diff upstreams cleanly.

pitfalls:
- @sparticuz/chromium on non-AmazonLinux skips its bundled glibc libs (libnspr4) — inflate
  al2023.tar.br by hand and export LD_LIBRARY_PATH (findings).
- swapchain texture is only valid within the acquiring task; the plugin's freshness flag
  handles it, but any custom readback must too (findings, hdr canvas section).
- overlay pixels are premultiplied: forgetting alpha*rgb in the gain's HDR term overweights rims.

next step suggestion: on-device real-HDR manual pass (pop comparison vs screen), then upstream
the plugin deltas (autoUI/init-order/export) to HDR-gainmap-toys.
