// owns: reproducible exact-summary cost measurement for the ten-Hz color instrument
// edit for: ink/particle analysis budget and sampler cadence decisions
const {gears} = require('../gears');
const {ink} = require('../ink');
const {particles} = require('../particles');
const {soundColor} = require('../sound-color');
global.document = {createElement() { return {getContext() { return {
	createImageData(w, h) { return {data: new Uint8ClampedArray(w * h * 4)}; }
}; }}; }};
Object.assign(global, {gears, ink, particles});
gears.seed = 123;
gears.regenerate();
const brush = {rgb: [1, 0.3, 0.1]};
for (const mode of ['off', 'free']) {
	particles.mode = mode;
	particles.limit = 20000;
	for (const item of gears.items) {
		if (mode === 'off') ink.fill(item, brush, true);
		else particles.fill(item, brush);
	}
	soundColor.reset();
	for (let sample = 0; sample < 10; sample++) soundColor.sample(sample * 0.11);
	const start = performance.now();
	for (let sample = 10; sample < 110; sample++) soundColor.sample(sample * 0.11);
	console.log(`plan=sound.2 material=${mode} gears=${gears.items.length} particles=${particles.count} samples=100 cadence_hz=10 mean_ms=${((performance.now() - start) / 100).toFixed(3)}`);
}
