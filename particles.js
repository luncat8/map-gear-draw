// owns: particle material layer — free (top-down) and gravity (side view) modes
// edit for: particle spawning, riding, containment and despawn
const PARTICLE_CAP = 20000;
const PARTICLE_R = 1.5;
const PARTICLE_CELL = 3;
const PARTICLE_TABLE = 16384;
const PARTICLE_RATE = 14;
const PARTICLE_GRAVITY = 1300;
const PARTICLE_DRAG = 3;
const PARTICLE_MAX_STEP = 4;
const PARTICLE_FILL_REF = 40;
const PARTICLE_FLOW_RATE = 50;
const PARTICLE_GEARS = 256;
const PARTICLE_COLORS = 64;

const particles = {
	mode: 'off', friction: true, mass: true, countPerStamp: 40,
	count: 0, colors: [], packed: [], elapsed: 0,
	px: new Float32Array(PARTICLE_CAP), py: new Float32Array(PARTICLE_CAP),
	pvx: new Float32Array(PARTICLE_CAP), pvy: new Float32Array(PARTICLE_CAP),
	gear: new Int32Array(PARTICLE_CAP), key: new Int16Array(PARTICLE_CAP),
	age: new Float32Array(PARTICLE_CAP), life: new Float32Array(PARTICLE_CAP),
	configure: particlesConfigure, setMode: particlesSetMode, clear: particlesClear,
	stamp: particlesStamp, fill: particlesFill, step: particlesStep,
	followGear: particlesFollowGear, followGroup: particlesFollowGroup, followMoves: particlesFollowMoves
};

// per-gear scratch filled once per tick; positions stay world-fixed so riding is an exact
// co-rotation (radius preserving) plus a decaying slip, never an Euler spiral
const particleIdToIndex = new Int32Array(PARTICLE_GEARS);
const gearX = new Float32Array(PARTICLE_GEARS);
const gearY = new Float32Array(PARTICLE_GEARS);
const gearOmega = new Float32Array(PARTICLE_GEARS);
const gearCos = new Float32Array(PARTICLE_GEARS);
const gearSin = new Float32Array(PARTICLE_GEARS);
const gearLeave2 = new Float32Array(PARTICLE_GEARS);
const gearStick2 = new Float32Array(PARTICLE_GEARS);
const gearRm = new Float32Array(PARTICLE_GEARS);
const gearRm2 = new Float32Array(PARTICLE_GEARS);
const gearWall = new Float32Array(PARTICLE_GEARS);
const gearMinX = new Float32Array(PARTICLE_GEARS);
const gearMaxX = new Float32Array(PARTICLE_GEARS);
const gearMinY = new Float32Array(PARTICLE_GEARS);
const gearMaxY = new Float32Array(PARTICLE_GEARS);

const particleHashCount = new Int32Array(PARTICLE_TABLE);
const particleHashStart = new Int32Array(PARTICLE_TABLE + 1);
const particleHashCursor = new Int32Array(PARTICLE_TABLE);
const particleHashCell = new Int32Array(PARTICLE_CAP);
const particleHashOrder = new Int32Array(PARTICLE_CAP);
const particleHashCellX = new Int32Array(PARTICLE_CAP);
const particleHashCellY = new Int32Array(PARTICLE_CAP);
// forward half of the 3x3 cell neighborhood: each unordered cell pair is visited once
const particleCellScanX = new Int8Array([1, -1, 0, 1]);
const particleCellScanY = new Int8Array([0, 1, 1, 1]);

function particlesStep(dt) {
	if (particles.mode === 'off' || !(dt > 0)) return;
	particles.elapsed = Math.min(particles.elapsed + dt, 4 / 30);
	while (particles.elapsed >= 1 / 30) {
		particles.elapsed -= 1 / 30;
		if (particles.mode === 'gravity') particlesTickGravity(1 / 30);
		else particlesTickFree(1 / 30);
	}
}

function particlesFillScratch(items, count) {
	for (let i = 0; i < count; i++) {
		const item = items[i];
		particleIdToIndex[item.id] = i;
		gearX[i] = item.x;
		gearY[i] = item.y;
	}
}

