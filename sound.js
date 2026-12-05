// owns: gesture-gated Web Audio, rim voices, modulation and audio lifecycle
// edit for: pitch/tremolo mapping, volume, smoothing, visibility and voice cleanup
const sound = {
	muted: true, volume: 0.6, available: true, error: '', paused: false,
	context: null, master: null, voices: [], starting: false, onChange: null,
	init: soundInit, toggle: soundToggle, mute: soundMute, step: soundStep, dispose: soundDispose
};
const soundEdges = [];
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
	if (!sound.muted) sound.context.resume().catch(soundFailed);
}

function soundGraphChanged() {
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
	tone.frequency.value = soundPitch(edge.a, edge.b);
	tremolo.frequency.value = soundRate(edge, sim.timeScale);
	depth.gain.value = 0.4;
	amplitude.gain.value = 0.6;
	envelope.gain.value = 0;
	tone.connect(amplitude);
	tremolo.connect(depth);
	depth.connect(amplitude.gain);
	amplitude.connect(envelope);
	envelope.connect(sound.master);
	tone.start();
	tremolo.start();
	return {edge, tone, tremolo, depth, amplitude, envelope, pitch: -1, rate: -1, level: -1};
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
	};
	voice.tone.stop(stop);
	voice.tremolo.stop(stop);
}

function soundReconcile() {
	for (let i = sound.voices.length - 1; i >= 0; i--) {
		const voice = sound.voices[i];
		if (gears.edges.includes(voice.edge) && voice.edge.kind === 'connected') continue;
		soundReleaseVoice(voice, false);
		sound.voices.splice(i, 1);
	}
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
	for (let i = 0; i < count; i++) {
		const voice = sound.voices[i];
		const edge = voice.edge;
		const pitch = soundPitch(edge.a, edge.b);
		const rate = soundRate(edge, sim.timeScale);
		const level = !paused && Math.abs(edge.a.omega) > 0 && Math.abs(edge.b.omega) > 0 ? 1 / count : 0;
		if (voice.pitch !== pitch) soundTarget(voice.tone.frequency, pitch, now);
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
