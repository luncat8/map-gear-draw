// owns: gear-local material regression checks
// edit for: brush, fill and display texture invariants
const test = require('node:test');
const assert = require('node:assert/strict');
global.document = {createElement() {
	return {getContext() { return {
		createImageData(width, height) { return {data: new Uint8ClampedArray(width * height * 4)}; },
		putImageData() {}
	}; }};
}};
const {ink} = require('../ink');
const {render, renderTone} = require('../render');
global.render = render;
global.renderTone = renderTone;
const brush = {size: 24, flow: 0.5, falloff: 'cone', rgb: [1, 0.5, 0]};
const gear = () => ({x: 10, y: 20, r: 100, angle: 0});

function channelAt(item, x, y, channel = 0) {
	return ink.surfaces.get(item).data[(y * ink.tex + x) * 3 + channel];
}

test('stamps are additive, bounded, and rotated into the local frame', () => {
	ink.reset();
	const item = gear();
	ink.paint(item, 60, 20, brush);
	assert.ok(channelAt(item, 120, 80) > 0);
	assert.equal(channelAt(item, 80, 40), 0);
	const before = channelAt(item, 120, 80);
	for (let i = 0; i < 10; i++) ink.paint(item, 60, 20, brush);
	assert.ok(channelAt(item, 120, 80) > before);
	assert.equal(channelAt(item, 120, 80), 1);
	ink.reset();
	item.angle = Math.PI / 2;
	ink.paint(item, 60, 20, brush);
	assert.ok(channelAt(item, 80, 40) > 0);
	assert.equal(channelAt(item, 120, 80), 0);
});

test('brush mix: capped add stops at the brush color, uncapped saturates, cover blends toward it', () => {
	const dim = {size: 24, flow: 0.5, falloff: 'flat', rgb: [0.4, 0.2, 0]};
	const item = gear();
	const repeat = () => { for (let i = 0; i < 20; i++) ink.paint(item, 60, 20, dim); };
	ink.reset();
	assert.equal(ink.brushMix, 'add');
	assert.equal(ink.brushCap, true);
	repeat();
	assert.ok(Math.abs(channelAt(item, 120, 80) - 0.4) < 1e-6);
	assert.ok(Math.abs(channelAt(item, 120, 80, 1) - 0.2) < 1e-6);
	ink.surfaces.get(item).data[(80 * ink.tex + 120) * 3 + 2] = 0.9;
	repeat();
	assert.ok(Math.abs(channelAt(item, 120, 80) - 0.4) < 1e-6, 'capped repeats stay at the brush color');
	assert.ok(Math.abs(channelAt(item, 120, 80, 2) - 0.9) < 1e-6, 'brighter ink is kept, never darkened');
	ink.brushCap = false;
	repeat();
	assert.equal(channelAt(item, 120, 80), 1);
	ink.brushMix = 'cover';
	repeat();
	assert.ok(Math.abs(channelAt(item, 120, 80) - 0.4) < 1e-4);
	assert.ok(channelAt(item, 120, 80, 2) < 1e-4, 'cover replaces channels the brush lacks');
	ink.brushMix = 'add';
	ink.brushCap = true;
});

test('paint ceiling lets uncapped add store energy above SDR white', () => {
	const dim = {size: 24, flow: 0.5, falloff: 'flat', rgb: [0.4, 0.2, 0]};
	const item = gear();
	ink.reset();
	ink.brushCap = false;
	ink.paintCeiling = 4;
	for (let i = 0; i < 30; i++) ink.paint(item, 60, 20, dim);
	const stored = channelAt(item, 120, 80);
	assert.ok(Math.abs(stored - 4) < 1e-3, `repeats accumulate to the ceiling, got ${stored}`);
	ink.paintCeiling = 1;
	ink.paint(item, 60, 20, dim);
	assert.equal(channelAt(item, 120, 80), stored, 'a lower ceiling never darkens stored ink');
	ink.reset();
	ink.paintCeiling = 1;
	ink.brushCap = true;
});