function particlesTickFree(dt) {
	const items = gears.items;
	const n = Math.min(items.length, PARTICLE_GEARS);
	particlesFillScratch(items, n);
	const friction = particles.friction;
	const decay = Math.exp(-PARTICLE_RATE * dt);
	const mass = particles.mass && friction;
	for (let i = 0; i < n; i++) {
		const item = items[i];
		const extent = item.outerR ?? item.r;
		const omega = item.omega;
		gearOmega[i] = omega;
		gearCos[i] = Math.cos(omega * dt);
		gearSin[i] = Math.sin(omega * dt);
		gearLeave2[i] = extent * extent;
		const stick = extent + PARTICLE_R;
		gearStick2[i] = stick * stick;
		gearMinX[i] = item.x - stick;
		gearMaxX[i] = item.x + stick;
		gearMinY[i] = item.y - stick;
		gearMaxY[i] = item.y + stick;
	}
	const margin = 400;
	const viewL = camera.x - camera.width / (2 * camera.scale) - margin;
	const viewR = camera.x + camera.width / (2 * camera.scale) + margin;
	const viewT = camera.y - camera.height / (2 * camera.scale) - margin;
	const viewB = camera.y + camera.height / (2 * camera.scale) + margin;
	let i = 0;
	while (i < particles.count) {
		let x = particles.px[i];
		let y = particles.py[i];
		let vx = particles.pvx[i];
		let vy = particles.pvy[i];
		let gear = particles.gear[i];
		if (gear > 0 && !friction) gear = 0;
		if (gear > 0) {
			const gi = particleIdToIndex[gear];
			const cx = gearX[gi];
			const cy = gearY[gi];
			const rx = x - cx;
			const ry = y - cy;
			const omega = gearOmega[gi];
			let sx = vx + omega * ry;
			let sy = vy - omega * rx;
			if (mass) {
				const kick = omega * omega * dt;
				sx += rx * kick;
				sy += ry * kick;
			}
			sx *= decay;
			sy *= decay;
			const c = gearCos[gi];
			const s = gearSin[gi];
			x = cx + rx * c - ry * s + sx * dt;
			y = cy + rx * s + ry * c + sy * dt;
			vx = -omega * (y - cy) + sx;
			vy = omega * (x - cy) + sy;
			const lx = x - cx;
			const ly = y - cy;
			if (lx * lx + ly * ly > gearLeave2[gi]) gear = 0;
		} else {
			const ox = x;
			const oy = y;
			x += vx * dt;
			y += vy * dt;
			gear = friction ? particleStickGear(ox, oy, x, y, n) : 0;
		}
		const age = particles.age[i] + dt;
		let drop = age > particles.life[i];
		if (!drop && gear <= 0 && (x < viewL || x > viewR || y < viewT || y > viewB)) drop = true;
		if (drop) {
			particlesSwapRemove(i);
			continue;
		}
		particles.px[i] = x;
		particles.py[i] = y;
		particles.pvx[i] = vx;
		particles.pvy[i] = vy;
		particles.gear[i] = gear;
		particles.age[i] = age;
		i++;
	}
	particlesCollide();
}

// a free particle sticks when its step segment reaches a silhouette, so fast throws cannot
// tunnel through a rim; the +PARTICLE_R band re-seats particles nudged just off a rim
function particleStickGear(ox, oy, x, y, n) {
	const lox = Math.min(ox, x);
	const hix = Math.max(ox, x);
	const loy = Math.min(oy, y);
	const hiy = Math.max(oy, y);
	const dx = x - ox;
	const dy = y - oy;
	const len2 = dx * dx + dy * dy;
	for (let gi = 0; gi < n; gi++) {
		if (hix < gearMinX[gi] || lox > gearMaxX[gi] || hiy < gearMinY[gi] || loy > gearMaxY[gi]) continue;
		let t = len2 > 0 ? ((gearX[gi] - ox) * dx + (gearY[gi] - oy) * dy) / len2 : 0;
		t = t < 0 ? 0 : t > 1 ? 1 : t;
		const px = ox + dx * t - gearX[gi];
		const py = oy + dy * t - gearY[gi];
		if (px * px + py * py <= gearStick2[gi]) return gears.items[gi].id;
	}
	return 0;
}

