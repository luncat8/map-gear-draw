// owns: gear model, contact profile geometry, seeded composition, mechanical groups and attach/detach
// edit for: profiles, pitch/outer bounds, phase propagation, relinking, cycle checks and layout generation
const gearProfiles = ['flat', 'teeth', 'triangles', 'sine'];
const gearRanges = {
	seed: [0, 4294967295, true], grouping: [0, 1],
	countConnected: [0, 12, true], countOverlapped: [0, 12, true], countConcentric: [0, 12, true],
	radiusAvg: [40, 240], radiusSpread: [0, 1], speedAvg: [0.05, 1.5], speedSpread: [0, 1],
	toothModule: [2, 12], toothAngle: [15, 60]
};

const gears = {
	seed: 34821, grouping: 0.8, placement: 'dense',
	countConnected: 9, countOverlapped: 12, countConcentric: 8,
	radiusAvg: 110, radiusSpread: 0.55, speedAvg: 0.35, speedSpread: 0.8,
	profile: 'flat', toothModule: 6, toothAngle: 20,
	activeProfile: 'flat', activeModule: 6, activeAngle: 20,
	items: [], edges: [], groups: [], actual: {connected: 0, overlapped: 0, concentric: 0},
	onGroupMoved: null, onGroupsChanged: null, onProfileShift: null, applyPending: false,
	configure: gearConfigure, regenerate: gearRegenerate, buildFrom: gearBuildFrom, snapshot: gearSnapshot, step: gearStep,
	attachGeometry: gearAttachGeometry, applyProfile: gearApplyProfile,
	setSpeed: gearSetSpeed, applySpeeds: gearApplySpeeds,
	randomizePositions: gearRandomizePositions, randomizeSpeeds: gearRandomizeSpeeds,
	setTint: gearSetTint, clearTints: gearClearTints,
	snapOffset: gearSnapOffset, snapGroup: gearSnapGroup, translateGroup: gearTranslateGroup,
	detach: gearDetach, relink: gearRelink,
	add: gearAdd, remove: gearRemove, removeAll: gearRemoveAll, shapeFor: gearQuantize,
	minTeeth: gearMinTeeth, bounds: gearBounds, containsLocal: gearContainsLocal, connect: gearConnect, phaseError: gearPhaseError
};

