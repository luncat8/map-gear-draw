// owns: gear model, contact profile geometry, seeded composition and mechanical groups
// edit for: profiles, pitch/outer bounds, phase propagation, cycle checks and layout generation
const gearProfiles = ['flat', 'teeth', 'triangles', 'sine'];
const gearRanges = {
	seed: [0, 4294967295, true], grouping: [0, 1],
	countConnected: [0, 12, true], countOverlapped: [0, 12, true], countConcentric: [0, 12, true],
	radiusAvg: [40, 240], radiusSpread: [0, 1], speedAvg: [0.05, 1.5], speedSpread: [0, 1],
	toothModule: [2, 12], toothAngle: [15, 60]
};

const gears = {
	seed: 34821, grouping: 0.8,
	countConnected: 9, countOverlapped: 12, countConcentric: 8,
	radiusAvg: 110, radiusSpread: 0.55, speedAvg: 0.35, speedSpread: 0.8,
	profile: 'flat', toothModule: 6, toothAngle: 20,
	activeProfile: 'flat', activeModule: 6, activeAngle: 20,
	items: [], edges: [], groups: [], actual: {connected: 0, overlapped: 0, concentric: 0}, onGroupMoved: null,
	configure: gearConfigure, regenerate: gearRegenerate, buildFrom: gearBuildFrom, snapshot: gearSnapshot, step: gearStep,
	setSpeed: gearSetSpeed, applySpeeds: gearApplySpeeds,
	randomizePositions: gearRandomizePositions, randomizeSpeeds: gearRandomizeSpeeds,
	snapOffset: gearSnapOffset, translateGroup: gearTranslateGroup,
	minTeeth: gearMinTeeth, containsLocal: gearContainsLocal, connect: gearConnect, phaseError: gearPhaseError
};