// merged vessels: any gear interior counts as open space, so a wall only applies where the
// particle is outside every interior and within one step of the rim. Walls run after the
// collision pass so pile pushes can never leak material out of a vessel.
function particlesTickGravity(dt) {
	const items = gears.items;
	const n = Math.min(items.length, PARTICLE_GEARS);
	particlesFillScratch(items, n);
	const friction = particles.friction;
	const decay = Math.exp(-PARTICLE_RATE * dt);
	const gravity = PARTICLE_GRAVITY * dt;
	const drag = Math.exp(-PARTICLE_DRAG * dt);
	for (let i = 0; i < n; i++) {
		const item = items[i];
		const rm = item.r - PARTICLE_R;
		gearRm[i] = rm;
		gearRm2[i] = rm * rm;
		gearWall[i] = item.omega * item.r;
		const pad = item.r + 128;
		gearMinX[i] = item.x - pad;
		gearMaxX[i] = item.x + pad;
		gearMinY[i] = item.y - pad;
		gearMaxY[i] = item.y + pad;
	}
	const margin = 400;
	const viewL = camera.x - camera.width / (2 * camera.scale) - margin;
	const viewR = camera.x + camera.width / (2 * camera.scale) + margin;
	const viewT = camera.y - camera.height / (2 * camera.scale) - margin;
	const viewB = camera.y + camera.height / (2 * camera.scale) + margin;
	let i = 0;
	while (i < particles.count) {
		const vx = particles.pvx[i] * drag;
		const vy = (particles.pvy[i] + gravity) * drag;
		particles.pvx[i] = vx;
		particles.pvy[i] = vy;
		particles.px[i] += vx * dt;
		particles.py[i] += vy * dt;
		particles.age[i] += dt;
		i++;
	}
	particlesContain(n, decay, friction, viewL, viewR, viewT, viewB);
	particlesCollide();
	// the second contain pass catches collision pushes; running the wall treatment before
	// collide lets resting layers pass their rest velocity down the pile instead of the
	// pre-clamp falling speed, so the interior settles instead of simmering at gravity*dt
	particlesContain(n, decay, friction, viewL, viewR, viewT, viewB);
}

function particlesContain(n, decay, friction, viewL, viewR, viewT, viewB) {
	let i = 0;
	while (i < particles.count) {
		const x = particles.px[i];
		const y = particles.py[i];
		let wallGear = -1;
		let wallGap = Infinity;
		let contained = false;
		for (let gi = 0; gi < n; gi++) {
			if (x < gearMinX[gi] || x > gearMaxX[gi] || y < gearMinY[gi] || y > gearMaxY[gi]) continue;
			const dx = x - gearX[gi];
			const dy = y - gearY[gi];
			const d2 = dx * dx + dy * dy;
			if (d2 < gearRm2[gi]) {
				contained = true;
				break;
			}
			// a contained particle can never legitimately sit outside the union, so any near miss
			// (collision pushes, fp rest positions) clamps back onto the nearest rim
			const gap = Math.sqrt(d2) - gearRm[gi];
			if (gap < 32 && gap < wallGap) {
				wallGap = gap;
				wallGear = gi;
			}
		}
		let drop = particles.age[i] > particles.life[i];
		if (!drop && !contained && wallGear < 0 && (x < viewL || x > viewR || y < viewT || y > viewB)) drop = true;
		if (drop) {
			particlesSwapRemove(i);
			continue;
		}
		if (!contained && wallGear >= 0) {
			particlesWall(x, y, particles.pvx[i], particles.pvy[i], wallGear, decay, friction);
			const cx = gearX[wallGear];
			const cy = gearY[wallGear];
			const dx = x - cx;
			const dy = y - cy;
			const rm = gearRm[wallGear];
			const d = Math.hypot(dx, dy);
			particles.px[i] = cx + dx / d * rm;
			particles.py[i] = cy + dy / d * rm;
			particles.pvx[i] = particleWallVel[0];
			particles.pvy[i] = particleWallVel[1];
		}
		i++;
	}
}

