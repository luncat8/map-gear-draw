// owns: gesture-gated Web Audio, rim voices, modulation and audio lifecycle
// edit for: pitch/tremolo mapping, volume, smoothing, visibility and voice cleanup
const sound = {
	muted: true, volume: 0.6, instrument: 'mechanical', available: true, error: '', paused: false,
	context: null, master: null, voices: [], starting: false, onChange: null,
	setInstrument: soundSetInstrument, init: soundInit, toggle: soundToggle, mute: soundMute, step: soundStep, dispose: soundDispose
};
const soundEdges = [];
let soundInstrument = '';
let soundSuspendTimer = 0;
let soundMasterTarget = -1;
let soundActivation = 0;

function soundInit() {
	sound.available = typeof AudioContext === 'function';
	if (!sound.available) sound.error = 'Audio is not supported in this browser.';
	document.addEventListener('visibilitychange', soundVisibility);
	window.addEventListener('pagehide', soundDispose);
}

function soundNotify() {
	if (sound.onChange) sound.onChange();
}

function soundSetInstrument(instrument) {
	if (sound.instrument === instrument) return;
	sound.instrument = instrument;
	soundColor.reset();
	soundStep();
	soundNotify();
}

function soundPitch(a, b) {
	return Math.max(40, Math.min(520, 6050 / ((a.r + b.r) * 0.5)));
}

function soundRate(edge, timeScale) {
	return Math.min(60, Math.abs(edge.a.omega) * edge.a.r * timeScale);
}

function soundTarget(param, value, now) {
	param.setTargetAtTime(value, now, 0.02);
}

function soundMaster(value) {
	if (!sound.master || value === soundMasterTarget) return;
	soundMasterTarget = value;
	soundTarget(sound.master.gain, value, sound.context.currentTime);
}

function soundMute() {
	sound.muted = true;
	sound.starting = false;
	soundActivation++;
	soundMaster(0);
	soundScheduleSuspend();
	soundNotify();
}

async function soundToggle() {
	if (!sound.muted && (sound.starting || sound.context && sound.context.state === 'running')) {
		soundMute();
		return;
	}
	if (!sound.available) return;
	clearTimeout(soundSuspendTimer);
	sound.error = '';
	const activation = ++soundActivation;
	try {
		if (!sound.context || sound.context.state === 'closed') soundCreateContext();
		sound.muted = false;
		sound.starting = true;
		if (sound.instrument === 'color') soundColor.reset();
		soundStep();
		soundNotify();
		const context = sound.context;
		await context.resume();
		if (context !== sound.context) return;
		if (activation !== soundActivation) {
			if (sound.muted || document.hidden) soundScheduleSuspend();
			return;
		}
		sound.starting = false;
		if (sound.muted || document.hidden) soundScheduleSuspend();
		soundNotify();
	} catch {
		if (activation === soundActivation) soundFailed();
	}
}

function soundCreateContext() {
	sound.voices.length = soundEdges.length = 0;
	sound.context = new AudioContext();
	sound.master = sound.context.createGain();
	sound.master.gain.value = 0;
	sound.master.connect(sound.context.destination);
	soundMasterTarget = 0;
	sound.context.onstatechange = soundNotify;
}

function soundFailed() {
	sound.error = 'Audio could not start. Tap Sound to retry.';
	soundMute();
}

function soundScheduleSuspend() {
	clearTimeout(soundSuspendTimer);
	if (sound.context) soundSuspendTimer = setTimeout(soundSuspend, 140);
}

function soundSuspend() {
	if (!sound.context || sound.context.state === 'closed' || !sound.muted && !document.hidden) return;
	sound.context.suspend().catch(soundNotify);
}

function soundVisibility() {
	soundStep();
	if (!sound.context) return;
	if (document.hidden) {
		soundScheduleSuspend();
		return;
	}
	clearTimeout(soundSuspendTimer);
	if (sound.instrument === 'color') soundColor.reset();
	if (!sound.muted) soundResumeVisible();
}

async function soundResumeVisible() {
	const context = sound.context;
	const activation = soundActivation;
	try {
		await context.resume();
	} catch {
		if (context === sound.context && activation === soundActivation) soundFailed();
	}
}

function soundGraphChanged() {
	if (soundInstrument !== sound.instrument) return true;
	if (soundEdges.length !== gears.edges.length) return true;
	for (let i = 0; i < soundEdges.length; i++) if (soundEdges[i] !== gears.edges[i]) return true;
	return false;
}

function soundFindVoice(edge) {
	for (let i = 0; i < sound.voices.length; i++) if (sound.voices[i].edge === edge) return sound.voices[i];
	return null;
}

function soundCreateVoice(edge) {
	const context = sound.context;
	const tone = context.createOscillator();
	const tremolo = context.createOscillator();
	const depth = context.createGain();
	const amplitude = context.createGain();
	const envelope = context.createGain();
	tone.type = tremolo.type = 'sine';
	tone.frequency.value = sound.instrument === 'color' ? 110 : soundPitch(edge.a, edge.b);
	tremolo.frequency.value = sound.instrument === 'color' ? 0.35 : soundRate(edge, sim.timeScale);
	depth.gain.value = 0.4;
	amplitude.gain.value = 0.6;
	envelope.gain.value = 0;
	tone.connect(amplitude);
	tremolo.connect(depth);
	depth.connect(amplitude.gain);
	amplitude.connect(envelope);
	envelope.connect(sound.master);
	const voice = {edge, tone, tremolo, depth, amplitude, envelope, instrument: sound.instrument,
		pitch: -1, rate: -1, level: -1, cutoff: -1, mix: -1, modulation: -1, base: -1, harmonic: null};
	if (sound.instrument === 'color') soundColorVoice(voice);
	tone.start();
	tremolo.start();
	return voice;
}

