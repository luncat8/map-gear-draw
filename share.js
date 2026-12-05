// owns: versioned scene links, validation and restoration without material buffers
// edit for: shared settings and scene payloads
const share = {url: shareUrl, load: shareLoad, snapshot: shareSnapshot, parse: shareParse};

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
			ink: {redistMode: ink.redistMode, transferRate: ink.transferRate, fadeHalfLife: ink.fadeHalfLife, brushMix: ink.brushMix, brushCap: ink.brushCap, rimTrickle: ink.rimTrickle === true,
				gearColor: ink.gearColor, recolorRate: ink.recolorRate, recolorKeep: ink.recolorKeep},
			particles: {mode: particles.mode, layers: particles.layers, mass: particles.mass, friction: particles.friction, countPerStamp: particles.countPerStamp, limit: particles.limit, lifetime: particles.lifetime, combine: particles.combine, recycle: particles.recycle},
			sound: {volume: sound.volume, instrument: sound.instrument},
			sim: {timeScale: sim.timeScale, resumeScale: gui.resumeScale},
			tools: {active: tools.active, slot: tools.slot, palette: tools.palette.slice(), slots: tools.slots.map(shareBrush), autoFlow: tools.autoFlow, elapsed: tools.elapsed}
		},
		gears: gears.snapshot(),
		camera: {x: camera.x, y: camera.y, scale: camera.scale},
		living: tools.sources.map(source => ({...shareBrush(source), x: source.x, y: source.y, target: source.target ? source.target.id : null}))
	};
}

function shareBaseHref() {
	return typeof location === 'undefined' ? 'http://localhost/' : location.href;
}

function shareUrl() {
	const bytes = new TextEncoder().encode(JSON.stringify(shareSnapshot()));
	let binary = '';
	for (const byte of bytes) binary += String.fromCharCode(byte);
	const encoded = btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
	const url = new URL(shareBaseHref());
	url.hash = `s=${encoded}`;
	return url.href;
}

function shareParse(value) {
	try {
		if (typeof value !== 'string' || value.length > 1000000) return null;
		const url = new URL(value, shareBaseHref());
		const encoded = new URLSearchParams(url.hash.slice(1)).get('s');
		if (!encoded || !/^[A-Za-z0-9_-]+$/.test(encoded)) return null;
		const binary = atob(encoded.replace(/-/g, '+').replace(/_/g, '/'));
		const bytes = Uint8Array.from(binary, char => char.charCodeAt(0));
		const data = JSON.parse(new TextDecoder('utf-8', {fatal: true}).decode(bytes));
		if (data.v !== 1) {
			console.info('Ignoring unsupported scene link version.');
			return null;
		}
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
	if (!['empty', 'level', 'swap'].includes(i.redistMode) || !shareNumber(i.transferRate, 0.01, 0.5) || !shareNumber(i.fadeHalfLife, 0, 4) || !['add', 'cover'].includes(i.brushMix) || typeof i.brushCap !== 'boolean') return false;
	if (!(i.rimTrickle === undefined || typeof i.rimTrickle === 'boolean')) return false;
	if (!shareGearColorValid(i)) return false;
	if (!shareNumber(simSettings.timeScale, 0, 8) || !shareNumber(simSettings.resumeScale, 0.01, 8)) return false;
	if (!Array.isArray(t.palette) || t.palette.length !== 6 || !t.palette.every(color => typeof color === 'string' && /^#[0-9a-f]{6}$/i.test(color))) return false;
	if (!Array.isArray(t.slots) || t.slots.length !== t.palette.length || !t.slots.every(brush => shareBrushValid(brush, t.palette.length))) return false;
	if (!['move', 'move-group', 'brush', 'living', 'fill'].includes(t.active) || !Number.isInteger(t.slot) || t.slot < 0 || t.slot >= t.slots.length || typeof t.autoFlow !== 'boolean' || !shareNumber(t.elapsed, 0, 1e15)) return false;
	if (!shareNumber(data.camera.x, -1e7, 1e7) || !shareNumber(data.camera.y, -1e7, 1e7) || !shareNumber(data.camera.scale, 1e-8, 1e5)) return false;
	if (!shareGearsValid(data.gears)) return false;
	const ids = new Set(data.gears.items.map(item => item.id));
	return Array.isArray(data.living) && data.living.length <= 1000 && data.living.every(source =>
		shareBrushValid(source, t.palette.length) && shareNumber(source.x, -1e7, 1e7) && shareNumber(source.y, -1e7, 1e7) && (source.target === null || ids.has(source.target)));
}

// gear color arrived after v1 links existed, so every field is optional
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
	// cycle-closing edges beyond the spanning tree: same group, mechanically valid, never a parent edge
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
	const settings = data.settings;
	sound.mute();
	sound.volume = settings.sound ? settings.sound.volume : 0.6;
	sound.setInstrument(settings.sound && settings.sound.instrument || 'mechanical');
	gears.configure('profile', settings.gears.profile);
	gears.configure('placement', settings.gears.placement || 'classic');
	for (const [key, entry] of Object.entries(settings.gears)) if (gearRanges[key]) gears.configure(key, entry);
	for (const key of ['glass', 'notch', 'links', 'toneMap', 'exposure']) render[key] = settings.render[key];
	render.fillFlash = settings.render.fillFlash === true;
	for (const key of ['redistMode', 'transferRate', 'fadeHalfLife', 'brushMix', 'brushCap']) ink[key] = settings.ink[key];
	ink.rimTrickle = settings.ink.rimTrickle === true;
	ink.gearColor = settings.ink.gearColor === true;
	ink.recolorRate = settings.ink.recolorRate ?? 0.25;
	ink.recolorKeep = settings.ink.recolorKeep === true;
	const particleSettings = settings.particles || {mode: 'off', layers: 'top', mass: true, friction: true, countPerStamp: 12};
	for (const key of ['mode', 'layers', 'mass', 'friction', 'countPerStamp']) particles[key] = particleSettings[key];
	particles.limit = particleSettings.limit ?? particles.defaultLimit;
	particles.lifetime = particleSettings.lifetime ?? 20;
	particles.combine = particleSettings.combine ?? false;
	particles.recycle = particleSettings.recycle ?? true;
	particles.reset();
	sim.timeScale = settings.sim.timeScale;
	sim.previous = null;
	gui.resumeScale = settings.sim.resumeScale;
	gears.buildFrom(data.gears);
	ink.reset();
	input.reset();
	tools.restore(settings.tools, data.living, gears.items);
	render.refresh();
	camera.fit();
	camera.x = data.camera.x;
	camera.y = data.camera.y;
	camera.scale = data.camera.scale;
	gui.refresh();
	return true;
}

if (typeof module !== 'undefined') module.exports = {share, shareValid};
