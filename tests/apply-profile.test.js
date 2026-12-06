// owns: live tooth-shape apply regressions (gui.2)
// edit for: exact-pitch switching, in-place quantization, pending fallback and action counts
const test = require('node:test');
const assert = require('node:assert/strict');
global.document = {activeElement: null, addEventListener() {}, createElement() {
	return {getContext() { return {createImageData(width, height) { return {data: new Uint8ClampedArray(width * height * 4)}; }, putImageData() {}}; }};
}};
const {gears, gearRanges, gearProfiles} = require('../gears');
global.gears = gears;
global.gearRanges = gearRanges;
global.gearProfiles = gearProfiles;
const {ink} = require('../ink');
global.ink = ink;
global.tools = {sources: []};

const TAU = Math.PI * 2;
const wrap = angle => ((angle % TAU) + TAU) % TAU;
const meshAngle = (a, b) => {
	const axis = Math.atan2(b.y - a.y, b.x - a.x);
	return wrap(axis + Math.PI - (Math.PI - a.teeth * (axis - a.angle)) / b.teeth);
};

// exact-pitch flat scene: r values land on module·teeth/2 so flat→toothed needs no movement.
// radii keep teeth ≥ minTeeth(15°)=30 so the angle sweep stays on the exact path.
function exactScene() {
	const g1 = {id: 1, x: 0, y: 0, r: 90, teeth: 0, angle: 0, omega: 0.5, parent: 0, group: 0, depth: 0, speedFactor: 0, speedSign: 1, kind: null, neighbors: []};
	const g2 = {id: 2, x: 240, y: 0, r: 150, teeth: 0, angle: 0, omega: -0.5, parent: 1, group: 0, depth: 1, speedFactor: -1, speedSign: -1, kind: 'connected', neighbors: []};
	const g3 = {id: 3, x: 240, y: 0, r: 90, teeth: 0, angle: 0, omega: -0.5, parent: 2, group: 0, depth: 2, speedFactor: -1, speedSign: -1, kind: 'concentric', neighbors: []};
	return {profile: 'flat', toothModule: 6, toothAngle: 20, items: [g1, g2, g3], drivers: [1], actual: {connected: 0, concentric: 0, overlapped: 0}, cycles: []};
}

function resetScene() {
	const data = exactScene();
	gears.buildFrom(data);
	// staged settings follow the scene: buildFrom restores the active geometry only
	gears.configure('profile', data.profile);
	gears.configure('toothModule', data.toothModule);
	gears.configure('toothAngle', data.toothAngle);
	gears.onProfileShift = null;
	ink.reset();
}

function phaseErrorsOk() {
	for (const edge of gears.edges) {
		if (edge.kind === 'connected' && Math.abs(gears.phaseError(edge.a, edge.b)) > 1e-4) return false;
	}
	return true;
}

test('exact-pitch profile chain applies in place with IDs, speeds, ink and sources intact', () => {
	resetScene();
	const brush = {size: 20, flow: 0.5, falloff: 'cone', rgb: [1, 0.5, 0]};
	for (const item of gears.items) ink.paint(item, item.x, item.y, brush);
	// tex sums scale with extent² across reframes; world ink = total · outerR²
	const worldInk = item => ink.surfaces.get(item).total * (item.outerR ?? item.r) ** 2;
	let inks = gears.items.map(worldInk);
	const ids = gears.items.map(item => item.id);
	const omegas = gears.items.map(item => item.omega);
	const before = gears.items.map(item => ({x: item.x, y: item.y, r: item.r}));
	const added = 2;
	global.tools.sources = [{x: 10, y: 10}, {x: -10, y: 20}];
	for (const profile of ['teeth', 'triangles', 'sine', 'flat']) {
		gears.configure('profile', profile);
		const result = gears.applyProfile();
		assert.equal(result.applied, true, `${profile} applies without movement`);
		assert.deepEqual(gears.items.map(item => item.id), ids, 'IDs are preserved');
		assert.deepEqual(gears.items.map(item => ({x: item.x, y: item.y, r: item.r})), before, 'the exact path moves nothing');
		assert.ok(gears.items.every((item, i) => item.omega === omegas[i]), 'speed ratios are preserved exactly');
		assert.equal(gears.applyPending, false);
		if (profile !== 'flat') assert.ok(phaseErrorsOk(), `${profile} keeps tooth phases aligned`);
		// per-step check: one reframe may drift a percent; the chain must not lose ink
		gears.items.forEach((item, i) => {
			const now = worldInk(item);
			assert.ok(Math.abs(now - inks[i]) / inks[i] < 0.02, `${profile} keeps world ink inside the root (${now} vs ${inks[i]})`);
		});
		inks = gears.items.map(worldInk);
	}
	assert.equal(global.tools.sources.length, added, 'Living sources are untouched');
});

