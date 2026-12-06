// owns: asynchronous GPU ink readback lifecycle regressions without a WebGPU adapter
// edit for: stale CPU edits, gear-slot changes, staging cleanup and retry behavior
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const inkSource = fs.readFileSync(path.join(__dirname, '../ink.js'), 'utf8');
const gpuSource = fs.readFileSync(path.join(__dirname, '../gpu.js'), 'utf8');

function deferred() {
	let resolve, reject;
	const promise = new Promise((yes, no) => { resolve = yes; reject = no; });
	return {promise, resolve, reject};
}

function fixture() {
	const pending = deferred();
	const context = vm.createContext({
		document: {createElement: () => ({getContext: () => ({
			createImageData: () => ({data: new Uint8ClampedArray(160 * 160 * 4)})
		})})},
		gears: {items: [{x: 0, y: 0, r: 100, angle: 0}, {x: 80, y: 0, r: 80, angle: 0}]},
		GPUMapMode: {READ: 1}, GPUBufferUsage: {MAP_READ: 1, COPY_DST: 2}
	});
	vm.runInContext(inkSource + '\n' + gpuSource, context);
	const ink = vm.runInContext('ink', context);
	const gpu = vm.runInContext('gpu', context);
	const stride = ink.tex * ink.tex * 3;
	const mapped = new Float32Array(stride * 2).fill(0.25);
	const makeBuffer = gate => ({
		size: mapped.byteLength, unmapped: 0, destroyed: 0,
		mapAsync: () => gate.promise,
		getMappedRange: () => mapped.buffer,
		unmap() { this.unmapped++; },
		destroy() { this.destroyed++; }
	});
	const staging = makeBuffer(pending);
	let submits = 0, allocations = 0;
	const retry = deferred();
	const device = {
		createCommandEncoder: () => ({copyBufferToBuffer() {}, finish() { return {}; }}),
		queue: {submit() { submits++; }},
		createBuffer() { allocations++; return makeBuffer(retry); }
	};
	Object.assign(gpu, {available: true, device, inkCapacity: 2, inkReadBuffer: staging, inkReadItems: new Array(2)});
	const brush = {size: 30, flow: 0.5, falloff: 'cone', rgb: [1, 0.5, 0]};
	for (const item of context.gears.items) ink.fill(item, brush, true);
	return {
		ink, gpu, staging, pending, retry, brush, mapped, context,
		read: () => vm.runInContext('gpuInkReadback()', context),
		counts: () => ({submits, allocations})
	};
}

function materialSnapshot(ink) {
	return Array.from(ink.surfaces, ([item, surface]) => ({item, surface, total: surface.total, data: surface.data.slice()}));
}

function assertMaterial(ink, expected) {
	assert.equal(ink.surfaces.size, expected.length);
	for (const entry of expected) {
		assert.equal(ink.surfaces.get(entry.item), entry.surface);
		assert.equal(entry.surface.total, entry.total);
		assert.deepEqual(entry.surface.data, entry.data);
	}
}

test('readback commits GPU material, updates totals and reuses staging', async () => {
	const f = fixture();
	const reading = f.read();
	f.pending.resolve();
	await reading;
	for (const surface of f.ink.surfaces.values()) {
		assert.equal(surface.total, surface.data.length * 0.25);
		assert.ok(surface.data.every(value => value === 0.25));
		assert.equal(surface.dirty, true);
	}
	assert.equal(f.staging.unmapped, 1);
	assert.deepEqual(f.counts(), {submits: 1, allocations: 0});
});

const mutations = {
	clear: f => f.ink.clearGear(f.context.gears.items[0]),
	fill: f => f.ink.fill(f.context.gears.items[0], f.brush),
	paint: f => f.ink.paint(f.context.gears.items[0], 0, 0, f.brush),
	reset: f => f.ink.reset(),
	reframe: f => f.ink.reframe(f.context.gears.items[0], 100, 110),
	'CPU step': f => f.ink.step(1 / 120),
	'same-count scene replacement': f => { f.context.gears.items = f.context.gears.items.map(item => ({...item})); },
	'gear reorder': f => f.context.gears.items.reverse(),
	'gear removal': f => { f.ink.surfaces.delete(f.context.gears.items.pop()); },
	'gear insertion': f => f.context.gears.items.push({x: 200, y: 0, r: 30, angle: 0})
};