function gearConfigure(key, value) {
	if (key === 'profile') {
		if (gearProfiles.includes(value)) gears.profile = value;
		return;
	}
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

function gearWrapAngle(angle) {
	const tau = Math.PI * 2;
	return ((angle % tau) + tau) % tau;
}

// standard full-depth undercut bound N >= 2 / sin(alpha)^2 keeps every mating pair free of involute interference
function gearMinTeeth(angleDeg = gears.activeAngle) {
	const sine = Math.sin(angleDeg * Math.PI / 180);
	return Math.ceil(2 / (sine * sine) - 1e-9);
}

function gearBounds(profile, r, module, angleDeg) {
	if (profile === 'flat') return {rootR: r, outerR: r};
	const alpha = angleDeg * Math.PI / 180;
	// Shallower teeth at steep angles avoid interference near the pitch circle.
	module *= angleDeg > 30 ? Math.max(0.2, 1 - (angleDeg - 30) * 0.8 / 15) : 1;
	if (profile === 'sine') {
		const amp = module * (1.12 - 0.6 * Math.sin(alpha));
		const offset = 0.06 * module;
		return {rootR: r - offset - amp, outerR: r - offset + amp};
	}
	const addendum = profile === 'triangles' ? module * (1.12 - 0.5 * Math.sin(alpha)) : module;
	return {rootR: r - 1.25 * module, outerR: r + addendum};
}

function gearQuantize(desired) {
	if (gears.activeProfile === 'flat') return {r: desired, teeth: 0, module: 0, rootR: desired, outerR: desired};
	const module = gears.activeModule;
	const teeth = Math.max(gearMinTeeth(gears.activeAngle), Math.round(desired * 2 / module));
	const r = module * teeth / 2;
	const {rootR, outerR} = gearBounds(gears.activeProfile, r, module, gears.activeAngle);
	return {r, teeth, module, rootR, outerR};
}

function gearInvoluteAngle(baseR, invAlpha, halfPitch, radius) {
	const phi = Math.acos(Math.min(1, baseR / radius));
	return halfPitch + invAlpha - (Math.tan(phi) - phi);
}

// contours are built once in gear-local space (tooth 0 crest at angle 0); triangles and sine stay
// inside the conjugate clearance envelope so uniform pitch-ratio rotation never interpenetrates
function gearBuildContour(profile, teeth, module, angleDeg) {
	if (profile === 'flat' || !teeth) return null;
	const alpha = angleDeg * Math.PI / 180;
	const r = module * teeth / 2;
	const step = Math.PI * 2 / teeth;
	const {rootR, outerR} = gearBounds(profile, r, module, angleDeg);
	if (profile === 'sine') {
		const samples = 14;
		const amp = (outerR - rootR) * 0.5;
		const mid = (outerR + rootR) * 0.5;
		const pinch = 0.08 * module * (angleDeg > 30 ? Math.max(0.2, 1 - (angleDeg - 30) * 0.8 / 15) : 1);
		const out = new Float32Array(teeth * samples * 2);
		let write = 0;
		for (let t = 0; t < teeth; t++) {
			const base = t * step - step * 0.5;
			for (let s = 0; s < samples; s++) {
				const frac = s / samples;
				const u = (frac * 2 - 1) * Math.PI;
				const rad = mid + amp * Math.cos(u) - pinch * (1 - Math.cos(2 * u)) * 0.5;
				const ang = base + frac * step;
				out[write++] = Math.cos(ang) * rad;
				out[write++] = Math.sin(ang) * rad;
			}
		}
		return out;
	}
	const baseR = r * Math.cos(alpha);
	const invAlpha = Math.tan(alpha) - alpha;
	const halfPitch = Math.PI / (2 * teeth) - 0.03 / teeth;
	const startR = Math.max(baseR, rootR);
	const rootAng = Math.min(step / 2 - 0.02 / teeth, gearInvoluteAngle(baseR, invAlpha, halfPitch, startR) + 0.04 / teeth);
	const valley = Math.max(0, step - 2 * rootAng);
	const perTooth = profile === 'triangles' ? 6 : 19;
	const out = new Float32Array(teeth * perTooth * 2);
	let write = 0;
	const push = (rad, ang) => {
		out[write++] = Math.cos(ang) * rad;
		out[write++] = Math.sin(ang) * rad;
	};
	if (profile === 'triangles') {
		const tipAng = Math.min(0.06 / teeth, Math.max(0.025 / teeth, gearInvoluteAngle(baseR, invAlpha, halfPitch, outerR) * 0.2));
		for (let t = 0; t < teeth; t++) {
			const c = t * step;
			push(rootR, c - step + rootAng + valley / 3);
			push(rootR, c - rootAng - valley / 3);
			push(rootR, c - rootAng);
			push(outerR, c - tipAng);
			push(outerR, c + tipAng);
			push(rootR, c + rootAng);
		}
		return out;
	}
	for (let t = 0; t < teeth; t++) {
		const c = t * step;
		push(rootR, c - step + rootAng + valley / 3);
		push(rootR, c - rootAng - valley / 3);
		push(rootR, c - rootAng);
		for (let s = 0; s <= 6; s++) {
			const rad = startR + (outerR - startR) * s / 6;
			push(rad, c - Math.max(0, Math.min(rootAng, gearInvoluteAngle(baseR, invAlpha, halfPitch, rad))));
		}
		push(outerR, c);
		for (let s = 6; s >= 0; s--) {
			const rad = startR + (outerR - startR) * s / 6;
			push(rad, c + Math.max(0, Math.min(rootAng, gearInvoluteAngle(baseR, invAlpha, halfPitch, rad))));
		}
		push(rootR, c + rootAng);
	}
	return out;
}

function gearBuildPath(contour) {
	if (!contour || typeof Path2D === 'undefined') return null;
	const path = new Path2D();
	path.moveTo(contour[0], contour[1]);
	for (let i = 2; i < contour.length; i += 2) path.lineTo(contour[i], contour[i + 1]);
	path.closePath();
	return path;
}

function gearAttachGeometry(item) {
	if (gears.activeProfile === 'flat' || !item.teeth) {
		item.teeth = 0;
		item.module = 0;
		item.rootR = item.r;
		item.outerR = item.r;
		item.contour = null;
		item.path = null;
		return item;
	}
	item.module = gears.activeModule;
	const {rootR, outerR} = gearBounds(gears.activeProfile, item.r, item.module, gears.activeAngle);
	item.rootR = rootR;
	item.outerR = outerR;
	item.contour = gearBuildContour(gears.activeProfile, item.teeth, item.module, gears.activeAngle);
	item.path = gearBuildPath(item.contour);
	return item;
}

function gearContainsLocal(item, lx, ly) {
	const r2 = lx * lx + ly * ly;
	const outer = item.outerR ?? item.r;
	if (r2 > outer * outer) return false;
	const root = item.rootR ?? item.r;
	if (r2 <= root * root || !item.contour) return true;
	const pts = item.contour;
	let inside = false;
	for (let i = 0, j = pts.length - 2; i < pts.length; j = i, i += 2) {
		const xi = pts[i], yi = pts[i + 1];
		const xj = pts[j], yj = pts[j + 1];
		if ((yi > ly) !== (yj > ly) && lx < (xj - xi) * (ly - yi) / (yj - yi) + xi) inside = !inside;
	}
	return inside;
}

function gearStepRatio(from, to, kind) {
	if (kind === 'concentric') return 1;
	return -(from.teeth && to.teeth ? from.teeth / to.teeth : from.r / to.r);
}

// locks partner B's tooth gap onto A's tooth along the center-to-center contact axis
function gearMeshAngle(a, b) {
	const axis = Math.atan2(b.y - a.y, b.x - a.x);
	return gearWrapAngle(axis + Math.PI - (Math.PI - a.teeth * (axis - a.angle)) / b.teeth);
}

function gearPhaseError(a, b) {
	if (!a.teeth || !b.teeth) return 0;
	const axis = Math.atan2(b.y - a.y, b.x - a.x);
	const raw = a.teeth * (axis - a.angle) + b.teeth * (axis + Math.PI - b.angle) - Math.PI;
	const wrapped = gearWrapAngle(raw);
	return wrapped > Math.PI ? wrapped - Math.PI * 2 : wrapped;
}

function gearGroupRatios(driver) {
	const ratios = new Map([[driver, 1]]);
	const queue = [driver];
	for (let index = 0; index < queue.length; index++) {
		const item = queue[index];
		const base = ratios.get(item);
		for (const edge of item.neighbors) {
			const other = edge.a === item ? edge.b : edge.a;
			const next = base * gearStepRatio(item, other, edge.kind);
			if (ratios.has(other)) {
				if (Math.abs(ratios.get(other) - next) > 1e-6) return null;
				continue;
			}
			ratios.set(other, next);
			queue.push(other);
		}
	}
	return ratios;
}

function gearPropagatePhases(seed, targetAngle) {
	const angles = new Map([[seed, targetAngle]]);
	const queue = [seed];
	for (let index = 0; index < queue.length; index++) {
		const item = queue[index];
		const itemAngle = angles.get(item);
		const delta = itemAngle - item.angle;
		for (const edge of item.neighbors) {
			const other = edge.a === item ? edge.b : edge.a;
			let nextAngle;
			if (edge.kind === 'concentric' || !item.teeth || !other.teeth) nextAngle = gearWrapAngle(other.angle + delta);
			else {
				const axis = Math.atan2(other.y - item.y, other.x - item.x);
				nextAngle = gearWrapAngle(axis + Math.PI - (Math.PI - item.teeth * (axis - itemAngle)) / other.teeth);
			}
			if (angles.has(other)) {
				if (edge.kind === 'connected' && item.teeth && other.teeth) {
					const check = {x: item.x, y: item.y, teeth: item.teeth, angle: itemAngle};
					const mate = {x: other.x, y: other.y, teeth: other.teeth, angle: angles.get(other)};
					if (Math.abs(gearPhaseError(check, mate)) > 1e-4) return null;
				}
				continue;
			}
			angles.set(other, nextAngle);
			queue.push(other);
		}
	}
	return angles;
}

// connects two existing gears when contact geometry, speed ratios and tooth phases are all compatible
function gearConnect(a, b, kind = 'connected') {
	if (!a || !b || a === b || !['connected', 'concentric'].includes(kind)) return false;
	if (a.neighbors.some(edge => edge.a === b || edge.b === b)) return false;
	const distance = Math.hypot(b.x - a.x, b.y - a.y);
	const toothed = gears.activeProfile !== 'flat';
	if (kind === 'connected') {
		if (Math.abs(distance - (a.r + b.r)) > 0.5) return false;
		const min = gearMinTeeth(gears.activeAngle);
		if (toothed && (a.teeth < min || b.teeth < min || a.module !== gears.activeModule || b.module !== gears.activeModule)) return false;
	} else if (distance >= 1) return false;
	if (a.group === b.group) {
		const ratios = gearGroupRatios(gears.groups[a.group].driver);
		if (!ratios || Math.abs(ratios.get(b) - ratios.get(a) * gearStepRatio(a, b, kind)) > 1e-6) return false;
		if (kind === 'connected' && toothed && Math.abs(gearPhaseError(a, b)) > 1e-4) return false;
		const edge = {a, b, kind};
		gears.edges.push(edge);
		a.neighbors.push(edge);
		b.neighbors.push(edge);
		return true;
	}
	if (kind === 'connected' && toothed) {
		const angles = gearPropagatePhases(b, gearMeshAngle(a, b));
		if (!angles) return false;
		for (const [member, angle] of angles) member.angle = angle;
	}
	const fromIndex = b.group;
	const targetGroup = gears.groups[a.group];
	const moved = gears.groups[fromIndex].members;
	for (const member of moved) targetGroup.members.push(member);
	gears.groups.splice(fromIndex, 1);
	gears.groups.forEach((group, index) => {
		for (const member of group.members) member.group = index;
	});
	if (!b.parent) b.parent = a.id;
	const edge = {a, b, kind};
	gears.edges.push(edge);
	a.neighbors.push(edge);
	b.neighbors.push(edge);
	gearSetSpeed(targetGroup.driver, targetGroup.driver.omega);
	return true;
}

function gearCreate(x, y, shape, random, parent = null, kind = null) {
	const factor = random() * 2 - 1;
	const sign = random() < 0.5 ? -1 : 1;
	const seededAngle = random() * Math.PI * 2;
	const item = gearAttachGeometry({
		id: gears.items.length + 1, x, y, r: shape.r, teeth: shape.teeth, angle: seededAngle,
		omega: gears.speedAvg * (1 + gears.speedSpread * factor) * sign,
		parent: parent ? parent.id : 0,
		group: parent ? parent.group : gears.groups.length,
		depth: kind === 'concentric' ? parent.depth + 1 : 0, neighbors: [],
		speedFactor: factor, speedSign: sign
	});
	if (!parent) gears.groups.push({members: [], driver: item});
	gears.groups[item.group].members.push(item);
	if (kind === 'concentric') gears.items.splice(gears.items.indexOf(parent) + 1, 0, item);
	else gears.items.push(item);
	if (parent) {
		const edge = {a: parent, b: item, kind};
		gears.edges.push(edge);
		parent.neighbors.push(edge);
		item.neighbors.push(edge);
		item.omega = parent.omega * gearStepRatio(parent, item, kind);
		if (kind === 'connected' && item.teeth) item.angle = gearMeshAngle(parent, item);
	}
	return item;
}

function gearClearAt(x, y, outerR, parent, concentric) {
	for (const other of gears.items) {
		if (other === parent) continue;
		const distance = Math.hypot(x - other.x, y - other.y);
		if (concentric && distance < 0.001) continue;
		if (distance < outerR + other.outerR + 2) return false;
	}
	return true;
}

function gearRoot(random) {
	const shape = gearQuantize(Math.max(24, gearSample(gears.radiusAvg, gears.radiusSpread * 0.5, random)));
	if (!gears.items.length) return gearCreate(0, 0, shape, random);
	let extent = 0;
	for (const item of gears.items) extent = Math.max(extent, Math.hypot(item.x, item.y) + item.outerR);
	const angle = random() * Math.PI * 2;
	const distance = extent + shape.outerR + gears.radiusAvg * 0.65;
	return gearCreate(Math.cos(angle) * distance, Math.sin(angle) * distance, shape, random);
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
		const shape = gearQuantize(Math.max(parent.r * 0.4, Math.min(parent.r, desired)));
		const angle = random() * Math.PI * 2;
		const x = parent.x + Math.cos(angle) * (parent.r + shape.r);
		const y = parent.y + Math.sin(angle) * (parent.r + shape.r);
		if (!gearClearAt(x, y, shape.outerR, parent, false)) continue;
		gearCreate(x, y, shape, random, parent, 'connected');
		gears.actual.connected++;
		return;
	}
}

