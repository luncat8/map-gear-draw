fade-random
changed: gui.js — wider sliders and random-removal half-life control
changed: ink.js, particles.js — independent stochastic removal in simulation time; preview uses ink fade
changed: presets.js, share.js — Custom #1 and fade setting persistence/validation
changed: tests/ — ink, particle, preview, preset and UI regressions
validation: targeted node tests pass; browser checks blocked by missing Chromium system libraries
decisions: zero disables removal; half-life removes each texel or particle independently, without particle combining
next: visually tune random removal on a browser with Chromium dependencies installed
