// owns: gear world simulation — layouts, links, kinematics, material, stats
// edit for: layout data, redistribution rates, flux injection

const WORLD = { w: 1120, h: 720 };
const TAU = Math.PI * 2;

const PALETTE = [
	{ name: 'Solar', hex: '#ffb35c', rgb: { r: 255, g: 168, b: 82 } },
	{ name: 'Aether', hex: '#5de2ff', rgb: { r: 82, g: 216, b: 255 } },
	{ name: 'Violet', hex: '#c39aff', rgb: { r: 190, g: 150, b: 255 } },
	{ name: 'Verdant', hex: '#79f0a9', rgb: { r: 110, g: 235, b: 160 } },
	{ name: 'Rose', hex: '#ff8fa8', rgb: { r: 255, g: 135, b: 168 } },
];

const COMPONENT_COLORS = ['#7fe4ff', '#ffc46b', '#c9a1ff', '#84f2b4', '#ff9bb1', '#9db9ff'];

const PARTICLE_POOL = 120;
let spawnCursor = 0;
let fluxClock = 0;

function hexToRgb(hex) {
	const v = hex.replace('#', '');
	return {
		r: parseInt(v.slice(0, 2), 16),
		g: parseInt(v.slice(2, 4), 16),
		b: parseInt(v.slice(4, 6), 16),
	};
}

const rgbSum = c => c.r + c.g + c.b;

// clamp material channels in place to a peak of 235
function clampMaterial(c) {
	const peak = Math.max(c.r, c.g, c.b, 1);
	if (peak <= 235) return;
	const f = 235 / peak;
	c.r *= f;
	c.g *= f;
	c.b *= f;
}

function rng(seed) {
	let s = seed >>> 0;
	return () => {
		s = (s * 1664525 + 1013904223) >>> 0;
		return s / 4294967296;
	};
}

function makeGear(id, x, y, r, jitter, rand) {
	return {
		id,
		x: x + (rand() - 0.5) * jitter,
		y: y + (rand() - 0.5) * jitter,
		r,
		teeth: Math.max(11, Math.min(32, Math.round(r / 6.4))),
		phase: rand() * TAU,
		ratio: 1,
		omega: 0,
		material: { r: 0, g: 0, b: 0 },
		z: id,
		component: 0,
		isRoot: false,
		flash: 0,
	};
}

function createWorld(layout) {
	const rand = rng(9137 + layout * 337);
	const g = [];
	const add = (x, y, r, jitter = 6) => g.push(makeGear(g.length + 1, x, y, r, jitter, rand));

	if (layout === 0) {
		// meshed cascade + concentric stack + overlapping cluster + isolated outliers
		add(232, 208, 92, 4);
		add(232 + 92 + 59 - 2, 220, 59, 4);
		add(232 + 92 + 59 + 59 + 40 - 6, 197, 40, 4);
		add(706, 186, 118, 3);
		add(706, 186, 66, 3);
		add(706, 186, 32, 3);
		add(452, 472, 94, 8);
		add(520, 458, 80, 8);
		add(612, 486, 63, 5);
		add(166, 544, 54, 5);
		add(921, 447, 79, 5);
		add(972, 248, 44, 5);
		add(353, 361, 34, 5);
	} else if (layout === 1) {
		// orrery: nested concentric systems with a few meshed bridges
		add(266, 350, 126, 3);
		add(266, 350, 76, 3);
		add(266, 350, 39, 3);
		add(678, 238, 112, 3);
		add(678, 238, 62, 3);
		add(863, 470, 107, 3);
		add(863, 470, 58, 3);
		add(430, 238, 55, 4);
		add(517, 238, 35, 4);
		add(486, 546, 62, 6);
		add(548, 530, 56, 6);
		add(142, 606, 42, 5);
	} else {
		// cascade: long mesh chains and heavy overlaps
		add(164, 176, 74, 4);
		add(164 + 74 + 52 - 2, 190, 52, 4);
		add(164 + 74 + 52 + 61 - 4, 176, 61, 4);
		add(434, 414, 88, 6);
		add(494, 400, 78, 6);
		add(551, 452, 66, 6);
		add(704, 178, 96, 4);
		add(704 + 96 + 43 - 2, 192, 43, 4);
		add(868, 493, 85, 5);
		add(936, 493, 68, 5);
		add(276, 578, 47, 5);
	}

	const links = computeLinks(g);
	const world = { gears: g, links, compOf: {}, roots: {}, freqs: {}, particles: [] };
	for (let i = 0; i < PARTICLE_POOL; i++) {
		world.particles.push({ x1: 0, y1: 0, x2: 0, y2: 0, t: 2, speed: 1, cr: 0, cg: 0, cb: 0 });
	}
	updateKinematics(world);
	// each mechanical family gets a gentle default tempo
	const comps = new Set(g.map(gear => world.compOf[gear.id]));
	const tempos = [0.16, -0.11, 0.23, -0.08, 0.13, 0.19];
	let i = 0;
	comps.forEach(c => {
		world.freqs[c] = tempos[i % tempos.length];
		world.roots[c] = g.find(gear => world.compOf[gear.id] === c).id;
		i++;
	});
	updateKinematics(world);
	fluxClock = 0;
	return world;
}

