// owns: built-in preset catalog, partial/full scene application and random settings
// edit for: built-in mode presets, Composition vs Settings loading and Random settings
const presetPalette = ['#3dff9a', '#3d9aff', '#ff5a3d', '#ffd23d', '#c93dff', '#ff3d9a'];

const presetBase = {
	id: 'base',
	name: 'Default study',
	description: 'Dense glass gears, six animated brushes and level ink.',
	builtin: true,
	hasComposition: true,
	hasSettings: true,
	composition: {
		seed: 34821, placement: 'dense', grouping: 0.8,
		countConnected: 9, countConcentric: 8, countOverlapped: 12,
		radiusAvg: 110, radiusSpread: 0.55, living: []
	},
	settings: {
		gears: {profile: 'flat', toothModule: 6, toothAngle: 20, speedAvg: 0.35, speedSpread: 0.8},
		particles: {mode: 'off', layers: 'top', mass: true, friction: true, countPerStamp: 12, limit: 2000, lifetime: 20, combine: false, recycle: true},
		ink: {redistMode: 'level', transferRate: 0.5, fadeHalfLife: 0, brushMix: 'add', brushCap: true, rimTrickle: false, gearColor: false, recolorRate: 0.25, recolorKeep: false},
		render: {glass: true, notch: true, fillFlash: false, links: 'rims', toneMap: 'hue', exposure: 1.6},
		sound: {volume: 0.6, instrument: 'mechanical'},
		sim: {timeScale: 1, resumeScale: 1},
		tools: {
			active: 'brush', slot: 0, autoFlow: true, palette: presetPalette.slice(),
			slots: [
				{size: 40, flow: 0.02, falloff: 'cone', animate: true, color: '#3dff9a', timeline: {segments: [{duration: 400, sizeStart: 40, sizeEnd: 40, color: 0}, {duration: 400, sizeStart: 40, sizeEnd: 40, color: 0}]}},
				{size: 44, flow: 0.025, falloff: 'flat', animate: true, color: '#3d9aff', timeline: {segments: [{duration: 400, sizeStart: 44, sizeEnd: 44, color: 1}, {duration: 400, sizeStart: 44, sizeEnd: 44, color: null}]}},
				{size: 46, flow: 0.02, falloff: 'cone', animate: true, color: '#ff5a3d', timeline: {segments: [{duration: 400, sizeStart: 12, sizeEnd: 46, color: 2}, {duration: 400, sizeStart: 46, sizeEnd: 80, color: 2}]}},
				{size: 45, flow: 0.02, falloff: 'cone', animate: true, color: '#ffd23d', timeline: {segments: [{duration: 450, sizeStart: 15, sizeEnd: 75, color: 3}, {duration: 450, sizeStart: 75, sizeEnd: 15, color: 3}]}},
				{size: 45, flow: 0.025, falloff: 'flat', animate: true, color: '#c93dff', timeline: {segments: [{duration: 350, sizeStart: 80, sizeEnd: 45, color: 4}, {duration: 350, sizeStart: 45, sizeEnd: 10, color: 4}]}},
				{size: 48, flow: 0.02, falloff: 'cone', animate: true, color: '#ff3d9a', timeline: {segments: [{duration: 350, sizeStart: 15, sizeEnd: 75, color: 5}, {duration: 250, sizeStart: 75, sizeEnd: 30, color: 5}, {duration: 300, sizeStart: 30, sizeEnd: 60, color: 5}]}}
			]
		}
	}
};

function presetLiving(slot, x, y, target, overrides = {}) {
	const base = presetBase.settings.tools.slots[slot];
	return {
		size: base.size, flow: base.flow, falloff: base.falloff, animate: base.animate,
		color: base.color, timeline: {segments: base.timeline.segments.map(segment => ({...segment}))},
		x, y, target, ...overrides
	};
}

