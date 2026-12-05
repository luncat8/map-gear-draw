// owns: GPU backend regression checks (pure-JS, no WebGPU needed)
// edit for: half-float conversion, tone-map port, headroom and additive-HDR invariants
const test = require('node:test');
const assert = require('node:assert/strict');

global.document = {createElement() {
	return {getContext() { return {
		createImageData(w, h) { return {data: new Uint8ClampedArray(w * h * 4)}; },
		putImageData() {}
	}; }};
}};
const {gpu, gpuToHalf, gpuTone, gpuFallback} = require('../gpu');
const {renderTone} = require('../render');
global.renderTone = renderTone;

function fromHalf(h) {
	const s = (h & 0x8000) >> 15;
	const e = (h & 0x7c00) >> 10;
	const m = h & 0x03ff;
	if (e === 0) return (s ? -1 : 1) * Math.pow(2, -14) * (m / 1024);
	if (e === 0x1f) return m ? NaN : (s ? -Infinity : Infinity);
	return (s ? -1 : 1) * Math.pow(2, e - 15) * (1 + m / 1024);
}

test('half-float conversion matches known bit patterns', () => {
	assert.equal(gpuToHalf(0), 0x0000);
	assert.equal(gpuToHalf(1), 0x3c00);
	assert.equal(gpuToHalf(0.5), 0x3800);
	assert.equal(gpuToHalf(2), 0x4000);
	// negative stays signed at the top bit
	assert.equal(gpuToHalf(-1) & 0x8000, 0x8000);
});

test('half-float round-trips within float16 precision', () => {
	for (const v of [0, 0.1, 0.3, 1, 1.5, 7, 42, 200, 6000]) {
		const back = fromHalf(gpuToHalf(v));
		assert.ok(Math.abs(back - v) <= Math.max(0.001, Math.abs(v) * 0.001),
			`round-trip ${v} -> ${back}`);
	}
});

test('gpu tone map at SDR headroom is identical to the CPU renderTone', () => {
	const exposures = [0.5, 1, 1.6, 3];
	const samples = [[0, 0, 0], [0.2, 0.4, 0.1], [1, 1, 1], [0.7, 0.3, 0.9], [2.2, 1.1, 0.4]];
	const cpu = new Float32Array(3);
	const gpuOut = new Float32Array(3);
	for (const [mode, name] of [[0, 'hue'], [1, 'reinhard'], [2, 'clamp']]) {
		for (const exposure of exposures) {
			for (const [r, g, b] of samples) {
				renderTone(r, g, b, name, exposure, cpu);
				gpuTone(r, g, b, mode, exposure, 1, gpuOut);
				assert.deepEqual(Array.from(gpuOut), Array.from(cpu), `${name} exposure ${exposure} rgb ${r},${g},${b}`);
			}
		}
	}
});

test('HDR headroom lets dense overlaps rise above SDR white without drifting to white', () => {
	const out = new Float32Array(3);
	for (const mode of [0, 3]) {
		// a hot red-orange overlap: ten layers of the same ink
		gpuTone(10, 2, 1, mode, 1.6, 4, out);
		assert.ok(out[0] > 1, `mode ${mode} exceeds SDR white: ${out[0]}`);
		assert.ok(Math.max(...out) <= 4, `mode ${mode} stays within headroom`);
		assert.ok(Math.abs(out[1] / out[0] - 0.2) < 1e-6 && Math.abs(out[2] / out[0] - 0.1) < 1e-6, `mode ${mode} keeps channel ratios`);
	}
	gpuTone(0.6, 0.3, 0.1, 3, 1, 4, out);
	assert.deepEqual(Array.from(out), Array.from(new Float32Array([0.6, 0.3, 0.1])), 'peak curve leaves single particles untouched');
	gpuTone(9, 0, 0, 1, 1, 4, out);
	assert.ok(out[0] > 1 && out[0] < 4, 'reinhard approaches the headroom');
	gpuTone(9, 0.5, 0, 2, 1, 4, out);
	assert.deepEqual(Array.from(out), [4, 0.5, 0], 'clamp clips at the headroom');
});

test('HDR reinhard compresses luminance only so hot mixed overlaps keep their hue', () => {
	const out = new Float32Array(3);
	// ten layers of a red-orange ink: per-channel reinhard would lift g and b toward white
	gpuTone(10, 2, 1, 1, 1.6, 4, out);
	assert.ok(Math.abs(out[1] / out[0] - 0.2) < 1e-6 && Math.abs(out[2] / out[0] - 0.1) < 1e-6,
		`one scale factor keeps channel ratios: ${Array.from(out)}`);
	assert.ok(out[0] > 1 && out[0] < 4, 'still pops above SDR white within the headroom');
	const sdr = new Float32Array(3);
	gpuTone(10, 2, 1, 1, 1.6, 1, sdr);
	renderTone(10, 2, 1, 'reinhard', 1.6, out);
	assert.deepEqual(Array.from(sdr), Array.from(out), 'at headroom 1 reinhard stays per-channel');
});

test('backend reports CPU before any GPU device is acquired, HDR or SDR once live', () => {
	assert.equal(gpu.available, false);
	assert.match(gpu.status(), /^CPU · /);
	Object.assign(gpu, {available: true, extended: true, headroom: 4});
	assert.equal(gpu.status(), 'GPU · WebGPU HDR 4×');
	gpu.extended = false;
	assert.equal(gpu.status(), 'GPU · WebGPU SDR');
	Object.assign(gpu, {available: false, extended: false, headroom: 1});
});

test('fallback hides the GPU frame, re-dirties surfaces and notifies the readout', () => {
	global.ink = {surfaces: new Map([[{}, {dirty: false}], [{}, {dirty: false}]])};
	let notified = 0;
	gpu.canvas = {style: {}};
	gpu.available = true;
	gpu.materialActive = true;
	gpu.device = {};
	gpu.onChange = () => notified++;
	gpuFallback('device lost: test');
	assert.equal(gpu.available, false);
	assert.equal(gpu.materialActive, false);
	assert.equal(gpu.device, null);
	assert.equal(gpu.canvas.style.visibility, 'hidden');
	assert.equal(notified, 1);
	assert.equal(gpu.status(), 'CPU · device lost: test');
	for (const surface of ink.surfaces.values()) assert.equal(surface.dirty, true);
	// a later present must stay on the CPU path
	assert.equal(gpu.present(), false);
	assert.equal(gpu.materialActive, false);
	gpu.onChange = null;
	delete global.ink;
});
