# tools.2 palette worklog
plan id: tools.2 — universal brush library and standalone GUI studies.
review: prior tools.1 keeps manual/Living copies and fixed drift; isolate this comparison instead of changing its validated runtime before a layout choice.
changed: prototypes/brush-lab/model.js — feature: six randomized presets, six shared colors, exact color/off sampling and bounded timeline operations.
changed: prototypes/brush-lab/editor.js + index.html + style.css — feature: Atelier, Console and Folio layouts; dedicated editor, live palette, keyboard/pointer timeline, JSON export.
changed: prototypes/brush-lab/stage.js + main.js — feature: manual/Living shared presets, rotating-circle playground, playback, clear/remove and reduced-motion boot.
changed: tests/brush-lab* + package.json — feature: six model cases and standalone file/HTTP, mobile/touch browser smoke command.
changed: AGENTS.md + README.md + plan-tools.2-palette.md — docs: ownership, run instructions, schema/interaction specification and manual pass list.
validation: npm test 35/35; existing browser smoke desktop/mobile/touch pass; lab browser file desktop/mobile, HTTP desktop, touch and reduced-motion pass.
validation: node --check touched JS; git diff --check; screenshots reviewed for all layouts and phone; widths 340/390/620/768/900/1024/1280/1920 have no horizontal overflow.
decisions: one shared brush ID per source, palette-indexed zones and a global simulation clock; no main-app migration, persistence or import before design selection.
pitfalls: theme variables must drive body color/background, not only panel colors; minimal sandbox Chromium requires the bundled AL2023 NSS libraries in LD_LIBRARY_PATH.
next: select a layout, then integrate the universal library and timeline with the main app's ink/tools rather than copying the illustrative playground.
