// owns: gear relationship analysis, kinematics propagation, material diffusion, snapping
// edit for: relationship tolerances, propagation rules, diffusion rates

const MESH_TOLERANCE = 8;
const CONCENTRIC_MAX_DIST = 8;
const CONCENTRIC_MIN_SIZE_DIFF = 0.3;

function getGearRelationship(g1, g2) {
	const dx = g2.x - g1.x;
	const dy = g2.y - g1.y;
	const dist = Math.sqrt(dx * dx + dy * dy);
	const r1 = g1.radius;
	const r2 = g2.radius;
	const maxR = Math.max(r1, r2);
	const minR = Math.min(r1, r2);
	const sizeDiff = (maxR - minR) / maxR;

	// concentric: centers aligned and >30% size difference
	if (dist <= CONCENTRIC_MAX_DIST && sizeDiff >= CONCENTRIC_MIN_SIZE_DIFF) {
		return { gear1Id: g1.id, gear2Id: g2.id, g1, g2, type: 'concentric', dist, ratio: 1, targetDist: 0 };
	}

	// mesh: rims touch within tolerance
	const touchDist = r1 + r2;
	if (Math.abs(dist - touchDist) <= MESH_TOLERANCE) {
		const nx = dist > 0.001 ? dx / dist : 1;
		const ny = dist > 0.001 ? dy / dist : 0;
		return {
			gear1Id: g1.id, gear2Id: g2.id, g1, g2,
			type: 'mesh', dist, targetDist: touchDist, ratio: -(r1 / r2),
			touchPoint: { x: g1.x + nx * r1, y: g1.y + ny * r1 },
		};
	}

	// overlap: circles intersect but rims are not in contact
	if (dist < touchDist - MESH_TOLERANCE && dist > 1) {
		return {
			gear1Id: g1.id, gear2Id: g2.id, g1, g2,
			type: 'overlap', dist,
			overlapArea: calculateCircleOverlapArea(r1, r2, dist),
		};
	}

	return { gear1Id: g1.id, gear2Id: g2.id, g1, g2, type: 'none', dist };
}

function calculateCircleOverlapArea(r1, r2, d) {
	if (d >= r1 + r2) return 0;
	if (d <= Math.abs(r1 - r2)) {
		const min = Math.min(r1, r2);
		return Math.PI * min * min;
	}
	const r1Sq = r1 * r1;
	const r2Sq = r2 * r2;
	const alpha = 2 * Math.acos(Math.max(-1, Math.min(1, (d * d + r1Sq - r2Sq) / (2 * d * r1))));
	const beta = 2 * Math.acos(Math.max(-1, Math.min(1, (d * d + r2Sq - r1Sq) / (2 * d * r2))));
	const area1 = 0.5 * r1Sq * (alpha - Math.sin(alpha));
	const area2 = 0.5 * r2Sq * (beta - Math.sin(beta));
	return Math.max(0, area1 + area2);
}

// pair analysis + global stats; relationships carry direct gear refs so hot paths skip map lookups
function analyzeGearSystem(gears) {
	const relationships = [];
	let overlappedPairs = 0;
	let connectedPairs = 0;
	let concentricPairs = 0;
	let totalRadius = 0;
	let totalSpeed = 0;
	let totalMaterial = 0;

	for (let i = 0; i < gears.length; i++) {
		const g1 = gears[i];
		totalRadius += g1.radius;
		totalSpeed += Math.abs(g1.freq);
		for (const id in g1.materials) totalMaterial += g1.materials[id];

		for (let j = i + 1; j < gears.length; j++) {
			const rel = getGearRelationship(g1, gears[j]);
			if (rel.type === 'none') continue;
			relationships.push(rel);
			if (rel.type === 'overlap') overlappedPairs++;
			if (rel.type === 'mesh') connectedPairs++;
			if (rel.type === 'concentric') concentricPairs++;
		}
	}

	const n = gears.length || 1;
	const stats = {
		totalGears: gears.length,
		overlappedCount: overlappedPairs,
		connectedCount: connectedPairs,
		concentricCount: concentricPairs,
		averageSize: Math.round(totalRadius / n),
		averageSpeed: Number((totalSpeed / n).toFixed(2)),
		totalMaterialStored: Number(totalMaterial.toFixed(2)),
	};
	return { relationships, stats };
}

