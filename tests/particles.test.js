// owns: particle layer regression checks
// edit for: spawn caps, riding, gravity containment and mode switch invariants
const test = require('node:test');
const assert = require('node:assert/strict');
const {particles, particlesSpawn, particlesTickFree, particlesTickGravity} = require('../particles');
global.gears = {items: []};
global.camera = {x: 0, y: 0, width: 800, height: 600, scale: 1};
global.ink = {fadeHalfLife: 0, tex: 160};

function gear(x, y, r, omega, id) {
	return {id, x, y, r, omega, angle: 0, outerR: r, rootR: r, mask: null, contour: null, neighbors: []};
}

function reset(mode) {
	particles.configure(mode ? {mode} : undefined);
	particles.friction = true;
	particles.mass = true;
	global.ink.fadeHalfLife = 0;
}

test('free mode: friction rides particles on the surface without radius drift', () => {
	reset('free');
	particles.mass = false;
	const item = gear(0, 0, 100, 1, 1);
	global.gears.items = [item];
	particlesSpawn(50, 0, 0, 50, {rgb: [1, 0, 0]}, 1);
	for (let i = 0; i < 60; i++) particlesTickFree(1 / 30);
	const radius = Math.hypot(particles.px[0], particles.py[0]);
	assert.ok(Math.abs(radius - 50) < 0.5, `co-rotation keeps the radius, got ${radius}`);
	const angle = Math.atan2(particles.py[0], particles.px[0]);
	assert.ok(Math.abs(angle - 2) < 0.1, 'the particle advanced with omega t');
});

test('free mode: mass rolls particles off a fast gear and the open map loses them', () => {
	reset('free');
	global.gears.items = [gear(0, 0, 100, 4, 1)];
	particlesSpawn(50, 0, 0, 200, {rgb: [1, 0, 0]}, 1);
	for (let i = 0; i < 240 && particles.gear[0] === 1; i++) particlesTickFree(1 / 30);
	assert.equal(particles.gear[0], 0, 'the particle left the fast gear');
	for (let i = 0; i < 480 && particles.count; i++) particlesTickFree(1 / 30);
	assert.equal(particles.count, 0, 'the flung particle despawns off-view');
});

test('free mode: a particle crossing into an overlapped gear sticks to it', () => {
	reset('free');
	const fast = gear(0, 0, 100, 4, 1);
	const slow = gear(150, 0, 100, 0.1, 2);
	global.gears.items = [fast, slow];
	particlesSpawn(260, 0, -90, 0, {rgb: [1, 0, 0]}, 0);
	for (let i = 0; i < 10 && particles.gear[0] !== 2; i++) particlesTickFree(1 / 30);
	assert.equal(particles.gear[0], 2, 'the crossing segment seated the particle on the neighbour');
	assert.equal(particles.count, 1, 'nothing was lost in the handoff');
});

test('free mode: a slow gear holds its particles even with mass on', () => {
	reset('free');
	const item = gear(0, 0, 100, 0.3, 1);
	global.gears.items = [item];
	particlesSpawn(50, 0, 0, 15, {rgb: [1, 0, 0]}, 1);
	for (let i = 0; i < 240; i++) particlesTickFree(1 / 30);
	assert.equal(particles.gear[0], 1);
	const radius = Math.hypot(particles.px[0], particles.py[0]);
	assert.ok(radius < 60, `centrifugal drift stays slow, radius ${radius}`);
});

test('free mode: friction off leaves particles ballistic on the map', () => {
	reset('free');
	particles.friction = false;
	const item = gear(0, 0, 100, 1, 1);
	global.gears.items = [item];
	particlesSpawn(50, 0, 0, 50, {rgb: [1, 0, 0]}, 1);
	for (let i = 0; i < 30; i++) particlesTickFree(1 / 30);
	assert.equal(particles.gear[0], 0, 'membership drops without coupling');
	assert.ok(Math.abs(particles.py[0] - 50) < 1, 'velocity stayed world-fixed');
	assert.ok(Math.abs(particles.pvx[0]) < 1e-6, 'no surface velocity was injected');
});

test('spawn caps at 20000 without clearing or moving earlier particles', () => {
	reset('free');
	global.gears.items = [gear(0, 0, 100, 0, 1)];
	particlesSpawn(10, 0, 0, 0, {rgb: [1, 0, 0]}, 1);
	const firstKey = particles.key[0];
	for (let i = 0; i < 20500; i++) particlesSpawn(20, 0, 0, 0, {rgb: [0, 1, 0]}, 1);
	assert.equal(particles.count, 20000);
	assert.equal(particles.px[0], 10);
	assert.equal(particles.key[0], firstKey);
});