test('fill covers the disc and display preserves transparency', () => {
	ink.reset();
	const item = gear();
	ink.fill(item, brush);
	assert.equal(channelAt(item, 80, 80), 0.5);
	assert.equal(channelAt(item, 80, 80, 1), 0.25);
	assert.equal(channelAt(item, 0, 0), 0);
	render.toneMap = 'clamp';
	ink.image(item);
	const pixels = ink.surfaces.get(item).pixels.data;
	assert.equal(pixels[3], 0);
	assert.equal(pixels[(80 * 160 + 80) * 4 + 3], 128);
	render.toneMap = 'hue';
	ink.reset();
	assert.equal(ink.image(item), null);
});

test('fill shares the brush mix and cap, including brighter existing channels', () => {
	const item = gear();
	const dim = {rgb: [0.4, 0.2, 0]};
	ink.reset();
	ink.brushMix = 'add';
	ink.brushCap = true;
	ink.fill(item, {rgb: [1, 0, 1]});
	for (let i = 0; i < 10; i++) ink.fill(item, dim);
	assert.ok(Math.abs(channelAt(item, 80, 80) - 0.5) < 1e-6, 'brighter ink remains');
	assert.ok(Math.abs(channelAt(item, 80, 80, 1) - 0.2) < 1e-6, 'repeats cap at applied color');
	assert.equal(channelAt(item, 80, 80, 2), 0.5);
	ink.brushCap = false;
	for (let i = 0; i < 10; i++) ink.fill(item, dim);
	assert.equal(channelAt(item, 80, 80), 1);
	assert.equal(channelAt(item, 80, 80, 1), 1);
	ink.brushMix = 'cover';
	ink.fill(item, dim);
	assert.ok(Math.abs(channelAt(item, 80, 80) - 0.7) < 1e-6);
	assert.ok(Math.abs(channelAt(item, 80, 80, 1) - 0.6) < 1e-6);
	assert.equal(channelAt(item, 80, 80, 2), 0.25);
	assert.equal(channelAt(item, 0, 0), 0);
	const total = ink.surfaces.get(item).data.reduce((a, b) => a + b, 0);
	assert.ok(Math.abs(ink.surfaces.get(item).total - total) < 0.01);
	ink.brushMix = 'add';
	ink.brushCap = true;
});

test('tone maps keep channel ratios, soft-clip and cap; display applies the active map', () => {
	const out = renderTone(1, 0.5, 0, 'hue', 1.6, render.toneOut);
	assert.equal(out[0] / out[1], 2);
	renderTone(4, 4, 4, 'reinhard', 1.6, out);
	assert.ok(out[0] < 1 && out[0] === out[1]);
	renderTone(1.4, 0.5, 0, 'clamp', 1.6, out);
	assert.deepEqual([...out], [1, 0.5, 0]);
	ink.reset();
	const item = gear();
	ink.fill(item, {rgb: [1, 0, 0]});
	render.toneMap = 'clamp';
	ink.image(item);
	assert.equal(ink.surfaces.get(item).pixels.data[(80 * 160 + 80) * 4 + 3], 128);
	render.toneMap = 'hue';
	ink.image(item);
	const hueAlpha = ink.surfaces.get(item).pixels.data[(80 * 160 + 80) * 4 + 3];
	assert.ok(hueAlpha > 0 && hueAlpha < 128, 'hue compresses mid luminance');
	render.toneMap = 'hue';
});

global.gears = {items: []};
const sum = item => ink.surfaces.get(item).data.reduce((total, value) => total + value, 0);
const amount = items => items.reduce((total, item) => total + (ink.surfaces.has(item) ? sum(item) * item.r * item.r : 0), 0);
const close = (actual, expected, label) => assert.ok(Math.abs(actual - expected) <= Math.abs(expected) * 1e-4 + 1e-6, `${label}: ${actual} vs ${expected}`);
function layout(...items) {
	ink.reset();
	ink.redistMode = 'empty';
	ink.fadeHalfLife = 0;
	ink.transferRate = 0.5;
	gears.items = items;
	return items;
}

test('cached totals follow capped paint and fill', () => {
	const [item] = layout(gear());
	for (let i = 0; i < 6; i++) ink.paint(item, 60, 20, brush);
	close(ink.surfaces.get(item).total, sum(item), 'paint');
	ink.fill(item, brush);
	close(ink.surfaces.get(item).total, sum(item), 'fill');
});