// clamp to the wall radius, remove the outward normal speed inelastically, then relax the
// tangential slip toward the wall surface speed so rotation drags the contents around
const particleWallVel = new Float32Array(2);

function particlesWall(x, y, vx, vy, gi, decay, friction) {
	const cx = gearX[gi];
	const cy = gearY[gi];
	const dx = x - cx;
	const dy = y - cy;
	const d = Math.hypot(dx, dy);
	const rm = gearRm[gi];
	const nx = dx / d;
	const ny = dy / d;
	let vn = vx * nx + vy * ny;
	if (vn > 0) {
		vx -= nx * vn;
		vy -= ny * vn;
	}
	if (friction) {
		const tx = -ny;
		const ty = nx;
		const vt = vx * tx + vy * ty;
		const slid = gearWall[gi] + (vt - gearWall[gi]) * decay;
		vx += tx * (slid - vt);
		vy += ty * (slid - vt);
	}
	particleWallVel[0] = vx;
	particleWallVel[1] = vy;
}

// contact cost grows with local pile density, so above ~6000 particles the pass runs at a
// lower cadence while gravity and walls still hold the vessels every tick
let particleCollideClock = 0;

function particlesCollide() {
	const n = particles.count;
	if (n < 2) return;
	const stride = n > 6000 ? Math.ceil(n / 6000) : 1;
	if (stride > 1 && ++particleCollideClock % stride) return;
	particleHashCount.fill(0);
	for (let i = 0; i < n; i++) {
		const cx = Math.floor(particles.px[i] / PARTICLE_CELL);
		const cy = Math.floor(particles.py[i] / PARTICLE_CELL);
		const h = particleCellHash(cx, cy);
		particleHashCell[i] = h;
		particleHashCellX[i] = cx;
		particleHashCellY[i] = cy;
		particleHashCount[h]++;
	}
	let run = 0;
	for (let h = 0; h < PARTICLE_TABLE; h++) {
		particleHashStart[h] = run;
		particleHashCursor[h] = run;
		run += particleHashCount[h];
	}
	particleHashStart[PARTICLE_TABLE] = run;
	for (let i = 0; i < n; i++) particleHashOrder[particleHashCursor[particleHashCell[i]]++] = i;
	// cell-list scan: walk occupied slots, pair each slice against itself and the four
	// forward neighbor cells; distant cells colliding into one slot only add rejections
	const diameter2 = 4 * PARTICLE_R * PARTICLE_R;
	for (let h = 0; h < PARTICLE_TABLE; h++) {
		const s = particleHashStart[h];
		const e = particleHashStart[h + 1];
		if (s === e) continue;
		const cxi = particleHashCellX[particleHashOrder[s]];
		const cyi = particleHashCellY[particleHashOrder[s]];
		for (let a = s; a < e; a++) {
			const pa = particleHashOrder[a];
			for (let b = a + 1; b < e; b++) particlesCollidePair(pa, particleHashOrder[b], diameter2);
		}
		for (let d = 0; d < 4; d++) {
			const h2 = particleCellHash(cxi + particleCellScanX[d], cyi + particleCellScanY[d]);
			const s2 = particleHashStart[h2];
			const e2 = particleHashStart[h2 + 1];
			if (s2 === e2) continue;
			for (let a = s; a < e; a++) {
				const pa = particleHashOrder[a];
				for (let b = s2; b < e2; b++) particlesCollidePair(pa, particleHashOrder[b], diameter2);
			}
		}
	}
}