test('tooth-angle sweep applies on exact pitch without moving gear frames', () => {
	resetScene();
	gears.configure('profile', 'teeth');
	assert.equal(gears.applyProfile().applied, true);
	const omegas = gears.items.map(item => item.omega);
	for (const angle of [15, 20, 30, 45, 60]) {
		gears.configure('toothAngle', angle);
		const result = gears.applyProfile();
		assert.equal(result.applied, true, `angle ${angle} applies`);
		assert.equal(gears.activeAngle, angle);
		assert.ok(phaseErrorsOk(), `angle ${angle} keeps phases aligned`);
		assert.ok(gears.items.every((item, i) => item.omega === omegas[i]), 'driver-anchored speeds hold');
	}
});

test('module sweep quantizes radii in place, re-derives children and shifts Living brushes once', () => {
	resetScene();
	gears.configure('profile', 'teeth');
	assert.equal(gears.applyProfile().applied, true);
	const driver = gears.groups[0].driver;
	const driverOmega = driver.omega;
	let shifted = [];
	gears.onProfileShift = moves => { shifted = moves; };
	gears.configure('toothModule', 7);
	const result = gears.applyProfile();
	assert.equal(result.applied, true, 'module 7 quantizes without a pending fallback');
	assert.equal(gears.applyPending, false);
	assert.ok(gears.items.every(item => Math.abs(item.r - gears.toothModule * item.teeth / 2) < 1e-9), 'radii sit on the new module');
	assert.ok(gears.items.every(item => item.teeth >= gears.minTeeth(gears.toothAngle)), 'minTeeth floor holds');
	assert.equal(gears.groups[0].driver.omega, driverOmega, 'the driver keeps its speed');
	assert.ok(phaseErrorsOk(), 're-derived child phases align');
	assert.ok(result.moves.length >= 1, 'sliding children report moves');
	assert.deepEqual(shifted, result.moves, 'the Living shift hook receives the same moves');
	assert.ok(gears.items.every(item => Math.hypot(item.x, item.y) < 1e6), 'nothing flies off');
	gears.onProfileShift = null;
});

test('a cycle that cannot re-embed falls back to the pending state with geometry untouched', () => {
	const g1 = {id: 1, x: 0, y: 0, r: 60, teeth: 20, angle: 0, omega: 0.3, parent: 0, group: 0, depth: 0, speedFactor: 0, speedSign: 1, kind: null, neighbors: []};
	const g2 = {id: 2, x: 120, y: 0, r: 60, teeth: 20, angle: 0, omega: -0.3, parent: 1, group: 0, depth: 1, speedFactor: -1, speedSign: -1, kind: 'connected', neighbors: []};
	const h = Math.sqrt(120 * 120 - 60 * 60);
	const g3 = {id: 3, x: 60, y: h, r: 60, teeth: 20, angle: 0, omega: 0.3, parent: 0, group: 0, depth: 0, speedFactor: 0, speedSign: 1, kind: 'connected', neighbors: []};
	g3.angle = meshAngle(g2, g3);
	gears.buildFrom({profile: 'teeth', toothModule: 6, toothAngle: 20, items: [g1, g2, g3], drivers: [1], actual: {connected: 0, concentric: 0, overlapped: 0}, cycles: [{a: 1, b: 3, kind: 'connected'}]});
	const before = gears.items.map(item => ({x: item.x, y: item.y, r: item.r, teeth: item.teeth, angle: item.angle, omega: item.omega}));
	gears.configure('profile', 'triangles');
	const result = gears.applyProfile();
	assert.equal(result.applied, false);
	assert.equal(result.pending, 'cycle');
	assert.equal(gears.applyPending, 'cycle');
	assert.equal(gears.activeProfile, 'teeth', 'the active profile stays put');
	assert.deepEqual(gears.items.map(item => ({x: item.x, y: item.y, r: item.r, teeth: item.teeth, angle: item.angle, omega: item.omega})), before, 'geometry is untouched');
	// Regenerating with the staged profile clears the conflict
	gears.regenerate();
	assert.equal(gears.applyPending, false);
});

test('random actions return counts for the tool hint', () => {
	resetScene();
	gears.configure('profile', 'teeth');
	assert.equal(gears.applyProfile().applied, true);
	const groups = gears.groups.length;
	assert.equal(gears.randomizeSpeeds(), groups, 'respun driver count');
	const moved = gears.randomizePositions();
	assert.ok(Number.isInteger(moved) && moved >= 0 && moved <= groups, 'moved group count is bounded');
	gears.onProfileShift = null;
});

test('re-applying an unchanged profile skips mask re-rasterization', () => {
	resetScene();
	gears.configure('profile', 'teeth');
	assert.equal(gears.applyProfile().applied, true);
	const masksBefore = gears.items.map(item => item.mask);
	const result = gears.applyProfile();
	assert.deepEqual(result, {applied: true, moves: []});
	assert.equal(gears.items.every((item, i) => item.mask === masksBefore[i]), true, 'mask typed arrays are reused');
});

