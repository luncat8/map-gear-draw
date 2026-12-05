# sound.1 connected-gear synth

Optional Web Audio synthesis, independent of ink/particle material. Starts muted. Only an explicit
Sound-button gesture creates/resumes the AudioContext; painting, page boot and shared links never
unlock sound. No samples, libraries, network requests or build step.

## simple synth

- One sine carrier per actual `connected` rim edge, including cycle-closing edges. Concentric children
  add no voices and inherit the sound of their rim-connected group. Concentric-only, overlapped and
  isolated gears are silent. Flat/friction contacts sound just like toothed contacts.
- Pitch in Hz = `clamp(55 * 110 / ((a.r + b.r) / 2), 40, 520)`: larger gears have lower pitch.
- Sine gain LFO rate in Hz = `min(60, abs(a.omega) * a.r * sim.timeScale)`. This maps surface travel
  to tremolo, not relative slip (ideal meshing contact has zero slip). Bound at 60 Hz to keep extreme
  wheel/time-scale settings from turning the modulation into an unbounded audio-rate signal.
- Tremolo gain is 0.6 ± 0.4. Envelope gain is `1 / rimVoiceCount` for moving contacts, zero for
  stopped contacts or paused/hidden scenes. Master gain is `0.15 * volume`, volume 0–1, default 0.6.
  Normalize by connection count so regenerating a crowded scene does not multiply volume.
- Size, wheel speed, driver edits, random speeds and time scale update live. Pitch is independent of
  time scale; pause/stopped gears silence the tone rather than freezing an audible LFO at zero Hz.
- Smooth frequency/rate/envelope/master targets with short time constants; do not restart oscillators
  or allocate objects on ordinary frame updates. Topology changes alone allocate/dispose voice nodes.

## lifecycle and UI

- Panel-header Sound off/on (or Resume sound) toggle, keyboard/touch accessible, with pressed state.
  Settings contains a Sound volume slider and live text for muted/paused/contact count or audio errors.
- Mute fades master to zero, then suspends the context. Hidden tabs fade voices and suspend; returning
  resumes only a context explicitly unlocked earlier. A failed resume leaves the app muted and retryable.
  Unsupported audio disables the toggle with an explanation; never interrupt drawing with an alert.
- The synth compares cached edge references each frame while enabled, so all graph edits are covered:
  regeneration, attach/detach, same-group cycle closure, profile changes and scene restore. No reliance
  on mechanical-group-change callbacks, since adding a cycle does not change groups.
- Retain voices for surviving edges. Fade/stop/disconnect removed voices, initialize new voices at zero,
  and release the context on page exit. Repeated toggles/regeneration must not accumulate oscillators.
- URL payload includes volume only, with strict optional validation. Loading a link mutes existing
  playback and cannot activate audio; old links use the default volume. Audio nodes, playback state
  and authorization are never serialized.

## advanced (sound.2, deferred)

Do not map size and speed directly: prototype color-driven voices before choosing an instrument.
Candidates: average color → filter/waveform mix; redistribution activity → modulation intensity;
ink amount → gain (empty gears silent). Keep sound.1 material-independent until that design is chosen.

## ownership

- sound.js — AudioContext, mapping, voice graph, smoothing, visibility and cleanup.
- simulation.js + main.js — frame scheduling and boot wiring; no audio implementation.
- gui.js + index.html + style.css — toggle, volume, responsive states and status.
- share.js — volume validation/restoration and mute-on-load safety.
- gears.js — existing public edge/radius/omega model, unchanged.

## validation

Automated: pitch bounds, LFO/time-scale mapping, rim-only voices, concentric/overlap silence, stopped
and paused silence, normalization, smoothing and unchanged-frame reuse; detach/cycle/regenerate cleanup;
muted boot, explicit gesture activation, resume rejection/retry, hidden-tab handling, fast toggle races,
volume-only valid/invalid/old/cold links, real-browser graph/output signal and desktop/mobile controls.

Manual pass:
- Enable Sound with a rim-connected pair: low sine tone; wheel changes tremolo, not pitch.
- Change gear radii/profile and regenerate; pitch changes smoothly with size, no stranded tones.
- Pause/resume, set a driver to zero, mute/unmute and switch tabs; no sustained tone while silent.
- Attach/detach and close a cycle; voice count follows rim edges, not number of mechanical groups.
- Load a shared link while audible: playback mutes; explicit Sound press resumes at saved volume.
- Listen at a comfortable device volume for clicks, excessive beating or loud scene transitions.

Next subject: sound.2 color-driven instrument studies. Tooth tick accents are deferred, not required
for the simple flat/rim-contact synth.
