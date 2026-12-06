// owns: particle motion, layer occupancy and material lifecycle regressions
// edit for: roll-off, all-gear capture, gravity transfer and particle limits
const test = require('node:test');
const assert = require('node:assert/strict');
const {gears} = require('../gears');
const {particles: p, particlesSpawn: spawn, particleCap, particlesBuildHash: hash,
	particlesGravityLayer: transfer, particlesContacts: contacts, particlesRetire: retire, particlesFull} = require('../particles');
global.gears = gears;
global.ink = {fadeHalfLife: 0};
const brush = {size: 30, flow: 0.02, falloff: 'flat', rgb: new Float32Array([0.2, 0.6, 1])};
const disc = (x = 0, y = 0, r = 100, omega = 0) => ({x, y, r, omega, angle: 0, neighbors: []});
function reset(mode = 'free', items = [disc()]) {
	p.reset();
	Object.assign(p, {mode, layers: 'top', mass: true, friction: true, countPerStamp: 12, limit: particleCap, lifetime: 0, combine: false, recycle: true});
	gears.items = items;
	ink.fadeHalfLife = 0;
}
function advance(seconds) {
	for (let i = 0; i < seconds * 60; i++) p.step(1 / 60);
}
let random;
test.beforeEach(() => {
	random = Math.random;
	let state = 42;
	Math.random = () => { state = (Math.imul(state, 1664525) + 1013904223) >>> 0; return state / 4294967296; };
});
test.afterEach(() => { Math.random = random; });

test('finite drag and mass roll off a fast gear; massless surface advection retains radius', () => {
	reset('free', [disc(0, 0, 100, 4)]);
	spawn(85, 0, 0, brush);
	advance(0.6);
	assert.equal(p.gearId[0], -1);
	assert.ok(Math.hypot(p.x[0], p.y[0]) > 100);
	reset('free', [disc(0, 0, 100, 4)]);
	p.mass = false;
	spawn(85, 0, 0, brush);
	advance(2);
	assert.ok(Math.abs(Math.hypot(p.x[0], p.y[0]) - 85) < 1e-8);
	assert.equal(p.gearId[0], 0);
});

test('friction disabled does not drag stationary particles with a turning surface', () => {
	reset('free', [disc(0, 0, 100, 4)]);
	p.friction = false;
	spawn(50, 0, 0, brush);
	advance(1);
	assert.equal(p.x[0], 50);
	assert.equal(p.y[0], 0);
});

test('top policy overrides targeted emissions and moves onto the visible covering gear', () => {
	reset('free', [disc(), disc(0, 0, 50)]);
	p.paint(gears.items[0], 0, 0, brush);
	assert.ok(p.count > 0);
	assert.ok(Array.from(p.gearId.subarray(0, p.count)).every(layer => layer === 1));
	p.reset();
	spawn(0, 0, 0, brush);
	p.step(1 / 60);
	assert.equal(p.gearId[0], 1);
	spawn(75, 0, 0, brush);
	p.step(1 / 60);
	assert.equal(p.gearId[1], 0, 'uncovered part of the bottom gear still carries material');
});

test('a gear fully inside another keeps its top-policy particles and its gravity floor', () => {
	reset('free', [disc(40, 0, 30), disc(0, 0, 100)]);
	p.friction = false;
	spawn(40, 0, 0, brush);
	p.step(1 / 60);
	assert.equal(p.gearId[0], 0, 'the inner gear owns the point even below the container');
	reset('gravity', [disc(0, 0, 100), disc(40, 0, 30)]);
	spawn(40, 0, 1, brush);
	advance(1.5);
	assert.equal(p.gearId[0], 1, 'gravity never drops a nested carrier through to its container');
	assert.ok(p.y[0] > 10 && p.y[0] < 40, 'the particle rests on the inner gear floor');
});

test('random exchange samples every overlapping layer, never a disconnected distant gear', () => {
	reset('free', [disc(), disc(), disc(), disc(1000, 0)]);
	p.layers = 'random';
	p.friction = false;
	spawn(0, 0, 0, brush);
	const visited = new Set();
	for (let i = 0; i < 1200; i++) { p.step(1 / 60); visited.add(p.gearId[0]); }
	assert.deepEqual([...visited].sort(), [0, 1, 2]);
	assert.deepEqual(Array.from(p.r.subarray(0, 1)), [brush.rgb[0]], 'carrier changes do not mix color');
});

test('a flying particle is caught by any covering gear, not just graph neighbors', () => {
	reset('free', [disc(0, 0, 20), disc(70, 0, 25)]);
	p.friction = false;
	spawn(19, 0, 0, brush);
	p.vx[0] = 70;
	advance(0.5);
	assert.equal(p.gearId[0], 1);
	assert.ok(p.x[0] > 45);
});