test('pairs include only true overlaps, not concentric or rim contact', () => {
	layout({x: 0, y: 0, r: 50, angle: 0}, {x: 0, y: 0, r: 20, angle: 0}, {x: 100, y: 0, r: 50, angle: 0}, {x: 160, y: 0, r: 50, angle: 0});
	ink.step(1 / 30);
	assert.equal(ink.pairs.length, 1);
	assert.equal(ink.pairs[0].fine, gears.items[2]);
});

test('a fully nested gear has no overlap lens with its container and keeps its ink', () => {
	const [big, small] = layout({x: 0, y: 0, r: 100, angle: 0.3}, {x: 40, y: 0, r: 30, angle: 1.1});
	ink.fill(small, brush);
	const before = amount([big, small]);
	for (let i = 0; i < 6; i++) ink.step(1 / 30);
	assert.equal(ink.pairs.length, 0);
	close(amount([big, small]), before, 'nested ink conserved');
	assert.equal(ink.surfaces.get(big), undefined, 'nothing drains into the container');
});

test('empty-gear rule drains the full side through the lens, then holds', () => {
	const [a, b] = layout({x: 0, y: 0, r: 100, angle: 0.3}, {x: 120, y: 0, r: 100, angle: 1.1});
	ink.paint(a, 60, 0, {...brush, size: 40});
	ink.paint(a, -60, 0, {...brush, size: 40});
	const before = amount([a, b]);
	ink.step(1 / 30);
	assert.ok(ink.surfaces.get(b).total > 0.1);
	close(amount([a, b]), before, 'conserved');
	assert.ok(ink.surfaces.get(a).total > 0.1, 'ink outside the lens waits for rotation');
	const waiting = Float32Array.from(ink.surfaces.get(a).data);
	ink.step(1 / 30);
	assert.deepEqual(ink.surfaces.get(a).data, waiting, 'nothing new enters a static lens');
	for (let i = 0; i < 60 && ink.surfaces.get(a).total > 1e-4; i++) {
		a.angle += 0.1;
		ink.step(1 / 30);
	}
	close(ink.surfaces.get(a).total, 0, 'source drains as rotation carries ink through');
	close(amount([a, b]), before, 'conserved across the drain');
	ink.step(1 / 30);
	ink.paint(a, 60, 0, brush);
	const repainted = Float32Array.from(ink.surfaces.get(a).data);
	ink.step(1 / 30);
	assert.deepEqual(ink.surfaces.get(a).data, repainted, 'fed receiver blocks re-fire');
	ink.surfaces.get(b).data.fill(0);
	ink.surfaces.get(b).total = 0;
	ink.step(1 / 30);
	assert.ok(ink.surfaces.get(b).total > 0, 'an emptied receiver re-arms the pair');
});

test('empty-gear rule conserves area-weighted ink across radii both ways', () => {
	const [small, large] = layout({x: 0, y: 0, r: 40, angle: 0.7}, {x: 90, y: 10, r: 110, angle: 2});
	ink.fill(small, brush);
	let before = amount([small, large]);
	ink.step(1 / 30);
	assert.ok(ink.surfaces.get(large).total > 0);
	close(amount([small, large]), before, 'fine to coarse');
	ink.reset();
	ink.fill(large, brush);
	before = amount([small, large]);
	ink.step(1 / 30);
	assert.ok(ink.surfaces.get(small).total > 0);
	close(amount([small, large]), before, 'coarse to fine');
	close(ink.surfaces.get(small).total, sum(small), 'receiver total cache');
	close(ink.surfaces.get(large).total, sum(large), 'source total cache');
});

test('leveling exchanges both ways and conserves', () => {
	const [a, b] = layout({x: 0, y: 0, r: 60, angle: 0}, {x: 70, y: 0, r: 90, angle: 0.4});
	ink.redistMode = 'level';
	ink.fill(a, {rgb: [1, 0, 0]});
	ink.fill(b, {rgb: [0, 0, 1]});
	const before = amount([a, b]);
	for (let i = 0; i < 5; i++) ink.step(1 / 30);
	const blue = ink.surfaces.get(a).data.reduce((total, value, index) => total + (index % 3 === 2 ? value : 0), 0);
	const red = ink.surfaces.get(b).data.reduce((total, value, index) => total + (index % 3 === 0 ? value : 0), 0);
	assert.ok(blue > 0 && red > 0);
	close(amount([a, b]), before, 'level conserved');
});

