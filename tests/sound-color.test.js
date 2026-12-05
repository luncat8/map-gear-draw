// owns: material summaries, concentric audio aggregation and continuous color mapping regressions
// edit for: active-material isolation, color/activity history and sampler cost bounds
const test = require('node:test');
const assert = require('node:assert/strict');
global.document = {createElement() { return {getContext() { return {
	createImageData(w, h) { return {data: new Uint8ClampedArray(w * h * 4)}; }, putImageData() {}
}; }}; }};
const {ink} = require('../ink');
const {particles, particlesSpawn, particlesRetire} = require('../particles');
const {soundColor, soundColorMap} = require('../sound-color');
global.ink = ink;
global.particles = particles;
global.gears = {items: [], edges: []};
const item = id => ({id, x: 0, y: 0, r: 100, angle: 0, omega: 0});
const raw = new Float64Array(128 * 4);
const target = new Float64Array(7);
let a, b, edge;

test.beforeEach(() => {
	ink.reset();
	ink.brushMix = 'add'; ink.brushCap = true;
	particles.reset();
	Object.assign(particles, {mode: 'off', friction: false, limit: 20000, combine: false});
	a = item(1); b = item(2);
	edge = {a, b, kind: 'connected'};
	gears.items = [a, b]; gears.edges = [edge];
	soundColor.reset();
});

test('empty ink summaries allocate no surfaces and filled RGB/density match buffer sums', () => {
	ink.summarize(gears.items, raw);
	assert.equal(ink.surfaces.size, 0);
	assert.ok(raw.every(value => value === 0));
	ink.fill(a, {rgb: [1, 0.5, 0]}, true);
	const surface = ink.surfaces.get(a);
	const total = surface.total;
	const dirty = surface.dirty;
	ink.summarize(gears.items, raw);
	assert.ok(Math.abs(raw[0] - 0.5) < 0.001);
	assert.ok(Math.abs(raw[1] - 0.25) < 0.001);
	assert.equal(raw[2], 0);
	assert.ok(Math.abs(raw[3] - (raw[0] + raw[1])) < 1e-8);
	assert.equal(surface.total, total);
	assert.equal(surface.dirty, dirty, 'summary reads never consume render dirtiness');
	ink.fadeSurface(surface, 0.5);
	ink.summarize(gears.items, raw);
	assert.ok(Math.abs(raw[0] - 0.25) < 0.001);
});

test('particle summaries follow live carrier layers, ignore airborne dots and reflect consolidation', () => {
	particles.mode = 'free';
	particlesSpawn(0, 0, 0, {rgb: [1, 0, 0]});
	particlesSpawn(10, 0, 0, {rgb: [0, 0, 1]});
	particlesSpawn(20, 0, 1, {rgb: [0, 1, 0]});
	particles.gearId[2] = -1;
	particles.summarize(gears.items, raw);
	assert.equal(raw[0], 1 / 128);
	assert.equal(raw[2], 1 / 128);
	assert.equal(raw[3], 2 / 128);
	assert.equal(raw[7], 0);
	particles.combine = true;
	particlesRetire(0);
	particles.summarize(gears.items, raw);
	assert.equal(raw[0], 0.5 / 128);
	assert.equal(raw[2], 0.5 / 128);
	assert.equal(raw[3], 1 / 128);
});

test('continuous color mapping has bounded gain and changes timbre without changing pitch', () => {
	const red = soundColorMap(1, 0, 0, 1, 0, new Float64Array(7));
	const blue = soundColorMap(0, 0, 1, 1, 1, new Float64Array(7));
	assert.equal(red[0], 110); assert.equal(blue[0], 110);
	assert.equal(red[1], 220); assert.equal(blue[1], 2120);
	assert.ok(blue[3] > red[3]); assert.ok(blue[4] > red[4]);
	assert.equal(red[4] + red[5], 1); assert.equal(blue[4] + blue[5], 1);
	assert.equal(red[6], 1);
	assert.equal(soundColorMap(0, 0, 0, 0, 0, target)[6], 0);
	assert.ok(soundColorMap(1, 1, 1, 0.5, 0, target)[2] < red[2], 'neutral colors reduce triangle harmonics');
	assert.ok(soundColorMap(1, 0, 0, 0.01, 0, target)[6] < red[6]);
});

