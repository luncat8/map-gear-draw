// owns: deterministic composition, mechanical and camera regression checks
// edit for: layout invariants and motion tests
const test = require('node:test');
const assert = require('node:assert/strict');
const {gears, gearRandom, gearProfiles} = require('../gears');
global.gears = gears;
const {camera} = require('../camera');

function reset(overrides = {}) {
	Object.assign(gears, {
		seed: 34821, grouping: 0.8, countConnected: 3, countOverlapped: 4, countConcentric: 2,
		radiusAvg: 110, radiusSpread: 0.55, speedAvg: 0.35, speedSpread: 0.8,
		profile: 'flat', toothModule: 6, toothAngle: 20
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
	gears.configure('profile', 'unknown');
	assert.equal(gears.profile, 'flat');
	gears.configure('toothModule', 99);
	assert.equal(gears.toothModule, 12);
	gears.configure('toothAngle', 199);
	assert.equal(gears.toothAngle, 60);
	gears.configure('toothAngle', 5);
	assert.equal(gears.toothAngle, 15);
	gears.regenerate();
	assert.equal(gears.activeProfile, 'flat');
	assert.equal(gears.toothModule, 12, 'flat retains pending tooth settings');
	assert.equal(gears.toothAngle, 15);
});

function worldContour(item) {
	const pts = item.contour;
	const out = new Float64Array(pts.length);
	const co = Math.cos(item.angle);
	const si = Math.sin(item.angle);
	for (let i = 0; i < pts.length; i += 2) {
		out[i] = item.x + pts[i] * co - pts[i + 1] * si;
		out[i + 1] = item.y + pts[i] * si + pts[i + 1] * co;
	}
	return out;
}

function contoursCross(pa, pb) {
	const cross = (ax, ay, bx, by, cx, cy) => (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
	for (let i = 0; i < pa.length; i += 2) {
		const ax = pa[i], ay = pa[i + 1], bx = pa[(i + 2) % pa.length], by = pa[(i + 3) % pa.length];
		for (let j = 0; j < pb.length; j += 2) {
			const cx = pb[j], cy = pb[j + 1], dx = pb[(j + 2) % pb.length], dy = pb[(j + 3) % pb.length];
			if (Math.max(ax, bx) < Math.min(cx, dx) || Math.min(ax, bx) > Math.max(cx, dx)) continue;
			if (Math.max(ay, by) < Math.min(cy, dy) || Math.min(ay, by) > Math.max(cy, dy)) continue;
			if (cross(ax, ay, bx, by, cx, cy) * cross(ax, ay, bx, by, dx, dy) < 0 &&
				cross(cx, cy, dx, dy, ax, ay) * cross(cx, cy, dx, dy, bx, by) < 0) return true;
		}
	}
	return false;
}

test('module 2/6/12 and angle 15/20/30/45/60 sweeps keep shared pitch, valid min counts and outer-bound fit', () => {
	for (const profile of gearProfiles.slice(1)) {
		for (const toothModule of [2, 6, 12]) {
			for (const toothAngle of [15, 20, 30, 45, 60]) {
				reset({profile, toothModule, toothAngle, countConnected: 5, countConcentric: 3, countOverlapped: 3});
				assert.equal(gears.activeProfile, profile);
				assert.equal(gears.activeModule, toothModule);
				assert.equal(gears.activeAngle, toothAngle);
				checkLayout();
				const min = gears.minTeeth(toothAngle);
				for (const item of gears.items) {
					assert.ok(Number.isInteger(item.teeth) && item.teeth >= min);
					close(item.r, toothModule * item.teeth / 2);
					assert.equal(item.module, toothModule);
					assert.ok(item.rootR > 0 && item.rootR < item.r && item.r < item.outerR);
					assert.ok(item.contour instanceof Float32Array && item.contour.length >= item.teeth * 12);
					for (let k = 0; k < item.contour.length; k += 2) {
						const radius = Math.hypot(item.contour[k], item.contour[k + 1]);
						assert.ok(radius >= item.rootR - 1e-3 && radius <= item.outerR + 1e-3);
					}
				}
				for (const edge of gears.edges) {
					if (edge.kind !== 'connected') continue;
					close(edge.a.omega * edge.a.teeth, -edge.b.omega * edge.b.teeth);
					close(gears.phaseError(edge.a, edge.b), 0);
				}
				camera.width = 480;
				camera.height = 360;
				camera.fit();
				for (const item of gears.items) {
					assert.ok(camera.screenX(item.x - item.outerR) > 0);
					assert.ok(camera.screenX(item.x + item.outerR) < camera.width);
					assert.ok(camera.screenY(item.y - item.outerR) > 0);
					assert.ok(camera.screenY(item.y + item.outerR) < camera.height);
				}
			}
		}
	}
});

test('non-flat profiles mesh across full cycles without tooth intersection across small, equal and large ratios', () => {
	for (const profile of ['teeth', 'triangles', 'sine']) {
		for (const [toothModule, toothAngle] of [[2, 15], [6, 20], [12, 30], [6, 31], [6, 35], [6, 40], [6, 45], [6, 50], [6, 55], [12, 60]]) {
			reset({profile, toothModule, toothAngle, countConnected: 0, countConcentric: 0, countOverlapped: 0});
			const min = gears.minTeeth(toothAngle);
			for (const [na, nb] of [[min, min], [min, min * 3], [min * 3, min]]) {
				const ra = toothModule * na / 2;
				const rb = toothModule * nb / 2;
				gears.buildFrom({
					profile, toothModule, toothAngle,
					items: [
						{id: 1, x: 0, y: 0, r: ra, teeth: na, angle: 0.37, omega: 1, parent: 0, group: 0, depth: 0, speedFactor: 0, speedSign: 1, kind: null},
						{id: 2, x: ra + rb, y: 0, r: rb, teeth: nb, angle: 0, omega: 0, parent: 0, group: 1, depth: 0, speedFactor: 0, speedSign: 1, kind: null}
					],
					drivers: [1, 2],
					actual: {connected: 0, concentric: 0, overlapped: 0}
				});
				assert.equal(gears.connect(gears.items[0], gears.items[1], 'connected'), true);
				const [a, b] = gears.items;
				assert.ok(a.outerR + b.outerR > a.r + b.r, 'tooth tips engage inside partner space');
				const cycleDt = Math.PI * 2 / na / Math.abs(a.omega) / 36;
				for (let step = 0; step < 36; step++) {
					gears.step(cycleDt, 1);
					close(gears.phaseError(a, b), 0);
					assert.equal(contoursCross(worldContour(a), worldContour(b)), false, `${profile} m=${toothModule} a=${toothAngle} ${na}:${nb} step=${step}`);
				}
			}
		}
	}
});

test('driver speed edits, pauses, time-scale changes, long wraps and translations preserve contact phase and concentric coupling', () => {
	reset({profile: 'teeth', toothModule: 6, toothAngle: 20, countConnected: 5, countConcentric: 3, countOverlapped: 2});
	const concentricOffsets = gears.edges.filter(edge => edge.kind === 'concentric').map(edge => edge.b.angle - edge.a.angle);
	gears.step(0.4, 1);
	gears.setSpeed(gears.groups[0].members[gears.groups[0].members.length - 1], -2.4);
	gears.step(1, 0);
	gears.step(0.3, 2.5);
	gears.applySpeeds();
	gears.randomizeSpeeds();
	gears.randomizePositions();
	gears.step(5000, 2);
	checkMechanics();
	for (const edge of gears.edges) {
		if (edge.kind === 'connected') close(gears.phaseError(edge.a, edge.b), 0);
	}
	const afterOffsets = gears.edges.filter(edge => edge.kind === 'concentric').map(edge => edge.b.angle - edge.a.angle);
	afterOffsets.forEach((offset, index) => close(Math.sin(offset - concentricOffsets[index]), 0));
});

test('cycle validation rejects odd-mesh slip and phase conflicts while admitting consistent four-gear loops', () => {
	reset({profile: 'teeth', toothModule: 6, toothAngle: 20, countConnected: 0, countConcentric: 0, countOverlapped: 0});
	const teeth = 20;
	const r = 6 * teeth / 2;
	gears.buildFrom({
		profile: 'teeth', toothModule: 6, toothAngle: 20,
		items: [
			{id: 1, x: 0, y: 0, r, teeth, angle: 0, omega: 1, parent: 0, group: 0, depth: 0, speedFactor: 0, speedSign: 1, kind: null},
			{id: 2, x: r * 2, y: 0, r, teeth, angle: 0, omega: 1, parent: 0, group: 1, depth: 0, speedFactor: 0, speedSign: 1, kind: null},
			{id: 3, x: r, y: r * Math.sqrt(3), r, teeth, angle: 0, omega: 1, parent: 0, group: 2, depth: 0, speedFactor: 0, speedSign: 1, kind: null}
		],
		drivers: [1, 2, 3],
		actual: {connected: 0, concentric: 0, overlapped: 0}
	});
	assert.equal(gears.connect(gears.items[0], gears.items[1]), true);
	assert.equal(gears.connect(gears.items[1], gears.items[2]), true);
	assert.equal(gears.connect(gears.items[2], gears.items[0]), false, 'odd external-mesh cycle rejected');

	const nOdd = 19;
	const rOdd = 6 * nOdd / 2;
	const tilt = 75 * Math.PI / 180;
	gears.buildFrom({
		profile: 'teeth', toothModule: 6, toothAngle: 20,
		items: [
			{id: 1, x: 0, y: 0, r: rOdd, teeth: nOdd, angle: 0, omega: 1, parent: 0, group: 0, depth: 0, speedFactor: 0, speedSign: 1, kind: null},
			{id: 2, x: rOdd * 2, y: 0, r: rOdd, teeth: nOdd, angle: 0, omega: 1, parent: 0, group: 1, depth: 0, speedFactor: 0, speedSign: 1, kind: null},
			{id: 3, x: rOdd * 2 + Math.cos(tilt) * rOdd * 2, y: Math.sin(tilt) * rOdd * 2, r: rOdd, teeth: nOdd, angle: 0, omega: 1, parent: 0, group: 2, depth: 0, speedFactor: 0, speedSign: 1, kind: null},
			{id: 4, x: Math.cos(tilt) * rOdd * 2, y: Math.sin(tilt) * rOdd * 2, r: rOdd, teeth: nOdd, angle: 0, omega: 1, parent: 0, group: 3, depth: 0, speedFactor: 0, speedSign: 1, kind: null}
		],
		drivers: [1, 2, 3, 4],
		actual: {connected: 0, concentric: 0, overlapped: 0}
	});
	assert.equal(gears.connect(gears.items[0], gears.items[1]), true);
	assert.equal(gears.connect(gears.items[1], gears.items[2]), true);
	assert.equal(gears.connect(gears.items[2], gears.items[3]), true);
	assert.equal(gears.connect(gears.items[3], gears.items[0]), false, 'phase-conflicting even cycle rejected');

	gears.buildFrom({
		profile: 'teeth', toothModule: 6, toothAngle: 20,
		items: [
			{id: 1, x: 0, y: 0, r, teeth, angle: 0.2, omega: 1, parent: 0, group: 0, depth: 0, speedFactor: 0, speedSign: 1, kind: null},
			{id: 2, x: r * 2, y: 0, r, teeth, angle: 0, omega: 1, parent: 0, group: 1, depth: 0, speedFactor: 0, speedSign: 1, kind: null},
			{id: 3, x: r * 2, y: r * 2, r, teeth, angle: 0, omega: 1, parent: 0, group: 2, depth: 0, speedFactor: 0, speedSign: 1, kind: null},
			{id: 4, x: 0, y: r * 2, r, teeth, angle: 0, omega: 1, parent: 0, group: 3, depth: 0, speedFactor: 0, speedSign: 1, kind: null}
		],
		drivers: [1, 2, 3, 4],
		actual: {connected: 0, concentric: 0, overlapped: 0}
	});
	assert.equal(gears.connect(gears.items[0], gears.items[1]), true);
	assert.equal(gears.connect(gears.items[1], gears.items[2]), true);
	assert.equal(gears.connect(gears.items[2], gears.items[3]), true);
	assert.equal(gears.connect(gears.items[3], gears.items[0]), true, 'consistent square cycle admitted');
	gears.step(0.5, 1);
	for (const edge of gears.edges) close(gears.phaseError(edge.a, edge.b), 0);
	reset();
});


test('dense and classic layouts are seeded and dense placement clusters the main group', () => {
	const area = () => {
		const xs = gears.items.map(item => item.x);
		const ys = gears.items.map(item => item.y);
		return (Math.max(...xs) - Math.min(...xs)) * (Math.max(...ys) - Math.min(...ys));
	};
	let dense = 0, classic = 0;
	for (let seed = 0; seed < 30; seed++) {
		for (const placement of ['dense', 'classic']) {
			reset({seed, placement, grouping: 1, countConnected: 9, countConcentric: 8, countOverlapped: 12});
			checkLayout();
			const first = snapshot();
			gears.regenerate();
			assert.deepEqual(snapshot(), first);
			if (placement === 'dense') dense += area();
			else classic += area();
		}
	}
	assert.ok(dense < classic * 0.75, `dense=${dense} classic=${classic}`);
	gears.configure('placement', 'invalid');
	assert.equal(gears.placement, 'classic');
	gears.configure('placement', 'dense');
});