test('fade halves per half-life and freezes at zero dt', () => {
	const [item] = layout(gear());
	ink.fadeHalfLife = 1;
	ink.fill(item, brush);
	const start = sum(item);
	ink.step(0);
	assert.equal(sum(item), start);
	for (let i = 0; i < 30; i++) ink.step(1 / 30 + 1e-9);
	close(sum(item), start / 2, 'half');
	ink.fadeHalfLife = 0.05;
	for (let i = 0; i < 90; i++) ink.step(1 / 30);
	assert.equal(ink.surfaces.get(item).total, 0);
	assert.equal(sum(item), 0);
});


test('replacement fill discards existing colors independently of brush mix and cap', () => {
	for (const mode of ['add', 'cover']) for (const cap of [false, true]) {
		const [item] = layout(gear());
		ink.brushMix = mode;
		ink.brushCap = cap;
		ink.fill(item, {rgb: [1, 0, 1]});
		ink.fill(item, {rgb: [0, 0.8, 0]}, true);
		ink.fill(item, {rgb: [0, 0.8, 0]}, true);
		assert.equal(channelAt(item, 80, 80), 0);
		close(channelAt(item, 80, 80, 1), 0.4, 'replacement green');
		assert.equal(channelAt(item, 80, 80, 2), 0);
		close(ink.surfaces.get(item).total, sum(item), 'replacement total');
	}
	ink.brushMix = 'add';
	ink.brushCap = true;
});

test('fade reduces colored ink opacity and ends transparent in every tone map', () => {
	for (const mode of ['hue', 'reinhard', 'clamp']) {
		const [item] = layout(gear());
		render.toneMap = mode;
		ink.fadeHalfLife = 0.5;
		ink.fill(item, {rgb: [0.2, 0.8, 0.4]});
		const surface = ink.surfaces.get(item);
		const p = (80 * ink.tex + 80) * 4;
		ink.image(item);
		const before = Array.from(surface.pixels.data.slice(p, p + 4));
		for (let i = 0; i < 15; i++) ink.step(1 / 30 + 1e-9);
		ink.image(item);
		const faded = Array.from(surface.pixels.data.slice(p, p + 4));
		assert.ok(faded[3] > 0 && faded[3] < before[3], mode + ' fades alpha');
		assert.ok(faded[1] > faded[0] && faded[2] > faded[0], mode + ' retains color, not black');
		for (let i = 0; i < 600; i++) ink.step(1 / 30 + 1e-9);
		ink.image(item);
		assert.equal(surface.total, 0);
		assert.equal(surface.pixels.data[p + 3], 0, mode + ' returns to transparency');
	}
	render.toneMap = 'hue';
	ink.fadeHalfLife = 0;
});

test('toothed material surfaces mask to tooth silhouettes and exclude interlocking teeth from lens transfer', () => {
	const {gears: realGears} = require('../gears');
	Object.assign(realGears, {profile: 'teeth', toothModule: 6, toothAngle: 20, countConnected: 1, countConcentric: 0, countOverlapped: 0, seed: 7});
	realGears.regenerate();
	const [a, b] = realGears.items;
	assert.ok(Math.hypot(a.x - b.x, a.y - b.y) < a.outerR + b.outerR, 'outer teeth interlock');
	layout(a, b);
	gears.edges = realGears.edges;
	ink.redistMode = 'level';
	ink.fill(a, {rgb: [1, 0, 0]});
	ink.step(1 / 30);
	assert.equal(ink.pairs.length, 0, 'meshing teeth are not treated as an overlap lens');
	assert.equal(ink.surfaces.has(b), false, 'no ink transfers across tooth engagement');

	const overlapA = {x: 0, y: 0, r: 60, rootR: 52.5, outerR: 66, angle: 0};
	const overlapB = {x: 70, y: 0, r: 90, rootR: 82.5, outerR: 96, angle: 0.4};
	layout(overlapA, overlapB);
	ink.redistMode = 'empty';
	ink.fill(overlapA, brush);
	const conserved = sum(overlapA) * overlapA.outerR * overlapA.outerR;
	ink.step(1 / 30);
	assert.equal(ink.pairs.length, 1);
	assert.ok(ink.surfaces.get(overlapB).total > 0);
	const after = sum(overlapA) * overlapA.outerR * overlapA.outerR + sum(overlapB) * overlapB.outerR * overlapB.outerR;
	close(after, conserved, 'outerR material disc conservation');
	realGears.profile = 'flat';
	realGears.regenerate();
});