function intersectionRatio(a, b) {
	const d = Math.hypot(a.x - b.x, a.y - b.y);
	const R = Math.min(a.r, b.r);
	const r = Math.max(a.r, b.r);
	if (d >= R + r) return 0;
	if (d <= r - R) return 1;
	const part1 = R * R * Math.acos((d * d + R * R - r * r) / (2 * d * R));
	const part2 = r * r * Math.acos((d * d + r * r - R * R) / (2 * d * r));
	const part3 = 0.5 * Math.sqrt((-d + R + r) * (d + R - r) * (d - R + r) * (d + R + r));
	return (part1 + part2 - part3) / (Math.PI * R * R);
}

function computeLinks(gears) {
	const links = [];
	for (let i = 0; i < gears.length; i++) {
		for (let j = i + 1; j < gears.length; j++) {
			const a = gears[i];
			const b = gears[j];
			const d = Math.hypot(a.x - b.x, a.y - b.y);
			const sizeDiff = Math.abs(a.r - b.r) / Math.max(a.r, b.r);
			if (d < 7 && sizeDiff > 0.3) {
				links.push({ a: a.id, b: b.id, ga: a, gb: b, type: 'concentric', strength: sizeDiff });
			} else if (Math.abs(d - (a.r + b.r)) < 7) {
				links.push({ a: a.id, b: b.id, ga: a, gb: b, type: 'mesh', strength: Math.min(a.r / b.r, b.r / a.r) });
			} else if (d < a.r + b.r - 7 && d > Math.abs(a.r - b.r) + 4) {
				const ratio = intersectionRatio(a, b);
				if (ratio > 0.08) links.push({ a: a.id, b: b.id, ga: a, gb: b, type: 'overlap', strength: ratio });
			}
		}
	}
	return links;
}

// propagate rotation through meshed (opposite, by radius ratio) and concentric (same) links
function updateKinematics(world) {
	const { gears, links } = world;
	const compOf = {};
	const members = {};
	let comp = 0;
	for (const gear of gears) {
		if (compOf[gear.id] !== undefined) continue;
		const queue = [gear.id];
		compOf[gear.id] = comp;
		members[comp] = [];
		while (queue.length) {
			const id = queue.shift();
			members[comp].push(id);
			for (const link of links) {
				if (link.type === 'overlap') continue;
				const other = link.a === id ? link.b : link.b === id ? link.a : null;
				if (other !== null && compOf[other] === undefined) {
					compOf[other] = comp;
					queue.push(other);
				}
			}
		}
		comp++;
	}

	for (const gear of gears) {
		gear.component = compOf[gear.id];
		gear.ratio = 0;
		gear.isRoot = false;
	}

	for (let c = 0; c < comp; c++) {
		const ids = members[c];
		const root = world.roots[c] !== undefined && ids.includes(world.roots[c]) ? world.roots[c] : ids[0];
		world.roots[c] = root;
		if (world.freqs[c] === undefined) world.freqs[c] = 0.14;
		const ratios = { [root]: 1 };
		const queue = [root];
		while (queue.length) {
			const id = queue.shift();
			const g = gears.find(x => x.id === id);
			for (const link of links) {
				if (link.type === 'overlap') continue;
				const otherId = link.a === id ? link.b : link.b === id ? link.a : null;
				if (otherId === null || ratios[otherId] !== undefined) continue;
				const other = gears.find(x => x.id === otherId);
				ratios[otherId] = link.type === 'mesh' ? -ratios[id] * (g.r / other.r) : ratios[id];
				queue.push(otherId);
			}
		}
		for (const id of ids) {
			const gear = gears.find(x => x.id === id);
			gear.ratio = ratios[id] ?? 1;
			gear.isRoot = id === root;
			gear.omega = gear.ratio * world.freqs[c] * TAU;
		}
	}
	world.compOf = compOf;
}

// change the tempo of a gear, re-anchoring its mechanical family around it
function setFrequency(world, gearId, hz) {
	const g = world.gears.find(x => x.id === gearId);
	if (!g) return;
	world.roots[g.component] = gearId;
	world.freqs[g.component] = Math.max(-2.4, Math.min(2.4, hz));
	updateKinematics(world);
}

function spawnParticle(world, x1, y1, x2, y2, moved) {
	const p = world.particles[spawnCursor];
	spawnCursor = (spawnCursor + 1) % world.particles.length;
	p.x1 = x1;
	p.y1 = y1;
	p.x2 = x2;
	p.y2 = y2;
	p.t = 0;
	p.speed = 0.55 + Math.random() * 0.4;
	p.cr = moved.r;
	p.cg = moved.g;
	p.cb = moved.b;
}

