// owns: deterministic Web Audio graph and audio lifecycle regressions
// edit for: contact mapping, smoothing, topology, mute and resume safety
const test = require('node:test');
const assert = require('node:assert/strict');
const listeners = {};
global.document = {hidden: false, addEventListener(name, handler) { listeners[name] = handler; }};
global.window = {addEventListener(name, handler) { listeners[name] = handler; }};
global.gears = {edges: [], items: []};
const materials = new Map();
function summarize(items, out) {
	out.fill(0);
	for (let i = 0; i < items.length; i++) {
		const data = materials.get(items[i]);
		if (data) out.set(data, i * 4);
	}
}
global.ink = {summarize};
global.particles = {mode: 'off', summarize};
global.soundColor = require('../sound-color').soundColor;
global.sim = {timeScale: 1};
class Parameter {
	constructor() { this.value = 0; this.calls = []; }
	setTargetAtTime(value, time, smoothing) { this.value = value; this.calls.push({value, time, smoothing}); }
}
class AudioNode {
	constructor() { this.Q = new Parameter(); this.gain = new Parameter(); this.frequency = new Parameter(); this.targets = []; this.disconnected = false; }
	connect(node) { this.targets.push(node); return node; }
	disconnect() { this.disconnected = true; }
	start() { this.started = true; }
	stop(time) { this.stopTime = time; }
	finish() { if (this.onended) this.onended(); }
}
class Context {
	constructor() { this.state = 'suspended'; this.currentTime = 1; this.destination = {}; this.nodes = []; this.oscillators = []; Context.instances.push(this); }
	createBiquadFilter() { const node = new AudioNode(); this.nodes.push(node); return node; }
	createGain() { const node = new AudioNode(); this.nodes.push(node); return node; }
	createOscillator() { const node = new AudioNode(); this.nodes.push(node); this.oscillators.push(node); return node; }
	resume() {
		if (this.rejectResume) return Promise.reject(new Error('Blocked'));
		this.state = 'running';
		if (this.onstatechange) this.onstatechange();
		return Promise.resolve();
	}
	suspend() { this.state = 'suspended'; if (this.onstatechange) this.onstatechange(); return Promise.resolve(); }
	close() { this.state = 'closed'; return Promise.resolve(); }
}
Context.instances = [];
global.AudioContext = Context;
const {sound, soundPitch, soundRate, soundVisibility} = require('../sound');
const gear = (id, r = 110, omega = 0.35) => ({id, r, omega});
const edge = (id = 1, kind = 'connected') => ({a: gear(id), b: gear(id + 1, 110, -0.35), kind});

test.beforeEach(() => {
	sound.dispose();
	Object.assign(sound, {muted: true, volume: 0.6, instrument: 'mechanical', available: true, error: '', paused: false, onChange: null});
	Context.instances.length = 0;
	global.AudioContext = Context;
	document.hidden = false;
	gears.edges = [];
	gears.items = [];
	materials.clear();
	particles.mode = 'off';
	soundColor.reset();
	sim.timeScale = 1;
});
test.afterEach(() => sound.dispose());

test('pitch and tremolo map radius, signed surface speed and time scale with bounds', () => {
	assert.equal(soundPitch(gear(1), gear(2)), 55);
	assert.equal(soundPitch(gear(1, 220), gear(2, 220)), 40);
	assert.equal(soundPitch(gear(1, 1), gear(2, 1)), 520);
	assert.ok(Math.abs(soundRate(edge(), 1) - 38.5) < 1e-8);
	const contact = edge();
	contact.a.omega *= -1;
	assert.ok(Math.abs(soundRate(contact, 0.5) - 19.25) < 1e-8);
	assert.equal(soundRate(contact, 8), 60);
	assert.equal(soundRate(contact, 0), 0);
});

test('boot, ordinary steps and mute never create AudioContext; unsupported audio is explained', () => {
	sound.init();
	gears.edges = [edge()];
	sound.step(); sound.mute();
	assert.equal(Context.instances.length, 0);
	assert.equal(sound.context, null);
	assert.equal(typeof listeners.visibilitychange, 'function');
	assert.equal(typeof listeners.pagehide, 'function');
	global.AudioContext = undefined;
	sound.init();
	assert.equal(sound.available, false);
	assert.match(sound.error, /not supported/);
});

