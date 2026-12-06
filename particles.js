// owns: particle material, layered contacts, spawning and additive dots
// edit for: free inertia, layer exchange, hollow-circle gravity, gear-color recolor and particle controls
const particleCap = 20000;
const particleRadius = 2;
const particleDiameter = particleRadius * 2;
const particleHashSize = 65536;
const particles = {
	mode: 'off', layers: 'top', mass: true, friction: true, countPerStamp: 12, count: 0,
	limit: 2000, defaultLimit: 2000, lifetime: 20, combine: false, recycle: true, calibrationMs: 0,
	// bumped by every structural CPU mutation so a pending GPU readback can detect the conflict
	epoch: 0,
	x: new Float64Array(particleCap), y: new Float64Array(particleCap),
	vx: new Float64Array(particleCap), vy: new Float64Array(particleCap),
	r: new Float32Array(particleCap), g: new Float32Array(particleCap), b: new Float32Array(particleCap),
	gearId: new Int32Array(particleCap), age: new Float64Array(particleCap), cooldown: new Float32Array(particleCap),
	reset: particlesReset, setMode: particlesSetMode, paint: particlesPaint, fill: particlesFill,
	clearGear: particlesClearGear, removeLayer: particlesRemoveLayer,
	setLimit: particlesSetLimit, calibrate: particlesCalibrate,
	summarize: particlesSummarize, step: particlesStep, preStep: particlesPreStep,
	sync: particlesSync, draw: particlesDraw, contains: particlesContains
};
const particleFields = [particles.x, particles.y, particles.vx, particles.vy, particles.r, particles.g,
	particles.b, particles.gearId, particles.age, particles.cooldown];
const particleHead = new Int32Array(particleHashSize);
const particleNext = new Int32Array(particleCap);
let particleHashDirty = true;
// contact projection is absorbed by velocity at this rate; the fixed 1/120 substep default keeps
// direct particlesContacts() calls (tests) on the same scale as a normal step
let particleInvH = 120;
const particleOlder = new Int32Array(particleCap);
const particleNewer = new Int32Array(particleCap);
let particleOldest = -1;
let particleNewest = -1;
const particleCalibrationBrush = {rgb: new Float32Array([0.3, 0.6, 1])};
const particleCellX = new Int32Array(particleCap);
const particleCellY = new Int32Array(particleCap);
// hash cells to scan for a combine partner: own cell first, then the ring, first hit wins
const particleRing = new Int8Array([0, 0, -1, -1, -1, 0, -1, 1, 0, -1, 0, 1, 1, -1, 1, 0, 1, 1]);
const particleDotHead = new Int32Array(4096);
const particleDotNext = new Int32Array(particleCap);
const particleDotColors = new Array(4096);
for (let color = 0; color < particleDotColors.length; color++) {
	particleDotColors[color] = `rgb(${(color >> 8) * 17},${(color >> 4 & 15) * 17},${(color & 15) * 17})`;
}

function particlesReset() {
	particles.count = 0;
	particleOldest = particleNewest = -1;
	particleHashDirty = true;
	particles.epoch++;
}

function particlesSetMode(mode) {
	if (particles.mode === mode) return;
	particles.mode = mode;
	particlesReset();
}

// drops every particle a single gear carries; returns how many were removed
function particlesClearGear(item) {
	const layer = gears.items.indexOf(item);
	if (layer < 0 || !particles.count) return 0;
	let removed = 0;
	for (let i = particles.count - 1; i >= 0; i--) {
		if (particles.gearId[i] !== layer) continue;
		particlesRemove(i);
		removed++;
	}
	return removed;
}

// after a gear is removed from gears.items, particles it carried go with it and every later
// layer shifts down one slot so gearId indices keep matching the spliced array
function particlesRemoveLayer(layer) {
	let removed = 0;
	for (let i = particles.count - 1; i >= 0; i--) {
		if (particles.gearId[i] === layer) {
			particlesRemove(i);
			removed++;
		} else if (particles.gearId[i] > layer) particles.gearId[i]--;
	}
	particleHashDirty = true;
	return removed;
}

