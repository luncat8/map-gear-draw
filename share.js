// owns: compact readable diff scene links, validation and restoration without material buffers
// edit for: URL diff parameters, validation invariants and link restoration
const share = {url: shareUrl, load: shareLoad, snapshot: shareSnapshot, parse: shareParse};

const shareParams = [
	['seed', 'gears', 'seed', 'int'],
	['place', 'gears', 'placement', 'str'],
	['group', 'gears', 'grouping', 'num'],
	['conn', 'gears', 'countConnected', 'int'],
	['conc', 'gears', 'countConcentric', 'int'],
	['over', 'gears', 'countOverlapped', 'int'],
	['rAvg', 'gears', 'radiusAvg', 'num'],
	['rSpread', 'gears', 'radiusSpread', 'num'],
	['profile', 'gears', 'profile', 'str'],
	['module', 'gears', 'toothModule', 'num'],
	['angle', 'gears', 'toothAngle', 'num'],
	['speed', 'gears', 'speedAvg', 'num'],
	['speedSpread', 'gears', 'speedSpread', 'num'],
	['material', 'particles', 'mode', 'str'],
	['layers', 'particles', 'layers', 'str'],
	['mass', 'particles', 'mass', 'bool'],
	['friction', 'particles', 'friction', 'bool'],
	['stamp', 'particles', 'countPerStamp', 'int'],
	['limit', 'particles', 'limit', 'int'],
	['life', 'particles', 'lifetime', 'num'],
	['combine', 'particles', 'combine', 'bool'],
	['recycle', 'particles', 'recycle', 'bool'],
	['redist', 'ink', 'redistMode', 'str'],
	['transfer', 'ink', 'transferRate', 'num'],
	['fade', 'ink', 'fadeHalfLife', 'num'],
	['fadeRandom', 'ink', 'fadeRandomHalfLife', 'num'],
	['mix', 'ink', 'brushMix', 'str'],
	['cap', 'ink', 'brushCap', 'bool'],
	['ceiling', 'ink', 'paintCeiling', 'num'],
	['trickle', 'ink', 'rimTrickle', 'bool'],
	['gearColor', 'ink', 'gearColor', 'bool'],
	['recolor', 'ink', 'recolorRate', 'num'],
	['keepBright', 'ink', 'recolorKeep', 'bool'],
	['glass', 'render', 'glass', 'bool'],
	['notch', 'render', 'notch', 'bool'],
	['flash', 'render', 'fillFlash', 'bool'],
	['links', 'render', 'links', 'str'],
	['tone', 'render', 'toneMap', 'str'],
	['exposure', 'render', 'exposure', 'num'],
	['vol', 'sound', 'volume', 'num'],
	['inst', 'sound', 'instrument', 'str'],
	['time', 'sim', 'timeScale', 'num'],
	['resume', 'sim', 'resumeScale', 'num'],
	['tool', 'tools', 'active', 'str'],
	['slot', 'tools', 'slot', 'int'],
	['autoFlow', 'tools', 'autoFlow', 'bool']
];

const shareParamMap = new Map(shareParams.map(entry => [entry[0], entry]));
const shareLayoutKeys = ['seed', 'placement', 'grouping', 'countConnected', 'countConcentric', 'countOverlapped', 'radiusAvg', 'radiusSpread'];
const shareAllGearKeys = [...shareLayoutKeys, 'profile', 'toothModule', 'toothAngle', 'speedAvg', 'speedSpread'];

function sharePresets() {
	return typeof presets !== 'undefined' ? presets : require('./presets').presets;
}

function shareBrush(brush) {
	return {size: brush.size, flow: brush.flow, falloff: brush.falloff, animate: brush.animate,
		color: brush.color, timeline: {segments: brush.timeline.segments.map(segment => ({...segment}))}};
}