// equal-mass inelastic contact: split the positional overlap and cancel closing velocity
function particlesCollidePair(i, j, diameter2) {
	const dx = particles.px[j] - particles.px[i];
	const dy = particles.py[j] - particles.py[i];
	const d2 = dx * dx + dy * dy;
	if (d2 >= diameter2 || d2 === 0) return;
	const d = Math.sqrt(d2);
	const overlap = (2 * PARTICLE_R - d) * 0.5;
	const nx = dx / d;
	const ny = dy / d;
	particles.px[i] -= nx * overlap;
	particles.py[i] -= ny * overlap;
	particles.px[j] += nx * overlap;
	particles.py[j] += ny * overlap;
	const rel = (particles.pvx[i] - particles.pvx[j]) * nx + (particles.pvy[i] - particles.pvy[j]) * ny;
	if (rel <= 0) return;
	// match the mover onto the hit particle instead of splitting to the mean: piles resting
	// on a wall-clamped base then converge to rest instead of a coherent gravity*dt drift
	particles.pvx[i] -= nx * rel;
	particles.pvy[i] -= ny * rel;
}

function particleCellHash(cx, cy) {
	return (Math.imul(cx, 0x9e3779b1) ^ Math.imul(cy, 0x85ebca77)) & (PARTICLE_TABLE - 1);
}

function particlesSwapRemove(i) {
	const last = --particles.count;
	particles.px[i] = particles.px[last];
	particles.py[i] = particles.py[last];
	particles.pvx[i] = particles.pvx[last];
	particles.pvy[i] = particles.pvy[last];
	particles.gear[i] = particles.gear[last];
	particles.age[i] = particles.age[last];
	particles.life[i] = particles.life[last];
	particles.key[i] = particles.key[last];
}

function particlesColorIndex(brush) {
	const rgb = brush.rgb;
	const packed = ((rgb[0] * 255 + 0.5) | 0) << 16 | ((rgb[1] * 255 + 0.5) | 0) << 8 | ((rgb[2] * 255 + 0.5) | 0);
	for (let i = 0; i < particles.packed.length; i++) if (particles.packed[i] === packed) return i;
	// registry saturated: slot 0 is recycled rather than growing the render bucket table
	const slot = particles.packed.length < PARTICLE_COLORS ? particles.packed.length : 0;
	particles.packed[slot] = packed;
	particles.colors[slot] = `rgb(${packed >> 16 & 255},${packed >> 8 & 255},${packed & 255})`;
	return slot;
}

function particlesSpawn(x, y, vx, vy, brush, gearId) {
	if (particles.count >= PARTICLE_CAP) return false;
	const i = particles.count++;
	particles.px[i] = x;
	particles.py[i] = y;
	particles.pvx[i] = vx;
	particles.pvy[i] = vy;
	particles.gear[i] = gearId;
	particles.age[i] = 0;
	const half = ink.fadeHalfLife;
	particles.life[i] = half > 0 ? -Math.log2(Math.max(1e-9, Math.random())) * half : 1e30;
	particles.key[i] = particlesColorIndex(brush);
	return true;
}

// stamps scatter countPerStamp points over the brush disc, clipped to the gear silhouette
// (mask value as acceptance probability, matching ink coverage weighting)
function particlesStamp(item, x, y, brush, scale = 1) {
	const count = Math.round(particles.countPerStamp * scale);
	const radius = brush.size * 0.5;
	if (count <= 0 || !(radius > 0)) return;
	const gravity = particles.mode === 'gravity';
	const extent = item.outerR ?? item.r;
	const extent2 = extent * extent;
	const wall = item.r - PARTICLE_R;
	const mask = gravity ? null : item.mask;
	const cosine = Math.cos(item.angle);
	const sine = Math.sin(item.angle);
	for (let k = 0; k < count; k++) {
		let sx = 0;
		let sy = 0;
		for (let tries = 0; tries < 4; tries++) {
			const angle = Math.random() * Math.PI * 2;
			const rr = radius * Math.sqrt(Math.random());
			sx = x + Math.cos(angle) * rr;
			sy = y + Math.sin(angle) * rr;
			const dx = sx - item.x;
			const dy = sy - item.y;
			if (dx * dx + dy * dy > extent2) continue;
			if (mask && Math.random() > particleMaskAt(mask, dx, dy, cosine, sine, extent)) continue;
			particlesPlace(item, sx, sy, brush, gravity, wall);
			break;
		}
	}
}