function particlesContains(item, x, y, inset = 0) {
	const dx = x - item.x;
	const dy = y - item.y;
	if (particles.mode === 'gravity' || !item.contour) {
		const radius = item.r - inset;
		return radius > 0 && dx * dx + dy * dy <= radius * radius;
	}
	const cosine = Math.cos(item.angle);
	const sine = Math.sin(item.angle);
	return gears.containsLocal(item, dx * cosine + dy * sine, -dx * sine + dy * cosine);
}

function particlesCarrier(x, y, preferred, random) {
	let chosen = -1;
	let covered = 0;
	for (let layer = gears.items.length - 1; layer >= 0; layer--) {
		const item = gears.items[layer];
		if (!particlesContains(item, x, y)) continue;
		if (particles.layers === 'top' && particles.mode === 'free') {
			// a disc fully inside the current pick is the visually inner gear and owns the point
			if (chosen < 0 || particlesInner(item, gears.items[chosen])) chosen = layer;
			continue;
		}
		if (!random && layer === preferred) return layer;
		covered++;
		if (chosen < 0 || random && Math.random() < 1 / covered) chosen = layer;
	}
	return chosen;
}

// a's whole pitch disc sits inside b's: the inner gear of a nested pair, whatever the stack order
function particlesInner(a, b) {
	const dx = a.x - b.x;
	const dy = a.y - b.y;
	const gap = b.r - a.r;
	return gap > 0 && dx * dx + dy * dy <= gap * gap;
}

function particlesSpawn(x, y, layer, brush) {
	if (layer < 0) return false;
	if (particles.count >= particles.limit) {
		if (!particles.recycle) return false;
		particlesRetire(particleOldest);
	}
	if (particles.count >= particleCap) return false;
	const i = particles.count++;
	const item = gears.items[layer];
	particles.x[i] = x;
	particles.y[i] = y;
	particles.vx[i] = particles.mode === 'free' && particles.friction ? -item.omega * (y - item.y) : 0;
	particles.vy[i] = particles.mode === 'free' && particles.friction ? item.omega * (x - item.x) : 0;
	particles.r[i] = brush.rgb[0];
	particles.g[i] = brush.rgb[1];
	particles.b[i] = brush.rgb[2];
	particles.gearId[i] = layer;
	particles.age[i] = 0;
	particlesQueueAppend(i);
	particles.cooldown[i] = 0;
	if (!particleHashDirty) particlesHashInsert(i);
	particles.epoch++;
	return true;
}

function particlesEmit(item, x, y, radius, count, brush, fill) {
	const preferred = gears.items.indexOf(item);
	if (preferred < 0) return;
	if (particleHashDirty) particlesBuildHash();
	let emitted = 0;
	for (let attempt = 0; attempt < Math.min(4096, count * 12) && emitted < count; attempt++) {
		if (!particles.recycle && particles.count >= particles.limit) return;
		const angle = Math.random() * Math.PI * 2;
		const distance = Math.sqrt(Math.random()) * radius;
		if (!fill && brush.falloff === 'cone' && Math.random() > 1 - distance / radius) continue;
		const px = x + Math.cos(angle) * distance;
		const py = y + Math.sin(angle) * distance;
		if (!particlesContains(item, px, py, particles.mode === 'gravity' ? particleRadius : 0)) continue;
		const layer = particlesCarrier(px, py, preferred, false);
		if (particlesOccupied(px, py, layer, -1)) continue;
		if (particlesSpawn(px, py, layer, brush)) emitted++;
	}
}

function particlesPaint(item, x, y, brush) {
	if (!(brush.size > 0) || !(brush.flow > 0)) return;
	const amount = particles.countPerStamp * brush.flow / 0.02;
	const count = Math.floor(amount) + (Math.random() < amount % 1 ? 1 : 0);
	particlesEmit(item, x, y, brush.size / 2, Math.min(2000, count), brush, false);
}