function shareSnapshot() {
	const gearSettings = {profile: gears.profile, placement: gears.placement};
	for (const key of Object.keys(gearRanges)) gearSettings[key] = gears[key];
	return {
		v: 1,
		settings: {
			gears: gearSettings,
			render: {glass: render.glass, notch: render.notch, links: render.links, fillFlash: render.fillFlash === true, toneMap: render.toneMap, exposure: render.exposure},
			ink: {redistMode: ink.redistMode, transferRate: ink.transferRate, fadeHalfLife: ink.fadeHalfLife, fadeRandomHalfLife: ink.fadeRandomHalfLife ?? 0, brushMix: ink.brushMix, brushCap: ink.brushCap, paintCeiling: ink.paintCeiling ?? 1, rimTrickle: ink.rimTrickle === true,
				gearColor: ink.gearColor === true, recolorRate: ink.recolorRate ?? 0.25, recolorKeep: ink.recolorKeep === true},
			particles: {mode: particles.mode, layers: particles.layers, mass: particles.mass, friction: particles.friction, countPerStamp: particles.countPerStamp, limit: particles.limit, lifetime: particles.lifetime, combine: particles.combine, recycle: particles.recycle},
			sound: {volume: sound.volume, instrument: sound.instrument},
			sim: {timeScale: sim.timeScale, resumeScale: gui.resumeScale},
			tools: {active: tools.active, slot: tools.slot, palette: tools.palette.slice(), slots: tools.slots.map(shareBrush), autoFlow: tools.autoFlow}
		},
		gears: gears.snapshot(),
		camera: {x: camera.x, y: camera.y, scale: camera.scale},
		living: tools.sources.map(source => ({...shareBrush(source), x: source.x, y: source.y, target: source.target ? source.target.id : null}))
	};
}

function shareBaseHref() {
	return typeof location === 'undefined' ? 'http://localhost/' : location.href;
}