test('free capture uses tooth silhouettes; gravity uses flat circles without mutating the profile', () => {
	Object.assign(gears, {activeProfile: 'triangles', activeModule: 6, activeAngle: 20});
	const item = {...disc(), teeth: 34};
	gears.attachGeometry(item);
	reset('free', [item]);
	let outsidePitch = null;
	for (let angle = 0; angle < Math.PI * 2; angle += 0.01) {
		const x = Math.cos(angle) * (item.r + 0.5), y = Math.sin(angle) * (item.r + 0.5);
		if (p.contains(item, x, y)) { outsidePitch = [x, y]; break; }
	}
	assert.ok(outsidePitch, 'tooth tip is part of the free-mode surface');
	p.mode = 'gravity';
	assert.equal(p.contains(item, ...outsidePitch), false);
	assert.equal(gears.activeProfile, 'triangles');
	assert.ok(item.contour);
});

test('same-layer particles separate without exchanging color; separate Z layers do not collide', () => {
	reset('gravity', [disc(), disc()]);
	spawn(0, 0, 0, brush);
	spawn(1, 0, 0, brush);
	hash(); contacts();
	assert.ok(Math.abs(p.x[1] - p.x[0]) >= 4 - 1e-8);
	assert.equal(p.r[0], brush.rgb[0]);
	p.x[0] = p.x[1] = 0;
	p.gearId[1] = 1;
	hash(); contacts();
	assert.equal(p.x[0], 0);
	assert.equal(p.x[1], 0);
});

test('gravity falls in +Y and settles against hollow walls; friction spins contents', () => {
	reset('gravity');
	spawn(0, 0, 0, brush);
	advance(3);
	assert.ok(p.y[0] > 97 && p.y[0] <= 98.00001);
	assert.ok(Math.abs(p.x[0]) < 1e-8);
	reset('gravity', [disc(0, 0, 100, 2)]);
	spawn(0, 98, 0, brush);
	advance(0.5);
	assert.ok(Math.abs(p.x[0]) > 10, 'wall friction mixes particles');
	assert.ok(Math.hypot(p.x[0], p.y[0]) <= 98.00001);
});

test('gravity makes a pile rather than overlaying all particles at the bottom', () => {
	reset('gravity');
	for (let i = 0; i < 60; i++) spawn((i % 6 - 2.5) * 4.1, Math.floor(i / 6) * 5, 0, brush);
	advance(4);
	const ys = Array.from(p.y.subarray(0, p.count));
	assert.ok(Math.max(...ys) - Math.min(...ys) > 5);
	for (let i = 0; i < p.count; i++) assert.ok(Math.hypot(p.x[i], p.y[i]) <= 98.00001);
});

test('gravity chooses deeper Y space regardless of Z order and transfers without teleporting', () => {
	for (const reversed of [false, true]) {
		const items = [disc(0, 0), disc(0, 80)];
		if (reversed) items.reverse();
		reset('gravity', items);
		const upper = reversed ? 1 : 0, lower = reversed ? 0 : 1;
		spawn(0, 20, upper, brush);
		hash(); transfer(0);
		assert.equal(p.gearId[0], lower);
		assert.equal(p.x[0], 0);
		assert.equal(p.y[0], 20);
		advance(2);
		assert.ok(p.y[0] > 100);
	}
});

test('full candidate layers reject gravity transfer; a blocked source can use empty Z space', () => {
	reset('gravity', [disc(), disc(0, 40)]);
	spawn(0, 20, 0, brush);
	spawn(0, 20, 1, brush);
	hash(); transfer(0);
	assert.equal(p.gearId[0], 0, 'occupied candidate rejects transfer');
	reset('gravity', [disc(), disc()]);
	spawn(0, 20, 0, brush);
	spawn(0, 24, 0, brush);
	hash(); transfer(0);
	assert.equal(p.gearId[0], 1, 'same-height empty layer accepts a blocked particle');
});

test('concentric layers exchange in their shared interior and respect cooldown', () => {
	reset('gravity', [disc(), disc(0, 0, 50)]);
	spawn(0, 10, 1, brush);
	hash(); transfer(0);
	assert.equal(p.gearId[0], 0);
	assert.ok(Math.abs(p.cooldown[0] - 0.35) < 1e-7);
	p.gearId[0] = 1;
	hash(); transfer(0);
	assert.equal(p.gearId[0], 1, 'cooldown prevents immediate ping-pong');
});