function particlesFill(item, brush) {
	const radius = particles.mode === 'gravity' ? item.r - particleRadius : (item.outerR ?? item.r);
	const count = Math.max(1, Math.min(2000, Math.round(Math.PI * radius * radius / 96 * particles.countPerStamp / 12)));
	particlesEmit(item, item.x, item.y, radius, count, brush, true);
}

function particlesQueueAppend(index) {
	particleOlder[index] = particleNewest;
	particleNewer[index] = -1;
	if (particleNewest >= 0) particleNewer[particleNewest] = index;
	else particleOldest = index;
	particleNewest = index;
}

function particlesQueueUnlink(index) {
	const older = particleOlder[index];
	const newer = particleNewer[index];
	if (older >= 0) particleNewer[older] = newer;
	else particleOldest = newer;
	if (newer >= 0) particleOlder[newer] = older;
	else particleNewest = older;
}

function particlesRemove(index) {
	const last = particles.count - 1;
	if (!particleHashDirty) {
		particlesHashDelete(index);
		if (index !== last) particlesHashDelete(last);
	}
	particlesQueueUnlink(index);
	particles.count--;
	if (index !== last) {
		for (let field = 0; field < particleFields.length; field++) particleFields[field][index] = particleFields[field][last];
		particleOlder[index] = particleOlder[last];
		particleNewer[index] = particleNewer[last];
		if (particleOlder[index] >= 0) particleNewer[particleOlder[index]] = index;
		else particleOldest = index;
		if (particleNewer[index] >= 0) particleOlder[particleNewer[index]] = index;
		else particleNewest = index;
	}
	if (!particleHashDirty && index !== last) particlesHashInsert(index);
	particles.epoch++;
}

function particlesRetire(index) {
	if (index < 0) return;
	if (particles.combine) {
		// the partner scan walks the spatial hash, so refresh a stale one once per retirement batch
		if (particleHashDirty) particlesBuildHash();
		particlesCombine(index);
	}
	particlesRemove(index);
}

function particlesCombine(index) {
	const layer = particles.gearId[index];
	const anyLayer = particles.layers === 'random' && particles.mode === 'free';
	let partner = particlesNearPartner(index, layer, anyLayer);
	for (let candidate = particleOldest; partner < 0 && candidate >= 0; candidate = particleNewer[candidate]) {
		if (candidate !== index && (anyLayer || particles.gearId[candidate] === layer)) partner = candidate;
	}
	if (partner < 0) return;
	particles.r[partner] = (particles.r[partner] + particles.r[index]) * 0.5;
	particles.g[partner] = (particles.g[partner] + particles.g[index]) * 0.5;
	particles.b[partner] = (particles.b[partner] + particles.b[index]) * 0.5;
	particles.vx[partner] = (particles.vx[partner] + particles.vx[index]) * 0.5;
	particles.vy[partner] = (particles.vy[partner] + particles.vy[index]) * 0.5;
	particles.age[partner] = 0;
	particlesQueueUnlink(partner);
	particlesQueueAppend(partner);
}

// nearby partner without distance math: first same-cell or ring hit wins; chain order is not
// distance but cells cap the walk, so a far survivor never steals the retiring color
function particlesNearPartner(index, layer, anyLayer) {
	const cx = particleCellX[index];
	const cy = particleCellY[index];
	for (let o = 0; o < particleRing.length; o += 2) {
		const cellX = cx + particleRing[o];
		const cellY = cy + particleRing[o + 1];
		for (let j = particleHead[particlesHash(cellX, cellY)]; j >= 0; j = particleNext[j]) {
			if (j === index || particleCellX[j] !== cellX || particleCellY[j] !== cellY) continue;
			if (anyLayer || particles.gearId[j] === layer) return j;
		}
	}
	return -1;
}

// lowering the limit always trims the oldest: the limit is a hard cap, recycle only decides who yields to new spawns
function particlesSetLimit(limit) {
	particles.limit = Math.max(100, Math.min(particleCap, Math.round(limit / 100) * 100));
	while (particles.count > particles.limit) particlesRetire(particleOldest);
}

