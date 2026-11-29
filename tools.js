// owns: tool selection, Living sources, stamps, fill and random actions
// edit for: tools, source collection, palette and random actions

const toolsScratchColor = new Float32Array(3);

const tools = {
	active: 'brush',
	palette: ['#3dff9a', '#3d9aff'],
	sources: [],
	selected: null,
	nextId: 1,
	onchange: null,
	livingDefaults: {
		size: 36, flow: 0.35, falloff: 'cone', shape: 'circle', animate: true,
		color: new Float32Array([0.2392, 1, 0.6039])
	},
	get size() { return toolsEditTarget().size; },
	get flow() { return toolsEditTarget().flow; },
	get falloff() { return toolsEditTarget().falloff; },
	get animate() { return toolsEditTarget().animate; },
	get color() { return toolsRgbToHex(toolsEditTarget().color); },
	configure: toolsConfigure,
	editTarget: toolsEditTarget,
	editLabel: toolsEditLabel,
	selectTool: toolsSelectTool,
	select: toolsSelect,
	reset: toolsReset,
	hitSource: toolsHitSource,
	placeSource: toolsPlaceSource,
	moveSource: toolsMoveSource,
	fillGear: toolsFillGear,
	step: toolsStep,
	randomizeLivingPositions: toolsRandomizeLivingPositions,
	addRandomLiving: toolsAddRandomLiving,
	randomFill: toolsRandomFill
};

function toolsNotify() {
	if (tools.onchange) tools.onchange();
}

function toolsEditTarget() {
	if (tools.selected) return tools.selected;
	if (tools.active === 'living') return tools.livingDefaults;
	return ink.brush;
}

function toolsEditLabel() {
	if (tools.selected) return 'Selected Living source';
	if (tools.active === 'living') return 'New Living defaults';
	return 'Brush defaults';
}

function toolsConfigure(key, value) {
	const target = toolsEditTarget();
	if (key === 'size' && Number.isFinite(value)) {
		target.size = Math.max(4, Math.min(160, value));
		return;
	}
	if (key === 'flow' && Number.isFinite(value)) {
		target.flow = Math.max(0.05, Math.min(1, value));
		return;
	}
	if (key === 'falloff') {
		if (value === 'cone' || value === 'flat') target.falloff = value;
		return;
	}
	if (key === 'animate') {
		target.animate = Boolean(value);
		return;
	}
	if (key === 'color') {
		toolsHexToRgb(String(value), target.color);
	}
}

function toolsSelectTool(name) {
	if (name !== 'move' && name !== 'brush' && name !== 'living' && name !== 'fill') return;
	tools.active = name;
	toolsNotify();
}

function toolsSelect(source) {
	tools.selected = source || null;
	toolsNotify();
}

function toolsReset() {
	tools.sources.length = 0;
	tools.selected = null;
	toolsNotify();
}

function toolsHitSource(wx, wy) {
	const minR = 10 / camera.scale;
	for (let i = tools.sources.length - 1; i >= 0; i--) {
		const source = tools.sources[i];
		const r = Math.max(source.size * 0.5, minR);
		if (Math.hypot(wx - source.x, wy - source.y) <= r) return source;
	}
	return null;
}

function toolsPlaceSource(wx, wy, targetGearId = null) {
	const defaults = tools.livingDefaults;
	const source = {
		id: tools.nextId++,
		x: wx, y: wy,
		targetGearId,
		size: defaults.size, flow: defaults.flow,
		falloff: defaults.falloff, shape: defaults.shape,
		animate: defaults.animate,
		color: new Float32Array(defaults.color)
	};
	tools.sources.push(source);
	tools.select(source);
	toolsStampSource(source);
	return source;
}

function toolsMoveSource(source, wx, wy) {
	if (!source) return;
	const x0 = source.x;
	const y0 = source.y;
	source.x = wx;
	source.y = wy;
	const g0 = toolsSourceGear(source, x0, y0);
	const g1 = toolsSourceGear(source, wx, wy);
	if (g0 && g0 === g1) {
		ink.paintLine(g0, x0, y0, wx, wy, source);
		return;
	}
	if (g0) ink.paint(g0, x0, y0, source);
	if (g1) ink.paint(g1, wx, wy, source);
}

function toolsFillGear(gear) {
	if (!gear) return;
	const color = ink.effectiveColor(ink.brush, toolsScratchColor);
	ink.fillGear(gear, color, 0.5, false);
}

function toolsGearById(id) {
	for (const gear of gears.items) if (gear.id === id) return gear;
	return null;
}

function toolsSourceGear(source, wx = source.x, wy = source.y) {
	if (source.targetGearId != null) {
		const gear = toolsGearById(source.targetGearId);
		if (!gear || Math.hypot(wx - gear.x, wy - gear.y) > gear.r) return null;
		return gear;
	}
	return input.hitGear(wx, wy);
}

function toolsStampSource(source) {
	const gear = toolsSourceGear(source);
	if (gear) ink.paint(gear, source.x, source.y, source);
}

function toolsStep() {
	for (let i = 0; i < tools.sources.length; i++) toolsStampSource(tools.sources[i]);
}

function toolsSampleGears() {
	const items = gears.items;
	const count = Math.ceil(items.length * 0.5);
	const indices = [];
	for (let i = 0; i < items.length; i++) indices.push(i);
	for (let i = 0; i < count; i++) {
		const j = i + Math.floor(Math.random() * (indices.length - i));
		const swap = indices[i];
		indices[i] = indices[j];
		indices[j] = swap;
	}
	const targets = [];
	for (let i = 0; i < count; i++) targets.push(items[indices[i]]);
	return targets;
}

function toolsPlaceOnGear(gear, targetGearId) {
	const angle = Math.random() * Math.PI * 2;
	const radius = Math.sqrt(Math.random()) * gear.r * 0.8;
	return toolsPlaceSource(
		gear.x + Math.cos(angle) * radius,
		gear.y + Math.sin(angle) * radius,
		targetGearId
	);
}

function toolsRandomizeLivingPositions() {
	const items = gears.items;
	if (!items.length) return;
	for (const source of tools.sources) {
		const gear = items[Math.floor(Math.random() * items.length)];
		const angle = Math.random() * Math.PI * 2;
		const radius = Math.sqrt(Math.random()) * gear.r * 0.8;
		source.x = gear.x + Math.cos(angle) * radius;
		source.y = gear.y + Math.sin(angle) * radius;
		if (source.targetGearId != null) source.targetGearId = gear.id;
	}
	toolsNotify();
}

function toolsAddRandomLiving() {
	if (!gears.items.length) return;
	for (const gear of toolsSampleGears()) toolsPlaceOnGear(gear, gear.id);
	toolsNotify();
}

function toolsRandomFill() {
	if (!tools.palette.length || !gears.items.length) return;
	for (const gear of toolsSampleGears()) {
		const hex = tools.palette[Math.floor(Math.random() * tools.palette.length)];
		ink.fillGear(gear, toolsHexToRgb(hex, toolsScratchColor), 0.5, true);
	}
}

function toolsHexToRgb(hex, out) {
	const value = parseInt(hex.slice(1), 16);
	out[0] = (value >> 16 & 255) / 255;
	out[1] = (value >> 8 & 255) / 255;
	out[2] = (value & 255) / 255;
	return out;
}

function toolsRgbToHex(rgb) {
	const part = v => Math.round(Math.max(0, Math.min(1, v)) * 255).toString(16).padStart(2, '0');
	return `#${part(rgb[0])}${part(rgb[1])}${part(rgb[2])}`;
}

if (typeof module !== 'undefined') module.exports = {tools};