test('coverage masks follow the tooth silhouette and stay deterministic', () => {
	const {gears: realGears} = require('../gears');
	Object.assign(realGears, {profile: 'teeth', toothModule: 6, toothAngle: 20, countConnected: 0, countConcentric: 0, countOverlapped: 1, seed: 11});
	realGears.regenerate();
	const item = realGears.items[0];
	const tex = ink.tex;
	const extent = item.outerR;
	const at = (wx, wy) => {
		const px = Math.floor((wx / extent + 1) * tex / 2);
		const py = Math.floor((wy / extent + 1) * tex / 2);
		if (px < 0 || px >= tex || py < 0 || py >= tex) return 0;
		return item.mask[py * tex + px];
	};
	assert.equal(at(0, 0), 1, 'deep inside the root disc is fully covered');
	assert.equal(at(item.rootR * 0.5, 0), 1, 'well inside rootR is fully covered');
	let crest = 0;
	for (let r = item.rootR; r <= extent; r += extent / 320) crest = Math.max(crest, at(r, 0));
	assert.ok(crest > 0, 'the tooth crest at angle 0 carries coverage');
	assert.equal(at(extent * 1.02, 0), 0, 'beyond outerR is hard zero');
	assert.equal(at(extent * 0.72, extent * 0.72), 0, 'square corners outside the rim stay zero');
	const first = Float32Array.from(item.mask);
	realGears.regenerate();
	assert.deepEqual(Float32Array.from(realGears.items[0].mask), first, 'same seed, same mask');
	// mask-gated material: fills and stamps never write outside the silhouette, crests take ink
	item.angle = 0;
	layout(item);
	ink.fill(item, {rgb: [1, 0, 0]});
	ink.paint(item, item.x + extent - extent / 80, item.y, {size: 8, flow: 0.5, falloff: 'flat', rgb: [0, 1, 0]});
	const data = ink.surfaces.get(item).data;
	const crestIndex = Math.floor((0 + 1) * tex / 2) * tex + Math.floor(((extent - 2 * extent / tex) / extent + 1) * tex / 2);
	assert.ok(data[crestIndex * 3 + 1] > 0, 'a stamp lands on the crest');
	for (let i = 0; i < item.mask.length; i++) {
		if (item.mask[i] > 0) continue;
		assert.equal(data[i * 3] + data[i * 3 + 1] + data[i * 3 + 2], 0, 'no ink outside the mask');
	}
	realGears.profile = 'flat';
	realGears.regenerate();
});

test('with rim trickle off (default) a painted meshed pair bleeds nothing across a full revolution', () => {
	const {gears: realGears} = require('../gears');
	Object.assign(realGears, {profile: 'teeth', toothModule: 6, toothAngle: 20, countConnected: 1, countConcentric: 0, countOverlapped: 0, seed: 7});
	realGears.regenerate();
	const [a, b] = realGears.items;
	layout(a, b);
	gears.edges = realGears.edges;
	ink.redistMode = 'level';
	ink.rimTrickle = false;
	ink.fill(a, {rgb: [1, 0, 0]});
	ink.step(1 / 30);
	assert.equal(ink.pairs.length, 0, 'no pairs while trickle is off');
	assert.equal(ink.rimTrickle, false, 'trickle is disabled by default');
	const stepAngle = 0.05;
	for (let i = 0; i < Math.ceil(Math.PI * 2 / stepAngle); i++) {
		a.angle += stepAngle;
		b.angle -= stepAngle * a.teeth / b.teeth;
		ink.step(1 / 30);
	}
	assert.equal(ink.surfaces.has(b), false, 'zero cross-gear bleed across a full revolution');
	assert.ok(ink.surfaces.get(a).total > 0, 'the painted gear keeps its ink');
	realGears.profile = 'flat';
	realGears.regenerate();
});

