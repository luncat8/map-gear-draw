# Map gears

Open `index.html` directly in a browser; no build or runtime dependencies.
For HTTP: `python3 -m http.server 8000 --bind 0.0.0.0`, then open port 8000.
Model and material tests: `npm test` (Node 22+).
Browser tests: `npm ci`, `npx playwright install chromium`, then `npm run test:browser`.
Optional browser-test overrides: `CHROMIUM_PATH` and `PREVIEW_URL`.
WebGPU frame tests: `npm run test:gpu` (needs a WebGPU adapter; headless setup in findings).
Brush GUI studies: open `prototypes/brush-lab/index.html`; switch Atelier / Console / Folio at the top.
Brush GUI browser tests: `npm run test:brush-lab` (optional HTTP check: `BRUSH_LAB_URL`).
Direct-edit studies: open `prototypes/brush-shapes/index.html`; tests: `npm run test:brush-shapes` (optional `BRUSH_SHAPES_URL`).