const presetBuiltins = [
	presetBase,
	{
		id: 'teeth-trickle', name: 'Toothed rim trickle', builtin: true,
		description: 'Toothed rims carry ink slowly along their edges.',
		composition: {seed: 18427, placement: 'dense', grouping: 0.85, countConnected: 11, countConcentric: 3, countOverlapped: 2, radiusAvg: 84, radiusSpread: 0.5,
			living: [presetLiving(2, 40, -10, 1), presetLiving(1, 112, 114, 3), presetLiving(0, 128, -94, 5)]},
		settings: {gears: {profile: 'teeth', toothModule: 6, toothAngle: 20, speedAvg: 0.52, speedSpread: 0.5},
			ink: {redistMode: 'level', transferRate: 0.22, fadeHalfLife: 2.5, rimTrickle: true, brushCap: false},
			render: {links: 'rims', exposure: 1.7}, tools: {active: 'living', slot: 2}}
	},
	{
		id: 'color-swap', name: 'Gear color swap', builtin: true,
		description: 'Overlapping gears trade color on contact; fill to retint.',
		composition: {seed: 49213, placement: 'dense', grouping: 0.7, countConnected: 8, countConcentric: 5, countOverlapped: 7, radiusAvg: 92, radiusSpread: 0.5,
			tints: [[1, [61, 255, 154]], [3, [255, 122, 61]], [5, [61, 154, 255]], [8, [255, 210, 61]], [11, [255, 61, 154]], [14, [168, 255, 61]]],
			living: [presetLiving(0, 42, 18, 1), presetLiving(1, -122, 248, 11), presetLiving(3, 132, 192, 14)]},
		settings: {gears: {profile: 'sine', toothModule: 6, toothAngle: 22, speedAvg: 0.48, speedSpread: 0.65},
			ink: {redistMode: 'swap', transferRate: 0.32, fadeHalfLife: 0, gearColor: true, recolorRate: 0.45, recolorKeep: true, brushCap: true},
			render: {fillFlash: true, exposure: 1.6}, tools: {active: 'fill', slot: 0}}
	},
	{
		id: 'empty-cascade', name: 'Empty-gear cascade', builtin: true,
		description: 'Ink drains into empty gears and trickles down the rims.',
		composition: {seed: 62041, placement: 'dense', grouping: 0.8, countConnected: 8, countConcentric: 4, countOverlapped: 8, radiusAvg: 90, radiusSpread: 0.6,
			living: [presetLiving(2, 52, 0, 1, {flow: 0.035}), presetLiving(4, -44, 18, 1)]},
		settings: {gears: {profile: 'flat', speedAvg: 0.58, speedSpread: 0.75},
			ink: {redistMode: 'empty', transferRate: 0.28, fadeHalfLife: 2, rimTrickle: true, brushCap: false},
			render: {toneMap: 'reinhard', exposure: 1.85}, tools: {active: 'living', slot: 2}}
	},
	{
		id: 'free-particles', name: 'Free particle drift', builtin: true,
		description: 'Loose grains drift and merge between overlapping gears.',
		composition: {seed: 73519, placement: 'dense', grouping: 0.75, countConnected: 9, countConcentric: 4, countOverlapped: 6, radiusAvg: 86, radiusSpread: 0.55,
			living: [presetLiving(1, 46, -12, 1), presetLiving(3, 148, 8, 2), presetLiving(5, -166, -6, 4)]},
		settings: {gears: {profile: 'triangles', toothModule: 6, toothAngle: 24, speedAvg: 0.55, speedSpread: 0.7},
			particles: {mode: 'free', layers: 'random', mass: true, friction: true, countPerStamp: 16, limit: 2400, lifetime: 24, combine: true, recycle: true},
			ink: {gearColor: false, brushCap: false}, render: {glass: true, links: 'rims', exposure: 1.6}, tools: {active: 'brush', slot: 1}}
	},
	{
		id: 'gravity-wells', name: 'Gravity wells', builtin: true,
		description: 'Falling grains pool in slow wells under solid gears.',
		composition: {seed: 91408, placement: 'classic', grouping: 0.4, countConnected: 6, countConcentric: 3, countOverlapped: 4, radiusAvg: 82, radiusSpread: 0.65,
			living: [presetLiving(0, 54, 0, 1), presetLiving(2, -102, 212, 4), presetLiving(4, -134, 76, 7)]},
		settings: {gears: {profile: 'flat', speedAvg: 0.68, speedSpread: 0.8},
			particles: {mode: 'gravity', layers: 'top', mass: true, friction: false, countPerStamp: 14, limit: 2600, lifetime: 30, combine: false, recycle: true},
			render: {glass: true, notch: true, links: 'rims+axes', exposure: 1.55}, tools: {active: 'living', slot: 0}}
	},
	{
		id: 'solid-cover', name: 'Opaque poster', builtin: true,
		description: 'Opaque poster discs with flat, chalky coverage.',
		composition: {seed: 27654, placement: 'dense', grouping: 0.6, countConnected: 7, countConcentric: 6, countOverlapped: 5, radiusAvg: 96, radiusSpread: 0.5,
			living: [presetLiving(4, 36, 10, 1), presetLiving(1, 38, -152, 2), presetLiving(2, -84, -64, 3)]},
		settings: {gears: {profile: 'flat', speedAvg: 0.36, speedSpread: 0.55},
			ink: {redistMode: 'level', transferRate: 0.14, fadeHalfLife: 0, brushMix: 'cover', brushCap: true},
			render: {glass: false, notch: true, toneMap: 'clamp', exposure: 1.15},
			tools: {active: 'brush', slot: 4, palette: ['#f94144', '#f8961e', '#f9c74f', '#90be6d', '#43aa8b', '#577590']}}
	},
	{
		id: 'color-drone', name: 'Chromatic drone', builtin: true,
		description: 'Sine gears hum color through a gentle trickle.',
		composition: {seed: 55102, placement: 'dense', grouping: 0.9, countConnected: 10, countConcentric: 4, countOverlapped: 5, radiusAvg: 86, radiusSpread: 0.5,
			living: [presetLiving(3, 38, -14, 1), presetLiving(5, 84, -98, 2), presetLiving(0, 130, 68, 3)]},
		settings: {gears: {profile: 'sine', toothModule: 5.5, toothAngle: 20, speedAvg: 0.44, speedSpread: 0.5},
			ink: {redistMode: 'level', transferRate: 0.2, fadeHalfLife: 1.5, rimTrickle: true, brushCap: false},
			render: {glass: true, links: 'rims', toneMap: 'hue', exposure: 1.75},
			sound: {volume: 0.4, instrument: 'color'}, tools: {active: 'living', slot: 3}}
	},
	{
		id: 'undertow', name: 'Undertow', builtin: true,
		description: 'Slow teal currents drift beneath a heavy glassy surface.',
		composition: {seed: 41703, placement: 'dense', grouping: 0.8, countConnected: 9, countConcentric: 6, countOverlapped: 8, radiusAvg: 100, radiusSpread: 0.55,
			living: [presetLiving(0, 35, -10, 1, {color: '#79d0bd'}), presetLiving(1, 112, -55, 2, {color: '#477f8c'}), presetLiving(3, -125, -9, 4, {color: '#947fb5'})]},
		settings: {gears: {profile: 'flat', speedAvg: 0.4, speedSpread: 0.3},
			ink: {redistMode: 'level', transferRate: 0.4, fadeHalfLife: 3, brushMix: 'add', brushCap: true},
			render: {links: 'rims', toneMap: 'reinhard', exposure: 1.5},
			sound: {volume: 0.55, instrument: 'mechanical'},
			tools: {active: 'living', slot: 0, palette: ['#79d0bd', '#477f8c', '#d5b58a', '#947fb5', '#d2fff3', '#0b2529']}}
	},
	{
		id: 'veil', name: 'Veil', builtin: true,
		description: 'A warm veil settles over gently undulating sine gears.',
		composition: {seed: 30917, placement: 'dense', grouping: 0.7, countConnected: 7, countConcentric: 5, countOverlapped: 6, radiusAvg: 96, radiusSpread: 0.5,
			living: [presetLiving(1, 30, 15, 1, {color: '#a46358'}), presetLiving(2, 24, 145, 2, {color: '#e2c892'}), presetLiving(4, -91, 85, 4, {color: '#ffe6c7'})]},
		settings: {gears: {profile: 'sine', toothModule: 6, toothAngle: 20, speedAvg: 0.1, speedSpread: 0.4},
			ink: {redistMode: 'level', transferRate: 0.3, fadeHalfLife: 2.5, brushMix: 'add', brushCap: true},
			render: {links: 'rims', toneMap: 'hue', exposure: 1.45},
			sound: {volume: 0.45, instrument: 'mechanical'},
			tools: {active: 'living', slot: 1, palette: ['#e2a273', '#a46358', '#e2c892', '#668d91', '#ffe6c7', '#2b1716']}}
	},
	{
		id: 'bloom', name: 'Bloom', builtin: true,
		description: 'Fast violet ridges flash and bloom along toothed rims.',
		composition: {seed: 60812, placement: 'dense', grouping: 0.85, countConnected: 10, countConcentric: 6, countOverlapped: 8, radiusAvg: 104, radiusSpread: 0.6,
			living: [presetLiving(2, 50, -30, 1, {color: '#80c7cf'}), presetLiving(3, 139, 100, 2, {color: '#d29ac2'}), presetLiving(0, -116, -128, 5, {color: '#aa9bec'})]},
		settings: {gears: {profile: 'teeth', toothModule: 6, toothAngle: 20, speedAvg: 0.6, speedSpread: 0.15},
			ink: {redistMode: 'level', transferRate: 0.24, fadeHalfLife: 1.5, rimTrickle: true, brushMix: 'add', brushCap: false},
			render: {fillFlash: true, links: 'rims', toneMap: 'hue', exposure: 1.75},
			sound: {volume: 0.6, instrument: 'mechanical'},
			tools: {active: 'living', slot: 2, palette: ['#aa9bec', '#6862a5', '#80c7cf', '#d29ac2', '#e5ddff', '#19152e']}}
	},
	{
		id: 'dust', name: 'Dust', builtin: true,
		description: 'Fine moss-colored dust settles over small triangular teeth.',
		composition: {seed: 88231, placement: 'dense', grouping: 0.75, countConnected: 9, countConcentric: 5, countOverlapped: 7, radiusAvg: 76, radiusSpread: 0.6,
			living: [presetLiving(0, 30, 15, 1, {color: '#a8ba7b'}), presetLiving(3, -61, 155, 4, {color: '#809e99'}), presetLiving(4, 114, 90, 5, {color: '#eff5cf'})]},
		settings: {gears: {profile: 'triangles', toothModule: 6, toothAngle: 20, speedAvg: 0.3, speedSpread: 0.3},
			ink: {redistMode: 'level', transferRate: 0.15, fadeHalfLife: 2, brushMix: 'add', brushCap: true},
			render: {links: 'off', toneMap: 'clamp', exposure: 1.35},
			sound: {volume: 0.5, instrument: 'mechanical'},
			tools: {active: 'living', slot: 0, palette: ['#a8ba7b', '#628668', '#d0b97c', '#809e99', '#eff5cf', '#182419']}}
	}
];