function shareEncode(data) {
	const bytes = new TextEncoder().encode(JSON.stringify(data));
	let binary = '';
	for (const byte of bytes) binary += String.fromCharCode(byte);
	return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function shareDecode(encoded) {
	if (!encoded || !/^[A-Za-z0-9_-]+$/.test(encoded)) return null;
	const binary = atob(encoded.replace(/-/g, '+').replace(/_/g, '/'));
	const bytes = Uint8Array.from(binary, char => char.charCodeAt(0));
	return JSON.parse(new TextDecoder('utf-8', {fatal: true}).decode(bytes));
}

function shareFitCamera(builtGears) {
	if (typeof camera.fitBounds !== 'function') return null;
	return camera.fitBounds(builtGears.items.map(item => ({
		x: item.x, y: item.y, r: item.r,
		outerR: builtGears.profile === 'flat' || !item.teeth ? item.r : gears.bounds(builtGears.profile, item.r, builtGears.toothModule, builtGears.toothAngle).outerR
	})));
}

function shareGearsMatch(actual, expected, allowSpin) {
	if (actual.profile !== expected.profile || actual.toothModule !== expected.toothModule || actual.toothAngle !== expected.toothAngle) return false;
	if (actual.items.length !== expected.items.length || JSON.stringify(actual.drivers) !== JSON.stringify(expected.drivers)) return false;
	if (JSON.stringify(actual.actual) !== JSON.stringify(expected.actual) || JSON.stringify(actual.cycles || []) !== JSON.stringify(expected.cycles || [])) return false;
	for (let i = 0; i < actual.items.length; i++) {
		const a = actual.items[i], e = expected.items[i];
		if (a.id !== e.id || a.x !== e.x || a.y !== e.y || a.r !== e.r || a.teeth !== e.teeth || a.omega !== e.omega) return false;
		if (a.parent !== e.parent || a.group !== e.group || a.depth !== e.depth || a.speedFactor !== e.speedFactor || a.speedSign !== e.speedSign || a.kind !== e.kind) return false;
		if (JSON.stringify(a.tint ?? null) !== JSON.stringify(e.tint ?? null)) return false;
		if (!allowSpin && a.angle !== e.angle) return false;
	}
	return true;
}

function shareExpectedGears(gearSettings, refPreset, refScene, cache = null) {
	const gearChanged = shareAllGearKeys.some(key => gearSettings[key] !== refScene.settings.gears[key]);
	if (!gearChanged) return refScene.gears;
	const layoutSame = shareLayoutKeys.every(key => gearSettings[key] === refScene.settings.gears[key]);
	if (!layoutSame && cache) {
		if (!cache.untinted) cache.untinted = sharePresets().buildGears(gearSettings, null);
		return cache.untinted;
	}
	return sharePresets().buildGears(gearSettings, layoutSame ? refPreset.composition.tints : null);
}

function shareDiffHash(scene, refPreset, allowSpin, cache) {
	const ref = sharePresets().toScene(refPreset);
	const pairs = [];
	if (refPreset.id !== 'base') pairs.push(`p=${encodeURIComponent(refPreset.id)}`);
	for (const [param, section, key, kind] of shareParams) {
		const val = scene.settings[section][key];
		if (val === ref.settings[section][key]) continue;
		const text = kind === 'bool' ? (val ? '1' : '0') : String(val);
		pairs.push(`${param}=${encodeURIComponent(text).replace(/%2C/gi, ',').replace(/%2B/gi, '+')}`);
	}
	const pal = scene.settings.tools.palette;
	const refPal = ref.settings.tools.palette;
	const palChanged = pal.some((color, index) => color.toLowerCase() !== refPal[index].toLowerCase());
	if (palChanged) pairs.push(`palette=${pal.map(color => color.slice(1).toLowerCase()).join(',')}`);
	const slotDiff = {};
	let hasSlotDiff = false;
	for (let index = 0; index < scene.settings.tools.slots.length; index++) {
		const slot = scene.settings.tools.slots[index];
		const baseSlot = {...ref.settings.tools.slots[index], color: palChanged && ref.settings.tools.slots[index].color.toLowerCase() === refPal[index].toLowerCase() ? pal[index] : ref.settings.tools.slots[index].color};
		if (JSON.stringify(slot) !== JSON.stringify(baseSlot)) {
			slotDiff[index] = slot;
			hasSlotDiff = true;
		}
	}
	if (hasSlotDiff) pairs.push(`b=${shareEncode(slotDiff)}`);
	const expectedGears = shareExpectedGears(scene.settings.gears, refPreset, ref, cache);
	const gSame = shareGearsMatch(scene.gears, expectedGears, allowSpin);
	if (!gSame) pairs.push(`g=${shareEncode(scene.gears)}`);
	if (JSON.stringify(scene.living) !== JSON.stringify(ref.living)) pairs.push(`l=${shareEncode(scene.living)}`);
	const fitCam = shareFitCamera(gSame ? expectedGears : scene.gears);
	if (!fitCam || Math.abs(scene.camera.x - fitCam.x) > 1e-6 || Math.abs(scene.camera.y - fitCam.y) > 1e-6 || Math.abs(scene.camera.scale - fitCam.scale) > 1e-6) {
		pairs.push(`cam=${scene.camera.x},${scene.camera.y},${scene.camera.scale}`);
	}
	return pairs.length ? pairs.join('&') : 'p=base';
}

function shareUrl(customScene) {
	const scene = customScene || shareSnapshot();
	const allowSpin = customScene === undefined && scene.settings.sim.timeScale > 0;
	const cache = {untinted: null};
	let best = null;
	for (const candidate of sharePresets().list) {
		if (!candidate.builtin) continue;
		const hash = shareDiffHash(scene, candidate, allowSpin, cache);
		if (best === null || hash.length < best.length) best = hash;
	}
	const url = new URL(shareBaseHref());
	url.hash = best;
	return url.href;
}

function shareParseScalar(raw, kind) {
	if (kind === 'str') return raw;
	if (kind === 'bool') return raw === '1' || raw === 'true' ? true : raw === '0' || raw === 'false' ? false : null;
	if (!/^[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?$/.test(raw)) return null;
	const num = Number(raw);
	if (!Number.isFinite(num) || kind === 'int' && !Number.isInteger(num)) return null;
	return num;
}

function shareParse(value) {
	try {
		if (typeof value !== 'string' || !value || value.length > 1000000) return null;
		const trimmed = value.trim();
		const hash = trimmed.startsWith('#') ? trimmed.slice(1) : new URL(trimmed, shareBaseHref()).hash.slice(1);
		if (!hash) return null;
		const entries = new Map();
		for (const part of hash.split('&')) {
			const eq = part.indexOf('=');
			if (eq <= 0) return null;
			const key = part.slice(0, eq);
			if (entries.has(key)) return null;
			entries.set(key, decodeURIComponent(part.slice(eq + 1)));
		}
		const catalog = sharePresets();
		const refPreset = entries.has('p') ? catalog.find(entries.get('p')) : catalog.base;
		if (!refPreset || !refPreset.builtin) return null;
		const ref = catalog.toScene(refPreset);
		const data = JSON.parse(JSON.stringify(ref));
		let palChanged = false;
		for (const [key, raw] of entries) {
			if (key === 'p' || key === 'palette' || key === 'b' || key === 'g' || key === 'l' || key === 'cam') continue;
			const spec = shareParamMap.get(key);
			if (!spec) return null;
			const parsed = shareParseScalar(raw, spec[3]);
			if (parsed === null) return null;
			data.settings[spec[1]][spec[2]] = parsed;
		}
		if (entries.has('palette')) {
			const parts = entries.get('palette').split(',');
			if (parts.length !== 6 || !parts.every(hex => /^[0-9a-f]{6}$/i.test(hex))) return null;
			const nextPal = parts.map(hex => `#${hex.toLowerCase()}`);
			for (let index = 0; index < data.settings.tools.slots.length; index++) {
				if (data.settings.tools.slots[index].color.toLowerCase() === ref.settings.tools.palette[index].toLowerCase()) {
					data.settings.tools.slots[index].color = nextPal[index];
				}
			}
			data.settings.tools.palette = nextPal;
			palChanged = true;
		}
		if (entries.has('b')) {
			const slotDiff = shareDecode(entries.get('b'));
			if (!slotDiff || typeof slotDiff !== 'object' || Array.isArray(slotDiff)) return null;
			for (const [idx, slot] of Object.entries(slotDiff)) {
				const index = Number(idx);
				if (!Number.isInteger(index) || index < 0 || index >= data.settings.tools.slots.length) return null;
				data.settings.tools.slots[index] = slot;
			}
		}
		data.gears = entries.has('g') ? shareDecode(entries.get('g')) : shareExpectedGears(data.settings.gears, refPreset, ref);
		if (!data.gears) return null;
		data.living = entries.has('l') ? shareDecode(entries.get('l')) : ref.living;
		if (entries.has('cam')) {
			const coords = entries.get('cam').split(',').map(item => shareParseScalar(item, 'num'));
			if (coords.length !== 3 || coords.some(item => item === null)) return null;
			data.camera = {x: coords[0], y: coords[1], scale: coords[2]};
		} else {
			data.camera = shareFitCamera(data.gears) || data.camera;
		}
		void palChanged;
		return shareValid(data) ? data : null;
	} catch {
		return null;
	}
}

function shareNumber(value, min, max) {
	return typeof value === 'number' && Number.isFinite(value) && value >= min && value <= max;
}

function shareBrushValid(brush, paletteSize) {
	if (!brush || !shareNumber(brush.size, 0.001, 10000) || !shareNumber(brush.flow, 0, 1)) return false;
	if (!['cone', 'flat'].includes(brush.falloff) || typeof brush.animate !== 'boolean' || typeof brush.color !== 'string' || !/^#[0-9a-f]{6}$/i.test(brush.color)) return false;
	const segments = brush.timeline && brush.timeline.segments;
	return Array.isArray(segments) && segments.length > 0 && segments.length <= 16 && segments.every(segment =>
		segment && shareNumber(segment.duration, 1, 30000) && shareNumber(segment.sizeStart, 0, 10000) &&
		shareNumber(segment.sizeEnd, 0, 10000) && (segment.color === null || Number.isInteger(segment.color) && segment.color >= 0 && segment.color < paletteSize));
}

function shareValid(data) {
	if (!data) return false;
	const s = data.settings;
	if (!s || !s.gears || !s.render || !s.ink || !s.sim || !s.tools || !data.camera || !data.gears) return false;
	if (!gearProfiles.includes(s.gears.profile) || (s.gears.placement !== undefined && !['dense', 'classic'].includes(s.gears.placement))) return false;
	for (const [key, range] of Object.entries(gearRanges)) {
		const value = s.gears[key];
		if (!shareNumber(value, range[0], range[1]) || range[2] && !Number.isInteger(value)) return false;
	}
	if (s.sound !== undefined && (!s.sound || !shareNumber(s.sound.volume, 0, 1) || s.sound.instrument !== undefined && !['mechanical', 'color'].includes(s.sound.instrument))) return false;
	if (s.particles !== undefined && !shareParticlesValid(s.particles)) return false;
	const r = s.render, i = s.ink, simSettings = s.sim, t = s.tools;
	if (typeof r.glass !== 'boolean' || typeof r.notch !== 'boolean' || (r.fillFlash !== undefined && typeof r.fillFlash !== 'boolean') || !['off', 'rims', 'rims+axes'].includes(r.links) || !['hue', 'reinhard', 'clamp'].includes(r.toneMap) || !shareNumber(r.exposure, 0.5, 3)) return false;
	if (!['empty', 'level', 'swap'].includes(i.redistMode) || !shareNumber(i.transferRate, 0.01, 0.5) || !shareNumber(i.fadeHalfLife, 0, 7) || (i.fadeRandomHalfLife !== undefined && !shareNumber(i.fadeRandomHalfLife, 0, 7)) || !['add', 'cover'].includes(i.brushMix) || typeof i.brushCap !== 'boolean') return false;
	if (!(i.paintCeiling === undefined || shareNumber(i.paintCeiling, 1, 4))) return false;
	if (!(i.rimTrickle === undefined || typeof i.rimTrickle === 'boolean')) return false;
	if (!shareGearColorValid(i)) return false;
	if (!shareNumber(simSettings.timeScale, 0, 8) || !shareNumber(simSettings.resumeScale, 0.01, 8)) return false;
	if (!Array.isArray(t.palette) || t.palette.length !== 6 || !t.palette.every(color => typeof color === 'string' && /^#[0-9a-f]{6}$/i.test(color))) return false;
	if (!Array.isArray(t.slots) || t.slots.length !== t.palette.length || !t.slots.every(brush => shareBrushValid(brush, t.palette.length))) return false;
	if (!['move', 'move-group', 'brush', 'living', 'fill'].includes(t.active) || !Number.isInteger(t.slot) || t.slot < 0 || t.slot >= t.slots.length || typeof t.autoFlow !== 'boolean' || (t.elapsed !== undefined && !shareNumber(t.elapsed, 0, 1e15))) return false;
	if (!shareNumber(data.camera.x, -1e7, 1e7) || !shareNumber(data.camera.y, -1e7, 1e7) || !shareNumber(data.camera.scale, 1e-8, 1e5)) return false;
	if (!shareGearsValid(data.gears)) return false;
	const ids = new Set(data.gears.items.map(item => item.id));
	return Array.isArray(data.living) && data.living.length <= 1000 && data.living.every(source =>
		shareBrushValid(source, t.palette.length) && shareNumber(source.x, -1e7, 1e7) && shareNumber(source.y, -1e7, 1e7) && (source.target === null || ids.has(source.target)));
}

function shareGearColorValid(settings) {
	return (settings.gearColor === undefined || typeof settings.gearColor === 'boolean') &&
		(settings.recolorRate === undefined || shareNumber(settings.recolorRate, 0.01, 2)) &&
		(settings.recolorKeep === undefined || typeof settings.recolorKeep === 'boolean');
}

function shareTintValid(tint) {
	return tint === undefined || tint === null || Array.isArray(tint) && tint.length === 3 && tint.every(channel => Number.isInteger(channel) && channel >= 0 && channel <= 255);
}

function shareParticlesValid(settings) {
	return settings && ['off', 'free', 'gravity'].includes(settings.mode) && ['top', 'random'].includes(settings.layers) &&
		typeof settings.mass === 'boolean' && typeof settings.friction === 'boolean' &&
		Number.isInteger(settings.countPerStamp) && shareNumber(settings.countPerStamp, 1, 100) &&
		(settings.limit === undefined || Number.isInteger(settings.limit) && settings.limit % 100 === 0 && shareNumber(settings.limit, 100, 20000)) &&
		(settings.lifetime === undefined || shareNumber(settings.lifetime, 0, 120)) &&
		(settings.combine === undefined || typeof settings.combine === 'boolean') &&
		(settings.recycle === undefined || typeof settings.recycle === 'boolean');
}

function shareEdgeValid(parent, item, toothed) {
	const distance = Math.hypot(item.x - parent.x, item.y - parent.y);
	if (item.kind === 'concentric') return distance < 1 && Math.abs(item.omega - parent.omega) <= 1e-5;
	if (Math.abs(distance - (parent.r + item.r)) > 0.5) return false;
	const ratio = toothed ? parent.teeth / item.teeth : parent.r / item.r;
	if (Math.abs(item.omega + parent.omega * ratio) > 1e-5) return false;
	return !toothed || Math.abs(gears.phaseError(parent, item)) <= 1e-4;
}

function shareGearsValid(scene) {
	const items = scene.items, drivers = scene.drivers, actual = scene.actual;
	if (!gearProfiles.includes(scene.profile) || !shareNumber(scene.toothModule, 2, 12) || !shareNumber(scene.toothAngle, ...gearRanges.toothAngle)) return false;
	if (!Array.isArray(items) || items.length > 100 || !Array.isArray(drivers) || drivers.length > items.length || !actual) return false;
	if (!['connected', 'concentric', 'overlapped'].every(key => Number.isInteger(actual[key]) && actual[key] >= 0 && actual[key] <= 100)) return false;
	const toothed = scene.profile !== 'flat';
	const minTeeth = gears.minTeeth(scene.toothAngle);
	const byId = new Map();
	for (const item of items) {
		if (!item || !Number.isInteger(item.id) || item.id <= 0 || byId.has(item.id)) return false;
		if (!shareNumber(item.x, -1e7, 1e7) || !shareNumber(item.y, -1e7, 1e7) || !shareNumber(item.r, 0.001, 1e6) || !shareNumber(item.angle, -1e15, 1e15) || !shareNumber(item.omega, -8, 8)) return false;
		if (!Number.isInteger(item.teeth) || (toothed ? item.teeth < minTeeth || item.teeth > 4000 || Math.abs(item.r - scene.toothModule * item.teeth / 2) > 1e-6 : item.teeth !== 0)) return false;
		if (!Number.isInteger(item.group) || item.group < 0 || item.group >= drivers.length || !Number.isInteger(item.depth) || item.depth < 0 || item.depth > 100 || !shareNumber(item.speedFactor, -1, 1) || ![-1, 1].includes(item.speedSign)) return false;
		if (!Number.isInteger(item.parent) || item.parent < 0 || (item.parent === 0 ? item.kind !== null : !['connected', 'concentric'].includes(item.kind))) return false;
		if (!shareTintValid(item.tint)) return false;
		byId.set(item.id, item);
	}
	const roots = new Array(drivers.length).fill(0);
	for (const item of items) {
		if (!item.parent) roots[item.group]++;
		else {
			const directParent = byId.get(item.parent);
			if (!directParent || !shareEdgeValid(directParent, item, toothed)) return false;
		}
		const visited = new Set();
		let current = item;
		while (current.parent) {
			if (visited.has(current.id)) return false;
			visited.add(current.id);
			const parent = byId.get(current.parent);
			if (!parent || parent.group !== item.group) return false;
			current = parent;
		}
	}
	if (!drivers.every((id, group) => roots[group] === 1 && byId.has(id) && byId.get(id).group === group)) return false;
	if (scene.cycles === undefined) return true;
	if (!Array.isArray(scene.cycles) || scene.cycles.length > 100) return false;
	const seenKeys = new Set();
	return scene.cycles.every(cycle => {
		if (!cycle || !['connected', 'concentric'].includes(cycle.kind)) return false;
		const a = byId.get(cycle.a), b = byId.get(cycle.b);
		if (!a || !b || a.group !== b.group || a.parent === b.id || b.parent === a.id) return false;
		const key = cycle.a < cycle.b ? `${cycle.a}:${cycle.b}` : `${cycle.b}:${cycle.a}`;
		if (seenKeys.has(key)) return false;
		seenKeys.add(key);
		return shareEdgeValid(a, b, toothed);
	});
}

function shareLoad(value) {
	const data = shareParse(value);
	if (!data) return false;
	const catalog = sharePresets();
	return catalog.apply(catalog.fromScene(data, 'Shared scene', 'shared', false), 'all');
}

if (typeof module !== 'undefined') module.exports = {share, shareValid};
