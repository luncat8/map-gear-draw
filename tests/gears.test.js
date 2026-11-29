// owns: deterministic composition, mechanical and camera regression checks
// edit for: layout invariants and motion tests
const test = require('node:test');
const assert = require('node:assert/strict');
const {gears, gearRandom} = require('../gears');
global.gears = gears;
const {camera} = require('../camera');

function reset(overrides = {}) {
	Object.assign(gears, {
		seed: 34821, grouping: 0.8, countConnected: 3, countOverlapped: 4, countConcentric: 2,
		radiusAvg: 110, radiusSpread: 0.55, speedAvg: 0.35, speedSpread: 0.8
	}, overrides);
	gears.regenerate();
}

function snapshot() {
	return gears.items.map(({id, x, y, r, angle, omega, parent, group}) => ({id, x, y, r, angle, omega, parent, group}));
}

function close(actual, expected) {
	assert.ok(Math.abs(actual - expected) < 1e-7, `${actual} != ${expected}`);
}

function checkMechanics() {
	for (const edge of gears.edges) {
		const distance = Math.hypot(edge.a.x - edge.b.x, edge.a.y - edge.b.y);
		if (edge.kind === 'connected') {
			close(distance, edge.a.r + edge.b.r);
			close(edge.a.omega * edge.a.r, -edge.b.omega * edge.b.r);
		} else {
			close(distance, 0);
			close(edge.a.omega, edge.b.omega);
			assert.ok(edge.b.r / edge.a.r <= 0.65);
		}
	}
}

function checkLayout() {
	assert.equal(new Set(gears.items.map(item => item.id)).size, gears.items.length);
	assert.ok(gears.items.length <= 74);
	assert.equal(gears.edges.length, gears.actual.connected + gears.actual.concentric);
	assert.equal(gears.groups.length, gears.items.length - gears.edges.length);
	for (const key of ['connected', 'concentric', 'overlapped']) {
		const requested = gears[`count${key[0].toUpperCase()}${key.slice(1)}`];
		assert.ok(gears.actual[key] <= requested);
	}
	for (const item of gears.items) {
		for (const key of ['x', 'y', 'r', 'angle', 'omega']) assert.ok(Number.isFinite(item[key]));
		assert.ok(item.r > 0);
		assert.ok(Math.abs(item.omega) <= 8 + 1e-7);
		assert.ok(item.depth <= 2);
		for (const other of gears.items) {
			if (item.id >= other.id) continue;
			const distance = Math.hypot(item.x - other.x, item.y - other.y);
			if (distance < 1 || Math.abs(distance - item.r - other.r) < 0.5) {
				assert.equal(item.group, other.group, 'incidental mechanical relation');
			}
		}
	}
	checkMechanics();
}

test('same seed is independent of Math.random, viewport and previous scene', () => {
	reset();
	const original = snapshot();
	const random = Math.random;
	Math.random = () => { throw new Error('unseeded generation'); };
	try {
		camera.width = 320;
		camera.height = 480;
		gears.regenerate();
		assert.deepEqual(snapshot(), original);
		camera.width = 1920;
		camera.height = 1080;
		gears.regenerate();
		assert.deepEqual(snapshot(), original);
	} finally { Math.random = random; }
	reset({seed: 34822});
	assert.notDeepEqual(snapshot(), original);
});

test('default scene fulfills budgets and geometry invariants', () => {
	reset();
	assert.deepEqual(gears.actual, {connected: 3, overlapped: 4, concentric: 2});
	checkLayout();
});

test('seed sweep, endpoints, extreme radii and saturated counts stay bounded', () => {
	for (let seed = 0; seed < 160; seed++) {
		reset({
			seed, grouping: (seed % 3) / 2, radiusAvg: seed % 2 ? 40 : 240,
			radiusSpread: 1, countConnected: 12, countConcentric: 12, countOverlapped: 12,
			speedAvg: 1.5, speedSpread: 1
		});
		checkLayout();
	}
});