const presetCompKeys = ['seed', 'placement', 'grouping', 'countConnected', 'countConcentric', 'countOverlapped', 'radiusAvg', 'radiusSpread'];
const presetGearSettingKeys = ['profile', 'toothModule', 'toothAngle', 'speedAvg', 'speedSpread'];

function presetIoRef() {
	return typeof presetIo !== 'undefined' ? presetIo : require('./preset-io').presetIo;
}

function presetCloneBrush(brush) {
	return {size: brush.size, flow: brush.flow, falloff: brush.falloff, animate: brush.animate,
		color: brush.color, timeline: {segments: brush.timeline.segments.map(segment => ({...segment}))}};
}

function presetMergeDefaults(raw) {
	const hasComposition = Boolean(raw.composition && typeof raw.composition === 'object');
	const hasSettings = Boolean(raw.settings && typeof raw.settings === 'object');
	const comp = raw.composition || {};
	const set = raw.settings || {};
	const palette = Array.isArray(set.tools?.palette) ? set.tools.palette.map(color => color.toLowerCase()) : presetBase.settings.tools.palette.slice();
	const rawSlots = Array.isArray(set.tools?.slots) ? set.tools.slots : presetBase.settings.tools.slots;
	const slots = rawSlots.map((slot, index) => {
		const copy = presetCloneBrush(slot);
		if (!Array.isArray(set.tools?.slots) && Array.isArray(set.tools?.palette) && palette[index]) copy.color = palette[index];
		return copy;
	});
	return {
		id: typeof raw.id === 'string' && raw.id ? raw.id : 'custom',
		name: typeof raw.name === 'string' && raw.name ? raw.name : 'Custom preset',
		description: typeof raw.description === 'string' ? raw.description : '',
		builtin: Boolean(raw.builtin),
		hasComposition,
		hasSettings,
		composition: {
			seed: comp.seed ?? presetBase.composition.seed,
			placement: comp.placement ?? presetBase.composition.placement,
			grouping: comp.grouping ?? presetBase.composition.grouping,
			countConnected: comp.countConnected ?? presetBase.composition.countConnected,
			countConcentric: comp.countConcentric ?? presetBase.composition.countConcentric,
			countOverlapped: comp.countOverlapped ?? presetBase.composition.countOverlapped,
			radiusAvg: comp.radiusAvg ?? presetBase.composition.radiusAvg,
			radiusSpread: comp.radiusSpread ?? presetBase.composition.radiusSpread,
			...(comp.camera ? {camera: {...comp.camera}} : {}),
			...(comp.gears ? {gears: JSON.parse(JSON.stringify(comp.gears))} : {}),
			...(comp.tints ? {tints: comp.tints.map(([id, rgb]) => [id, rgb.slice()])} : {}),
			living: Array.isArray(comp.living) ? comp.living.map(source => ({...presetCloneBrush(source), x: source.x, y: source.y, target: source.target ?? null})) : []
		},
		settings: {
			gears: {...presetBase.settings.gears, ...set.gears},
			particles: {...presetBase.settings.particles, ...set.particles},
			ink: {...presetBase.settings.ink, ...set.ink},
			render: {...presetBase.settings.render, ...set.render},
			sound: {...presetBase.settings.sound, ...set.sound},
			sim: {...presetBase.settings.sim, ...set.sim},
			tools: {active: set.tools?.active ?? presetBase.settings.tools.active, slot: set.tools?.slot ?? presetBase.settings.tools.slot,
				autoFlow: set.tools?.autoFlow ?? presetBase.settings.tools.autoFlow, palette, slots}
		}
	};
}

