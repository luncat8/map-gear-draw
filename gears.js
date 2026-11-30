// owns: gear model, seeded composition and mechanical groups
// edit for: generation constraints, relation counts and rotation propagation
const gearRanges = {
	seed: [0, 4294967295, true], grouping: [0, 1],
	countConnected: [0, 12, true], countOverlapped: [0, 12, true], countConcentric: [0, 12, true],
	radiusAvg: [40, 240], radiusSpread: [0, 1], speedAvg: [0.05, 1.5], speedSpread: [0, 1]
};

const gears = {
	seed: 34821, grouping: 0.8,
	countConnected: 9, countOverlapped: 12, countConcentric: 8,
	radiusAvg: 110, radiusSpread: 0.55, speedAvg: 0.35, speedSpread: 0.8,
	items: [], edges: [], groups: [], actual: {connected: 0, overlapped: 0, concentric: 0},
	configure: gearConfigure, regenerate: gearRegenerate, buildFrom: gearBuildFrom, snapshot: gearSnapshot, step: gearStep,
	setSpeed: gearSetSpeed, applySpeeds: gearApplySpeeds,
	randomizePositions: gearRandomizePositions, randomizeSpeeds: gearRandomizeSpeeds
};

function gearConfigure(key, value) {
	const range = gearRanges[key];
	if (!range || !Number.isFinite(value)) return;
	value = Math.max(range[0], Math.min(range[1], value));
	gears[key] = range[2] ? Math.round(value) : value;
}

function gearRandom(seed) {
	let state = seed >>> 0;
	return function () {
		state = (state + 0x6d2b79f5) >>> 0;
		let value = Math.imul(state ^ state >>> 15, 1 | state);
		value ^= value + Math.imul(value ^ value >>> 7, 61 | value);
		return ((value ^ value >>> 14) >>> 0) / 4294967296;
	};
}

function gearSample(avg, spread, random) {
	return avg * (1 + spread * (random() * 2 - 1));
}

function gearCreate(x, y, r, random, parent = null, kind = null) {
	const factor = random() * 2 - 1;
	const sign = random() < 0.5 ? -1 : 1;
	const item = {
		id: gears.items.length + 1, x, y, r, angle: random() * Math.PI * 2,
		omega: gears.speedAvg * (1 + gears.speedSpread * factor) * sign,
		parent: parent ? parent.id : 0,
		group: parent ? parent.group : gears.groups.length,
		depth: kind === 'concentric' ? parent.depth + 1 : 0, neighbors: [],
		speedFactor: factor, speedSign: sign
	};
	if (!parent) gears.groups.push({members: [], driver: item});
	gears.groups[item.group].members.push(item);
	if (kind === 'concentric') gears.items.splice(gears.items.indexOf(parent) + 1, 0, item);
	else gears.items.push(item);
	if (parent) {
		const edge = {a: parent, b: item, kind};
		gears.edges.push(edge);
		parent.neighbors.push(edge);
		item.neighbors.push(edge);
		item.omega = kind === 'concentric' ? parent.omega : -parent.omega * parent.r / r;
	}
	return item;
}

function gearClearAt(x, y, r, parent, concentric) {
	for (const other of gears.items) {
		if (other === parent) continue;
		const distance = Math.hypot(x - other.x, y - other.y);
		if (concentric && distance < 0.001) continue;
		if (distance < r + other.r + 2) return false;
	}
	return true;
}

function gearRoot(random) {
	const r = Math.max(24, gearSample(gears.radiusAvg, gears.radiusSpread * 0.5, random));
	if (!gears.items.length) return gearCreate(0, 0, r, random);
	let extent = 0;
	for (const item of gears.items) extent = Math.max(extent, Math.hypot(item.x, item.y) + item.r);
	const angle = random() * Math.PI * 2;
	const distance = extent + r + gears.radiusAvg * 0.65;
	return gearCreate(Math.cos(angle) * distance, Math.sin(angle) * distance, r, random);
}