test('grouping favors the main mechanical group without changing budgets', () => {
	let loose = 0;
	let grouped = 0;
	for (let seed = 0; seed < 40; seed++) {
		reset({seed, grouping: 0, countConnected: 8, countConcentric: 4, countOverlapped: 0});
		loose += gears.groups[0].members.length;
		reset({seed, grouping: 1, countConnected: 8, countConcentric: 4, countOverlapped: 0});
		grouped += gears.groups[0].members.length;
		assert.equal(gears.groups.length, 1);
	}
	assert.ok(grouped > loose * 2);
});

test('empty scenes, isolated relation types and full uint32 seeds work', () => {
	reset({countConnected: 0, countConcentric: 0, countOverlapped: 0});
	assert.equal(gears.items.length, 0);
	camera.fit();
	assert.equal(camera.scale, 1);
	gears.randomizePositions();
	gears.randomizeSpeeds();
	for (const kind of ['Connected', 'Concentric', 'Overlapped']) {
		reset({countConnected: 0, countConcentric: 0, countOverlapped: 0, [`count${kind}`]: 4, seed: 4294967295});
		assert.ok(gears.items.length > 1);
		checkLayout();
	}
	const zero = gearRandom(0);
	const max = gearRandom(4294967295);
	assert.notEqual(zero(), max());
});

test('driver edits and non-destructive actions preserve group geometry and state', () => {
	reset();
	for (const group of gears.groups) {
		gears.setSpeed(group.members[group.members.length - 1], 20);
		checkMechanics();
	}
	const previous = snapshot();
	const objects = gears.items.slice();
	const edges = gears.edges.slice();
	gears.randomizePositions();
	checkMechanics();
	assert.deepEqual(gears.edges, edges);
	for (let i = 0; i < gears.items.length; i++) {
		assert.equal(gears.items[i], objects[i]);
		for (const key of ['id', 'r', 'angle', 'omega', 'parent', 'group']) assert.equal(gears.items[i][key], previous[i][key]);
	}
	const positions = gears.items.map(item => [item.x, item.y, item.angle]);
	gears.randomizeSpeeds();
	checkMechanics();
	assert.deepEqual(gears.items.map(item => [item.x, item.y, item.angle]), positions);
});

test('pause and time scaling preserve propagation', () => {
	reset();
	const before = gears.items.map(item => item.angle);
	gears.step(1, 0);
	assert.deepEqual(gears.items.map(item => item.angle), before);
	gears.step(0.25, 2);
	gears.items.forEach((item, i) => close(item.angle, before[i] + item.omega * 0.5));
	checkMechanics();
});

test('fit includes every circle and transforms round-trip at mobile and desktop sizes', () => {
	reset();
	for (const [width, height] of [[240, 300], [390, 600], [1280, 720]]) {
		camera.width = width;
		camera.height = height;
		camera.fit();
		for (const item of gears.items) {
			assert.ok(camera.screenX(item.x - item.r) > 0);
			assert.ok(camera.screenX(item.x + item.r) < width);
			assert.ok(camera.screenY(item.y - item.r) > 0);
			assert.ok(camera.screenY(item.y + item.r) < height);
			close(camera.worldX(camera.screenX(item.x)), item.x);
			close(camera.worldY(camera.screenY(item.y)), item.y);
		}
	}
});

test('settings owner clamps ranges and rejects nonfinite or unknown writes', () => {
	reset();
	gears.configure('seed', -2);
	assert.equal(gears.seed, 0);
	gears.configure('countConnected', 50);
	assert.equal(gears.countConnected, 12);
	gears.configure('grouping', NaN);
	assert.equal(gears.grouping, 0.8);
	gears.configure('items', 5);
	assert.ok(Array.isArray(gears.items));
});

test('non-root driver speed edits preserve rotation sign across subsequent applySpeeds updates', () => {
	reset({countConnected: 6, countConcentric: 2, countOverlapped: 0});
	const child = gears.groups[0].members.find(item => item !== gears.groups[0].driver && item.omega < 0) || gears.groups[0].members[1];
	gears.setSpeed(child, -0.6);
	assert.ok(child.omega < 0);
	gears.configure('speedAvg', 0.9);
	gears.applySpeeds();
	assert.ok(child.omega < 0, 'driver must not flip direction when speedAvg updates');
	checkMechanics();
});