// drives connected/concentric chains from driverId (or any non-zero gear) — mutates freqs in place
function propagateKinematics(gears, relationships, driverId) {
	const adjacency = new Map();
	for (const g of gears) adjacency.set(g.id, []);

	for (const rel of relationships) {
		if (rel.type === 'mesh') {
			adjacency.get(rel.gear1Id).push({ gear: rel.g2, ratio: -(rel.g1.radius / rel.g2.radius) });
			adjacency.get(rel.gear2Id).push({ gear: rel.g1, ratio: -(rel.g2.radius / rel.g1.radius) });
		} else if (rel.type === 'concentric') {
			adjacency.get(rel.gear1Id).push({ gear: rel.g2, ratio: 1 });
			adjacency.get(rel.gear2Id).push({ gear: rel.g1, ratio: 1 });
		}
	}

	const visited = new Set();
	const drivers = [];
	if (driverId) drivers.push(driverId);
	for (const g of gears) {
		if (g.isDriver && !drivers.includes(g.id)) drivers.push(g.id);
	}
	for (const g of gears) {
		if (Math.abs(g.freq) > 0.001 && !drivers.includes(g.id)) drivers.push(g.id);
	}

	for (const startId of drivers) {
		if (visited.has(startId)) continue;
		const startGear = gears.find(g => g.id === startId);
		if (!startGear) continue;
		visited.add(startId);
		const queue = [{ gear: startGear, speed: startGear.freq }];
		while (queue.length) {
			const { gear, speed } = queue.shift();
			for (const edge of adjacency.get(gear.id)) {
				if (visited.has(edge.gear.id)) continue;
				const calculatedFreq = speed * edge.ratio;
				edge.gear.freq = calculatedFreq;
				visited.add(edge.gear.id);
				queue.push({ gear: edge.gear, speed: calculatedFreq });
			}
		}
	}
}

// diffusion across overlapping gears; conserves total amount so additive overlap keeps brightness stable
function redistributeMaterials(gears, relationships, dt, fluxSpeedMultiplier) {
	if (dt <= 0) return;
	const flux = 80 * fluxSpeedMultiplier;

	for (const rel of relationships) {
		if (rel.type !== 'overlap') continue;
		const g1 = rel.g1;
		const g2 = rel.g2;
		const area1 = Math.PI * g1.radius * g1.radius;
		const area2 = Math.PI * g2.radius * g2.radius;
		const overlapRatio = Math.min(1, (rel.overlapArea || 100) / Math.min(area1, area2));
		// active rotation stirs and speeds up transfer
		const kFlux = flux * (1 + 0.3 * (Math.abs(g1.freq) + Math.abs(g2.freq))) * overlapRatio * dt;

		for (const key in g1.materials) {
			transferMaterial(g1, g2, key, area1, area2, kFlux);
		}
		for (const key in g2.materials) {
			if (key in g1.materials) continue;
			transferMaterial(g2, g1, key, area2, area1, kFlux);
		}
	}
}

function transferMaterial(from, to, key, fromArea, toArea, kFlux) {
	const amtFrom = from.materials[key] || 0;
	const amtTo = to.materials[key] || 0;
	if (amtFrom <= 0.0001 && amtTo <= 0.0001) return;

	// flux follows the concentration gradient, clamped so it never inverts or overdraws
	const gradient = amtFrom / fromArea - amtTo / toArea;
	if (Math.abs(gradient) < 1e-8) return;
	let transfer = gradient * kFlux;
	transfer = transfer > 0 ? Math.min(transfer, amtFrom * 0.5) : Math.max(transfer, -amtTo * 0.5);

	from.materials[key] = Math.max(0, amtFrom - transfer);
	to.materials[key] = Math.max(0, amtTo + transfer);
	if (from.materials[key] < 0.0005) delete from.materials[key];
	if (to.materials[key] < 0.0005) delete to.materials[key];
}

function snapToMesh(dragged, target) {
	const dx = dragged.x - target.x;
	const dy = dragged.y - target.y;
	const dist = Math.sqrt(dx * dx + dy * dy);
	const targetDist = dragged.radius + target.radius;
	if (dist < 0.001) return { x: target.x + targetDist, y: target.y };
	return { x: target.x + (dx / dist) * targetDist, y: target.y + (dy / dist) * targetDist };
}

function snapToConcentric(dragged, target) {
	const maxR = Math.max(dragged.radius, target.radius);
	const minR = Math.min(dragged.radius, target.radius);
	if ((maxR - minR) / maxR < CONCENTRIC_MIN_SIZE_DIFF) return null;
	return { x: target.x, y: target.y };
}