test('rim-touching circles cannot pass finite-size particles through zero-width passages', () => {
	reset('gravity', [disc(0, 0, 50), disc(0, 100, 50)]);
	spawn(0, 48, 0, brush);
	advance(2);
	assert.equal(p.gearId[0], 0);
	assert.ok(p.y[0] <= 48.000001);
});

test('cap recycles old slots, mode switches clear particles, lifetime swap-removes every field together', () => {
	reset();
	for (let i = 0; i < particleCap + 2; i++) spawn(0, 0, 0, brush);
	assert.equal(p.count, particleCap);
	p.fill(gears.items[0], brush);
	assert.equal(p.count, particleCap);
	p.setMode('gravity');
	assert.equal(p.count, 0);
	p.friction = false;
	spawn(0, 0, 0, brush);
	spawn(30, 0, 0, {rgb: [0.9, 0.4, 0.1]});
	p.age[0] = 20;
	p.age[1] = 0;
	p.lifetime = 20;
	p.step(1 / 60);
	assert.equal(p.count, 1);
	assert.ok(Math.abs(p.r[0] - 0.9) < 1e-6);
	assert.equal(p.x[0], 30);
});

test('pause and inactive mode do not move, age or remove particles; off-scene flight is reclaimed', () => {
	reset();
	spawn(0, 0, 0, brush);
	p.vx[0] = 100;
	const age = p.age[0];
	p.step(0);
	assert.equal(p.x[0], 0);
	assert.equal(p.age[0], age);
	p.mode = 'off';
	p.step(0.1);
	assert.equal(p.x[0], 0);
	p.mode = 'free';
	p.x[0] = 10000;
	p.step(0.1);
	assert.equal(p.count, 0);
});

test('repeated dense emission rejects occupied space without removing existing particles', () => {
	reset();
	const smallBrush = {...brush, size: 8, flow: 1};
	for (let i = 0; i < 20; i++) p.paint(gears.items[0], 0, 0, smallBrush);
	assert.ok(p.count > 0 && p.count < 12, 'packed brush area cannot create an unbounded coincident cluster');
	const count = p.count;
	p.paint(gears.items[0], 50, 0, smallBrush);
	assert.ok(p.count > count);
	for (let i = 0; i < count; i++) assert.equal(p.r[i], brush.rgb[0]);
});

test('a full pool evicts oldest, not the dense-array last, and reuses the same buffers', () => {
	reset('free', [disc(0, 0, 1000)]);
	p.setLimit(100);
	const buffer = p.x.buffer;
	for (let i = 0; i < 105; i++) spawn(i * 5, 0, 0, brush);
	assert.equal(p.count, 100);
	const xs = Array.from(p.x.subarray(0, p.count));
	assert.equal(Math.min(...xs), 25);
	assert.equal(Math.max(...xs), 520);
	assert.equal(p.x.buffer, buffer);
	p.setLimit(200);
	for (let i = 0; i < 100; i++) spawn(600 + i, 0, 0, brush);
	p.setLimit(100);
	assert.equal(p.count, 100);
	assert.ok(Array.from(p.x.subarray(0, p.count)).every(x => x >= 600));
});

test('lifetime is exact simulation time, live, independent from ink fade, and zero is unlimited', () => {
	reset();
	p.friction = false;
	p.lifetime = 2;
	ink.fadeHalfLife = 0.01;
	spawn(0, 0, 0, brush);
	advance(1);
	assert.equal(p.count, 1);
	assert.ok(Math.abs(p.age[0] - 1) < 1e-8);
	p.step(0);
	assert.ok(Math.abs(p.age[0] - 1) < 1e-8);
	p.lifetime = 0;
	advance(3);
	assert.equal(p.count, 1);
	p.lifetime = 1;
	p.step(1 / 60);
	assert.equal(p.count, 0, 'lowering lifetime expires already-old particles');
	spawn(0, 0, 0, brush);
	assert.equal(p.age[0], 0, 'a pooled slot starts a fresh lifetime');
});

test('limit spawn refuses new particles at the limit instead of recycling the oldest; lowering the limit still trims', () => {
	reset('free', [disc(0, 0, 1000)]);
	p.setLimit(200);
	p.recycle = false;
	for (let i = 0; i < 200; i++) spawn((i % 100) * 5, Math.floor(i / 100) * 5, 0, brush);
	assert.equal(spawn(600, 0, 0, brush), false);
	assert.equal(p.count, 200);
	assert.equal(p.x[0], 0, 'the oldest particle survives');
	p.fill(gears.items[0], brush);
	assert.equal(p.count, 200, 'fills stop at the limit too');
	p.setLimit(100);
	assert.equal(p.count, 100);
	assert.equal(Array.from(p.y.subarray(0, p.count)).includes(0), false, 'trimming removes the oldest');
	p.recycle = true;
	assert.equal(spawn(700, 0, 0, brush), true);
	assert.equal(p.count, 100);
});