// spawning is blocked: limit-spawn mode (recycle off) sitting exactly at the cap, so a silent brush
// needs an on-canvas signal instead of an invisible no-op
function particlesFull() {
	return particles.mode !== 'off' && !particles.recycle && particles.count >= particles.limit;
}

function particlesCalibrate(clock = performance) {
	if (!gears.items.length || particles.count) return;
	const mode = particles.mode;
	const combine = particles.combine;
	particles.mode = 'gravity';
	particles.limit = particleCap;
	particles.combine = false;
	for (let i = 0; i < 512; i++) {
		const layer = i % gears.items.length;
		const item = gears.items[layer];
		const angle = i * 2.399963229728653;
		const radius = Math.sqrt((i + 0.5) / 512) * Math.max(0, item.r - particleRadius) * 0.8;
		particlesSpawn(item.x + Math.cos(angle) * radius, item.y + Math.sin(angle) * radius, layer, particleCalibrationBrush);
	}
	particlesStep(1 / 60);
	const start = clock.now();
	for (let sample = 0; sample < 3; sample++) particlesStep(1 / 60);
	particles.calibrationMs = Math.max(0.1, (clock.now() - start) / 3);
	particles.defaultLimit = Math.max(500, Math.min(4000, Math.floor(512 * 3 * 0.5 / particles.calibrationMs / 100) * 100));
	particlesReset();
	particles.mode = mode;
	particles.combine = combine;
	particles.limit = particles.defaultLimit;
}

function particlesHash(cx, cy) {
	return (Math.imul(cx, 73856093) ^ Math.imul(cy, 19349663)) & (particleHashSize - 1);
}

function particlesHashDelete(index) {
	const hash = particlesHash(particleCellX[index], particleCellY[index]);
	let previous = -1;
	for (let i = particleHead[hash]; i >= 0; i = particleNext[i]) {
		if (i !== index) { previous = i; continue; }
		if (previous >= 0) particleNext[previous] = particleNext[i];
		else particleHead[hash] = particleNext[i];
		return;
	}
}

function particlesHashInsert(i) {
	const cx = Math.floor(particles.x[i] / particleDiameter);
	const cy = Math.floor(particles.y[i] / particleDiameter);
	const hash = particlesHash(cx, cy);
	particleCellX[i] = cx;
	particleCellY[i] = cy;
	particleNext[i] = particleHead[hash];
	particleHead[hash] = i;
}

function particlesBuildHash() {
	particleHead.fill(-1);
	for (let i = 0; i < particles.count; i++) particlesHashInsert(i);
	particleHashDirty = false;
}

function particlesOccupied(x, y, layer, skip) {
	const cx = Math.floor(x / particleDiameter);
	const cy = Math.floor(y / particleDiameter);
	for (let ox = -1; ox <= 1; ox++) for (let oy = -1; oy <= 1; oy++) {
		for (let j = particleHead[particlesHash(cx + ox, cy + oy)]; j >= 0; j = particleNext[j]) {
			if (j === skip || particles.gearId[j] !== layer || particleCellX[j] !== cx + ox || particleCellY[j] !== cy + oy) continue;
			const dx = x - particles.x[j];
			const dy = y - particles.y[j];
			if (dx * dx + dy * dy < particleDiameter * particleDiameter * 0.98) return true;
		}
	}
	return false;
}

function particlesBottom(item, x) {
	const dx = x - item.x;
	return item.y + Math.sqrt(Math.max(0, (item.r - particleRadius) ** 2 - dx * dx));
}

