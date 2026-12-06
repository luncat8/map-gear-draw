# gpu.1 ink readback lifecycle

plan id: gpu.1 phase 3 — CPU-owned material wins over asynchronous GPU results.
changed: ink.js (fix: mutation epoch for reset, clear, paint, fill, CPU step and reframe; clearing an absent receiver also invalidates pending transfers).
changed: gpu.js (fix: readback validates material epoch and ordered gear identities; finally-unmaps all applied/discarded results; failed-map retry retains its original backend epoch and never retries after device loss).
changed: tests/ink-gpu-readback.test.js (feature: 16 deterministic lifecycle checks using deferred maps and real ink mutators, no adapter required).
changed: AGENTS.md, plan-roadmap.md, plan-gpu.1.md (docs: ownership/readback contract and stale phase-3 status corrected during prior-task review).
validation: node --check on all touched JS; npm test 189/189; git diff --check clean.
validation: initial 15 readback checks against HEAD sources: 13 fail, 2 pass; updated sources: all pass (plus empty-receiver regression).
validation: browser-smoke fails at checkLiving:404 identically on HEAD and working tree; full GPU suite stops at particle present assertion before ink.
validation: isolated browser checkInkParity executes GPU compute but fails conservation identically on HEAD and working tree: GPU 23686.4580 vs CPU 23692.9599 (tolerance 0.05).
decisions: material version belongs to ink, backend epoch stays GPU-owned; preallocated identity snapshots also catch same-count replacement/reorder without a cross-owner mutation hook.
pitfalls: fallback-only epochs do not protect UI edits; advancing the epoch on retry can accept stale work. Full note in findings-pitfalls-skills.md.
next: resolve deterministic GPU ink conservation (quantized coarse deltas and sequential CPU transfer semantics); reproduce/fix Living selection smoke separately; real HDR manual pass remains pending.
