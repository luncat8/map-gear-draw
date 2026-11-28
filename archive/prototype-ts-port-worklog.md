# prototype ts port worklog

plan id: none (direct task, no plan file)

changed:
- draft/prototype/g38f/ — new, plain-JS port of draft/prototype/ts/g38f (12 files: data/math/render/canvas/panels + index.html)
- draft/prototype/hy4f/ — new, plain-JS port of draft/prototype/ts/hy4f (5 js + index.html + map-bg.jpg)
- draft/prototype/ts/ — removed: vite/react/tailwind/typescript scaffolding and 506KB base64 mapBg
- experiments/dom_smoke.js — new, VM stub-DOM smoke (boot + frames + input + id/global collision scan)
- README.md — run instructions; findings — pitfalls above

validation: node --check on all js; `node experiments/dom_smoke.js` on both pages: ok (boot, 16 frames,
keydown + canvas mouse/pointer/wheel/touch + toolbar clicks, 0 errors)

decisions:
- ports sit next to the single-file drafts; original file split kept (components -> feature files, thin
  composer main.js owns state/wiring/boot, no implementation)
- CSS: one small inline block per page; Google Fonts and Tailwind CDN dropped so file:// works offline
- hot path made allocation-free (particle pool, scratch compose/opts objects, in-place redistribution);
  preset gear data cloned before sim mutation
- fixes found while porting: draw mode no longer drags a gear on its first press; inspector freq/radius
  edits propagate kinematics again; global keys ignore focused buttons (no double-fire on Space)

pitfalls: `$` takes a bare id — `$('#x')` fails silently (full note in findings)

next step: manual pass of both pages (look/sound/feel), then pick which prototype feeds plan 0.1