function gearParent(random, allowRoot, concentric) {
	const main = random() < gears.grouping;
	let group = gears.groups[0];
	if (!main) {
		const satellites = gears.groups.length - 1;
		if (allowRoot && (!satellites || random() < 0.45)) return gearRoot(random);
		if (satellites) group = gears.groups[1 + Math.floor(random() * satellites)];
	}
	const candidates = concentric ? group.members.filter(item => item.depth < 2) : group.members;
	return candidates[Math.floor(random() * candidates.length)] || group.driver;
}

function gearAddConnected(random) {
	const initial = gearParent(random, true, false);
	const members = gears.groups[initial.group].members;
	for (let attempt = 0; attempt < 80; attempt++) {
		const parent = members[Math.floor(random() * members.length)];
		const desired = Math.max(18, gearSample(gears.radiusAvg, gears.radiusSpread, random));
		const r = Math.max(parent.r * 0.4, Math.min(parent.r, desired));
		const angle = random() * Math.PI * 2;
		const x = parent.x + Math.cos(angle) * (parent.r + r);
		const y = parent.y + Math.sin(angle) * (parent.r + r);
		if (!gearClearAt(x, y, r, parent, false)) continue;
		gearCreate(x, y, r, random, parent, 'connected');
		gears.actual.connected++;
		return;
	}
}

function gearAddConcentric(random) {
	for (let attempt = 0; attempt < 80; attempt++) {
		const parent = gearParent(random, false, true);
		const r = parent.r * (0.25 + random() * 0.4);
		if (r < 8 || !gearClearAt(parent.x, parent.y, r, parent, true)) continue;
		let distinct = true;
		for (const other of gears.items) {
			if (Math.hypot(parent.x - other.x, parent.y - other.y) > 0.001) continue;
			if (Math.min(r, other.r) / Math.max(r, other.r) > 0.65) distinct = false;
		}
		if (!distinct) continue;
		gearCreate(parent.x, parent.y, r, random, parent, 'concentric');
		gears.actual.concentric++;
		return;
	}
}

function gearOverlapValid(x, y, r) {
	let overlaps = 0;
	for (const other of gears.items) {
		const distance = Math.hypot(x - other.x, y - other.y);
		if (distance < 1 || Math.abs(distance - r - other.r) < 2) return false;
		if (distance >= r + other.r) continue;
		if (distance <= Math.abs(r - other.r) + Math.min(r, other.r) * 0.2) return false;
		if (++overlaps > 2) return false;
	}
	return overlaps > 0;
}

function gearAddOverlapped(random, targetGroups) {
	for (let attempt = 0; attempt < 80; attempt++) {
		const index = random() < gears.grouping ? 0 : Math.floor(random() * targetGroups);
		const members = gears.groups[index].members;
		const parent = members[Math.floor(random() * members.length)];
		const r = Math.max(24, gearSample(gears.radiusAvg * 0.8, gears.radiusSpread, random));
		const distance = Math.abs(parent.r - r) + Math.min(r, parent.r) * (0.65 + random() * 0.75);
		const angle = random() * Math.PI * 2;
		const x = parent.x + Math.cos(angle) * distance;
		const y = parent.y + Math.sin(angle) * distance;
		if (!gearOverlapValid(x, y, r)) continue;
		gearCreate(x, y, r, random);
		gears.actual.overlapped++;
		return;
	}
}

function gearRegenerate() {
	for (const key of Object.keys(gearRanges)) gearConfigure(key, gears[key]);
	gears.items.length = 0;
	gears.edges.length = 0;
	gears.groups.length = 0;
	gears.actual.connected = 0;
	gears.actual.overlapped = 0;
	gears.actual.concentric = 0;
	if (!(gears.countConnected + gears.countOverlapped + gears.countConcentric)) return;
	const random = gearRandom(gears.seed);
	gearRoot(random);
	for (let i = 0; i < gears.countConnected; i++) gearAddConnected(random);
	for (let i = 0; i < gears.countConcentric; i++) gearAddConcentric(random);
	const targetGroups = gears.groups.length;
	for (let i = 0; i < gears.countOverlapped; i++) gearAddOverlapped(random, targetGroups);
	gearApplySpeeds();
}

