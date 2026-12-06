# AGENTS.md

these are not strict rules, use best.

## style

- use a single tab indentation. LF end.
const $ = id => document.getElementById(id);
- avoid deep nesting of braces { } and long if-else; flatten with early returns, helper functions, or flat data tables.
- avoid duplication of code.
- avoid allocations in the hot path (per-frame loop, sim, render): no new {}, [], object literals, closures, or string concat in the frame loop; reuse preallocated buffers / typed arrays / scratch objects; allocate once at setup, mutate in place per frame.
- comments say why and decisions only. what-code-does belongs in names.
- 0-2 comments per function is normal. 3+ usually means names or structure are wrong — rename or restructure, don't comment.
- no banners, no commented-out code, no TODOs in code — that goes to plan or findings instead.

good:
	// 2x step: halves samples, still >60fps (plan 0.3, log 11-02)
not good:
	// increment i
	// loop over items

- no legacy support, no old versions, no outdated browsers, no leftovers and no over protecting from unreal edge cases. we need clean architecture.

good:
obj.action(obj.data)
obj.data.action()

not good:
getObj().data().action()

## runtime

- file:// friendly, classic <script> tags, no modules, no build.
- guard module.exports so files also run under node.
- no internet links: vendor any lib as a local js file.

## architecture

- index.html defines script load order. plain top-level globals, no per-file IIFE, no modules.
- one composer file owns root, $, shared objects and the boot tail. it implements nothing.
- feature files own their state and DOM refs. never reach into another file's internals.
- shared code gets a named owner. no junk drawers: no state.js, utils.js, misc.js, common.js.
- no definition-time cross-file reads: other files' code is called from inside functions only.
- top-level names must not collide with index.html ids (window[id] binding). check before adding any global. on collision: rename the newer binding; collision patterns -> findings.

## files

- every source file starts with a 1-2 line header:
	// owns: input handling and rebinding
	// edit for: key maps, bind changes
- relevance is decided from head -12. never read a full file just to learn what it is.

- keep this map updated when ownership changes:
	main.js — owns boot/wiring only. edit for load order, boot, wiring.
	gears.js — owns model, contact profiles, seeded generation and mechanical groups. edit for layout/motion.
	camera.js — owns viewport, transforms and pan/zoom. edit for sizing/fit and camera gestures.
	particles.js — owns typed-array particle material, layered contacts, spawning and additive dots; CPU bookkeeping (pre-step) and the GPU readback sync stay here too. edit for particle physics.
	ink.js — owns gear-local material buffers, CPU mutation epoch, painting, fill, overlap transfer/swap, fade and gear-color recolor settings. edit for ink behavior.
	tools.js — owns brush settings, brush shape timelines, Living sources and stamping actions. edit for drawing tools.
	brush-editor.js — owns the compact brush shape editor. edit for plot gestures, preview, swatches, slot chips and readouts.
	input.js — owns canvas pointer/touch/wheel dispatch, contour hover/selection and draw gating. edit for interaction.
	render.js — owns glass/contour rendering. edit for appearance/connection overlays and highlights.
	gpu.js — owns WebGPU backend selection, HDR material present (bodies, ink, particles, tone map, headroom), the particle compute step (stepMaterial: upload, dispatch, readback), the ink compute step (stepInk: deterministic level + fade over the gear ink buffers with CPU fallback for swap/recolor/random fade) and the switch to the CPU fallback. edit for GPU pipelines/WGSL, HDR output, particle/ink compute and backend status.
	simulation.js — owns frame timing and time scale. edit for scheduling/pause; with particles off it awaits gpu.stepInk between tools and sound, otherwise the GPU particle material step.
	sound.js — owns gesture-gated Web Audio and instrument voices. edit for graphs and audio lifecycle.
	sound-color.js — owns material summaries/history and color-drone targets. edit for material-driven sound.
	preset-diff.js — owns parameter baselines and path/value differences for chat. edit for diff capture and filtering.
	preset-io.js — owns compact JS object-literal formatting and eval-free preset parsing. edit for .js/clipboard syntax.
	hdr-gainmap-plugin.js — vendored HDR-gainmap-toys capture/encode lib (swapchain readback patch, Ultra HDR container). edit only for upstreamed deltas; keep them listed in the header.
	save.js — owns image export (Ultra HDR JPEG, transparent PNG) and the canvas right-click save menu. edit for save items, export composition, availability gating.
	hdr-view.js — owns opening a saved Ultra HDR JPEG and previewing its decode (HDR/SDR/gain/proof views, headroom slider, MPF/XMP parsing, own WebGPU device with 2D fallback). edit for viewer views, container parsing, decode shader.
	presets.js — owns built-in presets, partial/full scene loading and random settings. edit for catalog and preset apply.
	gui.js — owns settings DOM, preset bar and scene actions. edit for panel/bindings.
	share.js — owns readable diff scene links, validation and restoration. edit for URL diff parameters.
	style.css — owns responsive workspace styling. edit for visual layout.
	prototypes/brush-lab/ — isolated brush GUI studies; model.js owns universal presets/timelines, editor.js owns controls, stage.js owns playground, main.js owns boot.
	prototypes/brush-shapes/ — Atelier direct-edit studies; profiles.js owns geometry, plot.js owns SVG gestures, editor.js owns shell, main.js owns boot; reuses brush-lab model/stage/style.
	tests/ — owns node regressions and browser smoke. edit for validation.
