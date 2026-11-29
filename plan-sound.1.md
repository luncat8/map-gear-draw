# sound.1 sound synth

audio for connected gears, built after the visual loop is fun. starts muted; the first user gesture
initializes AudioContext (autoplay rules).

## simple

- voices only for mechanical groups: one voice per rim-touch pair; concentric children share the parent voice;
	gears with no mechanical connection stay silent.
- per connection: one oscillator, freq = clamp(55 * 110 / r_pair_avg, 40, 520) — bigger gears, lower pitch.
- contact tremolo: LFO on gain, rate = |omega_a| * r_a — relative surface speed at the touch point; gears
	mesh by rim contact, no teeth required (teeth.1 adds tick accents later). depth fixed 0.4 —
	faster meshing, faster tremolo.
- master gain low (0.15); mute toggle added to the gui.1 panel header.

## advanced (sound.2, same file, later subject)

- do not map size and speed directly; explore color-driven voices:
	- gear average color -> filter center / waveform mix
	- color change rate (redistribution activity) -> modulation intensity
	- ink amount -> voice gain; empty gear = silent voice
- prototype candidates as node scripts in experiments/ first; keep what survives listening.

## files

- sound.js — owns AudioContext, voices, mapping. edit for sound.
- gui.js — mute toggle in the panel header.
- gears.js — exposes groups and per-gear omega/r (already computed for 0.1 propagation).
- ink.js — exposes average color hooks for sound.2.

## validation

manual pass:
- two rim-touched gears: steady tone whose tremolo tracks the wheel-adjusted speed; changing radii shifts pitch.
- mute toggle works before and after the first gesture; no audio attempt without a gesture (no autoplay error).
