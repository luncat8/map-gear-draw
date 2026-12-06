// owns: CPU reference that the GPU ink compute algorithm matches the CPU step
// edit for: ink compute parity (level + fade) validated without a WebGPU device
// The lens maps are produced by the exact same ink.lensMap the GPU path uploads, so this exercises the
// ported per-texel math (fixed-point atomic level transfer, exponential fade) end to end against the
// CPU reference. The browser suite (tests/gpu-browser.js -> checkInkParity) is the on-device check; this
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

const tex = ink.tex, stride = tex * tex * 3, FIX = 1024;
const sumArr = a => a.reduce((t, v) => t + v, 0);
const meanDiff = (a, b) => { let s = 0; for (let i = 0; i < a.length; i++) s += Math.abs(a[i] - b[i]); return s / a.length; };
const maxDiff = (a, b) => { let m = 0; for (let i = 0; i < a.length; i++) m = Math.max(m, Math.abs(a[i] - b[i])); return m; };

// faithful JS port of gpuInkWGSL: optional fade, then level transfer with i32 fixed-point atomics on the
// coarse side applied after the whole substep. This is the path gpu.stepInk dispatches today.
function gpuReplica(surfaces, substeps, params) {
	const delta = new Int32Array(gears.items.length * stride);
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
			const cSlot = gears.items.indexOf(pair.coarse);
			for (let i = 0; i < count; i++) {
				const f = ink.mapFine[i], c = ink.mapCoarse[i];
				for (let ch = 0; ch < 3; ch++) {
					const m = rate * (a[f + ch] - b[c + ch]);
					a[f + ch] -= m;
					delta[cSlot * stride + c + ch] += Math.floor(m * k * FIX + 0.5);
				}
			}
		}
		for (let s = 0; s < gears.items.length; s++) {
			const d = surfaces.get(gears.items[s]).data;
			const base = s * stride;
			for (let i = 0; i < stride; i++) d[i] += delta[base + i] / FIX;
		}
		delta.fill(0);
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
	const conserved = Math.abs((sumArr(cpuA) + sumArr(cpuB)) - (sumArr(gA) + sumArr(gB))) < 0.05;
	assert.ok(conserved, 'totals conserved across backends');
	assert.ok(meanDiff(cpuA, gA) < 0.01 && maxDiff(cpuA, gA) < 0.06, `disc A pixel delta ${meanDiff(cpuA, gA).toFixed(4)}/${maxDiff(cpuA, gA).toFixed(4)}`);
	assert.ok(meanDiff(cpuB, gB) < 0.01 && maxDiff(cpuB, gB) < 0.06, `disc B pixel delta ${meanDiff(cpuB, gB).toFixed(4)}/${maxDiff(cpuB, gB).toFixed(4)}`);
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