for (const [name, mutate] of Object.entries(mutations)) {
	test(`readback preserves ${name} during mapAsync and releases staging`, async () => {
		const f = fixture();
		const reading = f.read();
		mutate(f);
		const expected = materialSnapshot(f.ink);
		f.pending.resolve();
		await reading;
		assertMaterial(f.ink, expected);
		assert.equal(f.staging.unmapped, 1);
	});
}

test('clearing an empty receiver prevents pending GPU transfer from creating its surface', async () => {
	const f = fixture();
	const receiver = f.context.gears.items[1];
	f.ink.surfaces.delete(receiver);
	const reading = f.read();
	f.ink.clearGear(receiver);
	const expected = materialSnapshot(f.ink);
	f.pending.resolve();
	await reading;
	assertMaterial(f.ink, expected);
	assert.equal(f.staging.unmapped, 1);
});

test('retry after rejected staging map still discards intervening CPU edits', async () => {
	const f = fixture();
	const reading = f.read();
	f.ink.clearGear(f.context.gears.items[0]);
	const expected = materialSnapshot(f.ink);
	f.pending.reject(new Error('map failed'));
	f.retry.resolve();
	await reading;
	assertMaterial(f.ink, expected);
	assert.equal(f.gpu.inkReadAdhoc, null);
	assert.deepEqual(f.counts(), {submits: 2, allocations: 1});
});

test('fallback during a rejected map does not submit a retry on the lost device', async () => {
	const f = fixture();
	const reading = f.read();
	vm.runInContext("gpuFallback('device lost: test')", f.context);
	const expected = materialSnapshot(f.ink);
	f.pending.reject(new Error('device lost'));
	await reading;
	assertMaterial(f.ink, expected);
	assert.deepEqual(f.counts(), {submits: 1, allocations: 0});
});

test('fallback during a successful map discards stale GPU ink and unmaps', async () => {
	const f = fixture();
	const reading = f.read();
	vm.runInContext("gpuFallback('device lost: test')", f.context);
	const expected = materialSnapshot(f.ink);
	f.pending.resolve();
	await reading;
	assertMaterial(f.ink, expected);
	assert.equal(f.staging.unmapped, 1);
});

test('readback releases staging even if material application throws', async () => {
	const f = fixture();
	const reading = f.read();
	f.ink.surfaces.values().next().value.data.set = () => { throw new Error('apply failed'); };
	f.pending.resolve();
	await assert.rejects(reading, /apply failed/);
	assert.equal(f.staging.unmapped, 1);
});

test('dense active-slot readback maps ranged byte slice and leaves untouched gears clean', async () => {
	const f = fixture();
	const untouched = {x: 400, y: 0, r: 50, angle: 0};
	f.context.gears.items.push(untouched);
	f.gpu.inkCapacity = 4;
	f.gpu.inkReadItems = new Array(4);
	f.ink.fill(untouched, f.brush, true);
	for (const s of f.ink.surfaces.values()) s.dirty = false;

	const stride = f.ink.tex * f.ink.tex * 3;
	let mapArgs = null, rangeArgs = null;
	f.staging.mapAsync = (mode, offset, size) => { mapArgs = [mode, offset, size]; return f.pending.promise; };
	f.staging.getMappedRange = (offset, size) => { rangeArgs = [offset, size]; return f.mapped.buffer.slice(offset, offset + size); };
	// Dense slot 0 -> gear index 1 (tiny faded residue < 1e-4 snaps to 0); gears 0 and 2 untouched
	f.mapped.fill(1e-9, 0, stride);
	const gearOfDense = new Uint16Array([1]);
	const reading = vm.runInContext('g => gpuInkReadback(null, 1, g, true)', f.context)(gearOfDense);
	f.pending.resolve();
	await reading;

	assert.deepEqual(mapArgs, [1, 0, stride * 4], 'mapAsync requests only active dense slot bytes');
	assert.deepEqual(rangeArgs, [0, stride * 4], 'getMappedRange reads only active dense slot bytes');
	assert.equal(f.ink.surfaces.get(f.context.gears.items[0]).dirty, false, 'untouched gear 0 stays clean');
	assert.equal(f.ink.surfaces.get(untouched).dirty, false, 'untouched gear 2 stays clean');
	const fadedSurface = f.ink.surfaces.get(f.context.gears.items[1]);
	assert.equal(fadedSurface.dirty, true);
	assert.equal(fadedSurface.total, 0, 'sub-threshold faded residue snaps to zero');
});

