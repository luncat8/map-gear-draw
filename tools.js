// owns: drawing tool state, Living sources and canvas interaction
// edit for: brush settings, source behavior and pointer handling
const tools = {
	active: 'brush', size: 36, flow: 0.35, falloff: 'cone', color: '#3dff9a', rgb: [61 / 255, 1, 154 / 255],
	livingDefaults: {size: 36, flow: 0.35, falloff: 'cone', color: '#3dff9a', rgb: [61 / 255, 1, 154 / 255]},
	sources: [], selected: null, dragging: null, dragDX: 0, dragDY: 0,
	canvas: null, hover: null, x: 0, y: 0, pointer: null, lastX: 0, lastY: 0, lastGear: null, elapsed: 0,
	onChange: null, init: toolsInit, select: toolsSelect, set: toolsSet, editor: toolsEditor,
	preview: toolsPreview, reset: toolsReset, step: toolsStep, addRandom: toolsAddRandom,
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
	if (key !== 'color') return;
	for (let i = 0; i < 3; i++) editor.rgb[i] = parseInt(value.slice(1 + i * 2, 3 + i * 2), 16) / 255;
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
		color: defaults.color, rgb: defaults.rgb.slice()};
	tools.sources.push(source);
	return source;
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
		ink.paint(item, x, y, tools);
	}
	tools.lastX = tools.x;
	tools.lastY = tools.y;
	tools.lastGear = item;
}

function toolsSourceStamp(source, x, y) {
	const item = source.target || toolsGearAt(x, y);
	if (!item || Math.hypot(x - item.x, y - item.y) > item.r) return;
	ink.paint(item, x, y, source);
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
	const candidates = gears.items.slice();
	const count = Math.ceil(candidates.length / 2);
	for (let i = 0; i < count; i++) {
		const index = i + Math.floor(Math.random() * (candidates.length - i));
		[candidates[i], candidates[index]] = [candidates[index], candidates[i]];
		const item = candidates[i];
		const angle = Math.random() * Math.PI * 2;
		const radius = item.r * (0.45 + Math.random() * 0.4);
		toolsCreateSource(item.x + Math.cos(angle) * radius, item.y + Math.sin(angle) * radius, item);
	}
	toolsNotify();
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