- new code goes to its owner, never appended "because the file is already there". no owner exists -> new file + header + map entry.
- Keep files under ~600 lines where practical. Go beyond that only with a reason
- moves are pure moves: contiguous ranges, snap to enclosing declarations, no behavior change.
- refactor or dedup mixed into a move = defect. separate plan, record the idea as a finding.

- findings-pitfalls-skills.md — notes and pitfalls for LLM agents. write here if found a good way to do something.
- archive/ — implemented plans, worklogs.

## plans

- plan*.md is NOT the implementation log. final plan = standalone design artifact, written as if implemented today: no references to chat, to what was tried, or to what was done. usable for a fork or reimplementation.
- plan numbers (0.1, gui.1) identify subjects, not version or execution order. ok to continue old numbers by subject and implement in any useful order.
- drafts (0.1.x-draft.md) — human thoughts about goals and design. user prompts may be stored as drafts to keep a reference of the global task.

## worklogs

- worklog = index + evidence, not a diary. it has two future readers: the agent bisecting a regression into this change, and whoever forks or reimplements.
- worklog is named after its plan: archive/0.1.0-plan.md -> archive/0.1.0-worklog.md.
- entry <= 15 lines:
	plan id
	changed: file + nature (move/feature/fix), one line each
	validation: what ran, result, key numbers
	decisions and why — the only part anyone rereads
	pitfalls: one line here, full note in findings
	next step suggestion
- never record: plan restatement, attempt narrative, code walkthrough. git already has the diff.
- placement of process text:
	archive/ — how it was done
	findings — reusable lessons
	README — how to run only, <=10 lines, changes only when run instructions change
	in-game help / tooltips — written as if the product shipped today
- dev-process text anywhere else (README, in-game help, UI, tooltips) = defect.
- "we added a button to sum a and b" never exists outside archive/.

## experiments

- experiments/ — node measurement scripts, never loaded by the page.
- logs are machine format: fixed keys, fixed units, one line per metric.
	fps_pre=58 fps_post=61 step=2x plan=0.3
	a log a human must parse is a defect.
- comparison = a ~15-line node script: diff two logs by key, flag |delta| > 5%. conclusion (1 sentence + numbers) -> findings, raw stays in logs.
- keep only runs that produced a decision. prune the rest when the plan closes.

## validation

- scope = blast radius of the change. never "run everything to be safe".
	L0	node --check on touched files. every edit batch. seconds.
	L1	targeted smoke of the touched area (dom_smoke etc.). after a behavior change or a code move.
	L2	full suite + manual pass list. plan completion, handoff, or shared/boot files touched (index.html, load order, composer).
- leaf file touched -> L1 max. shared/boot touched -> L2.
- previous stage's validation stands until something it covers changes. no reruns to feel safe.
- batch checks at checkpoints, never per file inside one move. full tests after every work = CPU defect.
- manual pass list (what to verify by hand: look, sound, feel) lives in the plan.
- one file per commit (bisectable).

## workflow

- start work with review of the previous task: it was done by another agent and you can find a better way or real issues.
- same review polices compliance — comment budget, worklog format, placement. fix in place, one line in your own worklog. no test reruns: previous stage already validated it, rerun only what your fix itself touches.
- review the next step plan. improve it only with a concrete reason, then implement.
- record steps and validation in `archive/*-worklog.md` per `## worklogs`.
- end the job with a next step suggestion.

if something is not clear or you have better idea than draft - ask user with few variants, do not guess what user mean.

## sandbox

- git push returns "Invalid username or token" is ok, no need to investigate or report - i will apply manually

## current workstream

plan-roadmap.md tracks implemented subjects, including gpu.1 render, particle compute and incremental ink compute (level/fade; other ink ops stay CPU). GPU ink conservation parity is resolved (sequential transfer mirroring inkLevel, Node-validated); remaining: rerun `npm run test:gpu` on-device and the real-HDR-display manual pass. WebGPU runs headless here (findings: WebGPU validation without a GPU); `npm run test:gpu` checks GPU/CPU frame parity; `tests/ink-gpu-readback.test.js` checks async ink lifecycle without an adapter.

## housekeeping

- this file is editable law: a rule that produced a bad outcome gets fixed in place, never worked around.
- prune dead rules when a plan closes. target < 150 lines — the "don't waste context" rule applies to this file itself.
