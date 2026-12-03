// owns: particles.1 cost measurement — collisions share of a tick, per mode. never loaded by the page.
// run: node experiments/particles-cost.js
global.gears = {items: []};
global.camera = {x: 0, y: 0, width: 1440, height: 900, scale: 1};
global.ink = {fadeHalfLife: 0, tex: 160};
const {particles, particlesSpawn, particlesTickFree, particlesTickGravity, particlesCollide} = require('../particles');

function gear(x, y, r, omega, id) {
	return {id, x, y, r, omega, angle: 0, outerR: r, rootR: r, mask: null, contour: null, neighbors: []};
}

function seed(mode) {
	particles.configure({mode});
	particles.friction = true;
	particles.mass = mode === 'free';
	const items = [];
	if (mode === 'free') {
		for (let i = 0; i < 4; i++) items.push(gear(i * 260, (i % 2) * 240, 130, 0.8 + i * 0.2, i + 1));
	} else {
		for (let i = 0; i < 4; i++) items.push(gear(i * 210, 0, 110, i < 2 ? 0 : 1.5, i + 1));
	}
	global.gears.items = items;
	let seeded = 0;
	while (seeded < 20000) {
		const item = items[seeded % items.length];
		const angle = Math.random() * Math.PI * 2;
		const rr = (item.r - 4) * Math.sqrt(Math.random());
		if (particlesSpawn(item.x + Math.cos(angle) * rr, item.y + Math.sin(angle) * rr, 0, 0, {rgb: [1, 0, 0]}, item.id)) seeded++;
		else break;
	}
	return seeded;
}

function measure(tick, ticks) {
	const start = process.hrtime.bigint();
	for (let i = 0; i < ticks; i++) tick(1 / 30);
	const ms = Number(process.hrtime.bigint() - start) / 1e6 / ticks;
	return ms;
}

for (const mode of ['free', 'gravity']) {
	const seeded = seed(mode);
	const tick = mode === 'gravity' ? particlesTickGravity : particlesTickFree;
	for (let i = 0; i < 100; i++) tick(1 / 30);
	const total = measure(tick, 400);
	const collide = measure(particlesCollide, 400);
	const share = (collide / total * 100).toFixed(0);
	console.log(`plan=particles.1 mode=${mode} n=${seeded} tick_ms=${total.toFixed(2)} collide_ms=${collide.toFixed(2)} collide_share=${share}%`);
}
