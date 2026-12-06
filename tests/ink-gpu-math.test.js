// owns: CPU reference that the GPU ink compute algorithm matches the CPU step
// edit for: ink compute parity (level + fade) validated without a WebGPU device
// The lens maps are produced by the exact same ink.lensMap the GPU path uploads, so this exercises the
// ported per-texel math (sequential level transfer over pairs, exponential fade) end to end against the
// CPU reference. The WGSL transfer now mirrors inkLevel 1:1, so any drift this test catches is a real
// port divergence. The browser suite (tests/gpu-browser.js -> checkInkParity) is the on-device check; this
// runs in plain Node so the algorithm can be guarded on every `npm test`.
const test = require('node:test');
const assert = require('node:assert/strict');
global.document = {createElement() {
	return {getContext() { return {
		createImageData(width, height) { return {data: new Uint8ClampedArray(width * height * 4)}; },
		putImageData() {}
	}; }};
}};
const {ink} = require('../ink');
const {render} = require('../render');
global.render = render;
global.gears = {items: []};

const tex = ink.tex, stride = tex * tex * 3;
const sumArr = a => a.reduce((t, v) => t + v, 0);
const meanDiff = (a, b) => { let s = 0; for (let i = 0; i < a.length; i++) s += Math.abs(a[i] - b[i]); return s / a.length; };
const maxDiff = (a, b) => { let m = 0; for (let i = 0; i < a.length; i++) m = Math.max(m, Math.abs(a[i] - b[i])); return m; };

// faithful JS port of gpuInkWGSL: optional fade, then one sequential pass over the pairs in CPU order
// applying the level transfer straight to both sides (no deferred deltas, no fixed-point quantization).
// This is the path gpu.stepInk dispatches today; in f64 it matches inkLevel bit for bit.
function gpuReplica(surfaces, substeps, params) {
	const fadeFactor = params.fadeHalfLife > 0 ? Math.exp(-Math.LN2 / (30 * params.fadeHalfLife)) : 1;
	for (let step = 0; step < substeps; step++) {
		if (fadeFactor !== 1) {
			for (const s of surfaces.values()) { const d = s.data; for (let i = 0; i < d.length; i++) d[i] *= fadeFactor; }
		}
		for (const pair of ink.pairs) {
			if (pair.kind === 'rim') continue;
			const count = ink.lensMap(pair.fine, pair.coarse);
			if (!count) continue;
			const ratio = ink.extent(pair.fine) / ink.extent(pair.coarse);
			const k = ratio * ratio, rate = params.transferRate;
			const a = surfaces.get(pair.fine).data, b = surfaces.get(pair.coarse).data;
			for (let i = 0; i < count; i++) {
				const f = ink.mapFine[i], c = ink.mapCoarse[i];
				for (let ch = 0; ch < 3; ch++) {
					const m = rate * (a[f + ch] - b[c + ch]);
					a[f + ch] -= m;
					b[c + ch] += m * k;
				}
			}
		}
	}
	for (const s of surfaces.values()) { let t = 0; const d = s.data; for (let i = 0; i < d.length; i++) t += d[i]; s.total = t; s.dirty = true; }
}

function scenario(transferRate, fadeHalfLife) {
	ink.reset();
	ink.redistMode = 'level';
	ink.transferRate = transferRate;
	ink.fadeHalfLife = fadeHalfLife || 0;
	ink.gearColor = false;
	ink.fadeRandomHalfLife = 0;
	const a = {x: 0, y: 0, r: 60, angle: 0};
	const b = {x: 70, y: 0, r: 90, angle: 0.4};
	gears.items = [a, b];
	ink.fill(a, {rgb: [1, 0.2, 0.05]});
	ink.fill(b, {rgb: [0.05, 0.2, 1]});
	ink.rebuild();
	const initial = new Map();
	for (const item of [a, b]) initial.set(item, Float32Array.from(ink.surfaces.get(item).data));
	const cpu = new Map();
	for (const item of [a, b]) cpu.set(item, Float32Array.from(initial.get(item)));
	const gpuSurfaces = new Map();
	for (const item of [a, b]) { const s = ink.createSurface(); s.data.set(initial.get(item)); gpuSurfaces.set(item, s); }
	return {a, b, initial, cpu, gpuSurfaces};
}