test('fade half-life despawns particles over time', () => {
	reset('free');
	global.gears.items = [gear(0, 0, 100, 0, 1)];
	global.ink.fadeHalfLife = 0.2;
	for (let i = 0; i < 400; i++) particlesSpawn(10, 10, 0, 0, {rgb: [1, 0, 0]}, 1);
	for (let i = 0; i < 15; i++) particlesTickFree(1 / 30);
	assert.ok(particles.count < 160, `2.5 half-lives left ${particles.count} of 400`);
	global.ink.fadeHalfLife = 0;
});

test('gravity mode: a stopped gear settles particles into a bottom pile', () => {
	reset('gravity');
	const item = gear(0, 0, 100, 0, 1);
	global.gears.items = [item];
	particles.fill(item, {rgb: [1, 0, 0]});
	assert.ok(particles.count > 100, `fill seeded ${particles.count}`);
	for (let t = 0; t < 120; t++) particlesTickGravity(1 / 30);
	let sumY = 0;
	let sumX = 0;
	let speed = 0;
	for (let i = 0; i < particles.count; i++) {
		sumY += particles.py[i];
		sumX += particles.px[i];
		speed += Math.hypot(particles.pvx[i], particles.pvy[i]);
		assert.ok(Math.hypot(particles.px[i], particles.py[i]) <= 99.5, 'particles stay inside the wall');
	}
	assert.ok(sumY / particles.count > 70, `settled low, mean y ${sumY / particles.count}`);
	assert.ok(Math.abs(sumX / particles.count) < 5, 'the pile centers itself');
	assert.ok(speed / particles.count < 20, 'the pile comes to rest');
});

test('gravity mode: wall friction keeps a spinning gear swirling', () => {
	reset('gravity');
	const item = gear(0, 0, 100, 2.5, 1);
	global.gears.items = [item];
	particles.fill(item, {rgb: [1, 0, 0]});
	for (let i = 0; i < 120; i++) particlesTickGravity(1 / 30);
	let speed = 0;
	for (let i = 0; i < particles.count; i++) {
		speed += Math.hypot(particles.pvx[i], particles.pvy[i]);
		assert.ok(Math.hypot(particles.px[i], particles.py[i]) <= 99.5, 'the wall still contains the swirl');
	}
	assert.ok(speed / particles.count > 30, `contents keep moving, mean speed ${speed / particles.count}`);
});

test('gravity mode: the overlap lens drains material into the lower vessel', () => {
	reset('gravity');
	const top = gear(0, 0, 100, 0, 1);
	const bottom = gear(0, 150, 100, 0, 2);
	global.gears.items = [top, bottom];
	particles.fill(top, {rgb: [1, 0, 0]});
	const seeded = particles.count;
	for (let i = 0; i < 240; i++) particlesTickGravity(1 / 30);
	assert.equal(particles.count, seeded, 'contained particles never despawn');
	let drained = 0;
	for (let i = 0; i < particles.count; i++) {
		if (particles.py[i] > 150) drained++;
		const inTop = Math.hypot(particles.px[i], particles.py[i]);
		const inBottom = Math.hypot(particles.px[i], particles.py[i] - 150);
		assert.ok(Math.min(inTop, inBottom) <= 99.5, 'particles stay inside the merged vessel');
	}
	assert.ok(drained > seeded * 0.4, `lens drained ${drained} of ${seeded}`);
});

test('mode switches despawn particles and configure restores defaults', () => {
	reset('free');
	global.gears.items = [gear(0, 0, 100, 0, 1)];
	for (let i = 0; i < 5; i++) particlesSpawn(0, 0, 0, 0, {rgb: [1, 0, 0]}, 1);
	assert.equal(particles.count, 5);
	particles.setMode('gravity');
	assert.equal(particles.count, 0);
	particles.configure({mode: 'free', friction: false, mass: true, countPerStamp: 10});
	assert.equal(particles.mode, 'free');
	assert.equal(particles.friction, false);
	assert.equal(particles.countPerStamp, 10);
	particles.configure(undefined);
	assert.equal(particles.mode, 'off');
	assert.equal(particles.friction, true);
	assert.equal(particles.countPerStamp, 40);
});

test('stamps clip to the silhouette and honor the mask and zero-flow gate', () => {
	reset('free');
	const mask = new Float32Array(160 * 160);
	const item = gear(0, 0, 100, 0, 1);
	item.mask = mask;
	global.gears.items = [item];
	particles.stamp(item, 0, 0, {size: 40, rgb: [1, 0, 0]}, 1);
	assert.equal(particles.count, 0, 'a fully masked-out gear takes no stamps');
	mask.fill(1);
	particles.stamp(item, 0, 0, {size: 40, rgb: [1, 0, 0]}, 1);
	assert.equal(particles.count, particles.countPerStamp);
	for (let i = 0; i < particles.count; i++) assert.ok(Math.hypot(particles.px[i], particles.py[i]) <= 100, 'stamps stay on the gear');
	particles.clear();
	particles.stamp(item, 0, 0, {size: 40, rgb: [1, 0, 0]}, 0);
	assert.equal(particles.count, 0, 'zero scale spawns nothing');
});
