// owns: drawing tool state, Living sources and stamping actions
// edit for: brush settings, source behavior and random actions
const tools = {
	active: 'brush', size: 36, flow: 0.35, falloff: 'cone', animate: true, color: '#3dff9a', rgb: [61 / 255, 1, 154 / 255],
	palette: ['#3dff9a', '#3d9aff'],
	livingDefaults: {size: 36, flow: 0.35, falloff: 'cone', animate: true, color: '#3dff9a', rgb: [61 / 255, 1, 154 / 255]},
	sources: [], selected: null,
	lastX: 0, lastY: 0, lastGear: null, elapsed: 0,
	onChange: null, select: toolsSelect, set: toolsSet, editor: toolsEditor,
	stroke: toolsStroke, strokeEnd: toolsStrokeEnd, fillGear: toolsFillGear,
	hitSource: toolsHitSource, selectSource: toolsSelectSource, placeSource: toolsPlaceSource,
	dragSource: toolsDragSource, preview: toolsPreview, reset: toolsReset, step: toolsStep,
	addRandom: toolsAddRandom, randomizeSources: toolsRandomizeSources, randomFill: toolsRandomFill,
	removeSelected: toolsRemoveSelected, clearSources: toolsClearSources, deselect: toolsDeselect
};

function toolsNotify() {
	if (tools.onChange) tools.onChange();
}

function toolsSelect(name) {
	tools.active = name;
	tools.lastGear = null;
	toolsNotify();
}

function toolsEditor() {
	if (tools.active === 'living' || tools.active === 'move') return tools.selected || tools.livingDefaults;
	return tools;
}

function toolsSet(key, value) {
	const editor = toolsEditor();
	editor[key] = value;
	if (key === 'color') toolsHexRgb(value, editor.rgb);
}

function toolsReset() {
	tools.lastGear = null;
	tools.selected = null;
	tools.sources.length = 0;
	tools.elapsed = 0;
	toolsNotify();
}

function toolsHitSource(x, y) {
	const radius = 12 / camera.scale;
	for (let i = tools.sources.length - 1; i >= 0; i--) {
		const source = tools.sources[i];
		if (Math.hypot(x - source.x, y - source.y) <= radius) return source;
	}
	return null;
}

function toolsSelectSource(source) {
	tools.selected = source || null;
	toolsNotify();
}

function toolsPlaceSource(x, y) {
	const source = toolsCreateSource(x, y, null);
	toolsSelectSource(source);
	return source;
}

function toolsFillGear(gear) {
	ink.fill(gear, tools);
}

function toolsCreateSource(x, y, target) {
	const defaults = tools.livingDefaults;
	const source = {x, y, target, size: defaults.size, flow: defaults.flow, falloff: defaults.falloff,
		animate: defaults.animate, color: defaults.color, rgb: defaults.rgb.slice()};
	tools.sources.push(source);
	return source;
}

// stamps go through this preallocated wrapper so the animated color drift costs no allocation
const toolsStampBrush = {size: 0, flow: 0, falloff: 'cone', animate: false, color: '', rgb: new Float32Array(3)};
const toolsDriftColor = new Float32Array([0x3d / 255, 0x9a / 255, 1]);
const toolsFillBrush = {rgb: new Float32Array(3)};

// color drifts base -> drift -> base over 4 s, phase from the sim clock (tools.elapsed)
function toolsStampFor(brush) {
	toolsStampBrush.size = brush.size;
	toolsStampBrush.flow = brush.flow;
	toolsStampBrush.falloff = brush.falloff;
	const wave = 1 - Math.abs(1 - 2 * ((tools.elapsed / 4) % 1));
	for (let i = 0; i < 3; i++) toolsStampBrush.rgb[i] = brush.rgb[i] + (toolsDriftColor[i] - brush.rgb[i]) * wave;
	return toolsStampBrush;
}

function toolsStampBrushFor(brush) {
	return brush.animate === false ? brush : toolsStampFor(brush);
}

// stroke interpolates from the previous stamp so fast drags leave no gaps; a
// gear change or strokeEnd restarts the path at the current point
function toolsStroke(item, x, y) {
	if (!item) return;
	const distance = tools.lastGear === item ? Math.hypot(x - tools.lastX, y - tools.lastY) : 0;
	const steps = Math.max(1, Math.ceil(distance / (tools.size * 0.2)));
	for (let i = 1; i <= steps; i++) {
		const sx = distance ? tools.lastX + (x - tools.lastX) * i / steps : x;
		const sy = distance ? tools.lastY + (y - tools.lastY) * i / steps : y;
		ink.paint(item, sx, sy, toolsStampBrushFor(tools));
	}
	tools.lastX = x;
	tools.lastY = y;
	tools.lastGear = item;
}

function toolsStrokeEnd() {
	tools.lastGear = null;
}

function toolsSourceStamp(source, x, y) {
	const item = source.target || input.hitGear(x, y);
	if (!item || Math.hypot(x - item.x, y - item.y) > item.r) return;
	ink.paint(item, x, y, toolsStampBrushFor(source));
}