test('explicit enable creates one sine voice per rim edge, not concentric or overlap edges', async () => {
	gears.edges = [edge(), edge(2, 'concentric'), edge(3, 'overlapped'), edge(4)];
	await sound.toggle();
	assert.equal(sound.muted, false);
	assert.equal(Context.instances.length, 1);
	assert.equal(sound.voices.length, 2);
	assert.equal(sound.context.oscillators.length, 4);
	for (const voice of sound.voices) {
		assert.equal(voice.tone.type, 'sine');
		assert.equal(voice.depth.gain.value, 0.4);
		assert.equal(voice.amplitude.gain.value, 0.6);
		assert.equal(voice.envelope.gain.value, 0.5);
		assert.ok(voice.depth.targets.includes(voice.amplitude.gain));
	}
	assert.ok(Math.abs(sound.master.gain.value - 0.09) < 1e-8);
});

test('concentric-only and disconnected scenes have no voices', async () => {
	gears.edges = [edge(1, 'concentric'), edge(2, 'overlapped')];
	await sound.toggle();
	assert.equal(sound.voices.length, 0);
	assert.equal(sound.context.oscillators.length, 0);
});

test('steady frames reuse nodes and automation; speed/radius/volume changes are smoothed live', async () => {
	gears.edges = [edge()];
	await sound.toggle();
	const voice = sound.voices[0];
	const allocations = sound.context.nodes.length;
	const calls = voice.tone.frequency.calls.length;
	for (let i = 0; i < 60; i++) sound.step();
	assert.equal(sound.context.nodes.length, allocations);
	assert.equal(voice.tone.frequency.calls.length, calls);
	gears.edges[0].a.r = gears.edges[0].b.r = 80;
	gears.edges[0].a.omega = 0.2;
	sim.timeScale = 2;
	sound.volume = 0.2;
	sound.step();
	assert.equal(sound.voices[0], voice);
	assert.equal(voice.pitch, 6050 / 80);
	assert.equal(voice.rate, 32);
	assert.ok(Math.abs(sound.master.gain.value - 0.03) < 1e-8);
	assert.ok(voice.tone.frequency.calls.every(call => call.smoothing === 0.02));
});

test('pause and stopped gears silence envelopes; resume restores normalized levels', async () => {
	gears.edges = [edge()];
	await sound.toggle();
	const voice = sound.voices[0];
	sim.timeScale = 0; sound.step();
	assert.equal(voice.level, 0);
	assert.equal(voice.rate, 0);
	assert.equal(sound.paused, true);
	sim.timeScale = 1; sound.step();
	assert.equal(voice.level, 1);
	gears.edges[0].a.omega = 0; sound.step();
	assert.equal(voice.level, 0);
});

test('cycle closure adds a voice even without group events; removed voices stop and disconnect', async () => {
	const first = edge();
	gears.edges = [first];
	await sound.toggle();
	const retained = sound.voices[0];
	gears.edges.push(edge(2)); sound.step();
	assert.equal(sound.voices.length, 2);
	assert.equal(retained.level, 0.5);
	const removed = sound.voices[1];
	gears.edges.pop(); sound.step();
	assert.equal(sound.voices.length, 1);
	assert.equal(sound.voices[0], retained);
	assert.equal(removed.tone.stopTime, 1.12);
	assert.equal(removed.envelope.gain.value, 0);
	removed.tone.finish();
	assert.ok([removed.tone, removed.tremolo, removed.depth, removed.amplitude, removed.envelope].every(node => node.disconnected));
	gears.edges = [edge(7)]; sound.step();
	assert.equal(sound.voices.length, 1);
	assert.notEqual(sound.voices[0], retained);
	assert.equal(retained.envelope.gain.value, 0);
});

test('mute suspends after a fade; quick re-enable cancels suspension and reuses context', async t => {
	t.mock.timers.enable({apis: ['setTimeout']});
	gears.edges = [edge()];
	await sound.toggle();
	const context = sound.context;
	sound.mute();
	assert.equal(sound.master.gain.value, 0);
	assert.equal(context.state, 'running');
	t.mock.timers.tick(140);
	assert.equal(context.state, 'suspended');
	await sound.toggle();
	sound.mute();
	await sound.toggle();
	t.mock.timers.tick(200);
	assert.equal(context.state, 'running');
	assert.equal(sound.context, context);
	assert.equal(context.oscillators.length, 2);
});

test('hidden tabs silence and suspend, then resume only previously enabled sound', async t => {
	t.mock.timers.enable({apis: ['setTimeout']});
	gears.edges = [edge()];
	await sound.toggle();
	document.hidden = true; soundVisibility();
	assert.equal(sound.voices[0].level, 0);
	t.mock.timers.tick(140);
	assert.equal(sound.context.state, 'suspended');
	document.hidden = false; soundVisibility();
	await Promise.resolve();
	assert.equal(sound.context.state, 'running');
	assert.equal(sound.voices[0].level, 1);
	sound.mute(); document.hidden = true; soundVisibility();
	t.mock.timers.tick(140);
	document.hidden = false; soundVisibility();
	assert.equal(sound.context.state, 'suspended');
});

