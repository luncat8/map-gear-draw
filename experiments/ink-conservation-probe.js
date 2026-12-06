// probe: quantify GPU ink conservation divergence sources (Jacobi vs sequential, quantization)
global.document = {createElement() {
	return {getContext() { return {
		createImageData(width, height) { return {data: new Uint8ClampedArray(width * height * 4)}; },
		putImageData() {}
	}; }};
}};
const {ink} = require('../ink');
const {render} = require('../render');
global.render = render;
const {gears} = require('../gears');
global.gears = gears;

const tex = ink.tex, stride = tex * tex * 3;
const sumArr = a => { let s = 0; for (let i = 0; i < a.length; i++) s += a[i]; return s; };
const meanDiff = (a, b) => { let s = 0; for (let i = 0; i < a.length; i++) s += Math.abs(a[i] - b[i]); return s / a.length; };
const maxDiff = (a, b) => { let m = 0; for (let i = 0; i < a.length; i++) m = Math.max(m, Math.abs(a[i] - b[i])); return m; };

function setupBrowserFixture() {
	ink.reset();
	gears.seed = 9003;
	gears.profile = 'flat';
	gears.toothModule = 6;
	gears.countConnected = 0;
	gears.countOverlapped = 2;
	gears.countConcentric = 0;
	gears.radiusAvg = 80;
	gears.radiusSpread = 0.2;
	gears.placement = 'dense';
	gears.regenerate();
	for (const item of gears.items) item.omega = 1.0;
	ink.redistMode = 'level';
	ink.transferRate = 0.6;
	ink.fadeHalfLife = 0;
	ink.gearColor = false;
	ink.fadeRandomHalfLife = 0;
	ink.fill(gears.items[0], {rgb: [1, 0.2, 0.05]}, true);
	ink.fill(gears.items[1], {rgb: [0.05, 0.2, 1]}, true);
	ink.pairsDirty = true;
	ink.rebuild();
}

function snapshotSurfaces() {
	const m = new Map();
	for (const item of gears.items) {
		const s = ink.surfaces.get(item);
		m.set(item, s ? Float32Array.from(s.data) : new Float32Array(stride));
	}
	return m;
}
function makeSurfaces(snap) {
	const m = new Map();
	for (const item of gears.items) {
		const s = ink.createSurface();
		s.data.set(snap.get(item));
		m.set(item, s);
	}
	return m;
}

// generic replica with options: {quantScale: 0 = no quant (f32 delta), else FIX; sequential: bool; pairOrder sequential}
function replica(surfaces, substeps, opts) {
	const n = gears.items.length;
	const deltaF = new Float32Array(n * stride); // for unquantized
	const deltaI = new Int32Array(n * stride);
	const FIX = opts.quantScale || 1024;
	for (let step = 0; step < substeps; step++) {
		// no fade in fixture
		for (const pair of ink.pairs) {
			if (pair.kind === 'rim') continue;
			const count = ink.lensMap(pair.fine, pair.coarse);
			if (!count) continue;
			const ratio = ink.extent(pair.fine) / ink.extent(pair.coarse);
			const k = ratio * ratio, rate = 0.6;
			const a = surfaces.get(pair.fine).data, b = surfaces.get(pair.coarse).data;
			const cSlot = gears.items.indexOf(pair.coarse);
			if (opts.sequential) {
				for (let i = 0; i < count; i++) {
					const f = ink.mapFine[i], c = ink.mapCoarse[i];
					for (let ch = 0; ch < 3; ch++) {
						const m = rate * (a[f + ch] - b[c + ch]);
						a[f + ch] -= m;
						b[c + ch] += m * k;
					}
				}
			} else {
				for (let i = 0; i < count; i++) {
					const f = ink.mapFine[i], c = ink.mapCoarse[i];
					for (let ch = 0; ch < 3; ch++) {
						const m = rate * (a[f + ch] - b[c + ch]);
						a[f + ch] -= m;
						if (opts.quantScale) deltaI[cSlot * stride + c + ch] += Math.floor(m * k * FIX + 0.5);
						else deltaF[cSlot * stride + c + ch] += m * k;
					}
				}
			}
		}
		if (!opts.sequential) {
			for (let s = 0; s < n; s++) {
				const d = surfaces.get(gears.items[s]).data;
				const base = s * stride;
				if (opts.quantScale) { for (let i = 0; i < stride; i++) d[i] += deltaI[base + i] / FIX; }
				else { for (let i = 0; i < stride; i++) d[i] += deltaF[base + i]; }
			}
			deltaI.fill(0); deltaF.fill(0);
		}
	}
}