function toolsDragSource(source, x, y) {
	const dx = x - source.x;
	const dy = y - source.y;
	const steps = Math.ceil(Math.hypot(dx, dy) / (source.size * 0.2));
	if (!steps) return;
	const wasTargeted = !!source.target;
	if (wasTargeted) source.target = null;
	if (sim.timeScale > 0) {
		for (let i = 1; i <= steps; i++) toolsSourceStamp(source, source.x + dx * i / steps, source.y + dy * i / steps);
	}
	source.x = x;
	source.y = y;
	if (wasTargeted) source.target = input.hitGear(x, y);
}

function toolsStep(dt) {
	if (dt <= 0) return;
	tools.elapsed += dt;
	while (tools.elapsed >= 1 / 30) {
		tools.elapsed -= 1 / 30;
		if (tools.active === 'brush' && input.drawOpen()) tools.stroke(input.selected, input.worldX, input.worldY);
		for (let i = 0; i < tools.sources.length; i++) {
			const source = tools.sources[i];
			toolsSourceStamp(source, source.x, source.y);
		}
	}
}

function toolsAddRandom() {
	if (!gears.items.length) return;
	for (const item of toolsSampleGears()) {
		const angle = Math.random() * Math.PI * 2;
		const radius = item.r * (0.45 + Math.random() * 0.4);
		toolsCreateSource(item.x + Math.cos(angle) * radius, item.y + Math.sin(angle) * radius, item);
	}
	toolsNotify();
}

// ceil(n/2) distinct gears, resampled fresh on every call — shared by the Living and Fill random actions
function toolsSampleGears() {
	const items = gears.items;
	const count = Math.ceil(items.length / 2);
	const indices = [];
	for (let i = 0; i < items.length; i++) indices.push(i);
	for (let i = 0; i < count; i++) {
		const pick = i + Math.floor(Math.random() * (items.length - i));
		const swap = indices[i];
		indices[i] = indices[pick];
		indices[pick] = swap;
	}
	const targets = [];
	for (let i = 0; i < count; i++) targets.push(items[indices[i]]);
	return targets;
}

function toolsRandomizeSources() {
	const items = gears.items;
	if (!items.length) return;
	for (const source of tools.sources) {
		const item = items[Math.floor(Math.random() * items.length)];
		const angle = Math.random() * Math.PI * 2;
		const radius = Math.sqrt(Math.random()) * item.r * 0.8;
		source.x = item.x + Math.cos(angle) * radius;
		source.y = item.y + Math.sin(angle) * radius;
		if (source.target) source.target = item;
	}
	toolsNotify();
}

function toolsRandomFill() {
	if (!gears.items.length) return;
	for (const item of toolsSampleGears()) {
		const hex = tools.palette[Math.floor(Math.random() * tools.palette.length)];
		ink.fill(item, {rgb: toolsHexRgb(hex, toolsFillBrush.rgb)}, true);
	}
}

function toolsHexRgb(hex, out) {
	for (let i = 0; i < 3; i++) out[i] = parseInt(hex.slice(1 + i * 2, 3 + i * 2), 16) / 255;
	return out;
}

function toolsDeselect() {
	toolsSelectSource(null);
}

function toolsRemoveSelected() {
	const index = tools.sources.indexOf(tools.selected);
	if (index < 0) return;
	tools.sources.splice(index, 1);
	tools.selected = null;
	toolsNotify();
}

function toolsClearSources() {
	tools.sources.length = 0;
	tools.selected = null;
	toolsNotify();
}

function toolsPreview(ctx) {
	for (let i = 0; i < tools.sources.length; i++) {
		const source = tools.sources[i];
		const selected = source === tools.selected;
		const radius = (selected ? 8 : 6) / camera.scale;
		ctx.beginPath();
		ctx.arc(source.x, source.y, radius, 0, Math.PI * 2);
		ctx.fillStyle = '#101c1d';
		ctx.fill();
		ctx.strokeStyle = source.color;
		ctx.lineWidth = (selected ? 2.5 : 1.5) / camera.scale;
		ctx.stroke();
		ctx.beginPath();
		ctx.arc(source.x, source.y, 2 / camera.scale, 0, Math.PI * 2);
		ctx.fillStyle = source.color;
		ctx.fill();
	}
	if (!input.hovered || tools.active === 'move') return;
	const editor = toolsEditor();
	ctx.beginPath();
	if (tools.active === 'fill') ctx.arc(input.hovered.x, input.hovered.y, input.hovered.r, 0, Math.PI * 2);
	else ctx.arc(input.worldX, input.worldY, editor.size / 2, 0, Math.PI * 2);
	ctx.strokeStyle = editor.color;
	ctx.lineWidth = 1.5 / camera.scale;
	ctx.stroke();
}

if (typeof module !== 'undefined') module.exports = {tools, toolsCreateSource, toolsDragSource};