test('GPU ink level compute matches the CPU step (overlapping discs)', () => {
	const {a, b, cpu, gpuSurfaces} = scenario(0.6, 0);
	ink.pairsDirty = true; ink.rebuild();
	for (let i = 0; i < 30; i++) ink.step(1 / 30);
	const cpuA = ink.surfaces.get(a).data, cpuB = ink.surfaces.get(b).data;
	ink.pairsDirty = true; ink.rebuild();
	gpuReplica(gpuSurfaces, 30, {transferRate: 0.6, fadeHalfLife: 0});
	const gA = gpuSurfaces.get(a).data, gB = gpuSurfaces.get(b).data;
	const colorExchanged = gA.reduce((t, v, i) => t + (i % 3 === 2 && v > 0.01 ? 1 : 0), 0) > 0
		&& gB.reduce((t, v, i) => t + (i % 3 === 0 && v > 0.01 ? 1 : 0), 0) > 0;
	assert.ok(colorExchanged, 'leveling exchanged both colors onto each gear');
	// the WGSL port is now the same sequential math as inkLevel, so replica and CPU agree bit for bit
	const conserved = Math.abs((sumArr(cpuA) + sumArr(cpuB)) - (sumArr(gA) + sumArr(gB))) < 1e-6;
	assert.ok(conserved, 'totals conserved across backends');
	assert.ok(meanDiff(cpuA, gA) < 1e-6 && maxDiff(cpuA, gA) < 1e-6, `disc A pixel delta ${meanDiff(cpuA, gA).toFixed(6)}/${maxDiff(cpuA, gA).toFixed(6)}`);
	assert.ok(meanDiff(cpuB, gB) < 1e-6 && maxDiff(cpuB, gB) < 1e-6, `disc B pixel delta ${meanDiff(cpuB, gB).toFixed(6)}/${maxDiff(cpuB, gB).toFixed(6)}`);
});

test('GPU ink fade matches the CPU step (exponential, no transfers)', () => {
	ink.reset();
	ink.redistMode = 'level';
	ink.transferRate = 0; // isolate fade: no leveling flux
	ink.fadeHalfLife = 0.5;
	const a = {x: 0, y: 0, r: 60, angle: 0};
	gears.items = [a];
	ink.fill(a, {rgb: [1, 0.5, 0.25]});
	ink.rebuild();
	const initial = Float32Array.from(ink.surfaces.get(a).data);
	const cpu = Float32Array.from(initial);
	const s = ink.createSurface(); s.data.set(initial);
	const gpuSurfaces = new Map([[a, s]]);
	for (let i = 0; i < 30; i++) ink.step(1 / 30);
	const cpuA = ink.surfaces.get(a).data;
	ink.pairsDirty = true; ink.rebuild();
	gpuReplica(new Map([[a, s]]), 30, {transferRate: 0, fadeHalfLife: 0.5});
	const gA = s.data;
	assert.ok(Math.abs(sumArr(cpuA) - sumArr(gA)) < 1e-3, 'fade total matches');
	assert.ok(maxDiff(cpuA, gA) < 1e-3, `fade pixel delta ${maxDiff(cpuA, gA).toExponential(2)}`);
});