test('rim trickle exchanges only through the contact zone, conserves, and stops when toggled off', () => {
	const {gears: realGears} = require('../gears');
	Object.assign(realGears, {profile: 'teeth', toothModule: 6, toothAngle: 20, countConnected: 1, countConcentric: 0, countOverlapped: 0, seed: 7});
	realGears.regenerate();
	const [a, b] = realGears.items;
	layout(a, b);
	gears.edges = realGears.edges;
	ink.redistMode = 'level';
	ink.transferRate = 0.5;
	ink.rimTrickle = true;
	ink.rebuild();
	assert.equal(ink.pairs.length, 1, 'the meshed edge joins as a rim pair');
	assert.equal(ink.pairs[0].kind, 'rim');
	ink.fill(a, {rgb: [1, 0, 0]});
	const area = item => sum(item) * item.outerR * item.outerR;
	const before = area(a);
	// a texel on a's far side, opposite the contact toward b, must never move in level mode
	const toB = Math.atan2(b.y - a.y, b.x - a.x) - a.angle;
	const farLx = -Math.cos(toB) * 0.5;
	const farLy = -Math.sin(toB) * 0.5;
	const farIndex = (Math.floor((farLy + 1) * ink.tex / 2) * ink.tex + Math.floor((farLx + 1) * ink.tex / 2)) * 3;
	const farBefore = ink.surfaces.get(a).data[farIndex];
	for (let i = 0; i < 10; i++) ink.step(1 / 30);
	assert.ok(ink.surfaces.get(b).total > 0, 'the contact zone exchanges ink');
	close(area(a) + area(b), before, 'rim level conserves area-weighted ink');
	assert.equal(ink.surfaces.get(a).data[farIndex], farBefore, 'ink away from the contact zone does not move');
	// every texel the partner received sits near a's body: within a's extent plus the clearance
	const texelWorld = 2 * b.outerR / ink.tex;
	const dataB = ink.surfaces.get(b).data;
	let received = 0;
	for (let py = 0; py < ink.tex; py++) {
		const ly = (py + 0.5) * 2 / ink.tex - 1;
		for (let px = 0; px < ink.tex; px++) {
			const lx = (px + 0.5) * 2 / ink.tex - 1;
			if (dataB[(py * ink.tex + px) * 3] <= 0) continue;
			received++;
			const wx = b.x + (lx * Math.cos(b.angle) - ly * Math.sin(b.angle)) * b.outerR;
			const wy = b.y + (lx * Math.sin(b.angle) + ly * Math.cos(b.angle)) * b.outerR;
			assert.ok(Math.hypot(wx - a.x, wy - a.y) <= a.outerR + 3.75 + texelWorld, 'received ink stays in the contact zone');
		}
	}
	assert.ok(received > 0);
	// toggling off stops transfer immediately and leaves buffers untouched
	ink.rimTrickle = false;
	ink.rebuild();
	assert.equal(ink.pairs.length, 0);
	const frozenA = Float32Array.from(ink.surfaces.get(a).data);
	const frozenB = Float32Array.from(ink.surfaces.get(b).data);
	for (let i = 0; i < 5; i++) ink.step(1 / 30);
	assert.deepEqual(ink.surfaces.get(a).data, frozenA, 'buffers untouched after the toggle');
	assert.deepEqual(ink.surfaces.get(b).data, frozenB, 'no further transfer after the toggle');
	realGears.profile = 'flat';
	realGears.regenerate();
});

