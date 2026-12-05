# sound.1 connected-gear synth

Optional Web Audio synthesis: Mechanical is material-independent; Color drone follows active material.
Starts muted. Only an explicit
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
  Settings contains an Instrument selector, Sound volume slider and live text for muted/paused/contact count or audio errors.
- Mute fades master to zero, then suspends the context. Hidden tabs fade voices and suspend; returning
  resumes only a context explicitly unlocked earlier. A failed resume leaves the app muted and retryable.
  Unsupported audio disables the toggle with an explanation; never interrupt drawing with an alert.
- The synth compares cached edge references each frame while enabled, so all graph edits are covered:
  regeneration, attach/detach, same-group cycle closure, profile changes and scene restore. No reliance
  on mechanical-group-change callbacks, since adding a cycle does not change groups.
- Retain voices for surviving edges. Fade/stop/disconnect removed voices, initialize new voices at zero,
  and release the context on page exit. Repeated toggles/regeneration must not accumulate oscillators.
- URL payload includes volume and instrument only, with strict optional validation. Loading a link mutes existing
  playback and cannot activate audio; old links use the default volume. Audio nodes, playback state
  and authorization are never serialized. Older links without an instrument use Mechanical.

## color drone (sound.2)

- `sound.instrument = 'mechanical' | 'color'`; Mechanical stays the default. Selecting either does
  not authorize audio. Switching instruments fades/disposes old voices and builds the selected graph.
- Same rim-edge topology and normalization as sound.1, including concentric shared material. Color
  mode does not use radius or angular velocity as audio inputs. Painted stopped gears can sound;
  simulation pause, hidden tabs and mute still silence them.
- Both carriers use a fixed 110 Hz fundamental: sine + triangle, crossfaded into a non-resonant
  low-pass filter (Q 0.5), then tremolo/envelope/master. RGB fractions set cutoff continuously:
  `220 + 900*g/sum + 1900*b/sum` Hz; red is darker, blue brighter. Saturation controls triangle mix
  `0.1 + 0.65*saturation`. Neutral colors are smoother. Fixed pitch avoids note-boundary jumps.
- Per pair, gain before voice-count normalization is `sqrt(clamp(2*amount, 0, 1))`; no material means
  exactly zero envelope. Activity drives LFO rate `0.35 + 5.65*activity` Hz, depth
  `0.04 + 0.32*activity`, and base `1-depth`. Crossfade gains and tremolo base+depth each sum to 1.
- `ink.summarize(items,out)` and `particles.summarize(items,out)` write preallocated four-channel
  records: RGB mass per capacity plus amount. Ink sums exact live float buffers normalized to the
  extent-disc pixel area, not display/tone-mapped colors. Particles sum RGB/count per 128-particle
  capacity per carrier; airborne particles contribute nothing. Summaries allocate no surfaces or objects.
- Read only the active material at most 10 Hz while enabled. Mechanical/muted playback never scans
  material. Sample after drawing, material redistribution, fade and particle motion in the frame.
  Supported shared scenes have at most 100 gears; 128-entry scratch arrays cover the model budget.
- Union concentric edges; average summaries within each concentric component, then average both rim
  endpoint components. Measure activity before this aggregation so opposite endpoint transfers do not
  disappear through cancellation. Compare raw RGB/amount records per gear: summed absolute delta
  per elapsed audio second × 0.25, capped at 1, with a 5/s release. Rigid rotation alone is not activity.
- Reset history on new gear identities, stack reorder, active-material/instrument changes, unmute and
  return from a hidden tab. This prevents stale material and synthetic first-sample transients.
- Color/material changes update cached audio targets smoothly; do not regenerate voices when painting.
  No material arrays, analysis history or playback consent enters shared links.
- Candidate study compares fixed-pitch timbre with quantized color notes. The fixed-pitch mapping
  avoids 200-cent adjacent sweep jumps while retaining bounded gain; acoustic tuning remains a device
  listening task rather than a numerical quality claim.

## ownership

- sound.js — AudioContext, instrument voice graphs, smoothing, visibility and cleanup.
- sound-color.js — active-material sampling/history, concentric aggregation and color targets.
- ink.js + particles.js — read-only material summary APIs.
- simulation.js + main.js — frame scheduling and boot wiring; no audio implementation.
- gui.js + index.html + style.css — toggle, volume, responsive states and status.
- share.js — instrument/volume validation/restoration and mute-on-load safety.
- gears.js — existing public edge/radius/omega model, unchanged.

## validation

Automated: pitch bounds, LFO/time-scale mapping, rim-only voices, concentric/overlap silence, stopped
and paused silence, normalization, smoothing and unchanged-frame reuse; detach/cycle/regenerate cleanup;
muted boot, explicit gesture activation, resume rejection/retry, hidden-tab handling, fast toggle races,
instrument/volume valid/invalid/old/cold links, real-browser graph/output signal and desktop/mobile controls.
Color coverage: exact summaries, active-material isolation, empty silence, amount/timbre/activity,
concentric aggregation, transfer cancellation, ten-Hz throttle and complete extra-node cleanup.

Manual pass:
- Enable Sound with a rim-connected pair: low sine tone; wheel changes tremolo, not pitch.
- Change gear radii/profile and regenerate; pitch changes smoothly with size, no stranded tones.
- Pause/resume, set a driver to zero, mute/unmute and switch tabs; no sustained tone while silent.
- Attach/detach and close a cycle; voice count follows rim edges, not number of mechanical groups.
- Load a shared link while audible: playback mutes; explicit Sound press resumes at saved volume.
- Listen at a comfortable device volume for clicks, excessive beating or loud scene transitions.

Color manual pass:
- Select Color drone, enable Sound, paint/fill: red is darker than blue, saturated colors are richer.
- Clear material: silence; switch ink/free/gravity: dormant material never leaks into the instrument.
- Persistent Living sources and redistribution animate modulation; still colors settle back to slow pulses.
- Paint a concentric child: its rim-connected parent group sounds without an extra child voice.
- Switch instruments, pause and load links: smooth transitions and no accidental playback.

Next: device listening and mapping refinement; GPU rendering/analysis acceleration is separate.
Tooth tick accents remain deferred.