test('resume rejection leaves a silent retryable mute, not a rejected UI promise', async () => {
	gears.edges = [edge()];
	await sound.toggle(); sound.mute();
	sound.context.rejectResume = true;
	await sound.toggle();
	assert.equal(sound.muted, true);
	assert.equal(sound.master.gain.value, 0);
	assert.match(sound.error, /retry/);
	sound.context.rejectResume = false;
	await sound.toggle();
	assert.equal(sound.muted, false);
	assert.equal(sound.error, '');
});

test('a second click cancels a pending resume without a late unmute', async t => {
	t.mock.timers.enable({apis: ['setTimeout']});
	await sound.toggle(); sound.mute();
	const context = sound.context;
	context.state = 'suspended';
	let finish;
	context.resume = () => new Promise(resolve => { finish = () => { context.state = 'running'; resolve(); }; });
	const pending = sound.toggle();
	assert.equal(sound.starting, true);
	await sound.toggle();
	assert.equal(sound.muted, true);
	finish(); await pending;
	t.mock.timers.tick(140);
	assert.equal(sound.muted, true);
	assert.equal(context.state, 'suspended');
});

test('closed contexts can be re-created and page disposal stops active oscillators', async () => {
	gears.edges = [edge()];
	await sound.toggle();
	const first = sound.context;
	first.state = 'closed';
	await sound.toggle();
	assert.notEqual(sound.context, first);
	assert.equal(sound.voices.length, 1);
	const last = sound.context;
	sound.dispose();
	assert.equal(last.state, 'closed');
	assert.ok(last.oscillators.every(node => node.stopTime !== undefined));
	assert.equal(sound.voices.length, 0);
	assert.equal(sound.context, null);
	assert.equal(sound.muted, true);
});

test('color selection is silent before consent; filled stationary contacts use material, not radius or speed', async () => {
	const contact = edge();
	gears.edges = [contact];
	gears.items = [contact.a, contact.b];
	sound.setInstrument('color');
	assert.equal(sound.context, null);
	await sound.toggle();
	const voice = sound.voices[0];
	assert.equal(voice.level, 0, 'empty gears are silent');
	materials.set(contact.a, [0.5, 0, 0, 0.5]);
	sound.context.currentTime += 0.11;
	sound.step();
	assert.ok(voice.level > 0);
	assert.equal(voice.cutoff, 220);
	assert.equal(voice.harmonic.type, 'triangle');
	assert.equal(voice.filter.type, 'lowpass');
	for (let i = 0; i < 40; i++) { sound.context.currentTime += 0.11; sound.step(); }
	const rate = voice.rate;
	contact.a.r = contact.b.r = 500;
	contact.a.omega = contact.b.omega = 0;
	sound.step();
	assert.equal(voice.pitch, 110);
	assert.equal(voice.rate, rate);
	assert.ok(voice.level > 0, 'stopping a painted gear does not drive color sound');
	materials.clear(); sound.context.currentTime += 0.11; sound.step();
	assert.equal(voice.level, 0);
});

test('switching instruments fades and cleans all color nodes while preserving master volume', async () => {
	const contact = edge();
	gears.edges = [contact]; gears.items = [contact.a, contact.b];
	await sound.toggle();
	const mechanical = sound.voices[0];
	sound.setInstrument('color');
	const color = sound.voices[0];
	assert.notEqual(color, mechanical);
	assert.equal(mechanical.envelope.gain.value, 0);
	materials.set(contact.a, [0, 0, 1, 1]); sound.context.currentTime += 0.11; sound.step();
	assert.equal(color.cutoff, 2120);
	assert.ok(Math.abs(color.sineMix.gain.value + color.triangleMix.gain.value - 1) < 1e-8);
	assert.ok(Math.abs(color.depth.gain.value + color.amplitude.gain.value - 1) < 1e-8);
	sound.setInstrument('mechanical');
	assert.equal(color.envelope.gain.value, 0);
	assert.ok(color.harmonic.stopTime !== undefined);
	color.tone.finish();
	assert.ok([color.harmonic, color.sineMix, color.triangleMix, color.filter].every(node => node.disconnected));
	assert.equal(sound.voices.length, 1);
	assert.equal(sound.volume, 0.6);
});

test('a stale visibility resume rejection cannot mute a later enabled context', async () => {
	await sound.toggle();
	const old = sound.context;
	let reject;
	old.resume = () => new Promise((resolve, fail) => { reject = fail; });
	soundVisibility();
	sound.dispose();
	await sound.toggle();
	reject(new Error('Old context closed'));
	await Promise.resolve(); await Promise.resolve();
	assert.equal(sound.muted, false);
	assert.equal(sound.error, '');
});