function gearAddConcentric(random) {
	for (let attempt = 0; attempt < 80; attempt++) {
		const parent = gearParent(random, false, true);
		const shape = gearQuantize(parent.r * (0.25 + random() * 0.4));
		if (shape.r < 8 || shape.r / parent.r > 0.65 || !gearClearAt(parent.x, parent.y, shape.outerR, parent, true)) continue;
		let distinct = true;
		for (const other of gears.items) {
			if (Math.hypot(parent.x - other.x, parent.y - other.y) > 0.001) continue;
			if (Math.min(shape.r, other.r) / Math.max(shape.r, other.r) > 0.65) distinct = false;
		}
		if (!distinct) continue;
		gearCreate(parent.x, parent.y, shape, random, parent, 'concentric');
		gears.actual.concentric++;
		return;
	}
}

function gearOverlapValid(x, y, shape) {
	let overlaps = 0;
	const toothed = gears.activeProfile !== 'flat';
	for (const other of gears.items) {
		const distance = Math.hypot(x - other.x, y - other.y);
		if (distance < 1 || Math.abs(distance - shape.r - other.r) < 2) return false;
		if (toothed && distance >= shape.rootR + other.rootR - 1 && distance < shape.outerR + other.outerR + 2) return false;
		if (distance >= shape.rootR + other.rootR - (toothed ? 1 : 0)) continue;
		if (distance <= Math.abs(shape.rootR - other.rootR) + Math.min(shape.rootR, other.rootR) * 0.2) return false;
		if (++overlaps > 2) return false;
	}
	return overlaps > 0;
}