test('particlesFull reports the blocked-spawn state the on-canvas marker keys off', () => {
	reset('free', [disc(0, 0, 1000)]);
	assert.equal(particlesFull(), false, 'ink mode never blocks');
	p.mode = 'free';
	assert.equal(particlesFull(), false, 'empty pool never blocks');
	p.setLimit(100);
	p.recycle = true;
	for (let i = 0; i < 100; i++) spawn((i % 10) * 50, Math.floor(i / 10) * 50, 0, brush);
	assert.equal(particlesFull(), false, 'recycling at the limit still spawns, so it is not full');
	p.recycle = false;
	assert.equal(particlesFull(), true, 'limit-spawn at the cap blocks and trips the marker');
	p.setLimit(200);
	assert.equal(particlesFull(), false, 'raising the limit opens room again');
});

test('combine averages two colors at the limit and renews the same-layer survivor in place', () => {
	reset('free', [disc(0, 0, 1000)]);
	p.setLimit(100);
	p.combine = true;
	spawn(0, 0, 0, {rgb: [1, 0, 0]});
	spawn(5, 0, 0, {rgb: [0, 0, 1]});
	for (let i = 2; i < 100; i++) spawn(i * 5, 0, 0, brush);
	p.age[1] = 5;
	spawn(600, 0, 0, brush);
	assert.equal(p.count, 100);
	assert.equal(p.r[1], 0.5);
	assert.equal(p.g[1], 0);
	assert.equal(p.b[1], 0.5);
	assert.equal(p.x[1], 5);
	assert.equal(p.age[1], 0);
	spawn(610, 0, 0, brush);
	assert.ok(Array.from(p.x.subarray(0, p.count)).includes(5), 'renewed survivor is no longer oldest');
});

test('lifetime combine works for same-layer pairs, never crosses Z, and lone particles recycle', () => {
	reset('free', [disc(), disc()]);
	p.combine = true;
	p.friction = false;
	p.lifetime = 1;
	spawn(0, 0, 0, {rgb: [1, 0, 0]});
	spawn(10, 0, 1, {rgb: [0, 1, 0]});
	spawn(20, 0, 0, {rgb: [0, 0, 1]});
	p.age[0] = 1;
	p.step(1 / 60);
	assert.equal(p.count, 2);
	const survivor = Array.from(p.x.subarray(0, p.count)).indexOf(20);
	assert.ok(survivor >= 0);
	assert.equal(p.r[survivor], 0.5);
	assert.equal(p.b[survivor], 0.5);
	assert.equal(p.g[survivor], 0);
	advance(2);
	assert.equal(p.count, 0);
});

test('combine merges into a nearby same-layer particle instead of the oldest anywhere', () => {
	reset('free', [disc(0, 0, 1000)]);
	p.combine = true;
	spawn(500, 0, 0, {rgb: [1, 0, 0]});
	spawn(0, 0, 0, {rgb: [1, 0, 0]});
	spawn(3, 0, 0, {rgb: [0, 0, 1]});
	retire(2);
	assert.equal(p.count, 2);
	const local = Array.from(p.x.subarray(0, p.count)).indexOf(0);
	assert.equal(p.r[local], 0.5);
	assert.equal(p.b[local], 0.5);
	const far = Array.from(p.x.subarray(0, p.count)).indexOf(500);
	assert.equal(p.r[far], 1, 'the global oldest keeps its color when a near partner exists');
});

test('Random exchange combines across gears in a cell; Top and gravity never cross Z', () => {
	reset('free', [disc(0, 0, 100), disc(0, 0, 100)]);
	p.layers = 'random';
	p.combine = true;
	spawn(0, 0, 0, {rgb: [1, 0, 0]});
	spawn(2, 0, 1, {rgb: [0, 0, 1]});
	retire(0);
	assert.equal(p.count, 1);
	assert.equal(p.gearId[0], 1);
	assert.equal(p.x[0], 2);
	assert.equal(p.r[0], 0.5);
	assert.equal(p.b[0], 0.5);
	p.layers = 'top';
	spawn(0, 0, 0, {rgb: [1, 0, 0]});
	retire(1);
	assert.equal(p.count, 1);
	assert.equal(p.gearId[0], 1);
	assert.equal(p.r[0], 0.5, 'same cell across Z stays untouched without Random exchange');
	assert.equal(p.b[0], 0.5);
	p.mode = 'gravity';
	p.layers = 'random';
	spawn(4, 0, 0, {rgb: [1, 0, 0]});
	retire(1);
	assert.equal(p.count, 1);
	assert.equal(p.b[0], 0.5, 'gravity never combines across Z');
});

