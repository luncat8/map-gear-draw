// owns: reproducible particle settle measurements (frame jitter, penetration, dt sweep)
// edit for: contact solver stability diagnostics
const {gears} = require('../gears');
const {particles} = require('../particles');
global.gears = gears;
global.ink = {fadeHalfLife: 0, gearColor: false};

function seedRandom() {
	let state = 42;
	Math.random = () => { state = (Math.imul(state, 1664525) + 1013904223) >>> 0; return state / 4294967296; };
}

// grid spawn straight into one gear: paint-based emission is too slow to reach overcrowding
function setup(omega, count) {
	seedRandom();
	Object.assign(gears, {seed: 123, profile: 'flat'});
	gears.regenerate();
	particles.reset();
	particles.mode = 'gravity';
	particles.limit = 20000;
	particles.lifetime = 0;
	const item = gears.items[0];
	item.omega = omega;
	const R = item.r - 4;
	const spacing = Math.sqrt(Math.PI * R * R / count);
	for (let y = -R; y <= R; y += spacing) {
		for (let x = -R; x <= R; x += spacing) {
			if (x * x + y * y > R * R) continue;
			const i = particles.count++;
			particles.x[i] = item.x + x + (Math.random() - 0.5) * spacing * 0.3;
			particles.y[i] = item.y + y + (Math.random() - 0.5) * spacing * 0.3;
			particles.vx[i] = 0; particles.vy[i] = 0;
			particles.r[i] = 1; particles.g[i] = 0.5; particles.b[i] = 0.2;
			particles.gearId[i] = 0; particles.age[i] = 0; particles.cooldown[i] = 0;
		}
	}
	return item;
}

const HEAD = new Int32Array(65536);
const NEXT = new Int32Array(20000);
const CELX = new Int32Array(20000);
const CELY = new Int32Array(20000);
function hashGrid() {
	HEAD.fill(-1);
	for (let i = 0; i < particles.count; i++) {
		const cx = Math.floor(particles.x[i] / 4), cy = Math.floor(particles.y[i] / 4);
		const h = (Math.imul(cx, 73856093) ^ Math.imul(cy, 19349663)) & 65535;
		CELX[i] = cx; CELY[i] = cy;
		NEXT[i] = HEAD[h]; HEAD[h] = i;
	}
}
function penetration() {
	hashGrid();
	let sum = 0, pairs = 0, max = 0;
	for (let i = 0; i < particles.count; i++) {
		const cx = CELX[i], cy = CELY[i];
		for (let ox = -1; ox <= 1; ox++) for (let oy = -1; oy <= 1; oy++) {
			const h = (Math.imul(cx + ox, 73856093) ^ Math.imul(cy + oy, 19349663)) & 65535;
			for (let j = HEAD[h]; j >= 0; j = NEXT[j]) {
				if (j <= i || CELX[j] !== cx + ox || CELY[j] !== cy + oy || particles.gearId[i] !== particles.gearId[j]) continue;
				const pen = 4 - Math.hypot(particles.x[i] - particles.x[j], particles.y[i] - particles.y[j]);
				if (pen > 0) { sum += pen; pairs++; if (pen > max) max = pen; }
			}
		}
	}
	return {mean: pairs ? sum / pairs : 0, max};
}

function measure(dt, seconds) {
	const n = particles.count;
	const prevX = new Float64Array(n), prevY = new Float64Array(n);
	for (let i = 0; i < n; i++) { prevX[i] = particles.x[i]; prevY[i] = particles.y[i]; }
	let sumDisp = 0, maxDisp = 0, sumVel = 0, maxSpeed = 0;
	for (let f = 0; f < Math.round(seconds / dt); f++) {
		particles.step(dt);
		for (let i = 0; i < particles.count; i++) {
			const d = Math.hypot(particles.x[i] - prevX[i], particles.y[i] - prevY[i]);
			sumDisp += d;
			if (d > maxDisp) maxDisp = d;
			sumVel += Math.hypot(particles.vx[i], particles.vy[i]) * dt;
			const sp = Math.hypot(particles.vx[i], particles.vy[i]);
			if (sp > maxSpeed) maxSpeed = sp;
			prevX[i] = particles.x[i]; prevY[i] = particles.y[i];
		}
	}
	const frames = Math.round(seconds / dt);
	const pen = penetration();
	return {dispMean: sumDisp / frames / particles.count, dispMax: maxDisp,
		velMean: sumVel / frames / particles.count, speedMax: maxSpeed, pen};
}

const count = Number(process.argv[2] || 1500);
const omega = Number(process.argv[3] || 0);
for (const dt of [1 / 120, 1 / 60, 1 / 30]) {
	setup(omega, count);
	for (let f = 0; f < 180; f++) particles.step(1 / 60);
	const m = measure(dt, 2);
	console.log(`plan=particles.1 mode=gravity omega=${omega} count=${particles.count} dt_s=${dt.toFixed(5)}` +
		` disp_mean_px=${m.dispMean.toFixed(3)} disp_max_px=${m.dispMax.toFixed(3)}` +
		` vel_disp_mean_px=${m.velMean.toFixed(3)} speed_max_pxs=${m.speedMax.toFixed(1)}` +
		` pen_mean_px=${m.pen.mean.toFixed(3)} pen_max_px=${m.pen.max.toFixed(3)}`);
}