function soundColorVoice(voice) {
	const context = sound.context;
	voice.harmonic = context.createOscillator();
	voice.harmonic.type = 'triangle';
	voice.harmonic.frequency.value = 110;
	voice.sineMix = context.createGain();
	voice.triangleMix = context.createGain();
	voice.filter = context.createBiquadFilter();
	voice.filter.type = 'lowpass';
	voice.filter.Q.value = 0.5;
	voice.triangleMix.gain.value = 0;
	voice.colorTargets = new Float64Array(7);
	voice.tone.disconnect();
	voice.tone.connect(voice.sineMix);
	voice.harmonic.connect(voice.triangleMix);
	voice.sineMix.connect(voice.filter);
	voice.triangleMix.connect(voice.filter);
	voice.filter.connect(voice.amplitude);
	voice.harmonic.start();
}

function soundColorUpdate(voice, now) {
	const target = voice.colorTargets;
	if (voice.cutoff !== target[1]) soundTarget(voice.filter.frequency, target[1], now);
	if (voice.mix !== target[2]) {
		soundTarget(voice.sineMix.gain, 1 - target[2], now);
		soundTarget(voice.triangleMix.gain, target[2], now);
	}
	if (voice.modulation !== target[4]) soundTarget(voice.depth.gain, target[4], now);
	if (voice.base !== target[5]) soundTarget(voice.amplitude.gain, target[5], now);
	voice.cutoff = target[1];
	voice.mix = target[2];
	voice.modulation = target[4];
	voice.base = target[5];
}

function soundReleaseVoice(voice, immediate) {
	const now = sound.context.currentTime;
	soundTarget(voice.envelope.gain, 0, now);
	const stop = immediate ? now : now + 0.12;
	voice.tone.onended = () => {
		voice.tone.disconnect();
		voice.tremolo.disconnect();
		voice.depth.disconnect();
		voice.amplitude.disconnect();
		voice.envelope.disconnect();
		if (!voice.harmonic) return;
		voice.harmonic.disconnect();
		voice.sineMix.disconnect();
		voice.triangleMix.disconnect();
		voice.filter.disconnect();
	};
	voice.tone.stop(stop);
	voice.tremolo.stop(stop);
	if (voice.harmonic) voice.harmonic.stop(stop);
}

function soundReconcile() {
	for (let i = sound.voices.length - 1; i >= 0; i--) {
		const voice = sound.voices[i];
		if (gears.edges.includes(voice.edge) && voice.edge.kind === 'connected' && voice.instrument === sound.instrument) continue;
		soundReleaseVoice(voice, false);
		sound.voices.splice(i, 1);
	}
	soundInstrument = sound.instrument;
	if (sound.instrument === 'color') soundColor.reset();
	soundEdges.length = gears.edges.length;
	for (let i = 0; i < gears.edges.length; i++) {
		const edge = gears.edges[i];
		soundEdges[i] = edge;
		if (edge.kind === 'connected' && !soundFindVoice(edge)) sound.voices.push(soundCreateVoice(edge));
	}
	soundNotify();
}

function soundStep() {
	const paused = sim.timeScale <= 0 || document.hidden;
	if (sound.paused !== paused) {
		sound.paused = paused;
		soundNotify();
	}
	if (!sound.context || sound.context.state === 'closed' || sound.muted) return;
	if (soundGraphChanged()) soundReconcile();
	const now = sound.context.currentTime;
	const count = sound.voices.length;
	const color = sound.instrument === 'color';
	if (color && !paused && count) soundColor.sample(now);
	for (let i = 0; i < count; i++) {
		const voice = sound.voices[i];
		const edge = voice.edge;
		if (color) {
			soundColor.targets(edge, voice.colorTargets);
			soundColorUpdate(voice, now);
		}
		const pitch = color ? voice.colorTargets[0] : soundPitch(edge.a, edge.b);
		const rate = color ? voice.colorTargets[3] : soundRate(edge, sim.timeScale);
		const moving = Math.abs(edge.a.omega) > 0 && Math.abs(edge.b.omega) > 0;
		const level = paused ? 0 : color ? voice.colorTargets[6] / count : moving ? 1 / count : 0;
		if (voice.pitch !== pitch) {
			soundTarget(voice.tone.frequency, pitch, now);
			if (voice.harmonic) soundTarget(voice.harmonic.frequency, pitch, now);
		}
		if (voice.rate !== rate) soundTarget(voice.tremolo.frequency, rate, now);
		if (voice.level !== level) soundTarget(voice.envelope.gain, level, now);
		voice.pitch = pitch;
		voice.rate = rate;
		voice.level = level;
	}
	soundMaster(sound.volume * 0.15);
}

function soundDispose() {
	clearTimeout(soundSuspendTimer);
	if (!sound.context) return;
	for (let i = 0; i < sound.voices.length; i++) soundReleaseVoice(sound.voices[i], true);
	sound.voices.length = soundEdges.length = 0;
	sound.context.onstatechange = null;
	sound.context.close().catch(() => {});
	sound.context = sound.master = null;
	sound.muted = true;
	sound.starting = false;
	soundActivation++;
	soundMasterTarget = -1;
	soundNotify();
}

if (typeof module !== 'undefined') module.exports = {sound, soundPitch, soundRate, soundVisibility};