test('color sampling ignores dormant ink and resets on material switches', () => {
	ink.fill(a, {rgb: [1, 0, 0]}, true);
	soundColor.sample(0); soundColor.targets(edge, target);
	assert.ok(target[6] > 0);
	assert.equal(target[1], 220);
	particles.mode = 'free';
	soundColor.sample(0.01); soundColor.targets(edge, target);
	assert.equal(target[6], 0, 'dormant ink cannot drive particle audio');
	particlesSpawn(0, 0, 0, {rgb: [0, 0, 1]});
	soundColor.sample(0.12); soundColor.targets(edge, target);
	assert.ok(target[6] > 0);
	assert.equal(target[1], 2120);
	particles.mode = 'off'; soundColor.sample(0.13); soundColor.targets(edge, target);
	assert.equal(target[1], 220);
	assert.equal(target[3], 0.35, 'a material switch does not manufacture activity');
});

test('concentric child material contributes to its parent rim voice without adding a voice', () => {
	const child = item(3);
	gears.items.push(child);
	gears.edges.push({a, b: child, kind: 'concentric'});
	ink.fill(child, {rgb: [0, 1, 0]}, true);
	soundColor.sample(0); soundColor.targets(edge, target);
	assert.ok(target[6] > 0);
	assert.equal(target[1], 1120);
	const previous = Array.from(target);
	gears.items.reverse(); soundColor.sample(0.01); soundColor.targets(edge, target);
	assert.deepEqual(Array.from(target), previous, 'stack order is not an audio/material identity');
});

test('color and density changes drive activity that decays without responding to rigid rotation', () => {
	ink.fill(a, {rgb: [1, 0, 0]}, true);
	soundColor.sample(0); soundColor.targets(edge, target);
	assert.equal(target[3], 0.35);
	a.angle = 2; a.r = 1000; a.omega = 4;
	soundColor.sample(0.11); soundColor.targets(edge, target);
	assert.equal(target[3], 0.35);
	ink.fill(a, {rgb: [0, 0, 1]}, true);
	soundColor.sample(0.22); soundColor.targets(edge, target);
	assert.ok(target[3] > 5);
	for (let i = 3; i < 50; i++) soundColor.sample(i * 0.11);
	soundColor.targets(edge, target);
	assert.ok(target[3] < 0.351);
});

test('per-gear activity detects redistribution even when pair total and average color are unchanged', () => {
	ink.fill(a, {rgb: [1, 0, 0]}, true);
	soundColor.sample(0); soundColor.targets(edge, target);
	const amount = target[6];
	ink.reset(); ink.fill(b, {rgb: [1, 0, 0]}, true);
	soundColor.sample(0.11); soundColor.targets(edge, target);
	assert.equal(target[6], amount);
	assert.equal(target[1], 220);
	assert.ok(target[3] > 5);
});

test('summaries are throttled to ten Hz and reset after regenerated gear identities', () => {
	const summarize = ink.summarize;
	let calls = 0;
	ink.summarize = (items, out) => { calls++; summarize(items, out); };
	try {
		soundColor.sample(0); soundColor.sample(0.01); soundColor.sample(0.099);
		assert.equal(calls, 1);
		soundColor.sample(0.11);
		assert.equal(calls, 2);
		gears.items = [item(1), item(2)];
		soundColor.sample(0.12);
		assert.equal(calls, 3);
		soundColor.targets(edge, target);
		assert.equal(target[6], 0, 'old edge identities cannot retain material');
	} finally { ink.summarize = summarize; }
});