function report(label, surfaces, cpuSnap) {
	let gpuTotal = 0, cpuTotal = 0;
	let worstMean = 0, worstMax = 0;
	for (const item of gears.items) {
		const g = surfaces.get(item).data;
		const c = cpuSnap.get(item);
		gpuTotal += sumArr(g);
		cpuTotal += sumArr(c);
		worstMean = Math.max(worstMean, meanDiff(g, c));
		worstMax = Math.max(worstMax, maxDiff(g, c));
	}
	// area-weighted
	let gpuArea = 0, cpuArea = 0;
	for (const item of gears.items) {
		const e = ink.extent(item);
		gpuArea += sumArr(surfaces.get(item).data) * e * e;
		cpuArea += sumArr(cpuSnap.get(item)) * e * e;
	}
	console.log(`${label} raw_gpu=${gpuTotal.toFixed(4)} raw_cpu=${cpuTotal.toFixed(4)} raw_diff=${(gpuTotal - cpuTotal).toFixed(4)} area_diff=${(gpuArea - cpuArea).toFixed(4)} mean=${worstMean.toFixed(5)} max=${worstMax.toFixed(4)}`);
	return {gpuTotal, cpuTotal};
}

setupBrowserFixture();
console.log(`gears=${gears.items.length}`);
gears.items.forEach((it, i) => console.log(` gear${i} x=${it.x.toFixed(2)} y=${it.y.toFixed(2)} r=${it.r} outerR=${it.outerR} angle=${it.angle.toFixed(3)}`));
console.log(`pairs=${ink.pairs.length}`);
for (const p of ink.pairs) {
	const count = ink.lensMap(p.fine, p.coarse);
	const k = (ink.extent(p.fine) / ink.extent(p.coarse)) ** 2;
	// sharers stats
	const sharers = new Map();
	for (let i = 0; i < count; i++) { const c = ink.mapCoarse[i] / 3; sharers.set(c, (sharers.get(c) || 0) + 1); }
	let maxShare = 0, shared = 0;
	for (const v of sharers.values()) { maxShare = Math.max(maxShare, v); if (v > 1) shared++; }
	console.log(` pair fine=${gears.items.indexOf(p.fine)} coarse=${gears.items.indexOf(p.coarse)} count=${count} k=${k.toFixed(4)} distinctCoarse=${sharers.size} sharedCoarse=${shared} maxShare=${maxShare}`);
}
const initial = snapshotSurfaces();
console.log(`initial_total=${[...initial.values()].reduce((t, a) => t + sumArr(a), 0).toFixed(4)}`);

// CPU run: 60 steps of 1/60 => 30 substeps of 1/30 (ink.elapsed logic)
ink.pairsDirty = true;
for (let i = 0; i < 60; i++) ink.step(1 / 60);
const cpuSnap = snapshotSurfaces();
console.log(`cpu_total=${[...cpuSnap.values()].reduce((t, a) => t + sumArr(a), 0).toFixed(4)}`);

// restore initial for replicas (need pairs rebuilt; lens maps recomputed inside replica)
function runVariant(label, opts) {
	const surfaces = makeSurfaces(initial);
	ink.pairsDirty = true; ink.rebuild();
	replica(surfaces, 30, opts);
	report(label, surfaces, cpuSnap);
}

runVariant('V0_current_Jacobi_quant1024', {sequential: false, quantScale: 1024});
runVariant('V1_Jacobi_noquant', {sequential: false, quantScale: 0});
runVariant('V2_sequential_noquant', {sequential: true, quantScale: 0});
runVariant('V3_Jacobi_quant_1M', {sequential: false, quantScale: 1048576});
runVariant('V4_Jacobi_quant_65536', {sequential: false, quantScale: 65536});

// single-pair isolation: only first pair? test with 2-gear simple scenario from ink-gpu-math
console.log('--- simple 2-gear scenario ---');
ink.reset();
gears.items = [{x: 0, y: 0, r: 60, angle: 0}, {x: 70, y: 0, r: 90, angle: 0.4}];
ink.redistMode = 'level'; ink.transferRate = 0.6; ink.fadeHalfLife = 0;
ink.fill(gears.items[0], {rgb: [1, 0.2, 0.05]}, true);
ink.fill(gears.items[1], {rgb: [0.05, 0.2, 1]}, true);
ink.rebuild();
const init2 = snapshotSurfaces();
ink.pairsDirty = true;
for (let i = 0; i < 30; i++) ink.step(1 / 30);
const cpu2 = snapshotSurfaces();
function run2(label, opts) {
	const surfaces = makeSurfaces(init2);
	ink.pairsDirty = true; ink.rebuild();
	replica(surfaces, 30, opts);
	report(label, surfaces, cpu2);
}
run2('simple_V0_Jacobi_quant1024', {sequential: false, quantScale: 1024});
run2('simple_V1_Jacobi_noquant', {sequential: false, quantScale: 0});
run2('simple_V2_sequential', {sequential: true, quantScale: 0});