function gearAddOverlapped(random, targetGroups) {
	for (let attempt = 0; attempt < 80; attempt++) {
		const index = random() < gears.grouping ? 0 : Math.floor(random() * targetGroups);
		const members = gears.groups[index].members;
		const parent = members[Math.floor(random() * members.length)];
		const shape = gearQuantize(Math.max(24, gearSample(gears.radiusAvg * 0.8, gears.radiusSpread, random)));
		const distance = Math.abs(parent.rootR - shape.rootR) + Math.min(shape.rootR, parent.rootR) * (0.65 + random() * 0.75);
		const angle = random() * Math.PI * 2;
		const x = parent.x + Math.cos(angle) * distance;
		const y = parent.y + Math.sin(angle) * distance;
		if (!gearOverlapValid(x, y, shape)) continue;
		gearCreate(x, y, shape, random);
		gears.actual.overlapped++;
		return;
	}
}

function gearRegenerate() {
	for (const key of Object.keys(gearRanges)) gearConfigure(key, gears[key]);
	gearConfigure('profile', gears.profile);
	gears.activeProfile = gears.profile;
	if (gears.profile !== 'flat') {
		gears.activeModule = gears.toothModule;
		gears.activeAngle = gears.toothAngle;
	}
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
		profile: gears.activeProfile,
		toothModule: gears.activeModule,
		toothAngle: gears.activeAngle,
		items: gears.items.map(item => {
			const edge = item.parent ? item.neighbors.find(link => link.b === item) : null;
			const {id, x, y, r, teeth, angle, omega, parent, group, depth, speedFactor, speedSign} = item;
			return {id, x, y, r, teeth, angle, omega, parent, group, depth, speedFactor, speedSign, kind: edge ? edge.kind : null};
		}),
		drivers: gears.groups.map(group => group.driver.id),
		actual: {...gears.actual}
	};
}