// fill seeds an area-proportional cloud: a reference disc of PARTICLE_FILL_REF receives
// countPerStamp particles, everything else scales with its area
function particlesFill(item, brush) {
	const gravity = particles.mode === 'gravity';
	const reach = gravity ? item.r - PARTICLE_R : (item.outerR ?? item.r);
	const count = Math.ceil(particles.countPerStamp * reach * reach / (PARTICLE_FILL_REF * PARTICLE_FILL_REF));
	const mask = gravity ? null : item.mask;
	const cosine = Math.cos(item.angle);
	const sine = Math.sin(item.angle);
	for (let k = 0; k < count; k++) {
		for (let tries = 0; tries < 8; tries++) {
			const angle = Math.random() * Math.PI * 2;
			const rr = reach * Math.sqrt(Math.random());
			const sx = item.x + Math.cos(angle) * rr;
			const sy = item.y + Math.sin(angle) * rr;
			if (mask && Math.random() > particleMaskAt(mask, sx - item.x, sy - item.y, cosine, sine, reach)) continue;
			particlesPlace(item, sx, sy, brush, gravity, reach);
			break;
		}
	}
}

function particleMaskAt(mask, dx, dy, cosine, sine, extent) {
	const tex = ink.tex;
	const lx = (dx * cosine + dy * sine) / extent;
	const ly = (-dx * sine + dy * cosine) / extent;
	const px = Math.min(tex - 1, Math.max(0, Math.floor((lx + 1) * tex / 2)));
	const py = Math.min(tex - 1, Math.max(0, Math.floor((ly + 1) * tex / 2)));
	return mask[py * tex + px];
}

// gravity vessels are hollow: spawn points beyond the wall pull inside, and every particle
// starts with the surface velocity at its position so friction decides whether it rides
function particlesPlace(item, x, y, brush, gravity, limit) {
	let sx = x;
	let sy = y;
	if (gravity) {
		const dx = x - item.x;
		const dy = y - item.y;
		const d = Math.hypot(dx, dy);
		if (d > limit) {
			sx = item.x + dx / d * limit;
			sy = item.y + dy / d * limit;
		}
	}
	particlesSpawn(sx, sy, -item.omega * (sy - item.y), item.omega * (sx - item.x), brush, item.id);
}

function particlesSetMode(mode) {
	if (particles.mode === mode || !['off', 'free', 'gravity'].includes(mode)) return;
	particles.mode = mode;
	particlesClear();
}

function particlesConfigure(settings) {
	particles.friction = !settings || settings.friction !== false;
	particles.mass = !settings || settings.mass !== false;
	particles.countPerStamp = settings && Number.isInteger(settings.countPerStamp) ? Math.max(1, Math.min(256, settings.countPerStamp)) : 40;
	particles.mode = settings && ['off', 'free', 'gravity'].includes(settings.mode) ? settings.mode : 'off';
	particlesClear();
}

function particlesClear() {
	particles.count = 0;
	particles.elapsed = 0;
}

// gear drags and profile reseats translate riding particles so material keeps its place
// on the surface, matching gear-local ink
function particlesFollowGear(gear, dx, dy) {
	if (!particles.count) return;
	const id = gear.id;
	for (let i = 0; i < particles.count; i++) {
		if (particles.gear[i] !== id) continue;
		particles.px[i] += dx;
		particles.py[i] += dy;
	}
}

function particlesFollowGroup(group, dx, dy) {
	if (!particles.count) return;
	const members = group.members;
	for (let i = 0; i < particles.count; i++) {
		const id = particles.gear[i];
		if (!id) continue;
		for (let m = 0; m < members.length; m++) {
			if (members[m].id !== id) continue;
			particles.px[i] += dx;
			particles.py[i] += dy;
			break;
		}
	}
}

function particlesFollowMoves(moves) {
	for (let i = 0; i < moves.length; i++) particlesFollowGear(moves[i].item, moves[i].dx, moves[i].dy);
}

if (typeof module !== 'undefined') module.exports = {particles, particlesSpawn, particlesStamp, particlesFill,
	particlesTickFree, particlesTickGravity, particlesCollide, particlesSwapRemove};