function particlesGravityLayer(i) {
	if (particles.cooldown[i] > 0) return;
	const current = particles.gearId[i];
	const item = gears.items[current];
	const x = particles.x[i];
	const y = particles.y[i];
	if (!item || !particlesContains(item, x, y)) return;
	const blocked = particlesOccupied(x, y + particleDiameter, current, i);
	let chosen = current;
	let bottom = particlesBottom(item, x);
	for (let layer = 0; layer < gears.items.length; layer++) {
		if (layer === current) continue;
		const target = gears.items[layer];
		const distance = Math.hypot(target.x - item.x, target.y - item.y);
		if (distance >= target.r + item.r - particleDiameter) continue;
		// a non-coaxial gear fully inside another keeps its particles: they never drop through to the
		// container; coaxial stacks keep their designed shared-interior exchange
		if (distance > 1 && target.r >= distance + item.r) continue;
		if (!particlesContains(target, x, y, particleRadius) || !particlesContains(target, x, y + particleDiameter, particleRadius)) continue;
		const nextBottom = particlesBottom(target, x);
		if (nextBottom <= bottom + particleRadius && !(blocked && chosen === current)) continue;
		if (particlesOccupied(x, y, layer, i) || particlesOccupied(x, y + particleDiameter, layer, i)) continue;
		chosen = layer;
		bottom = nextBottom;
	}
	if (chosen === current) return;
	particles.gearId[i] = chosen;
	particles.cooldown[i] = 0.35;
}

function particlesFreeMove(i, dt) {
	let layer = particlesCarrier(particles.x[i], particles.y[i], particles.gearId[i],
		particles.layers === 'random' && Math.random() < 1 - Math.exp(-dt));
	particles.gearId[i] = layer;
	const item = gears.items[layer];
	if (item && particles.friction) {
		const dx = particles.x[i] - item.x;
		const dy = particles.y[i] - item.y;
		if (!particles.mass) {
			const angle = item.omega * dt;
			particles.x[i] = item.x + dx * Math.cos(angle) - dy * Math.sin(angle);
			particles.y[i] = item.y + dx * Math.sin(angle) + dy * Math.cos(angle);
			particles.vx[i] = -item.omega * (particles.y[i] - item.y);
			particles.vy[i] = item.omega * (particles.x[i] - item.x);
			return;
		}
		const drag = 1 - Math.exp(-5 * dt);
		particles.vx[i] += (-item.omega * dy - particles.vx[i]) * drag;
		particles.vy[i] += (item.omega * dx - particles.vy[i]) * drag;
	}
	particles.x[i] += particles.vx[i] * dt;
	particles.y[i] += particles.vy[i] * dt;
	layer = particlesCarrier(particles.x[i], particles.y[i], layer, false);
	particles.gearId[i] = layer;
}

function particlesWall(i, dt) {
	const item = gears.items[particles.gearId[i]];
	if (!item) return;
	const dx = particles.x[i] - item.x;
	const dy = particles.y[i] - item.y;
	const distance = Math.hypot(dx, dy);
	const radius = Math.max(0.001, item.r - particleRadius);
	if (distance < radius || distance === 0) return;
	const nx = dx / distance;
	const ny = dy / distance;
	particles.x[i] = item.x + nx * radius;
	particles.y[i] = item.y + ny * radius;
	const normal = particles.vx[i] * nx + particles.vy[i] * ny;
	if (normal > 0) {
		particles.vx[i] -= normal * nx * 1.12;
		particles.vy[i] -= normal * ny * 1.12;
	}
	if (!particles.friction) return;
	const tangent = -particles.vx[i] * ny + particles.vy[i] * nx;
	const coupling = (item.omega * radius - tangent) * (1 - Math.exp(-30 * dt));
	particles.vx[i] -= ny * coupling;
	particles.vy[i] += nx * coupling;
}

