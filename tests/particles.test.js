// owns: particle motion, layer occupancy and material lifecycle regressions
// edit for: roll-off, all-gear capture, gravity transfer and particle limits
const test = require('node:test');
const assert = require('node:assert/strict');
const {gears} = require('../gears');
const {particles: p, particlesSpawn: spawn, particleCap, particlesBuildHash: hash,
	particlesGravityLayer: transfer, particlesContacts: contacts} = require('../particles');
global.gears = gears;
global.ink = {fadeHalfLife: 0};
const brush = {size: 30, flow: 0.02, falloff: 'flat', rgb: new Float32Array([0.2, 0.6, 1])};
const disc = (x = 0, y = 0, r = 100, omega = 0) => ({x, y, r, omega, angle: 0, neighbors: []});
function reset(mode = 'free', items = [disc()]) {
	p.reset();
	Object.assign(p, {mode, layers: 'top', mass: true, friction: true, countPerStamp: 12});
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

test('cap drops new emissions, mode switches clear particles, fade swap-removes every field together', () => {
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
	p.life[0] = 0.0001;
	p.life[1] = 100;
	ink.fadeHalfLife = 1;
	p.step(1 / 60);
	assert.equal(p.count, 1);
	assert.ok(Math.abs(p.r[0] - 0.9) < 1e-6);
	assert.equal(p.x[0], 30);
});

test('pause and inactive mode do not move, age or remove particles; off-scene flight is reclaimed', () => {
	reset();
	spawn(0, 0, 0, brush);
	p.vx[0] = 100;
	const life = p.life[0];
	p.step(0);
	assert.equal(p.x[0], 0);
	assert.equal(p.life[0], life);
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
