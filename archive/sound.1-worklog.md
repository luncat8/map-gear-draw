# sound.1 worklog

plan id: sound.1 — gesture-gated connected-gear synthesis.
review: particle lifecycle remains independent; no particle/pool behavior changes are needed for sound scheduling.
changed: sound.js — feature: rim-only sine/LFO voices, normalized volume, smoothed targets, graph diffing, mute/visibility and context cleanup.
changed: main.js + simulation.js — wiring: audio lifecycle init and live post-gear-step updates; no context at boot.
changed: gui.js + index.html + style.css — feature: accessible header toggle, Sound volume/status, responsive pressed/error states.
changed: share.js — feature: optional validated volume only; links never authorize audio and load mutes playback.
changed: tests/sound* + share fixtures + package.json — regressions: mapping, graph reuse/cleanup, lifecycle/races, real signal and link safety.
changed: plan-sound.1.md + plan-roadmap.md + AGENTS.md — standalone design, implemented status, ownership and next subject.
validation: node --check touched JS; npm test 120/120; complete browser suite desktop/mobile/file/HTTP/workspace/particles/sound PASS; git diff --check PASS.
validation: real AudioContext analyser detects tone, pause/removed contacts decay to silence; unsupported API/cold links covered; workspace screenshot inspected with 9 voices/9 rim contacts, no overflow.
decisions: explicit Sound consent only; cap surface-speed LFO at 60 Hz, normalize envelope by rim count, share volume but not playback state; compare edges because cycle closure can bypass group callbacks.
manual: acoustic-quality listening on physical speakers/headphones remains a device check; automated output and visual controls are verified.
next: sound.2 — prototype color/activity-driven instruments before selecting the advanced mapping.