// builds deterministic gears without mutating live scene state or rasterizing full 160x160 masks
function presetBuildGears(gearConfig, tints = null) {
	const saved = {
		placement: gears.placement, profile: gears.profile,
		activeProfile: gears.activeProfile, activeModule: gears.activeModule, activeAngle: gears.activeAngle,
		applyPending: gears.applyPending, items: gears.items, groups: gears.groups,
		links: gears.links, cycles: gears.cycles, actual: {...gears.actual}, onGroupMoved: gears.onGroupMoved
	};
	for (const key of Object.keys(gearRanges)) saved[key] = gears[key];
	const gearSettings = {...presetBase.composition, ...presetBase.settings.gears, ...gearConfig};
	const hadInk = typeof ink !== 'undefined' && ink;
	const savedTex = hadInk ? ink.tex : undefined;
	try {
		if (hadInk) ink.tex = 1;
		else globalThis.ink = {tex: 1};
		gears.onGroupMoved = null;
		gears.profile = gearSettings.profile;
		gears.placement = gearSettings.placement ?? 'dense';
		for (const key of Object.keys(gearRanges)) gears[key] = gearSettings[key];
		gears.regenerate();
		if (tints) {
			const tintMap = new Map(tints);
			for (const item of gears.items) {
				if (tintMap.has(item.id)) gears.setTint(item, tintMap.get(item.id).map(channel => channel / 255));
			}
		}
		return gears.snapshot();
	} finally {
		if (hadInk) ink.tex = savedTex;
		else delete globalThis.ink;
		Object.assign(gears, saved);
	}
}