function gearBuildFrom(data) {
	gears.activeProfile = data.profile;
	gears.activeModule = data.toothModule;
	gears.activeAngle = data.toothAngle;
	gears.items = data.items.map(({id, x, y, r, teeth, angle, omega, parent, group, depth, speedFactor, speedSign}) =>
		gearAttachGeometry({id, x, y, r, teeth, angle, omega, parent, group, depth, speedFactor, speedSign, neighbors: []}));
	gears.edges = [];
	gears.groups = [];
	const kinds = new Map(data.items.map(item => [item.id, item.kind]));
	const byId = new Map(gears.items.map(item => [item.id, item]));
	for (const item of gears.items) {
		if (!gears.groups[item.group]) gears.groups[item.group] = {members: [], driver: byId.get(data.drivers[item.group])};
		gears.groups[item.group].members.push(item);
		if (!item.parent) continue;
		const parent = byId.get(item.parent);
		const edge = {a: parent, b: item, kind: kinds.get(item.id)};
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
			other.omega = item.omega * gearStepRatio(item, other, edge.kind);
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
	const toothed = gears.activeProfile !== 'flat';
	for (const item of group.members) {
		for (const other of gears.items) {
			if (other.group === item.group) continue;
			const distance = Math.hypot(item.x + dx - other.x, item.y + dy - other.y);
			if (distance < 1 || Math.abs(distance - item.r - other.r) < 2) return false;
			if (toothed && distance >= item.rootR + other.rootR - 1 && distance < item.outerR + other.outerR + 2) return false;
		}
	}
	return true;
}

function gearRandomizePositions() {
	let extent = gears.radiusAvg * 3;
	for (const item of gears.items) extent = Math.max(extent, Math.hypot(item.x, item.y) + item.outerR);
	for (const group of gears.groups) {
		for (let attempt = 0; attempt < 80; attempt++) {
			const dx = (Math.random() - 0.5) * extent;
			const dy = (Math.random() - 0.5) * extent;
			if (!gearTranslationValid(group, dx, dy)) continue;
			gearTranslateGroup(group, dx, dy);
			break;
		}
	}
}

// moves every member of a mechanical group and notifies a registered side-effect hook
// (tools rides attached Living brushes along) so callers never reach into another file
function gearTranslateGroup(group, dx, dy) {
	if (gears.onGroupMoved) gears.onGroupMoved(group, dx, dy);
	for (const item of group.members) {
		item.x += dx;
		item.y += dy;
	}
}

// Magnetic alignment is positional; it does not create a mechanical edge.
function gearSnapOffset(gear, tx, ty, threshold = 24) {
	let axis = null, axisDist = Infinity;
	let contact = null, contactErr = Infinity;
	const contactThreshold = threshold;
	const axisThreshold = threshold;
	for (const other of gears.items) {
		if (other === gear || other.group === gear.group) continue;
		const dist = Math.hypot(tx - other.x, ty - other.y);
		if (dist < axisThreshold && dist < axisDist) { axis = other; axisDist = dist; }
		if (dist > 1) {
			const err = Math.abs(dist - gear.r - other.r);
			if (err < contactThreshold && err < contactErr) { contact = {other, target: gear.r + other.r}; contactErr = err; }
		}
	}
	if (axis) return {dx: axis.x - tx, dy: axis.y - ty};
	if (contact) {
		const angle = Math.atan2(ty - contact.other.y, tx - contact.other.x);
		return {dx: contact.other.x + Math.cos(angle) * contact.target - tx, dy: contact.other.y + Math.sin(angle) * contact.target - ty};
	}
	return {dx: 0, dy: 0};
}

function gearStep(dt, timeScale) {
	const tau = Math.PI * 2;
	const limit = tau * 1024;
	for (let i = 0; i < gears.items.length; i++) {
		const item = gears.items[i];
		item.angle += item.omega * dt * timeScale;
		if (Math.abs(item.angle) > limit) item.angle -= Math.trunc(item.angle / tau) * tau;
	}
}

if (typeof module !== 'undefined') module.exports = {gears, gearRandom, gearProfiles, gearRanges};
