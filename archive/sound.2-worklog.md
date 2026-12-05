# sound.2 worklog

plan id: sound.2 — optional active-material color drone; Mechanical remains the default.
review: fixed a stale visibility-resume rejection that could mute a newer authorized context.
changed: sound-color.js — feature: exact ten-Hz summaries, history/activity, concentric union and continuous color targets.
changed: ink.js + particles.js — feature: read-only RGB/amount summaries, no surface allocation or render-dirty consumption.
changed: sound.js — feature: sine/triangle/filter graph, material gain and activity tremolo, instrument transitions and extra-node cleanup.
changed: gui.js + index.html + share.js + simulation.js — feature/wiring: selector, safe instrument links and post-material audio scheduling.
changed: tests/sound* — regressions: material isolation, stack aggregation, activity, cleanup, stale resume and real ink/particle signals.
changed: plans + AGENTS.md + findings — design, implemented status, ownership and analysis invariants.
validation: syntax checks; npm test 131/131; full browser desktop/mobile/file/HTTP/workspace/particles/sound suite PASS; diff check PASS; screenshot inspected, no overflow.
studies: 6,001-sample sweep: fixed drone 0-cent vs notes 200-cent maximum pitch jump, unfiltered peak <0.15; this is continuity/headroom evidence, not a listening-quality ranking.
performance: 33-gear exact ink analysis 2.187 ms/pass; 4,867 particles 0.045 ms/pass; bounded to ten passes/s and disabled for Mechanical/muted playback.
decisions: fixed 110 Hz avoids direct radius/speed mapping; amount drives gain, RGB/saturation drives timbre, per-gear deltas avoid pairwise redistribution cancellation; speaker/headphone tuning remains a device check.
next: device listening/mapping refinement; scope GPU acceleration separately rather than coupling it to audio.