function presetSceneFit(builtGears) {
	if (typeof camera.fitBounds !== 'function') return {x: camera.x, y: camera.y, scale: camera.scale};
	return camera.fitBounds(builtGears.items.map(item => ({
		x: item.x, y: item.y, r: item.r,
		outerR: builtGears.profile === 'flat' || !item.teeth ? item.r : gears.bounds(builtGears.profile, item.r, builtGears.toothModule, builtGears.toothAngle).outerR
	})));
}

function presetToScene(preset) {
	const normalized = preset.settings && preset.composition ? preset : presetMergeDefaults(preset);
	const comp = normalized.composition, set = normalized.settings;
	const gearSettings = {...set.gears};
	for (const key of presetCompKeys) gearSettings[key] = comp[key];
	if (normalized.builtin && !comp.gears && !normalized._builtGears) {
		normalized._builtGears = presetBuildGears(gearSettings, comp.tints);
	}
	const builtGears = comp.gears ? JSON.parse(JSON.stringify(comp.gears))
		: normalized._builtGears ? JSON.parse(JSON.stringify(normalized._builtGears))
		: presetBuildGears(gearSettings, comp.tints);
	const fitCam = comp.camera ? {...comp.camera} : presetSceneFit(builtGears);
	return {
		v: 1,
		settings: {
			gears: gearSettings,
			render: {...set.render}, ink: {...set.ink}, particles: {...set.particles},
			sound: {...set.sound}, sim: {...set.sim},
			tools: {active: set.tools.active, slot: set.tools.slot, autoFlow: set.tools.autoFlow,
				palette: set.tools.palette.slice(), slots: set.tools.slots.map(presetCloneBrush)}
		},
		gears: builtGears,
		camera: fitCam,
		living: comp.living.map(source => ({...presetCloneBrush(source), x: source.x, y: source.y, target: source.target}))
	};
}

function presetWrapAngle(angle) {
	const tau = Math.PI * 2;
	const wrapped = ((angle % tau) + tau) % tau;
	return wrapped > Math.PI ? wrapped - tau : wrapped;
}

