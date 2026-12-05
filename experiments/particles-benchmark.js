// owns: reproducible particle integration measurements
// edit for: CPU substep budget and dense-emission contact limits
const {gears} = require('../gears');
const {particles} = require('../particles');
global.gears = gears;
global.ink = {fadeHalfLife: 0};
const brush = {rgb: [1, 0.5, 0.2]};
for (const mode of ['free', 'gravity']) {
	let state = 42;
	Math.random = () => { state = (Math.imul(state, 1664525) + 1013904223) >>> 0; return state / 4294967296; };
	Object.assign(gears, {seed: 123, profile: 'flat'});
	gears.regenerate();
	particles.reset();
	particles.mode = mode;
	particles.limit = 20000;
	particles.lifetime = 0;
	for (const item of gears.items) particles.fill(item, brush);
	for (let frame = 0; frame < 10; frame++) particles.step(1 / 60);
	const start = performance.now();
	for (let frame = 0; frame < 60; frame++) particles.step(1 / 60);
	console.log(`plan=particles.1 mode=${mode} count=${particles.count} gears=${gears.items.length} frames=60 dt_s=0.016667 mean_ms=${((performance.now() - start) / 60).toFixed(3)}`);
}