test('reframe keeps strokes at their world radii across flat -> teeth -> sine', () => {
	const {gears: realGears} = require('../gears');
	Object.assign(realGears, {profile: 'flat', toothModule: 6, toothAngle: 20, countConnected: 0, countConcentric: 0, countOverlapped: 1, seed: 5});
	realGears.regenerate();
	const item = realGears.items[0];
	item.angle = 0;
	layout(item);
	const tex = ink.tex;
	const extentFlat = item.outerR;
	const radius = extentFlat * 0.6;
	for (let t = 0; t < 64; t++) {
		const angle = t / 64 * Math.PI * 2;
		ink.paint(item, item.x + Math.cos(angle) * radius, item.y + Math.sin(angle) * radius, {size: 4, flow: 0.5, falloff: 'flat', rgb: [1, 0, 0]});
	}
	const surface = ink.surfaces.get(item);
	const ringRadius = () => {
		let weight = 0;
		let total = 0;
		for (let py = 0; py < tex; py++) {
			const ly = (py + 0.5) * 2 / tex - 1;
			for (let px = 0; px < tex; px++) {
				const value = surface.data[(py * tex + px) * 3];
				if (value < 0.05) continue;
				const lx = (px + 0.5) * 2 / tex - 1;
				weight += value;
				total += value * Math.hypot(lx, ly) * item.outerR;
			}
		}
		return weight > 0 ? total / weight : 0;
	};
	const tolerance = () => extentFlat * 0.05;
	assert.ok(Math.abs(ringRadius() - radius) < tolerance(), 'flat ring sits at its world radius');
	for (const profile of ['teeth', 'sine']) {
		const oldExtent = item.outerR;
		realGears.profile = profile;
		realGears.activeProfile = profile;
		realGears.activeModule = 6;
		realGears.activeAngle = 20;
		const teeth = Math.max(realGears.minTeeth(20), Math.round(item.r * 2 / 6));
		item.teeth = teeth;
		item.r = 6 * teeth / 2;
		realGears.attachGeometry(item);
		ink.reframe(item, oldExtent, item.outerR);
		assert.ok(Math.abs(ringRadius() - radius) < tolerance(), profile + ' keeps the world radius');
	}
	realGears.profile = 'flat';
	realGears.regenerate();
});

test('swap trades whole texels between overlapping gears: no blends, counts and caches hold', () => {
	const [a, b] = layout({x: 0, y: 0, r: 60, angle: 0.2}, {x: 70, y: 0, r: 60, angle: 1.3});
	ink.redistMode = 'swap';
	ink.fill(a, {rgb: [1, 0, 0]});
	ink.fill(b, {rgb: [0, 0, 1]});
	const tally = () => {
		let red = 0, blue = 0, blended = 0;
		for (const item of [a, b]) {
			const data = ink.surfaces.get(item).data;
			for (let i = 0; i < data.length; i += 3) {
				if (data[i] === 0.5 && data[i + 1] === 0 && data[i + 2] === 0) red++;
				else if (data[i] === 0 && data[i + 1] === 0 && data[i + 2] === 0.5) blue++;
				else if (data[i] || data[i + 1] || data[i + 2]) blended++;
			}
		}
		return {red, blue, blended};
	};
	const before = tally();
	for (let i = 0; i < 6; i++) {
		a.angle += 0.05;
		ink.step(1 / 30);
	}
	assert.deepEqual(tally(), before, 'a permutation keeps every texel value');
	const blueInA = ink.surfaces.get(a).data.reduce((total, value, index) => total + (index % 3 === 2 ? value : 0), 0);
	assert.ok(blueInA > 0, 'swapped texels arrive on the other gear');
	close(ink.surfaces.get(a).total, sum(a), 'a total cache');
	close(ink.surfaces.get(b).total, sum(b), 'b total cache');
	ink.redistMode = 'level';
});