function gearConfigure(key, value) {
	if (key === 'placement') {
		if (['dense', 'classic'].includes(value)) gears.placement = value;
		return;
	}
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

// coverage mask over [-extent, +extent]: 1 deep inside the contour, anti-aliased across ~1 texel
// at the outline, hard 0 past the extent circle so ink never halos past the glass rim. The tex
// size matches ink.tex (160) so mask indices line up with material texels.
function gearRasterMask(item, extent, tex) {
	const mask = new Float32Array(tex * tex);
	const texel = 2 * extent / tex;
	const root = item.rootR ?? extent;
	const contour = item.contour;
	for (let py = 0; py < tex; py++) {
		const ly = (py + 0.5) * 2 / tex - 1;
		for (let px = 0; px < tex; px++) {
			const lx = (px + 0.5) * 2 / tex - 1;
			const x = lx * extent;
			const y = ly * extent;
			const r2 = x * x + y * y;
			if (r2 > extent * extent) continue;
			let cover;
			if (!contour) {
				cover = 0.5 + (extent - Math.sqrt(r2)) / texel;
			} else if (r2 <= (root - texel * 0.5) * (root - texel * 0.5)) {
				cover = 1;
			} else {
				const inside = gearContainsLocal(item, x, y);
				let best = Infinity;
				const points = contour.length / 2;
				let x1 = contour[contour.length - 2];
				let y1 = contour[contour.length - 1];
				for (let i = 0, j = 0; i < points; i++) {
					const x2 = contour[i * 2];
					const y2 = contour[i * 2 + 1];
					const ex = x2 - x1;
					const ey = y2 - y1;
					const len2 = ex * ex + ey * ey;
					let t = len2 > 0 ? ((x - x1) * ex + (y - y1) * ey) / len2 : 0;
					if (t < 0) t = 0;
					else if (t > 1) t = 1;
					const dx = x - (x1 + ex * t);
					const dy = y - (y1 + ey * t);
					const distance = dx * dx + dy * dy;
					if (distance < best) best = distance;
					x1 = x2;
					y1 = y2;
				}
				cover = 0.5 + (inside ? Math.sqrt(best) : -Math.sqrt(best)) / texel;
			}
			if (cover > 1) cover = 1;
			else if (cover < 0.02) cover = 0;
			mask[py * tex + px] = cover;
		}
	}
	return mask;
}

function gearAttachGeometry(item) {
	// ink.tex and this raster must agree on resolution so mask indices match material texels
	const tex = (typeof ink !== 'undefined' && ink.tex) || 160;
	if (gears.activeProfile === 'flat' || !item.teeth) {
		item.teeth = 0;
		item.module = 0;
		item.rootR = item.r;
		item.outerR = item.r;
		item.contour = null;
		item.path = null;
		item.mask = gearRasterMask(item, item.r, tex);
		return item;
	}
	item.module = gears.activeModule;
	const {rootR, outerR} = gearBounds(gears.activeProfile, item.r, item.module, gears.activeAngle);
	item.rootR = rootR;
	item.outerR = outerR;
	item.contour = gearBuildContour(gears.activeProfile, item.teeth, item.module, gears.activeAngle);
	item.path = gearBuildPath(item.contour);
	item.mask = gearRasterMask(item, outerR, tex);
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
		if (kind === 'concentric') gearOrderStack(a.x, a.y);
		return true;
	}
	if (kind === 'connected' && toothed) {
		const angles = gearPropagatePhases(b, gearMeshAngle(a, b));
		if (!angles) return false;
		for (const [member, angle] of angles) member.angle = angle;
	}
	const fromIndex = b.group;
	const targetGroup = gears.groups[a.group];
	const movedGroup = gears.groups[fromIndex];
	const moved = movedGroup.members;
	const anchorDriver = targetGroup.driver;
	const movingDriver = movedGroup.driver;
	// re-root b's component at b before merging so the combined group keeps exactly one root
	gearTreeFrom(b, moved, kind === 'concentric' ? a.depth + 1 : 0);
	b.parent = a.id;
	for (const member of moved) targetGroup.members.push(member);
	gears.groups.splice(fromIndex, 1);
	gears.groups.forEach((group, index) => {
		for (const member of group.members) member.group = index;
	});
	const edge = {a, b, kind};
	gears.edges.push(edge);
	a.neighbors.push(edge);
	b.neighbors.push(edge);
	// a stopped anchor yields to a turning driver so attaching never freezes a running train
	if (anchorDriver.omega === 0 && movingDriver.omega !== 0) gearSetSpeed(movingDriver, movingDriver.omega);
	else gearSetSpeed(targetGroup.driver, targetGroup.driver.omega);
	if (kind === 'concentric') gearOrderStack(a.x, a.y);
	if (gears.onGroupsChanged) gears.onGroupsChanged();
	return true;
}

// concentric stacks render and hit-test largest-first so smaller gears stay on top and pickable
function gearOrderStack(x, y) {
	const stack = gears.items.filter(item => Math.hypot(item.x - x, item.y - y) < 1);
	if (stack.length < 2) return;
	stack.sort((a, b) => b.r - a.r);
	let index = gears.items.length;
	for (const item of stack) index = Math.min(index, gears.items.indexOf(item));
	for (const item of stack) gears.items.splice(gears.items.indexOf(item), 1);
	gears.items.splice(index, 0, ...stack);
}

// ids keep counting past removals so a placed gear never collides with a survivor
function gearNextId() {
	let max = 0;
	for (const item of gears.items) if (item.id > max) max = item.id;
	return max + 1;
}

