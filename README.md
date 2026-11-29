# Map gears

Open `index.html` directly in a browser; no build or runtime dependencies.
For HTTP: `python3 -m http.server 8000 --bind 0.0.0.0`, then open port 8000.
Model/camera tests: `node --test tests/gears.test.js` (Node 22+).
Browser tests: `npm ci`, `npx playwright install chromium`, then `npm run test:browser`.
Optional browser-test overrides: `CHROMIUM_PATH` and `PREVIEW_URL`.
