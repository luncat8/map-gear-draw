# fade and random fill

plan ids: 0.2, tools.1, tools.4
changed: ink.js, brush-editor.js — share per-surface fade between scene and rotating preview.
changed: tools.js — random palette fill replaces ink on sampled gears; manual fill keeps its mix.
changed: tests — fade transparency, preview clock, replacement and browser compositing regressions.
changed: plans — update the fill and preview contracts; previous roadmap's additive fill was obsolete.
validation: targeted node ink/tools/preview tests pass; browser smoke blocked by missing libnspr4/libnss3.
decisions: retain 0.5 fill intensity; fading reduces premultiplied ink to transparent, not black.
next: run browser smoke and visually check fade over glass and opaque gears once Chromium dependencies are available.