test('arbitrary retirement maintains FIFO links and spatial hash during dense swap-removal', () => {
	reset('free', [disc(0, 0, 1000)]);
	p.friction = false;
	p.setLimit(100);
	for (let i = 0; i < 100; i++) spawn(i * 5, 0, 0, brush);
	hash();
	retire(45);
	retire(0);
	spawn(600, 0, 0, brush);
	spawn(610, 0, 0, brush);
	spawn(620, 0, 0, brush);
	assert.equal(p.count, 100);
	const xs = Array.from(p.x.subarray(0, p.count));
	assert.equal(xs.includes(0), false);
	assert.equal(xs.includes(5), false);
	assert.equal(xs.includes(225), false);
	assert.ok(xs.includes(495), 'the moved dense-array last is still alive');
	p.paint(gears.items[0], 600, 0, {...brush, size: 0.01});
	assert.equal(p.count, 100);
	assert.equal(p.x.buffer.byteLength, particleCap * 8);
});

test('startup measurement bounds the suggested limit, clears samples and preserves scene state', () => {
	reset('off', [disc(0, 0, 100), disc(0, 80, 80)]);
	p.combine = true;
	const items = gears.items;
	let calls = 0;
	p.calibrate({now() { return calls++ ? 6 : 0; }});
	assert.equal(p.calibrationMs, 2);
	assert.equal(p.defaultLimit, 500);
	assert.equal(p.limit, 500);
	assert.equal(p.mode, 'off');
	assert.equal(p.combine, true);
	assert.equal(p.count, 0);
	assert.equal(gears.items, items);
	calls = 0;
	p.calibrate({now() { return calls++ ? 0.3 : 0; }});
	assert.equal(p.defaultLimit, 4000);
});

test('gear color recolors carried particles: full color, keep brightness clamps, untinted gears untouched', () => {
	const tinted = disc(0, 0, 100);
	const plain = disc(400, 0, 100);
	reset('free', [tinted, plain]);
	gears.setTint(tinted, [1, 0.2, 0]);
	const dim = {rgb: new Float32Array([0.1, 0.1, 0.2])};
	for (let i = 0; i < 20; i++) {
		spawn(-50 + i * 5, 0, 0, dim);
		spawn(350 + i * 5, 0, 1, dim);
	}
	Object.assign(ink, {gearColor: true, recolorRate: 500, recolorKeep: false});
	p.step(1 / 10);
	for (let i = 0; i < p.count; i++) {
		const expected = p.gearId[i] === 0 ? [1, 0.2, 0] : [0.1, 0.1, 0.2];
		assert.deepEqual([p.r[i], p.g[i], p.b[i]].map(value => Math.round(value * 100) / 100), expected);
	}
	reset('free', [tinted, plain]);
	const bright = {rgb: new Float32Array([1, 1, 1])};
	spawn(0, 0, 0, dim);
	spawn(10, 0, 0, bright);
	ink.recolorKeep = true;
	p.step(1 / 10);
	assert.ok(Math.abs(p.r[0] - 0.4 / 1.2) < 1e-6 && Math.abs(p.g[0] - 0.08 / 1.2) < 1e-6, 'keep mode preserves the channel sum');
	assert.equal(p.r[1], 1, 'keep mode clamps each channel for dot quantization');
	assert.equal(p.b[1], 0);
	Object.assign(ink, {gearColor: false, recolorKeep: false});
	gears.setTint(tinted, null);
});

test('random removal independently clears about half the particles per half-life', () => {
	reset('free', [disc(0, 0, 1000)]);
	p.mass = false;
	p.friction = false;
	p.combine = true;
	ink.fadeRandomHalfLife = 1;
	try {
		for (let i = 0; i < 800; i++) spawn((i % 40) * 10 - 200, Math.floor(i / 40) * 10 - 100, 0, brush);
		p.step(0);
		assert.equal(p.count, 800);
		for (let i = 0; i < 10; i++) p.step(0.1);
		assert.ok(p.count > 340 && p.count < 460, `remaining particles: ${p.count}`);
		assert.ok(Array.from(p.r.subarray(0, p.count)).every(value => value === brush.rgb[0]), 'removal does not combine survivors');
		ink.fadeRandomHalfLife = 0;
		const remaining = p.count;
		p.step(0.1);
		assert.equal(p.count, remaining);
	} finally {
		ink.fadeRandomHalfLife = 0;
	}
});