test('coarse-grouped DAG-batched parallel transfer matches sequential inkLevel across multi-gear chains', () => {
	ink.reset();
	ink.redistMode = 'level';
	ink.transferRate = 0.35;
	ink.fadeHalfLife = 0;
	ink.gearColor = false;
	ink.fadeRandomHalfLife = 0;
	const g0 = {x: 0, y: 0, r: 50, angle: 0.1};
	const g1 = {x: 60, y: 0, r: 80, angle: 0.4};
	const g2 = {x: 130, y: 15, r: 65, angle: -0.3};
	const g3 = {x: 400, y: 0, r: 55, angle: 0.2};
	const g4 = {x: 450, y: 10, r: 75, angle: -0.5};
	const g5 = {x: 900, y: 0, r: 60, angle: 0};
	gears.items = [g0, g1, g2, g3, g4, g5];
	ink.fill(g0, {rgb: [2.5, 0.2, 0.1]});
	ink.fill(g2, {rgb: [0.1, 1.8, 0.4]});
	ink.fill(g3, {rgb: [0.3, 0.4, 3.0]});
	ink.rebuild();

	const gpuData = new Map();
	for (const g of gears.items) {
		const s = ink.surfaces.get(g);
		if (s) gpuData.set(g, Float32Array.from(s.data));
	}

	// Build DAG batches and coarse-texel groups exactly as gpuInkBuildFrame + gpuInkWGSL execute
	const lastBatch = new Map();
	const batches = [];
	for (const p of ink.pairs) {
		if (p.kind === 'rim') continue;
		const lens = ink.pairLens(p, false);
		if (!lens.count) continue;
		const b = Math.max(lastBatch.get(p.fine) ?? -1, lastBatch.get(p.coarse) ?? -1) + 1;
		lastBatch.set(p.fine, b);
		lastBatch.set(p.coarse, b);
		if (!batches[b]) batches[b] = [];
		const groups = new Map();
		for (let i = 0; i < lens.count; i++) {
			const ct = (lens.mapCoarse[i] / 3) | 0;
			let list = groups.get(ct);
			if (!list) { list = []; groups.set(ct, list); }
			list.push(lens.mapFine[i]);
		}
		const ratio = ink.extent(p.fine) / ink.extent(p.coarse);
		batches[b].push({p, groups, k: Math.fround(ratio * ratio), rate: Math.fround(ink.transferRate)});
	}
	assert.equal(batches.length, 2, '3-gear chain + disjoint pair pack into 2 parallel batches');

	ink.step(4 / 30);

	const f32 = Math.fround;
	for (let step = 0; step < 4; step++) {
		for (const batch of batches) {
			for (const {p, groups, k, rate} of batch) {
				if (!gpuData.has(p.fine)) gpuData.set(p.fine, new Float32Array(stride));
				if (!gpuData.has(p.coarse)) gpuData.set(p.coarse, new Float32Array(stride));
				const fine = gpuData.get(p.fine), coarse = gpuData.get(p.coarse);
				for (const [ct, fines] of groups) {
					for (let ch = 0; ch < 3; ch++) {
						const cIdx = ct * 3 + ch;
						let cVal = coarse[cIdx];
						for (let j = 0; j < fines.length; j++) {
							const fIdx = fines[j] + ch;
							const fVal = fine[fIdx];
							const m = f32(rate * f32(fVal - cVal));
							fine[fIdx] = f32(fVal - m);
							cVal = f32(cVal + f32(m * k));
						}
						coarse[cIdx] = cVal;
					}
				}
			}
		}
	}

	assert.equal(ink.surfaces.has(g5), false, 'isolated unpainted gear stays unallocated');
	for (const g of [g0, g1, g2, g3, g4]) {
		const cpuArr = ink.surfaces.get(g).data;
		const gpuArr = gpuData.get(g);
		assert.ok(maxDiff(cpuArr, gpuArr) < 1e-6, `gear delta ${maxDiff(cpuArr, gpuArr)}`);
	}
});

test('pairLens reuses stationary lens maps and invalidates on pose or mask change', () => {
	ink.reset();
	const a = {x: 0, y: 0, r: 60, angle: 0, mask: null};
	const b = {x: 70, y: 0, r: 90, angle: 0.4, mask: null};
	gears.items = [a, b];
	ink.rebuild();
	const pair = ink.pairs[0];
	const first = ink.pairLens(pair, false);
	const firstCoarse0 = first.mapCoarse[0];
	b.angle = 1.2;
	const rotated = ink.pairLens(pair, false);
	assert.equal(rotated, first, 'entry object is reused in place without reallocating');
	assert.notEqual(rotated.mapCoarse[0], firstCoarse0, 'rotation recomputes cached lens indices');
	const needUvEntry = ink.pairLens(pair, true);
	assert.ok(needUvEntry.mapU && needUvEntry.mapU.length >= needUvEntry.count, 'UV upgrade populates UV arrays');
	a.mask = new Float32Array(tex * tex);
	const masked = ink.pairLens(pair, false);
	assert.equal(masked.count, 0, 'zero mask invalidates cache and yields empty overlap');
});