function presetFromScene(scene, name = 'Saved preset', id = 'saved', wrapAngles = true) {
	const gearSettings = {};
	for (const key of presetGearSettingKeys) gearSettings[key] = scene.settings.gears[key];
	const comp = {};
	for (const key of presetCompKeys) comp[key] = scene.settings.gears[key];
	const expected = presetBuildGears(scene.settings.gears, null);
	const sameDeterministic = expected.profile === scene.gears.profile &&
		expected.toothModule === scene.gears.toothModule && expected.toothAngle === scene.gears.toothAngle &&
		expected.items.length === scene.gears.items.length &&
		JSON.stringify(expected.drivers) === JSON.stringify(scene.gears.drivers) &&
		JSON.stringify(expected.actual) === JSON.stringify(scene.gears.actual) &&
		JSON.stringify(expected.cycles || []) === JSON.stringify(scene.gears.cycles || []) &&
		scene.gears.items.every((item, idx) => {
			const ref = expected.items[idx];
			return item.id === ref.id && item.x === ref.x && item.y === ref.y && item.r === ref.r &&
				item.teeth === ref.teeth && item.omega === ref.omega && item.parent === ref.parent &&
				item.group === ref.group && item.depth === ref.depth && item.speedFactor === ref.speedFactor &&
				item.speedSign === ref.speedSign && item.kind === ref.kind &&
				(wrapAngles || item.angle === ref.angle);
		});
	if (sameDeterministic) {
		const tints = scene.gears.items.filter(item => item.tint).map(item => [item.id, item.tint.slice()]);
		if (tints.length) comp.tints = tints;
	} else {
		const copy = JSON.parse(JSON.stringify(scene.gears));
		if (wrapAngles) {
			for (const item of copy.items) item.angle = presetWrapAngle(item.angle);
		}
		comp.gears = copy;
	}
	const fitCam = presetSceneFit(scene.gears);
	if (Math.abs(scene.camera.x - fitCam.x) > 1e-6 || Math.abs(scene.camera.y - fitCam.y) > 1e-6 || Math.abs(scene.camera.scale - fitCam.scale) > 1e-6) {
		comp.camera = {x: scene.camera.x, y: scene.camera.y, scale: scene.camera.scale};
	}
	comp.living = scene.living.map(source => ({...presetCloneBrush(source), x: source.x, y: source.y, target: source.target}));
	return {
		id, name, builtin: false, hasComposition: true, hasSettings: true, composition: comp,
		settings: {
			gears: gearSettings, particles: {...scene.settings.particles}, ink: {...scene.settings.ink},
			render: {...scene.settings.render}, sound: {...scene.settings.sound}, sim: {...scene.settings.sim},
			tools: {active: scene.settings.tools.active, slot: scene.settings.tools.slot, autoFlow: scene.settings.tools.autoFlow,
				palette: scene.settings.tools.palette.slice(), slots: scene.settings.tools.slots.map(presetCloneBrush)}
		}
	};
}

function presetValidator() {
	return typeof shareValid === 'function' ? shareValid : require('./share').shareValid;
}

function presetShareRef() {
	return typeof share !== 'undefined' ? share : require('./share').share;
}

function presetNormalize(raw) {
	if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
	if (raw.v !== undefined && raw.settings && raw.gears && raw.camera && Array.isArray(raw.living)) {
		if (!presetValidator()(raw)) return null;
		return presetFromScene(raw, typeof raw.name === 'string' ? raw.name : 'Saved preset', typeof raw.id === 'string' ? raw.id : 'saved');
	}
	if (!raw.composition && !raw.settings) return null;
	const merged = presetMergeDefaults(raw);
	return presetValidator()(presetToScene(merged)) ? merged : null;
}

