# sound.1 sound synth

Sound comes after the visual loop. Start muted; create/resume AudioContext only on an explicit user gesture, including unmute. Handle resume rejection visibly and keep the UI usable.

## simple

- One voice per explicit rim edge; concentric edges do not create extra voices and isolated gears are silent. Rebuild voices after scene regeneration or share apply, stopping and disconnecting old nodes.
- Pitch from average endpoint radius: clamp(55 * 110 / rPairAvg, 40, 520) Hz. Tremolo rate tracks contact surface speed: convert |omegaA| * rA from world px/s using a documented tuning factor in Hz per world px/s, with a sensible audio-rate clamp; depth 0.4. This is a continuous proxy for teeth contact, not a simulated tooth count.
- Ramp gain changes to avoid clicks. Limit total master level as voice count grows; default muted, with a low unmuted master gain. Muting silences voices, and unmuting must not create duplicate contexts or nodes.

## advanced (sound.2)

- Experiment with per-gear average linear color, change rate and ink amount as timbre, modulation and gain inputs rather than mapping size/speed directly. Define sampling interval, smoothing, silence for empty material, and particle-mode behavior before implementing. Use small local experiments and listening tests; audio stays optional.

## files and validation

- sound.js owns context, nodes and mapping; gears.js exposes edges and current velocities, ink.js exposes material summaries when sound.2 is implemented; gui.js exposes mute.
- Automated: edge-to-voice count, correct units and mapping, node cleanup on rebuild, mute state and no context creation before a gesture (with a fake AudioContext).
- Manual: a rim pair produces a quiet tone whose tremolo tracks speed; radius changes pitch on regeneration. Concentric-only and isolated gears are silent. Repeated mute/unmute and regeneration do not click, duplicate voices or cause autoplay errors.
