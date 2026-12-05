// owns: GPU backend regression checks (pure-JS, no WebGPU needed)
// edit for: half-float conversion, tone-map port and additive-HDR invariants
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

test('gpu tone map is identical to the CPU renderTone', () => {
	const modes = [0, 1, 2];
	const exposures = [0.5, 1, 1.6, 3];
	const samples = [[0, 0, 0], [0.2, 0.4, 0.1], [1, 1, 1], [0.7, 0.3, 0.9], [2.2, 1.1, 0.4]];
	for (const mode of modes) {
		for (const exposure of exposures) {
			for (const [r, g, b] of samples) {
				const cpu = new Float32Array(3);
				const gpuOut = new Float32Array(3);
				renderTone(r, g, b, mode === 1 ? 'reinhard' : mode === 2 ? 'clamp' : 'hue', exposure, cpu);
				gpuTone(r, g, b, mode, exposure, gpuOut);
				assert.deepEqual(Array.from(gpuOut), Array.from(cpu),
					`mode ${mode} exposure ${exposure} rgb ${r},${g},${b}`);
			}
		}
	}
});

test('backend reports CPU before any GPU device is acquired', () => {
	assert.equal(gpu.available, false);
	assert.match(gpu.status(), /^CPU · /);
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