function particlesContact(i, j) {
	let dx = particles.x[j] - particles.x[i];
	let dy = particles.y[j] - particles.y[i];
	let distance = Math.hypot(dx, dy);
	if (distance >= particleDiameter) return;
	if (distance < 1e-8) {
		dx = (i & 1) ? 1 : -1;
		dy = 0;
		distance = 1;
	}
	const nx = dx / distance;
	const ny = dy / distance;
	const correction = (particleDiameter - distance) * 0.5;
	particles.x[i] -= nx * correction;
	particles.y[i] -= ny * correction;
	particles.x[j] += nx * correction;
	particles.y[j] += ny * correction;
	// projecting positions without velocity left the approach speed intact, so deep piles
	// re-penetrated every substep and boiled instead of resting; velocity absorbs it first
	const projected = correction * particleInvH;
	particles.vx[i] -= nx * projected;
	particles.vy[i] -= ny * projected;
	particles.vx[j] += nx * projected;
	particles.vy[j] += ny * projected;
	const normal = (particles.vx[j] - particles.vx[i]) * nx + (particles.vy[j] - particles.vy[i]) * ny;
	if (normal >= 0) return;
	const impulse = -normal * 0.54;
	particles.vx[i] -= nx * impulse;
	particles.vy[i] -= ny * impulse;
	particles.vx[j] += nx * impulse;
	particles.vy[j] += ny * impulse;
}

function particlesContacts() {
	for (let i = 0; i < particles.count; i++) {
		const cx = particleCellX[i];
		const cy = particleCellY[i];
		for (let ox = -1; ox <= 1; ox++) for (let oy = -1; oy <= 1; oy++) {
			for (let j = particleHead[particlesHash(cx + ox, cy + oy)]; j >= 0; j = particleNext[j]) {
				if (j <= i || particles.gearId[i] !== particles.gearId[j] || particleCellX[j] !== cx + ox || particleCellY[j] !== cy + oy) continue;
				particlesContact(i, j);
			}
		}
	}
}

// CPU-owned bookkeeping that must see fresh positions: recolor, random fade, aging,
// lifetime expiry and bounds removal. The GPU path runs this before every upload, so the
// CPU arrays stay the source of truth and the FIFO queue never mutates on the device.
function particlesPreStep(dt) {
	if (particles.mode === 'off' || !(dt > 0) || !particles.count) return;
	if (ink.gearColor) particlesRecolor(dt, ink.recolorRate, ink.recolorKeep);
	if (ink.fadeRandomHalfLife > 0) {
		const chance = 1 - Math.exp(-Math.LN2 * Math.min(dt, 0.4) / ink.fadeRandomHalfLife);
		for (let i = particles.count - 1; i >= 0; i--) {
			if (Math.random() < chance) particlesRemove(i);
		}
	}
	const span = Math.min(dt, 0.4);
	for (let i = 0; i < particles.count; i++) {
		particles.age[i] += span;
		particles.cooldown[i] -= span;
	}
	let left = Infinity, top = Infinity, right = -Infinity, bottom = -Infinity;
	for (const item of gears.items) {
		const radius = item.outerR ?? item.r;
		left = Math.min(left, item.x - radius - 500);
		right = Math.max(right, item.x + radius + 500);
		top = Math.min(top, item.y - radius - 500);
		bottom = Math.max(bottom, item.y + radius + 500);
	}
	// a particle survives the frame exactly when age + span < lifetime, so expiry hoists out of the substeps
	while (particleOldest >= 0 && particles.lifetime > 0 && particles.age[particleOldest] >= particles.lifetime) particlesRetire(particleOldest);
	for (let i = particles.count - 1; i >= 0; i--) {
		if (particles.x[i] < left || particles.x[i] > right || particles.y[i] < top || particles.y[i] > bottom) particlesRemove(i);
	}
	particleHashDirty = true;
}