function addMaterial(world, targetId, color, strength) {
	const target = world.gears.find(g => g.id === targetId);
	if (!target) return [];
	// empty overlapping gears receive an equal share: total colour amount is conserved
	const recipients = [target];
	const seen = new Set([targetId]);
	const queue = [targetId];
	while (queue.length) {
		const id = queue.shift();
		for (const link of world.links) {
			if (link.type !== 'overlap') continue;
			const otherId = link.a === id ? link.b : link.b === id ? link.a : null;
			if (otherId === null || seen.has(otherId)) continue;
			seen.add(otherId);
			const other = world.gears.find(g => g.id === otherId);
			if (rgbSum(other.material) < 3) {
				recipients.push(other);
				queue.push(otherId);
			}
		}
	}
	const f = strength / recipients.length;
	const moved = { r: color.r * f, g: color.g * f, b: color.b * f };
	for (const g of recipients) {
		g.material.r += moved.r;
		g.material.g += moved.g;
		g.material.b += moved.b;
		clampMaterial(g.material);
		g.flash = 1;
	}
	return recipients.map(g => g.id);
}

// slow diffusion between overlapping gears, favouring empty surfaces
function redistribute(world, dt) {
	const moved = { r: 0, g: 0, b: 0 };
	for (const link of world.links) {
		if (link.type !== 'overlap') continue;
		const a = link.ga;
		const b = link.gb;
		const sa = rgbSum(a.material);
		const sb = rgbSum(b.material);
		const diff = sa - sb;
		if (Math.abs(diff) < 6) continue;
		const from = diff > 0 ? a : b;
		const to = diff > 0 ? b : a;
		const total = rgbSum(from.material);
		if (total < 6) continue;
		const rate = rgbSum(to.material) < 3 ? 1.15 : 0.34;
		const fraction = Math.min(0.5, rate * dt * link.strength);
		moved.r = from.material.r * fraction;
		moved.g = from.material.g * fraction;
		moved.b = from.material.b * fraction;
		from.material.r -= moved.r;
		from.material.g -= moved.g;
		from.material.b -= moved.b;
		to.material.r += moved.r;
		to.material.g += moved.g;
		to.material.b += moved.b;
		to.flash = Math.max(to.flash, 0.35);
		if (moved.r + moved.g + moved.b > 1.2) spawnParticle(world, from.x, from.y, to.x, to.y, moved);
	}
}

function clearMaterial(world) {
	for (const g of world.gears) {
		g.material.r = 0;
		g.material.g = 0;
		g.material.b = 0;
		g.flash = 0;
	}
	for (const p of world.particles) p.t = 2;
}

// one simulation step: rotation, diffusion, particle aging, background flux
function stepWorld(world, dt, settings) {
	for (const g of world.gears) {
		g.phase += g.omega * dt;
		if (g.flash > 0) g.flash = Math.max(0, g.flash - dt * 1.5);
	}
	redistribute(world, dt);
	for (const p of world.particles) {
		if (p.t > 1) continue;
		p.t += dt * p.speed;
		if (p.t >= 1.05) p.t = 2;
	}
	if (!settings.flux) return;
	fluxClock += dt;
	if (fluxClock <= 1.5) return;
	fluxClock = 0;
	// low-material gears absorb a periodic hidden-flux charge
	let count = 0;
	for (const g of world.gears) if (rgbSum(g.material) < 20) count++;
	if (!count) return;
	let pick = Math.floor(Math.random() * count);
	for (const g of world.gears) {
		if (rgbSum(g.material) >= 20) continue;
		if (pick-- > 0) continue;
		g.material.r += 3;
		g.material.g += 11;
		g.material.b += 16;
		g.flash = 0.6;
		return;
	}
}

function getStats(world) {
	const unique = type => {
		const seen = new Set();
		for (const l of world.links) {
			if (l.type === type) {
				seen.add(l.a);
				seen.add(l.b);
			}
		}
		return seen.size;
	};
	let total = 0;
	let radiusSum = 0;
	let speedSum = 0;
	for (const g of world.gears) {
		total += rgbSum(g.material);
		radiusSum += g.r;
		speedSum += Math.abs(g.omega) / TAU;
	}
	return {
		meshPairs: world.links.filter(l => l.type === 'mesh').length,
		concentricPairs: world.links.filter(l => l.type === 'concentric').length,
		overlapPairs: world.links.filter(l => l.type === 'overlap').length,
		meshGears: unique('mesh'),
		concentricGears: unique('concentric'),
		overlapGears: unique('overlap'),
		avgSize: radiusSum / world.gears.length,
		avgSpeed: speedSum / world.gears.length,
		totalMaterial: total,
		components: new Set(Object.values(world.compOf)).size,
	};
}

function hitTest(world, x, y) {
	let best = null;
	for (const gear of world.gears) {
		if (Math.hypot(gear.x - x, gear.y - y) <= gear.r * 1.02) {
			if (!best || gear.z >= best.z) best = gear;
		}
	}
	return best;
}

function nearestGear(world, x, y, maxDistance = 190) {
	let best = null;
	let bestD = maxDistance;
	for (const gear of world.gears) {
		const d = Math.max(0, Math.hypot(gear.x - x, gear.y - y) - gear.r);
		if (d < bestD) {
			best = gear;
			bestD = d;
		}
	}
	return best;
}
