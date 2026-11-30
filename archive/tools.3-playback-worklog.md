# tools.3 playback worklog
plan id: tools.3 — default envelope and coherent prototype assets.
review: sizeAt exists in the current shared model; unversioned script URLs allow an older cached model to load with the newer plot/stage API.
changed: prototypes/brush-shapes/main.js + editor.js — fix: Point envelope is the session default and missing/invalid-query fallback; all three instruments remain switchable.
changed: prototypes/brush-shapes/index.html — fix: envelope initial markup and release-versioned assets.
changed: prototypes/brush-lab/index.html — fix: matching asset versions for the other shared-model consumer.
changed: tests/brush-shapes-browser.js — regression: prime a cached pre-sizeAt model, verify upgraded startup, all-study play/pause, explicit links and invalid-query default.
changed: plan-tools.3-shapes.md + findings-pitfalls-skills.md — docs: default choice and shared asset cache contract.
validation: npm test 41/41; brush-shapes file desktop/mobile, HTTP desktop, cached-model upgrade, all-study playback, touch/reduced-motion pass; brush-lab browser smoke pass.
validation: touched JS syntax and git diff --check pass.
decisions: invalidate incompatible cached assets instead of hiding size animation failures behind a constant-size fallback.
next: reload the preview normally and exercise the three retained instruments; main-app integration remains separate.
