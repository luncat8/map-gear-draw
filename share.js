// owns: versioned scene links, validation and restoration without material buffers
// edit for: shared settings and scene payloads
const share = {url: shareUrl, load: shareLoad, snapshot: shareSnapshot, parse: shareParse};

function shareBrush(brush) {
	return {size: brush.size, flow: brush.flow, falloff: brush.falloff, animate: brush.animate,
		color: brush.color, timeline: {segments: brush.timeline.segments.map(segment => ({...segment}))}};
}

function shareSnapshot() {
	const gearSettings = {};
	for (const key of Object.keys(gearRanges)) gearSettings[key] = gears[key];
	return {
		v: 1,
		settings: {
			gears: gearSettings,
			render: {glass: render.glass, notch: render.notch, links: render.links, toneMap: render.toneMap, exposure: render.exposure},
			ink: {redistMode: ink.redistMode, transferRate: ink.transferRate, fadeHalfLife: ink.fadeHalfLife, brushMix: ink.brushMix, brushCap: ink.brushCap},
			sim: {timeScale: sim.timeScale, resumeScale: gui.resumeScale},
			tools: {active: tools.active, slot: tools.slot, palette: tools.palette.slice(), slots: tools.slots.map(shareBrush), autoFlow: tools.autoFlow, elapsed: tools.elapsed}
		},
		gears: gears.snapshot(),
		camera: {x: camera.x, y: camera.y, scale: camera.scale},
		living: tools.sources.map(source => ({...shareBrush(source), x: source.x, y: source.y, target: source.target ? source.target.id : null}))
	};
}

function shareUrl() {
	const bytes = new TextEncoder().encode(JSON.stringify(shareSnapshot()));
	let binary = '';
	for (const byte of bytes) binary += String.fromCharCode(byte);
	const encoded = btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
	const url = new URL(location.href);
	url.hash = `s=${encoded}`;
	return url.href;
}

function shareParse(value) {
	try {
		if (typeof value !== 'string' || value.length > 1000000) return null;
		const url = new URL(value, location.href);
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
	for (const [key, range] of Object.entries(gearRanges)) {
		const value = s.gears[key];
		if (!shareNumber(value, range[0], range[1]) || range[2] && !Number.isInteger(value)) return false;
	}
	const r = s.render, i = s.ink, simSettings = s.sim, t = s.tools;
	if (typeof r.glass !== 'boolean' || typeof r.notch !== 'boolean' || !['off', 'rims', 'rims+axes'].includes(r.links) || !['hue', 'reinhard', 'clamp'].includes(r.toneMap) || !shareNumber(r.exposure, 0.5, 3)) return false;
	if (!['empty', 'level'].includes(i.redistMode) || !shareNumber(i.transferRate, 0.01, 0.5) || !shareNumber(i.fadeHalfLife, 0, 4) || !['add', 'cover'].includes(i.brushMix) || typeof i.brushCap !== 'boolean') return false;
	if (!shareNumber(simSettings.timeScale, 0, 8) || !shareNumber(simSettings.resumeScale, 0.01, 8)) return false;
	if (!Array.isArray(t.palette) || t.palette.length !== 6 || !t.palette.every(color => typeof color === 'string' && /^#[0-9a-f]{6}$/i.test(color))) return false;
	if (!Array.isArray(t.slots) || t.slots.length !== t.palette.length || !t.slots.every(brush => shareBrushValid(brush, t.palette.length))) return false;
	if (!['move', 'brush', 'living', 'fill'].includes(t.active) || !Number.isInteger(t.slot) || t.slot < 0 || t.slot >= t.slots.length || typeof t.autoFlow !== 'boolean' || !shareNumber(t.elapsed, 0, 1e15)) return false;
	if (!shareNumber(data.camera.x, -1e7, 1e7) || !shareNumber(data.camera.y, -1e7, 1e7) || !shareNumber(data.camera.scale, 1e-8, 1e5)) return false;
	if (!shareGearsValid(data.gears)) return false;
	const ids = new Set(data.gears.items.map(item => item.id));
	return Array.isArray(data.living) && data.living.length <= 1000 && data.living.every(source =>
		shareBrushValid(source, t.palette.length) && shareNumber(source.x, -1e7, 1e7) && shareNumber(source.y, -1e7, 1e7) && (source.target === null || ids.has(source.target)));
}

function shareGearsValid(scene) {
	const items = scene.items, drivers = scene.drivers, actual = scene.actual;
	if (!Array.isArray(items) || items.length > 100 || !Array.isArray(drivers) || drivers.length > items.length || !actual) return false;
	if (!['connected', 'concentric', 'overlapped'].every(key => Number.isInteger(actual[key]) && actual[key] >= 0 && actual[key] <= 100)) return false;
	const byId = new Map();
	for (const item of items) {
		if (!item || !Number.isInteger(item.id) || item.id <= 0 || byId.has(item.id)) return false;
		if (!shareNumber(item.x, -1e7, 1e7) || !shareNumber(item.y, -1e7, 1e7) || !shareNumber(item.r, 0.001, 1e6) || !shareNumber(item.angle, -1e15, 1e15) || !shareNumber(item.omega, -8, 8)) return false;
		if (!Number.isInteger(item.group) || item.group < 0 || item.group >= drivers.length || !Number.isInteger(item.depth) || item.depth < 0 || item.depth > 100 || !shareNumber(item.speedFactor, -1, 1) || ![-1, 1].includes(item.speedSign)) return false;
		if (!Number.isInteger(item.parent) || item.parent < 0 || (item.parent === 0 ? item.kind !== null : !['connected', 'concentric'].includes(item.kind))) return false;
		byId.set(item.id, item);
	}
	const roots = new Array(drivers.length).fill(0);
	for (const item of items) {
		if (!item.parent) roots[item.group]++;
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
	return drivers.every((id, group) => roots[group] === 1 && byId.has(id) && byId.get(id).group === group);
}

function shareLoad(value) {
	const data = shareParse(value);
	if (!data) return false;
	const settings = data.settings;
	for (const [key, value] of Object.entries(settings.gears)) if (gearRanges[key]) gears.configure(key, value);
	for (const key of ['glass', 'notch', 'links', 'toneMap', 'exposure']) render[key] = settings.render[key];
	for (const key of ['redistMode', 'transferRate', 'fadeHalfLife', 'brushMix', 'brushCap']) ink[key] = settings.ink[key];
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