function gearCreate(x, y, shape, random, parent = null, kind = null) {
	const factor = random() * 2 - 1;
	const sign = random() < 0.5 ? -1 : 1;
	const seededAngle = random() * Math.PI * 2;
	const item = gearAttachGeometry({
		id: gearNextId(), x, y, r: shape.r, teeth: shape.teeth, angle: seededAngle,
		omega: gears.speedAvg * (1 + gears.speedSpread * factor) * sign,
		parent: parent ? parent.id : 0,
		group: parent ? parent.group : gears.groups.length,
		depth: kind === 'concentric' ? parent.depth + 1 : 0, neighbors: [],
		speedFactor: factor, speedSign: sign, tint: null, tintStyle: ''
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

// manual placement (place tool): a standalone root gear of an explicit radius, quantized to the
// scene profile, with its own group and a random speed identity drawn the same way generation draws
function gearAdd(x, y, r) {
	const shape = gearQuantize(Math.max(8, Math.min(2000, r)));
	const item = gearCreate(x, y, shape, gearRandom((Math.random() * 4294967295) >>> 0));
	if (gears.onGroupsChanged) gears.onGroupsChanged();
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
	const distance = extent + shape.outerR + gears.radiusAvg * (gears.placement === 'dense' ? 0.08 : 0.65);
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
	let best = null;
	for (let attempt = 0; attempt < (gears.placement === 'dense' ? 160 : 80); attempt++) {
		const parent = members[Math.floor(random() * members.length)];
		const desired = Math.max(18, gearSample(gears.radiusAvg, gears.radiusSpread, random));
		const shape = gearQuantize(Math.max(parent.r * 0.4, Math.min(parent.r, desired)));
		const angle = random() * Math.PI * 2;
		const x = parent.x + Math.cos(angle) * (parent.r + shape.r);
		const y = parent.y + Math.sin(angle) * (parent.r + shape.r);
		if (!gearClearAt(x, y, shape.outerR, parent, false)) continue;
		if (gears.placement === 'classic') {
			gearCreate(x, y, shape, random, parent, 'connected');
			gears.actual.connected++;
			return;
		}
		const score = Math.hypot(x, y) + shape.outerR;
		if (!best || score < best.score) best = {x, y, shape, parent, score};
	}
	if (best) {
		gearCreate(best.x, best.y, best.shape, random, best.parent, 'connected');
		gears.actual.connected++;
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
	gears.applyPending = false;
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
	const used = new Set();
	const items = gears.items.map(item => {
		const edge = item.parent ? item.neighbors.find(link =>
			link.a.id === item.parent && link.b === item || link.b.id === item.parent && link.a === item) : null;
		if (edge) used.add(edge);
		const {id, x, y, r, teeth, angle, omega, parent, group, depth, speedFactor, speedSign} = item;
		const tint = item.tint ? Array.from(item.tint, channel => Math.round(channel * 255)) : null;
		return {id, x, y, r, teeth, angle, omega, parent, group, depth, speedFactor, speedSign, kind: edge ? edge.kind : null, tint};
	});
	// edges outside the spanning tree close cycles; they ride along so a relinked scene round-trips
	const cycles = [];
	for (const edge of gears.edges) if (!used.has(edge)) cycles.push({a: edge.a.id, b: edge.b.id, kind: edge.kind});
	return {
		profile: gears.activeProfile,
		toothModule: gears.activeModule,
		toothAngle: gears.activeAngle,
		items,
		drivers: gears.groups.map(group => group.driver.id),
		actual: {...gears.actual},
		...(cycles.length ? {cycles} : {})
	};
}

function gearBuildFrom(data) {
	gears.activeProfile = data.profile;
	gears.activeModule = data.toothModule;
	gears.activeAngle = data.toothAngle;
	gears.applyPending = false;
	gears.items = data.items.map(({id, x, y, r, teeth, angle, omega, parent, group, depth, speedFactor, speedSign, tint}) => {
		const item = gearAttachGeometry({id, x, y, r, teeth, angle, omega, parent, group, depth, speedFactor, speedSign, neighbors: [], tint: null, tintStyle: ''});
		if (tint) gearSetTint(item, tint.map(channel => channel / 255));
		return item;
	});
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
	for (const cycle of data.cycles || []) {
		const edge = {a: byId.get(cycle.a), b: byId.get(cycle.b), kind: cycle.kind};
		gears.edges.push(edge);
		edge.a.neighbors.push(edge);
		edge.b.neighbors.push(edge);
	}
	gears.actual = {...data.actual};
}

// a gear's own color: rim stroke and recolor target; null until a fill assigns one
function gearSetTint(item, rgb) {
	if (!rgb) {
		item.tint = null;
		item.tintStyle = '';
		return;
	}
	item.tint = Float32Array.from(rgb);
	item.tintStyle = `rgb(${Math.round(rgb[0] * 255)},${Math.round(rgb[1] * 255)},${Math.round(rgb[2] * 255)})`;
}

function gearClearTints() {
	let cleared = 0;
	for (const item of gears.items) {
		if (item.tint) cleared++;
		gearSetTint(item, null);
	}
	return cleared;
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

function gearGeometrySnapshot() {
	return {
		activeProfile: gears.activeProfile,
		activeModule: gears.activeModule,
		activeAngle: gears.activeAngle,
		items: gears.items.map(item => ({item, x: item.x, y: item.y, r: item.r, teeth: item.teeth, angle: item.angle, omega: item.omega}))
	};
}

function gearGeometryRestore(snapshot) {
	gears.activeProfile = snapshot.activeProfile;
	gears.activeModule = snapshot.activeModule;
	gears.activeAngle = snapshot.activeAngle;
	for (const entry of snapshot.items) {
		const item = entry.item;
		item.x = entry.x;
		item.y = entry.y;
		item.r = entry.r;
		item.teeth = entry.teeth;
		item.angle = entry.angle;
		item.omega = entry.omega;
		gearAttachGeometry(item);
	}
}

// global interleave-band scan for pairs with no edge between them
function gearBandScan() {
	return gearBandHit(gears.items, gearBandScratchSet);
}

const gearBandScratchSet = new Set();

// every group must re-admit its speed ratios and tooth phases with the staged geometry
function gearGroupsValid(applyAngles) {
	for (const group of gears.groups) {
		const ratios = gearGroupRatios(group.driver);
		if (!ratios) return false;
		if (gears.activeProfile === 'flat') continue;
		const angles = gearPropagatePhases(group.driver, group.driver.angle);
		if (!angles) return false;
		if (applyAngles) for (const [member, angle] of angles) member.angle = angle;
	}
	return true;
}

// live profile apply (gui.2): keep IDs, ink and Living sources in place whenever the staged
// geometry re-embeds. Exact pitch path moves nothing; the quantization path re-seats each group
// from its stationary driver. On any cycle/phase rejection the active geometry stays untouched
// and the caller reports the pending conflict.
function gearApplyProfile() {
	const target = gears.profile;
	const toothed = target !== 'flat';
	const minTeeth = toothed ? gearMinTeeth(gears.toothAngle) : 0;
	const moduleSize = gears.toothModule;
	let quantize = false;
	for (const item of gears.items) {
		if (!toothed) break;
		if (!item.teeth) {
			const teeth = Math.round(2 * item.r / moduleSize);
			if (teeth < minTeeth || Math.abs(item.r - moduleSize * teeth / 2) > 1e-6) quantize = true;
		} else if (item.teeth < minTeeth || Math.abs(item.r - moduleSize * item.teeth / 2) > 1e-6) quantize = true;
	}
	const tex = (typeof ink !== 'undefined' && ink.tex) || 160;
	// settings-only presets (e.g. HDR pop) re-apply the current profile; skip mask rasterization when geometry already matches
	if (target === gears.activeProfile && !gears.applyPending
		&& (!toothed || (moduleSize === gears.activeModule && gears.toothAngle === gears.activeAngle && !quantize))
		&& gears.items.every(item => item.mask && item.mask.length === tex * tex
			&& (toothed ? Boolean(item.contour && item.teeth) : item.contour === null && item.outerR === item.r))
		&& gearGroupsValid(false)) {
		return {applied: true, moves: []};
	}
	const snapshot = gearGeometrySnapshot();
	const oldExtents = new Map(snapshot.items.map(entry => [entry.item, entry.item.outerR ?? entry.item.r]));
	const commit = () => {
		gears.activeProfile = target;
		if (toothed) {
			gears.activeModule = moduleSize;
			gears.activeAngle = gears.toothAngle;
		}
	};
	const reframe = () => {
		for (const item of gears.items) {
			const oldExtent = oldExtents.get(item);
			const newExtent = item.outerR ?? item.r;
			if (oldExtent !== newExtent && typeof ink !== 'undefined' && ink.reframe) ink.reframe(item, oldExtent, newExtent);
		}
		if (typeof ink !== 'undefined' && ink.rebuild) ink.rebuild();
	};
	const fail = () => {
		gearGeometryRestore(snapshot);
		gears.applyPending = 'cycle';
		return {applied: false, pending: 'cycle'};
	};
	if (!quantize) {
		// exact pitch: assign missing teeth without moving anything, then rebuild contours in place
		commit();
		if (toothed) for (const item of gears.items) if (!item.teeth) item.teeth = Math.round(2 * item.r / moduleSize);
		for (const item of gears.items) gearAttachGeometry(item);
		if (!gearGroupsValid(true)) return fail();
		reframe();
		gears.applyPending = false;
		return {applied: true, moves: []};
	}
	// in-place tree quantization: teeth = max(minTeeth, round(2r / module)), r follows, children
	// re-seat along their existing axis angles from the stationary driver
	commit();
	for (const item of gears.items) {
		item.teeth = Math.max(minTeeth, Math.round(2 * item.r / moduleSize));
		item.r = moduleSize * item.teeth / 2;
	}
	for (const edge of gears.edges) {
		if (edge.kind !== 'concentric') continue;
		const ratio = Math.min(edge.a.r, edge.b.r) / Math.max(edge.a.r, edge.b.r);
		if (ratio > 0.65) return fail();
	}
	for (const item of gears.items) gearAttachGeometry(item);
	const oldAngles = new Map(snapshot.items.map(entry => [entry.item, entry.angle]));
	for (const group of gears.groups) {
		const driver = group.driver;
		const queue = [driver];
		const visited = new Set([driver]);
		for (let index = 0; index < queue.length; index++) {
			const item = queue[index];
			for (const edge of item.neighbors) {
				const other = edge.a === item ? edge.b : edge.a;
				if (visited.has(other)) continue;
				visited.add(other);
				if (edge.kind === 'concentric') {
					other.x = item.x;
					other.y = item.y;
					other.angle = gearWrapAngle(oldAngles.get(other) + (item.angle - oldAngles.get(item)));
				} else {
					const axis = Math.atan2(other.y - item.y, other.x - item.x);
					const distance = item.r + other.r;
					other.x = item.x + Math.cos(axis) * distance;
					other.y = item.y + Math.sin(axis) * distance;
					other.angle = gearMeshAngle(item, other);
				}
				queue.push(other);
			}
		}
	}
	// nudge unlinked interleave-band pairs by rigid group translation; a same-group band pair
	// or a push that never clears falls back to the pending state
	for (let pass = 0; pass < 8; pass++) {
		const hit = gearBandScan();
		if (!hit) break;
		if (gears.groups[hit.gear.group] === gears.groups[hit.other.group]) return fail();
		let dx = hit.gear.x - hit.other.x;
		let dy = hit.gear.y - hit.other.y;
		const length = Math.hypot(dx, dy) || 1;
		dx /= length;
		dy /= length;
		gearBandClear(gears.groups[hit.gear.group].members, dx, dy);
	}
	if (gearBandScan()) return fail();
	if (!gearGroupsValid(true)) return fail();
	const moves = [];
	for (const entry of snapshot.items) {
		const dx = entry.item.x - entry.x;
		const dy = entry.item.y - entry.y;
		if (dx || dy) moves.push({item: entry.item, dx, dy});
	}
	for (const group of gears.groups) gearSetSpeed(group.driver, group.driver.omega);
	for (const edge of gears.edges) if (edge.kind === 'concentric') gearOrderStack(edge.a.x, edge.a.y);
	reframe();
	gears.applyPending = false;
	if (moves.length && gears.onProfileShift) gears.onProfileShift(moves);
	return {applied: true, moves};
}

function gearRandomizeSpeeds() {
	for (const group of gears.groups) {
		const driver = group.driver;
		driver.speedFactor = Math.random() * 2 - 1;
		driver.speedSign = Math.random() < 0.5 ? -1 : 1;
		gearSetSpeed(driver, gears.speedAvg * (1 + gears.speedSpread * driver.speedFactor) * driver.speedSign);
	}
	return gears.groups.length;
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
	let moved = 0;
	for (const group of gears.groups) {
		for (let attempt = 0; attempt < 80; attempt++) {
			const dx = (Math.random() - 0.5) * extent;
			const dy = (Math.random() - 0.5) * extent;
			if (!gearTranslationValid(group, dx, dy)) continue;
			gearTranslateGroup(group, dx, dy);
			moved++;
			break;
		}
	}
	return moved;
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

function gearRemoveEdge(edge) {
	const at = gears.edges.indexOf(edge);
	if (at >= 0) gears.edges.splice(at, 1);
	const fromA = edge.a.neighbors.indexOf(edge);
	if (fromA >= 0) edge.a.neighbors.splice(fromA, 1);
	const fromB = edge.b.neighbors.indexOf(edge);
	if (fromB >= 0) edge.b.neighbors.splice(fromB, 1);
}

// removes one gear: its particles (later layers shift down), material buffer, edges and group
// membership go with it; Living brushes targeting it fall back to hover hit-testing
function gearRemove(item) {
	const index = gears.items.indexOf(item);
	if (index < 0) return false;
	if (typeof particles !== 'undefined' && particles.removeLayer) particles.removeLayer(index);
	if (typeof ink !== 'undefined' && ink.surfaces) ink.surfaces.delete(item);
	for (let i = item.neighbors.length - 1; i >= 0; i--) gearRemoveEdge(item.neighbors[i]);
	gears.items.splice(index, 1);
	if (typeof tools !== 'undefined') for (const source of tools.sources) if (source.target === item) source.target = null;
	gearRebuildGroups();
	return true;
}

// clears every gear and mechanical relation; material buffers, sources and selection stay
// the caller's concern (gui mirrors its regenerate orchestration around this)
function gearRemoveAll() {
	gears.items.length = 0;
	gears.edges.length = 0;
	gears.groups.length = 0;
	gears.actual.connected = 0;
	gears.actual.overlapped = 0;
	gears.actual.concentric = 0;
	if (gears.onGroupsChanged) gears.onGroupsChanged();
}

// tears every edge of `gear` whose contact geometry no longer holds within 2 world px while the
// gear is still being dragged, so components re-form live instead of waiting for release
function gearDetach(gear) {
	let torn = false;
	for (let i = gear.neighbors.length - 1; i >= 0; i--) {
		const edge = gear.neighbors[i];
		const other = edge.a === gear ? edge.b : edge.a;
		const distance = Math.hypot(gear.x - other.x, gear.y - other.y);
		const loose = edge.kind === 'concentric' ? distance > 2 : Math.abs(distance - (gear.r + other.r)) > 2;
		if (!loose) continue;
		gearRemoveEdge(edge);
		torn = true;
	}
	if (torn) gearRebuildGroups();
	return torn;
}

// spans one known component from `root`, assigning parent pointers and concentric depth; `members`
// bounds the walk so a merge never re-parents nodes across the old split
function gearTreeFrom(root, members, rootDepth = 0) {
	const inside = members ? new Set(members) : null;
	root.parent = 0;
	root.depth = rootDepth;
	const seen = new Set([root]);
	const queue = [root];
	for (let i = 0; i < queue.length; i++) {
		const item = queue[i];
		for (const edge of item.neighbors) {
			const other = edge.a === item ? edge.b : edge.a;
			if (seen.has(other) || inside && !inside.has(other)) continue;
			seen.add(other);
			other.parent = item.id;
			other.depth = edge.kind === 'concentric' ? item.depth + 1 : 0;
			queue.push(other);
		}
	}
}

function gearComponentRoot(list) {
	for (const item of list) {
		if (!item.parent) return item;
		const linked = item.neighbors.some(edge => edge.a.id === item.parent || edge.b.id === item.parent);
		if (!linked) return item;
	}
	return list[0];
}

// a promoted driver keeps its live omega as its random identity, so later speed edits restart
// from the speed it is actually turning at instead of jumping back to the generator's value
function gearAdoptDriver(driver) {
	const sign = driver.omega < 0 ? -1 : 1;
	const spread = gears.speedSpread;
	driver.speedSign = sign;
	driver.speedFactor = spread > 0 ? Math.max(-1, Math.min(1, (Math.abs(driver.omega) / gears.speedAvg - 1) / spread)) : 0;
}

// splits the graph into connected components after edges tear: a component that keeps the old
// driver keeps it, every other component promotes its root with omegas continuing unchanged
function gearRebuildGroups() {
	const lists = [];
	const seen = new Set();
	for (const item of gears.items) {
		if (seen.has(item)) continue;
		const list = [];
		const queue = [item];
		seen.add(item);
		list.push(item);
		for (let i = 0; i < queue.length; i++) {
			for (const edge of queue[i].neighbors) {
				const other = edge.a === queue[i] ? edge.b : edge.a;
				if (seen.has(other)) continue;
				seen.add(other);
				list.push(other);
				queue.push(other);
			}
		}
		lists.push(list);
	}
	const previous = gears.groups;
	const groups = [];
	for (const list of lists) {
		const before = previous[list[0].group];
		let driver = before && list.includes(before.driver) ? before.driver : null;
		const root = gearComponentRoot(list);
		gearTreeFrom(root, list);
		if (!driver) {
			driver = root;
			gearAdoptDriver(driver);
		}
		groups.push({members: list, driver});
	}
	gears.groups = groups;
	groups.forEach((group, index) => {
		for (const item of group.members) item.group = index;
	});
	if (gears.onGroupsChanged) gears.onGroupsChanged();
}

// release pass over the moved side: edges still inside 2 px survive re-seated to exact contact,
// looser ones tear and the groups rebuild around them
function gearResolve(moved) {
	const set = new Set(moved);
	for (let pass = 0; pass < 3; pass++) {
		let changed = false;
		let torn = false;
		for (const gear of moved) {
			for (let i = gear.neighbors.length - 1; i >= 0; i--) {
				const edge = gear.neighbors[i];
				const other = edge.a === gear ? edge.b : edge.a;
				if (set.has(other)) continue;
				const distance = Math.hypot(gear.x - other.x, gear.y - other.y);
				if (edge.kind === 'concentric') {
					if (distance > 2) {
						gearRemoveEdge(edge);
						torn = true;
						continue;
					}
					if (distance > 1e-9) {
						gear.x = other.x;
						gear.y = other.y;
						changed = true;
					}
					continue;
				}
				if (Math.abs(distance - (gear.r + other.r)) > 2) {
					gearRemoveEdge(edge);
					torn = true;
					continue;
				}
				const angle = Math.atan2(gear.y - other.y, gear.x - other.x);
				const target = gear.r + other.r;
				const x = other.x + Math.cos(angle) * target;
				const y = other.y + Math.sin(angle) * target;
				if (Math.abs(x - gear.x) > 1e-9 || Math.abs(y - gear.y) > 1e-9) {
					gear.x = x;
					gear.y = y;
					changed = true;
				}
			}
		}
		if (torn) gearRebuildGroups();
		if (!changed) return;
	}
}

// concentric stacking needs symmetric size separation against every gear already on the axis and
// a stack depth that still leaves room for one more level
function gearConcentricReady(gear, near) {
	let maxDepth = -1;
	for (const other of gears.items) {
		if (other === gear || Math.hypot(other.x - near.x, other.y - near.y) >= 1) continue;
		if (Math.min(gear.r, other.r) / Math.max(gear.r, other.r) > 0.65) return false;
		maxDepth = Math.max(maxDepth, other.depth);
	}
	return maxDepth + 1 <= 2;
}

// release-time attach: concentric candidates (tightest first) then rim candidates, each validated
// by gearConnect so failed contacts are skipped instead of half-applied
function gearAttach(moved) {
	const set = new Set(moved);
	const axes = [];
	const rims = [];
	for (const gear of moved) {
		for (const other of gears.items) {
			if (set.has(other)) continue;
			const distance = Math.hypot(gear.x - other.x, gear.y - other.y);
			if (distance < 1) {
				if (gearConcentricReady(gear, other)) axes.push({gear, anchor: other, err: distance});
			} else {
				const err = Math.abs(distance - gear.r - other.r);
				if (err <= 0.5) rims.push({gear, anchor: other, err});
			}
		}
	}
	axes.sort((a, b) => a.err - b.err);
	rims.sort((a, b) => a.err - b.err);
	for (const candidate of axes) {
		let anchor = candidate.anchor;
		for (const other of gears.items) {
			if (other === candidate.gear || Math.hypot(other.x - anchor.x, other.y - anchor.y) >= 1) continue;
			if (other.depth > anchor.depth) anchor = other;
		}
		gears.connect(anchor, candidate.gear, 'concentric');
	}
	for (const candidate of rims) gears.connect(candidate.anchor, candidate.gear, 'connected');
}

function gearEdgeBetween(a, b) {
	return a.neighbors.some(edge => edge.a === b || edge.b === b);
}

function gearBandHit(moved, set) {
	for (const gear of moved) {
		for (const other of gears.items) {
			if (set.has(other) || gearEdgeBetween(gear, other)) continue;
			const distance = Math.hypot(gear.x - other.x, gear.y - other.y);
			const low = (gear.rootR ?? gear.r) + (other.rootR ?? other.r) - 1;
			const high = (gear.outerR ?? gear.r) + (other.outerR ?? other.r) + 2;
			// the 1e-6 slack keeps a push that lands on `high` from re-hitting forever in fp
			if (distance >= low && distance < high - 1e-6) return {gear, other, distance, high};
		}
	}
	return null;
}

// t along unit (dx, dy) that lifts the pair from inside the band out to `high`; negative when the
// direction never clears (perpendicular miss)
function gearBandPush(gear, other, distance, dx, dy, high) {
	const vx = gear.x - other.x;
	const vy = gear.y - other.y;
	const along = vx * dx + vy * dy;
	const perpendicular = vx * vx + vy * vy - along * along;
	const disc = high * high - perpendicular;
	if (disc < 0) return -1;
	return -along + Math.sqrt(disc);
}

// an unconnected toothed pair inside the interleave band would grind through each other's teeth;
// push the moved set along its release offset (or straight away from the offender) until clear.
// returns how many pushes ran so the caller can re-resolve contacts the push disturbed.
function gearBandClear(moved, offX, offY) {
	if (gears.activeProfile === 'flat') return 0;
	const set = new Set(moved);
	let pushes = 0;
	for (let pass = 0; pass < 8; pass++) {
		const hit = gearBandHit(moved, set);
		if (!hit) return pushes;
		const {gear, other, distance, high} = hit;
		let dx = offX;
		let dy = offY;
		const length = Math.hypot(dx, dy);
		if (length < 1e-6) {
			dx = gear.x - other.x;
			dy = gear.y - other.y;
		} else {
			dx /= length;
			dy /= length;
		}
		let push = gearBandPush(gear, other, distance, dx, dy, high);
		if (!(push > 0)) {
			dx = (gear.x - other.x) / distance;
			dy = (gear.y - other.y) / distance;
			push = gearBandPush(gear, other, distance, dx, dy, high);
			if (!(push > 0)) return pushes;
		}
		for (const member of moved) {
			member.x += dx * push;
			member.y += dy * push;
		}
		pushes++;
	}
	return pushes || 1;
}

// release resolution for both Move flavours: re-seat or tear existing contacts, attach candidates
// by axis or rim, then push any unconnected interleave-band pair clear along the release offset;
// each nudge re-runs the pass so a pushed contact is never left loose
function gearRelink(moved, offX = 0, offY = 0) {
	for (let pass = 0; pass < 8; pass++) {
		gearResolve(moved);
		gearAttach(moved);
		if (gearBandClear(moved, offX, offY) === 0) return;
	}
	gearResolve(moved);
}

const gearSnapOut = {dx: 0, dy: 0, err: 0};

// Magnetic alignment is positional; it does not create a mechanical edge. `includeGroup` lets a
// single-gear Move test its former train partners, while group drags only probe outside members.
function gearSnapProbe(gear, tx, ty, threshold, includeGroup, out) {
	let axis = null, axisDist = Infinity;
	let contact = null, contactTarget = 0, contactErr = Infinity;
	for (const other of gears.items) {
		if (other === gear || !includeGroup && other.group === gear.group) continue;
		const dist = Math.hypot(tx - other.x, ty - other.y);
		if (dist < threshold && dist < axisDist) { axis = other; axisDist = dist; }
		if (dist > 1) {
			const err = Math.abs(dist - gear.r - other.r);
			if (err < threshold && err < contactErr) { contact = other; contactTarget = gear.r + other.r; contactErr = err; }
		}
	}
	out.dx = 0;
	out.dy = 0;
	out.err = Infinity;
	if (axis) {
		out.dx = axis.x - tx;
		out.dy = axis.y - ty;
		out.err = axisDist;
	} else if (contact) {
		const angle = Math.atan2(ty - contact.y, tx - contact.x);
		out.dx = contact.x + Math.cos(angle) * contactTarget - tx;
		out.dy = contact.y + Math.sin(angle) * contactTarget - ty;
		out.err = contactErr;
	}
	return out;
}

function gearSnapOffset(gear, tx, ty, threshold = 24, includeGroup = false) {
	const out = gearSnapProbe(gear, tx, ty, threshold, includeGroup, gearSnapOut);
	return {dx: out.dx, dy: out.dy};
}

// whole-group magnet: every member probes against gears outside the group and the tightest
// correction wins, so the dragged assembly seats on the first contact any member finds
function gearSnapGroup(group, dx, dy, threshold) {
	let bestX = 0, bestY = 0, bestErr = Infinity;
	for (const member of group.members) {
		const out = gearSnapProbe(member, member.x + dx, member.y + dy, threshold, false, gearSnapOut);
		if (out.err < bestErr) { bestErr = out.err; bestX = out.dx; bestY = out.dy; }
	}
	return {dx: bestX, dy: bestY};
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