function presetApplySettingsData(set, keepGears) {
	sound.mute();
	sound.volume = set.sound.volume;
	sound.setInstrument(set.sound.instrument);
	Object.assign(render, {glass: set.render.glass, notch: set.render.notch, fillFlash: set.render.fillFlash === true,
		links: set.render.links, toneMap: set.render.toneMap, exposure: set.render.exposure});
	Object.assign(ink, {redistMode: set.ink.redistMode, transferRate: set.ink.transferRate, fadeHalfLife: set.ink.fadeHalfLife,
		brushMix: set.ink.brushMix, brushCap: set.ink.brushCap, rimTrickle: set.ink.rimTrickle === true,
		gearColor: set.ink.gearColor === true, recolorRate: set.ink.recolorRate ?? 0.25, recolorKeep: set.ink.recolorKeep === true});
	particles.layers = set.particles.layers;
	particles.mass = set.particles.mass;
	particles.friction = set.particles.friction;
	particles.countPerStamp = set.particles.countPerStamp;
	particles.setLimit(set.particles.limit ?? 2000);
	particles.lifetime = set.particles.lifetime ?? 20;
	particles.combine = set.particles.combine ?? false;
	particles.recycle = set.particles.recycle ?? true;
	particles.setMode(set.particles.mode);
	particles.reset();
	sim.timeScale = set.sim.timeScale;
	sim.previous = null;
	gui.resumeScale = set.sim.resumeScale;
	for (const key of presetGearSettingKeys) gears.configure(key, set.gears[key]);
	if (!keepGears) return;
	gears.applySpeeds();
	if (particles.mode !== 'gravity') {
		gears.applyProfile();
		if (gears.applyPending) {
			gears.profile = gears.activeProfile;
			gears.toothModule = gears.activeModule;
			gears.toothAngle = gears.activeAngle;
			gears.applyPending = false;
		}
	}
	ink.rebuild();
	tools.restoreSettings(set.tools);
	for (const source of tools.sources) {
		const index = source.timeline.segments.find(segment => segment.color !== null)?.color;
		if (Number.isInteger(index) && tools.palette[index]) {
			source.color = tools.palette[index];
			for (let i = 0; i < 3; i++) source.rgb[i] = tools.paletteRgb[index][i];
		}
	}
}

function presetApplyCompositionData(comp, set, keepSettings) {
	gears.configure('placement', comp.placement);
	for (const key of ['seed', 'grouping', 'countConnected', 'countConcentric', 'countOverlapped', 'radiusAvg', 'radiusSpread']) {
		gears.configure(key, comp[key]);
	}
	if (comp.gears) {
		gears.buildFrom(comp.gears);
		if (keepSettings && particles.mode === 'gravity' && gears.activeProfile !== 'flat') {
			gears.profile = 'flat';
			gears.applyProfile();
			gears.profile = set?.gears?.profile ?? gears.profile;
		}
	} else {
		const savedProfile = gears.profile;
		if (particles.mode === 'gravity') gears.profile = 'flat';
		gears.regenerate();
		gears.profile = savedProfile;
		if (comp.tints) {
			const tintMap = new Map(comp.tints);
			for (const item of gears.items) {
				if (tintMap.has(item.id)) gears.setTint(item, tintMap.get(item.id).map(channel => channel / 255));
			}
		}
	}
	ink.reset();
	particles.reset();
	input.reset();
	const living = comp.living.map(source => {
		const copy = {...presetCloneBrush(source), x: source.x, y: source.y, target: source.target};
		if (keepSettings) {
			const idx = copy.timeline.segments.find(segment => segment.color !== null)?.color;
			if (Number.isInteger(idx) && tools.palette[idx]) copy.color = tools.palette[idx];
		}
		return copy;
	});
	tools.restoreSources(living, gears.items);
	render.refresh();
	camera.fit();
	if (comp.camera) {
		camera.x = comp.camera.x;
		camera.y = comp.camera.y;
		camera.scale = comp.camera.scale;
	}
}

function presetApply(target, part = 'all') {
	const preset = typeof target === 'string' ? presets.find(target) : target;
	if (!preset) return false;
	const mode = part === 'all' && (!preset.hasComposition || !preset.hasSettings)
		? (preset.hasComposition ? 'composition' : 'settings') : part;
	if (mode === 'settings') {
		if (!preset.hasSettings) return false;
		presetApplySettingsData(preset.settings, true);
		render.refresh();
		gui.refresh();
		return true;
	}
	if (mode === 'composition') {
		if (!preset.hasComposition) return false;
		presetApplyCompositionData(preset.composition, preset.settings, true);
		gui.refresh();
		return true;
	}
	presetApplySettingsData(preset.settings, false);
	tools.restoreSettings(preset.settings.tools);
	presetApplyCompositionData(preset.composition, preset.settings, false);
	gui.refresh();
	return true;
}

function presetRandomStep(min, max, step) {
	const count = Math.round((max - min) / step);
	return Number((min + Math.floor(Math.random() * (count + 1)) * step).toFixed(6));
}

function presetPick(values) {
	return values[Math.floor(Math.random() * values.length)];
}

