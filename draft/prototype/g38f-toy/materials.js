// owns: alchemical material data and colour composition of a gear inventory
// edit for: material list, colours, composition math

const ALCHEMICAL_MATERIALS = [
	{
		id: 'aether',
		name: 'Arcane Aether',
		color: '#00f0ff',
		rgb: [0, 240, 255],
		description: 'Pure flowing mana essence. Accelerates kinematic phase and permeates glass surfaces.',
		magicSchool: 'Transmutation',
		glow: 'rgba(0, 240, 255, 0.8)',
		viscosity: 0.9,
		symbol: '☿',
	},
	{
		id: 'brimstone',
		name: 'Solar Brimstone',
		color: '#ff7b00',
		rgb: [255, 123, 0],
		description: 'Thermo-catalytic flux. Imparts rotational inertia and sparks energy at contact rims.',
		magicSchool: 'Pyromancy',
		glow: 'rgba(255, 123, 0, 0.85)',
		viscosity: 0.65,
		symbol: '🜍',
	},
	{
		id: 'vitriol',
		name: 'Emerald Vitriol',
		color: '#00ff88',
		rgb: [0, 255, 136],
		description: 'Organic catalyst fluid. Synthesizes material growth across overlapping boundaries.',
		magicSchool: 'Alchemy',
		glow: 'rgba(0, 255, 136, 0.8)',
		viscosity: 0.75,
		symbol: '🜊',
	},
	{
		id: 'amethyst',
		name: 'Astral Amethyst',
		color: '#b84dff',
		rgb: [184, 77, 255],
		description: 'Harmonic resonance crystal dust. Balances gear ratios and concentrates celestial ley.',
		magicSchool: 'Divination',
		glow: 'rgba(184, 77, 255, 0.85)',
		viscosity: 0.5,
		symbol: '☽',
	},
	{
		id: 'cinnabar',
		name: 'Crimson Cinnabar',
		color: '#ff2664',
		rgb: [255, 38, 100],
		description: 'Heavy mercuric spirit. Locks phase relationships and creates additive radiant flares.',
		magicSchool: 'Enchantment',
		glow: 'rgba(255, 38, 100, 0.85)',
		viscosity: 0.8,
		symbol: '🜛',
	},
	{
		id: 'quicksilver',
		name: 'Quicksilver Argent',
		color: '#e2f0ff',
		rgb: [226, 240, 255],
		description: 'Prismatic liquid metal. Equalizes pressure across all connected meshed gears.',
		magicSchool: 'Chronurgy',
		glow: 'rgba(226, 240, 255, 0.9)',
		viscosity: 1.0,
		symbol: '☿',
	},
];

const MATERIAL_MAP = new Map(ALCHEMICAL_MATERIALS.map(m => [m.id, m]));

// blends stored materials into `out` {r,g,b,total,dominant} — caller owns the object, so the render loop never allocates
function composeMaterials(materials, out) {
	out.total = 0;
	out.r = 0;
	out.g = 0;
	out.b = 0;
	out.dominant = null;
	let maxAmount = 0;
	for (const id in materials) {
		const amount = materials[id];
		if (amount <= 0.001) continue;
		const mat = MATERIAL_MAP.get(id);
		if (!mat) continue;
		out.total += amount;
		out.r += mat.rgb[0] * amount;
		out.g += mat.rgb[1] * amount;
		out.b += mat.rgb[2] * amount;
		if (amount > maxAmount) {
			maxAmount = amount;
			out.dominant = mat;
		}
	}
	if (out.total > 0) {
		const norm = Math.max(1, out.total * 0.75);
		out.r = Math.min(255, Math.round(out.r / norm));
		out.g = Math.min(255, Math.round(out.g / norm));
		out.b = Math.min(255, Math.round(out.b / norm));
	}
	return out;
}

function hasStoredMaterial(gear) {
	for (const id in gear.materials) {
		if (gear.materials[id] > 0.05) return true;
	}
	return false;
}
