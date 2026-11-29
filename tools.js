// owns: drawing tool state, Living sources and canvas interaction
// edit for: brush settings, source behavior and pointer handling
const tools = {
	active: 'brush', size: 36, flow: 0.35, falloff: 'cone', animate: true, color: '#3dff9a', rgb: [61 / 255, 1, 154 / 255],
	palette: ['#3dff9a', '#3d9aff'],
	livingDefaults: {size: 36, flow: 0.35, falloff: 'cone', animate: true, color: '#3dff9a', rgb: [61 / 255, 1, 154 / 255]},
	sources: [], selected: null, dragging: null, dragDX: 0, dragDY: 0,
	canvas: null, hover: null, x: 0, y: 0, pointer: null, lastX: 0, lastY: 0, lastGear: null, elapsed: 0,
	onChange: null, init: toolsInit, select: toolsSelect, set: toolsSet, editor: toolsEditor,
	preview: toolsPreview, reset: toolsReset, step: toolsStep, addRandom: toolsAddRandom,
	randomizeSources: toolsRandomizeSources, randomFill: toolsRandomFill,
	removeSelected: toolsRemoveSelected, clearSources: toolsClearSources, deselect: toolsDeselect
};

function toolsInit(canvas) {
	tools.canvas = canvas;
	canvas.addEventListener('pointerdown', toolsDown);
	canvas.addEventListener('pointermove', toolsMove);
	canvas.addEventListener('pointerup', toolsUp);
	canvas.addEventListener('pointercancel', toolsUp);
	canvas.addEventListener('lostpointercapture', toolsUp);
	canvas.addEventListener('pointerleave', () => { if (tools.pointer === null) tools.hover = null; });
}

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
	tools.hover = null;
	tools.lastGear = null;
	tools.pointer = null;
	tools.dragging = null;
	tools.selected = null;
	tools.sources.length = 0;
	tools.elapsed = 0;
	toolsNotify();
}

function toolsGearAt(x, y) {
	for (let i = gears.items.length - 1; i >= 0; i--) {
		const item = gears.items[i];
		if (Math.hypot(x - item.x, y - item.y) <= item.r) return item;
	}
	return null;
}

function toolsPosition(event) {
	const rect = tools.canvas.getBoundingClientRect();
	tools.x = camera.worldX(event.clientX - rect.left);
	tools.y = camera.worldY(event.clientY - rect.top);
	tools.hover = toolsGearAt(tools.x, tools.y);
}

function toolsSourceAt(x, y) {
	const radius = 12 / camera.scale;
	for (let i = tools.sources.length - 1; i >= 0; i--) {
		const source = tools.sources[i];
		if (Math.hypot(x - source.x, y - source.y) <= radius) return source;
	}
	return null;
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

function toolsDown(event) {
	if (tools.pointer !== null || event.button !== 0) return;
	event.preventDefault();
	toolsPosition(event);
	tools.pointer = event.pointerId;
	tools.canvas.setPointerCapture(event.pointerId);
	tools.lastGear = null;
	if (tools.active === 'move' || tools.active === 'living') {
		let source = toolsSourceAt(tools.x, tools.y);
		if (!source && tools.active === 'living' && tools.hover) source = toolsCreateSource(tools.x, tools.y, null);
		tools.selected = source;
		tools.dragging = source;
		if (source) {
			tools.dragDX = source.x - tools.x;
			tools.dragDY = source.y - tools.y;
		}
		toolsNotify();
		return;
	}
	if (!tools.hover) return;
	if (tools.active === 'fill') ink.fill(tools.hover, tools);
	else toolsStamp();
}

function toolsStamp() {
	const item = tools.hover;
	if (!item) { tools.lastGear = null; return; }
	const distance = tools.lastGear === item ? Math.hypot(tools.x - tools.lastX, tools.y - tools.lastY) : 0;
	const steps = Math.max(1, Math.ceil(distance / (tools.size * 0.2)));
	for (let i = 1; i <= steps; i++) {
		const x = distance ? tools.lastX + (tools.x - tools.lastX) * i / steps : tools.x;
		const y = distance ? tools.lastY + (tools.y - tools.lastY) * i / steps : tools.y;
		ink.paint(item, x, y, toolsStampBrushFor(tools));
	}
	tools.lastX = tools.x;
	tools.lastY = tools.y;
	tools.lastGear = item;
}

function toolsSourceStamp(source, x, y) {
	const item = source.target || toolsGearAt(x, y);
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
	if (wasTargeted) source.target = toolsGearAt(x, y);
}

function toolsMove(event) {
	if (tools.pointer !== null && event.pointerId !== tools.pointer) return;
	toolsPosition(event);
	if (tools.pointer === null) return;
	if (tools.dragging) toolsDragSource(tools.dragging, tools.x + tools.dragDX, tools.y + tools.dragDY);
	else if (tools.active === 'brush') toolsStamp();
}

function toolsUp(event) {
	if (event.pointerId !== tools.pointer) return;
	tools.pointer = null;
	tools.dragging = null;
	tools.lastGear = null;
	if (event.pointerType !== 'mouse') tools.hover = null;
}

function toolsStep(dt) {
	if (dt <= 0) return;
	tools.elapsed += dt;
	while (tools.elapsed >= 1 / 30) {
		tools.elapsed -= 1 / 30;
		if (tools.pointer !== null && tools.active === 'brush' && tools.hover) toolsStamp();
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
	tools.selected = null;
	toolsNotify();
}

function toolsRemoveSelected() {
	const index = tools.sources.indexOf(tools.selected);
	if (index < 0) return;
	tools.sources.splice(index, 1);
	tools.selected = null;
	tools.dragging = null;
	toolsNotify();
}

function toolsClearSources() {
	tools.sources.length = 0;
	tools.selected = null;
	tools.dragging = null;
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
	if (!tools.hover || tools.active === 'move') return;
	const editor = toolsEditor();
	ctx.beginPath();
	if (tools.active === 'fill') ctx.arc(tools.hover.x, tools.hover.y, tools.hover.r, 0, Math.PI * 2);
	else ctx.arc(tools.x, tools.y, editor.size / 2, 0, Math.PI * 2);
	ctx.strokeStyle = editor.color;
	ctx.lineWidth = 1.5 / camera.scale;
	ctx.stroke();
}

if (typeof module !== 'undefined') module.exports = {tools, toolsGearAt, toolsCreateSource, toolsDragSource};