// the physics substeps: integration, gravity layer transfer, contacts and walls. Value mutations
// only — index bookkeeping lives in particlesPreStep so the same loop can run in compute.
function particlesPhysics(dt) {
	if (particles.mode === 'off' || !(dt > 0) || !particles.count) return;
	// a CPU run mutates the arrays too; any in-flight GPU readback must not overwrite it
	particles.epoch++;
	const steps = Math.ceil(Math.min(dt, 0.4) * 120);
	const h = Math.min(dt, 0.4) / steps;
	particleInvH = 1 / h;
	for (let step = 0; step < steps; step++) {
		for (let i = particles.count - 1; i >= 0; i--) {
			if (particles.mode === 'free') particlesFreeMove(i, h);
			else {
				particles.vy[i] += 220 * h;
				particles.x[i] += particles.vx[i] * h;
				particles.y[i] += particles.vy[i] * h;
			}
		}
		if (particles.mode === 'gravity') {
			particlesBuildHash();
			for (let i = 0; i < particles.count; i++) particlesGravityLayer(i);
		}
		for (let iteration = 0; iteration < 2; iteration++) {
			particlesBuildHash();
			particlesContacts();
			if (particles.mode !== 'gravity') continue;
			for (let i = 0; i < particles.count; i++) particlesWall(i, h / 2);
		}
	}
	particleHashDirty = true;
}

function particlesStep(dt) {
	particlesPreStep(dt);
	particlesPhysics(dt);
}

// GPU readback lands here: copy the fields compute mutates (positions, velocities, cooldown,
// gearId) and drop the stale spatial hash. Colors and ages never leave the CPU.
function particlesSync(view, count) {
	for (let i = 0; i < count; i++) {
		const o = i * 12;
		particles.x[i] = view[o];
		particles.y[i] = view[o + 1];
		particles.vx[i] = view[o + 2];
		particles.vy[i] = view[o + 3];
		particles.cooldown[i] = view[o + 9];
		particles.gearId[i] = view[o + 10] | 0;
	}
	particleHashDirty = true;
}

// same per-second chance as ink texels; keep mode preserves the channel sum, clamped because
// dot colors quantize per channel within 0..1
function particlesRecolor(dt, rate, keep) {
	const chance = 1 - Math.exp(-rate * Math.min(dt, 0.4));
	for (let i = 0; i < particles.count; i++) {
		const item = gears.items[particles.gearId[i]];
		if (!item || !item.tint || Math.random() >= chance) continue;
		const tint = item.tint;
		const tintSum = tint[0] + tint[1] + tint[2];
		const scale = keep && tintSum > 0 ? (particles.r[i] + particles.g[i] + particles.b[i]) / tintSum : 1;
		particles.r[i] = Math.min(1, tint[0] * scale);
		particles.g[i] = Math.min(1, tint[1] * scale);
		particles.b[i] = Math.min(1, tint[2] * scale);
	}
}

function particlesSummarize(items, out) {
	out.fill(0, 0, items.length * 4);
	for (let i = 0; i < particles.count; i++) {
		const layer = particles.gearId[i];
		if (layer < 0 || layer >= items.length) continue;
		const offset = layer * 4;
		out[offset] += particles.r[i] / 128;
		out[offset + 1] += particles.g[i] / 128;
		out[offset + 2] += particles.b[i] / 128;
		out[offset + 3] += 1 / 128;
	}
}

function particlesDraw(ctx) {
	particleDotHead.fill(-1);
	for (let i = 0; i < particles.count; i++) {
		const color = (Math.round(particles.r[i] * 15) << 8) | (Math.round(particles.g[i] * 15) << 4) | Math.round(particles.b[i] * 15);
		particleDotNext[i] = particleDotHead[color];
		particleDotHead[color] = i;
	}
	ctx.save();
	ctx.globalCompositeOperation = 'lighter';
	for (let color = 0; color < particleDotColors.length; color++) {
		if (particleDotHead[color] < 0) continue;
		ctx.fillStyle = particleDotColors[color];
		ctx.beginPath();
		for (let i = particleDotHead[color]; i >= 0; i = particleDotNext[i]) {
			ctx.moveTo(particles.x[i] + particleRadius, particles.y[i]);
			ctx.arc(particles.x[i], particles.y[i], particleRadius, 0, Math.PI * 2);
		}
		ctx.fill();
	}
	ctx.restore();
}

if (typeof module !== 'undefined') module.exports = {particles, particleCap, particleRadius, particlesSpawn,
	particlesBuildHash, particlesGravityLayer, particlesContacts, particlesRetire, particlesRecolor, particlesFull};