function presetRandomSettings() {
	const roll = Math.random();
	const mode = roll < 0.55 ? 'off' : roll < 0.8 ? 'free' : 'gravity';
	particles.setMode(mode);
	particles.layers = presetPick(['top', 'random']);
	particles.mass = Math.random() < 0.75;
	particles.friction = Math.random() < 0.75;
	particles.recycle = Math.random() < 0.8;
	particles.combine = Math.random() < 0.35;
	particles.countPerStamp = presetRandomStep(4, 32, 1);
	particles.lifetime = Math.random() < 0.25 ? 0 : presetRandomStep(8, 45, 1);
	particles.setLimit(presetRandomStep(800, 4000, 100));
	ink.redistMode = presetPick(['empty', 'level', 'swap']);
	ink.transferRate = presetRandomStep(0.05, 0.5, 0.01);
	ink.fadeHalfLife = Math.random() < 0.3 ? 0 : presetRandomStep(0.5, 4, 0.5);
	ink.rimTrickle = Math.random() < 0.45;
	ink.brushMix = Math.random() < 0.75 ? 'add' : 'cover';
	ink.brushCap = Math.random() < 0.65;
	ink.gearColor = ink.redistMode === 'swap' ? Math.random() < 0.8 : Math.random() < 0.4;
	ink.recolorRate = presetRandomStep(0.08, 1.2, 0.01);
	ink.recolorKeep = Math.random() < 0.4;
	render.glass = mode === 'gravity' ? true : Math.random() < 0.78;
	render.notch = Math.random() < 0.8;
	render.fillFlash = Math.random() < 0.4;
	render.links = presetPick(['off', 'rims', 'rims+axes']);
	render.toneMap = presetPick(['hue', 'reinhard', 'clamp']);
	render.exposure = presetRandomStep(0.8, 2.6, 0.1);
	sound.setInstrument(presetPick(['mechanical', 'color']));
	gears.configure('speedAvg', presetRandomStep(0.15, 1.05, 0.05));
	gears.configure('speedSpread', presetRandomStep(0.2, 1, 0.05));
	gears.applySpeeds();
	if (mode !== 'gravity') {
		gears.configure('profile', presetPick(gearProfiles));
		gears.configure('toothModule', presetRandomStep(4, 10, 0.5));
		gears.configure('toothAngle', presetRandomStep(18, 34, 1));
		gears.applyProfile();
		if (gears.applyPending) {
			gears.profile = gears.activeProfile;
			gears.toothModule = gears.activeModule;
			gears.toothAngle = gears.activeAngle;
			gears.applyPending = false;
		}
	}
	ink.rebuild();
	render.refresh();
	gui.refresh();
	return mode;
}

function presetParse(source) {
	const raw = presetIoRef().parseJs(source);
	if (!raw) return null;
	if (Array.isArray(raw)) {
		if (!raw.length || raw.length > 64) return null;
		const list = raw.map(presetNormalize);
		return list.every(Boolean) ? list : null;
	}
	return presetNormalize(raw);
}

const presets = {
	base: presetBase,
	list: presetBuiltins.map(item => item === presetBase ? item : presetMergeDefaults(item)),
	selected: 'base',
	customSeq: 0,
	find(id) { return presets.list.find(item => item.id === id) || null; },
	buildGears: presetBuildGears,
	toScene: presetToScene,
	fromScene: presetFromScene,
	apply: presetApply,
	randomSettings: presetRandomSettings,
	format(preset) { return presetIoRef().format(preset); },
	formatFile(preset) { return presetIoRef().formatFile(preset); },
	parseJs(source) { return presetIoRef().parseJs(source); },
	parse: presetParse,
	capture(name) {
		const scene = presetShareRef().snapshot();
		const label = name || `Custom #${++presets.customSeq}`;
		return presetFromScene(scene, label, `custom-${presets.customSeq}`);
	},
	register(raw, fallbackName = '') {
		const normalized = raw.hasComposition !== undefined ? raw : presetNormalize(raw);
		if (!normalized) return null;
		if (fallbackName && normalized.name === 'Custom preset') normalized.name = fallbackName;
		if (!normalized.id || normalized.id === 'custom' || normalized.id === 'saved' || presets.find(normalized.id)?.builtin) {
			normalized.id = `custom-${++presets.customSeq}`;
		}
		const existing = presets.list.findIndex(item => item.id === normalized.id && !item.builtin);
		if (existing >= 0) presets.list[existing] = normalized;
		else presets.list.push(normalized);
		return normalized;
	}
};

if (typeof module !== 'undefined') module.exports = {presets};