function gearSnapshot() {
	return {
		items: gears.items.map(item => {
			const edge = item.parent ? item.neighbors.find(link => link.b === item) : null;
			const {id, x, y, r, angle, omega, parent, group, depth, speedFactor, speedSign} = item;
			return {id, x, y, r, angle, omega, parent, group, depth, speedFactor, speedSign, kind: edge ? edge.kind : null};
		}),
		drivers: gears.groups.map(group => group.driver.id),
		actual: {...gears.actual}
	};
}

function gearBuildFrom(data) {
	gears.items = data.items.map(({id, x, y, r, angle, omega, parent, group, depth, speedFactor, speedSign, kind}) =>
		({id, x, y, r, angle, omega, parent, group, depth, speedFactor, speedSign, kind, neighbors: []}));
	gears.edges = [];
	gears.groups = [];
	const byId = new Map(gears.items.map(item => [item.id, item]));
	for (const item of gears.items) {
		if (!gears.groups[item.group]) gears.groups[item.group] = {members: [], driver: byId.get(data.drivers[item.group])};
		gears.groups[item.group].members.push(item);
		if (!item.parent) continue;
		const parent = byId.get(item.parent);
		const edge = {a: parent, b: item, kind: item.kind};
		gears.edges.push(edge);
		parent.neighbors.push(edge);
		item.neighbors.push(edge);
	}
	gears.actual = {...data.actual};
}

function gearSetSpeed(driver, omega) {
	if (!driver || !Number.isFinite(omega)) return;
	const group = gears.groups[driver.group];
	if (!group || !group.members.includes(driver)) return;
	const queue = [driver];
	const visited = new Set([driver.id]);
	driver.omega = omega;
	group.driver = driver;
	for (let index = 0; index < queue.length; index++) {
		const item = queue[index];
		for (const edge of item.neighbors) {
			const other = edge.a === item ? edge.b : edge.a;
			if (visited.has(other.id)) continue;
			other.omega = edge.kind === 'concentric' ? item.omega : -item.omega * item.r / other.r;
			visited.add(other.id);
			queue.push(other);
		}
	}
	let max = 0;
	for (const item of group.members) max = Math.max(max, Math.abs(item.omega));
	if (max <= 8) return;
	for (const item of group.members) item.omega *= 8 / max;
}

// recompute every driver from the current avg/spread using each driver's stored
// random factor; keeps geometry, angles and relations put — a speed edit is not a regen.
function gearApplySpeeds() {
	for (const group of gears.groups) {
		const driver = group.driver;
		gearSetSpeed(driver, gears.speedAvg * (1 + gears.speedSpread * driver.speedFactor) * driver.speedSign);
	}
}

function gearRandomizeSpeeds() {
	for (const group of gears.groups) {
		const driver = group.driver;
		driver.speedFactor = Math.random() * 2 - 1;
		driver.speedSign = Math.random() < 0.5 ? -1 : 1;
		gearSetSpeed(driver, gears.speedAvg * (1 + gears.speedSpread * driver.speedFactor) * driver.speedSign);
	}
}

function gearTranslationValid(group, dx, dy) {
	for (const item of group.members) {
		for (const other of gears.items) {
			if (other.group === item.group) continue;
			const distance = Math.hypot(item.x + dx - other.x, item.y + dy - other.y);
			if (distance < 1 || Math.abs(distance - item.r - other.r) < 2) return false;
		}
	}
	return true;
}

function gearRandomizePositions() {
	let extent = gears.radiusAvg * 3;
	for (const item of gears.items) extent = Math.max(extent, Math.hypot(item.x, item.y) + item.r);
	for (const group of gears.groups) {
		for (let attempt = 0; attempt < 80; attempt++) {
			const dx = (Math.random() - 0.5) * extent;
			const dy = (Math.random() - 0.5) * extent;
			if (!gearTranslationValid(group, dx, dy)) continue;
			for (const item of group.members) {
				item.x += dx;
				item.y += dy;
			}
			break;
		}
	}
}

function gearStep(dt, timeScale) {
	for (let i = 0; i < gears.items.length; i++) gears.items[i].angle += gears.items[i].omega * dt * timeScale;
}

if (typeof module !== 'undefined') module.exports = {gears, gearRandom};