test('gear color recolors painted texels only: full color by default, keep brightness preserves sums', () => {
	const [item] = layout(gear());
	ink.redistMode = 'level';
	const painted = () => ink.surfaces.get(item).data.reduce((count, value, index, data) =>
		count + (index % 3 === 0 && data[index] + data[index + 1] + data[index + 2] > 0 ? 1 : 0), 0);
	const green = () => ink.surfaces.get(item).data.reduce((count, value, index, data) =>
		count + (index % 3 === 0 && data[index] === 0 && data[index + 1] > 0 ? 1 : 0), 0);
	ink.paint(item, 40, 20, {size: 60, flow: 0.4, falloff: 'flat', rgb: [1, 0, 0]});
	const area = painted();
	ink.step(1);
	assert.equal(green(), 0, 'a gear without its own color never recolors');
	gears.setTint = (target, rgb) => { target.tint = Float32Array.from(rgb); };
	gears.setTint(item, [0, 1, 0]);
	ink.gearColor = true;
	ink.recolorRate = 2;
	for (let i = 0; i < 90; i++) ink.step(1 / 30);
	assert.equal(painted(), area, 'empty texels stay empty');
	assert.ok(green() > area * 0.95, `most painted texels converted: ${green()} of ${area}`);
	const data = ink.surfaces.get(item).data;
	for (let i = 0; i < data.length; i += 3) {
		if (data[i + 1] > 0) assert.deepEqual([data[i], data[i + 1], data[i + 2]], [0, 1, 0], 'full mode sets the gear color');
	}
	close(ink.surfaces.get(item).total, sum(item), 'full mode total cache');
	ink.reset();
	ink.recolorKeep = true;
	ink.paint(item, 40, 20, {size: 60, flow: 0.4, falloff: 'cone', rgb: [1, 0.5, 0]});
	const before = sum(item);
	for (let i = 0; i < 90; i++) ink.step(1 / 30);
	assert.ok(green() > area * 0.5, 'keep mode recolors too');
	close(sum(item), before, 'keep mode conserves material');
	close(ink.surfaces.get(item).total, sum(item), 'keep mode total cache');
	ink.gearColor = false;
	ink.recolorKeep = false;
	ink.recolorRate = 0.25;
});

test('equal-sum color swaps mark both surfaces dirty and missed recolor samples leave clean surfaces clean', () => {
	const [a, b] = layout(Object.assign(gear(), {x: 100, y: 100, r: 80}), Object.assign(gear(), {x: 140, y: 100, r: 80}));
	ink.redistMode = 'swap';
	ink.fadeHalfLife = 0;
	ink.transferRate = 0.5;
	ink.fill(a, {rgb: [1, 0.5, 0]});
	ink.fill(b, {rgb: [0, 1, 0.5]});
	ink.surfaces.get(a).dirty = false;
	ink.surfaces.get(b).dirty = false;
	ink.step(1 / 30);
	assert.equal(ink.surfaces.get(a).dirty, true, 'equal-sum swap marks source surface dirty');
	assert.equal(ink.surfaces.get(b).dirty, true, 'equal-sum swap marks partner surface dirty');
	ink.redistMode = 'level';
	const [c] = layout(gear());
	ink.paint(c, c.x + 70, c.y, {size: 4, flow: 1, falloff: 'flat', rgb: [1, 0, 0]});
	gears.setTint = (target, rgb) => { target.tint = Float32Array.from(rgb); };
	gears.setTint(c, [0, 1, 0]);
	ink.gearColor = true;
	ink.recolorRate = 0.01;
	ink.surfaces.get(c).dirty = false;
	const random = Math.random;
	try { Math.random = () => 0.5; ink.step(1 / 60); } finally { Math.random = random; }
	assert.equal(ink.surfaces.get(c).dirty, false, 'empty-texel recolor samples do not dirty the surface');
	ink.gearColor = false;
	ink.recolorRate = 0.25;
});

test('random removal has a half-life, preserves surviving texels and updates totals', () => {
	const [item] = layout(gear());
	ink.fadeRandomHalfLife = 1;
	ink.fill(item, {rgb: [0.4, 0.8, 0.2]});
	const surface = ink.surfaces.get(item);
	const before = surface.data.slice();
	const start = sum(item);
	const random = Math.random;
	let state = 7123;
	try {
		Math.random = () => { state = (Math.imul(state, 1664525) + 1013904223) >>> 0; return state / 4294967296; };
		ink.step(0);
		assert.equal(sum(item), start);
		for (let i = 0; i < 30; i++) ink.step(1 / 30 + 1e-9);
		assert.ok(Math.abs(sum(item) / start - 0.5) < 0.03);
		for (let i = 0; i < before.length; i += 3) {
			const retained = surface.data[i] !== 0;
			for (let c = 0; c < 3; c++) assert.equal(surface.data[i + c], retained ? before[i + c] : 0);
		}
		close(surface.total, sum(item), 'random fade total');
		ink.fadeRandomHalfLife = 0.05;
		for (let i = 0; i < 90; i++) ink.step(1 / 30);
		assert.equal(surface.total, 0);
		assert.equal(sum(item), 0);
	} finally {
		Math.random = random;
		ink.fadeRandomHalfLife = 0;
	}
});
