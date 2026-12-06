// owns: drawing tool state, brush slots, Living sources and stamping actions
// edit for: brush settings, brush shape timelines, source behavior and random actions
const tools = {
	active: 'brush', slot: 0,
	palette: ['#3dff9a', '#3d9aff', '#ff5a3d', '#ffd23d', '#c93dff', '#ff3d9a'],
	sources: [], selected: null, autoFlow: true,
	lastX: 0, lastY: 0, lastGear: null, elapsed: 0, accumulator: 0,
	onChange: null, select: toolsSelect, selectSlot: toolsSelectSlot, set: toolsSet, editor: toolsEditor,
	stroke: toolsStroke, strokeEnd: toolsStrokeEnd, fillGear: toolsFillGear, placeGear: toolsPlaceGear,
	hitSource: toolsHitSource, selectSource: toolsSelectSource, placeSource: toolsPlaceSource,
	dragSource: toolsDragSource, preview: toolsPreview, reset: toolsReset, step: toolsStep,
	addRandom: toolsAddRandom, randomizeSources: toolsRandomizeSources, randomFill: toolsRandomFill,
	randomSlots: toolsRandomSlots, defaultSlots: toolsDefaultSlots,
	removeSelected: toolsRemoveSelected, toggleAutoFlow: toolsToggleAutoFlow,
	clearSources: toolsClearSources, clearGear: toolsClearGear, deselect: toolsDeselect,
	restore: toolsRestore, restoreSettings: toolsRestoreSettings, restoreSources: toolsRestoreSources,
	moveWithGroup: toolsMoveWithGroup
};

// deterministic default envelopes (1st flat, 2nd meander on/off, 3rd saw, then triangle, decay and multi-step)
// so initial state is repeatable and simple; reroll replaces all six with randomized shapes
const toolsSlotDefaults = [
	{size: 40, flow: 0.02, falloff: 'cone', animate: true, segments: [{duration: 400, sizeStart: 40, sizeEnd: 40, color: 0}, {duration: 400, sizeStart: 40, sizeEnd: 40, color: 0}]},
	{size: 44, flow: 0.025, falloff: 'flat', animate: true, segments: [{duration: 806, sizeStart: 40, sizeEnd: 40, color: 1}, {duration: 1474, sizeStart: 40, sizeEnd: 44, color: null}]},
	{size: 46, flow: 0.02, falloff: 'cone', animate: true, segments: [{duration: 400, sizeStart: 12, sizeEnd: 46, color: 2}, {duration: 400, sizeStart: 46, sizeEnd: 80, color: 2}]},
	{size: 45, flow: 0.02, falloff: 'cone', animate: true, segments: [{duration: 450, sizeStart: 15, sizeEnd: 75, color: 3}, {duration: 450, sizeStart: 75, sizeEnd: 15, color: 3}]},
	{size: 45, flow: 0.025, falloff: 'flat', animate: true, segments: [{duration: 350, sizeStart: 80, sizeEnd: 45, color: 4}, {duration: 350, sizeStart: 45, sizeEnd: 10, color: 4}]},
	{size: 48, flow: 0.02, falloff: 'cone', animate: true, segments: [{duration: 350, sizeStart: 15, sizeEnd: 75, color: 5}, {duration: 250, sizeStart: 75, sizeEnd: 30, color: 5}, {duration: 300, sizeStart: 30, sizeEnd: 60, color: 5}]}
];

tools.slots = toolsDefaultSlots();
tools.paletteRgb = tools.palette.map(hex => {
	const rgb = new Float32Array(3);
	toolsHexRgb(hex, rgb);
	return rgb;
});

function toolsMoveWithGroup(group, dx, dy) {
	for (const source of tools.sources) {
		const target = source.target || input.hitGear(source.x, source.y);
		if (!target || !group.members.includes(target)) continue;
		source.x += dx;
		source.y += dy;
	}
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
	if (toolsEditing() && tools.selected) return tools.selected;
	return tools.slots[tools.slot];
}

// Move, Move group and Living all edit a selected Living source through the same panel
function toolsEditing() {
	return tools.active === 'living' || tools.active === 'move' || tools.active === 'move-group';
}

// slot presets: one brush per palette color with randomized size, flow, edge and envelope
function toolsCreateSlot(index) {
	return {size: 12 + Math.floor(Math.random() * 77), flow: 0.005 * (2 + Math.floor(Math.random() * 5)),
		falloff: Math.random() < 0.5 ? 'cone' : 'flat', animate: true, color: tools.palette[index],
		rgb: toolsHexRgb(tools.palette[index], new Float32Array(3)), timeline: toolsRandomTimeline(index)};
}

function toolsDefaultSlots(palette = tools.palette) {
	return toolsSlotDefaults.map((spec, index) => ({
		size: spec.size, flow: spec.flow, falloff: spec.falloff, animate: spec.animate,
		color: palette[index], rgb: toolsHexRgb(palette[index], new Float32Array(3)),
		timeline: toolsCopyTimeline({segments: spec.segments})
	}));
}

function toolsRandomSlots() {
	for (let index = 0; index < tools.slots.length; index++) tools.slots[index] = toolsCreateSlot(index);
	tools.lastGear = null;
	toolsNotify();
}

// copies one brush onto another; receivers keep their own timeline copy
function toolsApplyBrush(from, to) {
	to.size = from.size;
	to.flow = from.flow;
	to.falloff = from.falloff;
	to.animate = from.animate;
	to.color = from.color;
	toolsHexRgb(from.color, to.rgb);
	to.timeline = toolsCopyTimeline(from.timeline);
}

// selecting a slot switches the manual brush; with a Living brush selected the slot is
// applied onto it, so re-clicking the active slot doubles as revert-to-preset
function toolsSelectSlot(index) {
	const editing = toolsEditing() && tools.selected;
	if (index === tools.slot && !editing) return;
	tools.slot = index;
	tools.lastGear = null;
	if (editing) toolsApplyBrush(tools.slots[index], tools.selected);
	toolsNotify();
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
	tools.accumulator = 0;
	toolsNotify();
}

function toolsRestoreSettings(settings) {
	tools.lastGear = null;
	tools.palette = settings.palette.slice();
	tools.paletteRgb = tools.palette.map(hex => toolsHexRgb(hex, new Float32Array(3)));
	tools.slots = settings.slots.map(toolsRestoreBrush);
	tools.slot = settings.slot;
	tools.active = settings.active;
	tools.autoFlow = settings.autoFlow;
	toolsNotify();
}

function toolsRestoreSources(sources, items) {
	tools.lastGear = null;
	tools.selected = null;
	tools.accumulator = 0;
	tools.elapsed = 0;
	const byId = new Map(items.map(item => [item.id, item]));
	tools.sources = sources.map(source => ({...toolsRestoreBrush(source), x: source.x, y: source.y, target: source.target === null ? null : byId.get(source.target)}));
	toolsNotify();
}

function toolsRestore(settings, sources, items) {
	tools.selected = null;
	toolsRestoreSettings(settings);
	toolsRestoreSources(sources, items);
}

function toolsRestoreBrush(brush) {
	return {size: brush.size, flow: brush.flow, falloff: brush.falloff, animate: brush.animate,
		color: brush.color, rgb: toolsHexRgb(brush.color, new Float32Array(3)), timeline: toolsCopyTimeline(brush.timeline)};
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

function toolsPaintMaterial(item, x, y, brush) {
	if (typeof particles !== 'undefined' && particles.mode !== 'off') particles.paint(item, x, y, brush);
	else ink.paint(item, x, y, brush);
}

// with gear color on, every fill (manual or random) also assigns the gear its own color
function toolsFillMaterial(item, brush, replace = false) {
	if (ink.gearColor) gears.setTint(item, brush.rgb);
	if (typeof particles !== 'undefined' && particles.mode !== 'off') particles.fill(item, brush);
	else ink.fill(item, brush, replace);
}

function toolsFillGear(gear) {
	toolsFillMaterial(gear, toolsEditor());
	if (typeof render !== 'undefined' && render.flash) render.flash(gear.id);
}

// place tool release: a standalone gear of the drawn size, then the same release resolution a
// Move drop gets (attach candidates, interleave-band clearance) plus a fresh ink pair rebuild
function toolsPlaceGear(x, y, r) {
	const item = gears.add(x, y, r);
	if (!item) return null;
	gears.relink([item]);
	if (typeof ink !== 'undefined' && ink.rebuild) ink.rebuild();
	return item;
}

function toolsCreateSource(x, y, target) {
	const source = {x, y, target, rgb: new Float32Array(3)};
	toolsApplyBrush(tools.slots[tools.slot], source);
	tools.sources.push(source);
	return source;
}

// stamps go through this preallocated wrapper so sampled color/size cost no allocation
const toolsStampBrush = {size: 0, flow: 0, falloff: 'cone', animate: false, color: '', rgb: new Float32Array(3)};
const toolsFillBrush = {rgb: new Float32Array(3)};
const toolsAutoStampBrush = {size: 0, flow: 0, falloff: 'cone', rgb: null};

// default envelope: four connected points, colors cycle through the shared palette
function toolsDefaultTimeline() {
	return {segments: [
		{duration: 400, sizeStart: 10, sizeEnd: 80, color: 0},
		{duration: 300, sizeStart: 80, sizeEnd: 30, color: 1},
		{duration: 300, sizeStart: 30, sizeEnd: 65, color: 0},
		{duration: 200, sizeStart: 65, sizeEnd: 10, color: 0}
	]};
}

// slot starting shape: 2-4 elements, 50 ms quantized durations, sizes 10-95 px
function toolsRandomTimeline(color) {
	const segments = [];
	const count = 2 + Math.floor(Math.random() * 3);
	let size = 10 + Math.floor(Math.random() * 86);
	for (let index = 0; index < count; index++) {
		const next = 10 + Math.floor(Math.random() * 86);
		segments.push({duration: 150 + Math.floor(Math.random() * 12) * 50, sizeStart: size, sizeEnd: next, color});
		size = next;
	}
	return {segments};
}

function toolsCopyTimeline(timeline) {
	return {segments: timeline.segments.map(segment => ({...segment}))};
}

function toolsBrushDuration(brush) {
	let total = 0;
	for (const segment of brush.timeline.segments) total += segment.duration;
	return total;
}

// color is a palette index, or null for an off segment; the loop repeats on the sim clock
function toolsBrushColor(brush, elapsed) {
	const segments = brush.timeline.segments;
	const total = toolsBrushDuration(brush);
	let phase = ((elapsed % total) + total) % total;
	for (const segment of segments) {
		if (phase < segment.duration) return segment.color;
		phase -= segment.duration;
	}
	return null;
}

// size interpolates linearly between the segment corners; off segments emit no paint
function toolsBrushSize(brush, elapsed) {
	const segments = brush.timeline.segments;
	const total = toolsBrushDuration(brush);
	let phase = ((elapsed % total) + total) % total;
	for (const segment of segments) {
		if (phase < segment.duration) {
			if (segment.color === null) return 0;
			const start = segment.sizeStart ?? brush.size;
			return start + ((segment.sizeEnd ?? brush.size) - start) * phase / segment.duration;
		}
		phase -= segment.duration;
	}
	return brush.size;
}

// effective paint size: base size when the loop is off, sampled otherwise
function toolsBrushPaintSize(brush) {
	return brush.animate === false ? brush.size : toolsBrushSize(brush, tools.elapsed);
}

// an animated brush paints the sampled palette color and size; off zones and zero
// size emit no stamp; an unanimated brush stamps with itself
function toolsStampFor(brush, elapsed = tools.elapsed) {
	if (brush.animate === false) return brush;
	const color = toolsBrushColor(brush, elapsed);
	if (color === null) return null;
	const size = toolsBrushSize(brush, elapsed);
	if (size <= 0) return null;
	toolsStampBrush.size = size;
	toolsStampBrush.flow = brush.flow;
	toolsStampBrush.falloff = brush.falloff;
	toolsStampBrush.color = tools.palette[color];
	const rgb = tools.paletteRgb[color];
	for (let i = 0; i < 3; i++) toolsStampBrush.rgb[i] = rgb[i];
	return toolsStampBrush;
}

function toolsStamp(item, x, y, brush) {
	const stamp = toolsStampFor(brush);
	if (!stamp) return;
	toolsPaintMaterial(item, x, y, stamp);
}

// stroke interpolates from the previous stamp so fast drags leave no gaps; a
// gear change or strokeEnd restarts the path at the current point
function toolsStroke(item, x, y) {
	if (!item) return;
	const brush = tools.slots[tools.slot];
	const distance = tools.lastGear === item ? Math.hypot(x - tools.lastX, y - tools.lastY) : 0;
	const steps = Math.max(1, Math.ceil(distance / (brush.size * 0.2)));
	for (let i = 1; i <= steps; i++) {
		const sx = distance ? tools.lastX + (x - tools.lastX) * i / steps : x;
		const sy = distance ? tools.lastY + (y - tools.lastY) * i / steps : y;
		toolsStamp(item, sx, sy, brush);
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
	if (!item) return;
	const distance = Math.hypot(x - item.x, y - item.y);
	if (distance > (item.outerR ?? item.r)) return;
	if (!tools.autoFlow) {
		toolsStamp(item, x, y, source);
		return;
	}
	const stamp = toolsStampFor(source);
	if (!stamp || !(stamp.size > 0)) return;
	// Normalize to one brush-width of surface travel per simulation second.
	const flow = Math.min(1, stamp.flow * Math.abs(item.omega) * distance / stamp.size);
	if (!(flow > 0)) return;
	toolsAutoStampBrush.size = stamp.size;
	toolsAutoStampBrush.flow = flow;
	toolsAutoStampBrush.falloff = stamp.falloff;
	toolsAutoStampBrush.rgb = stamp.rgb;
	toolsPaintMaterial(item, x, y, toolsAutoStampBrush);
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
	tools.accumulator += dt;
	while (tools.accumulator >= 1 / 30) {
		tools.accumulator -= 1 / 30;
		tools.elapsed += 1000 / 30;
		if (tools.active === 'brush' && input.drawOpen()) tools.stroke(input.selected, input.worldX, input.worldY);
		for (let i = 0; i < tools.sources.length; i++) {
			const source = tools.sources[i];
			toolsSourceStamp(source, source.x, source.y);
		}
	}
}

function toolsAddRandom() {
	if (!gears.items.length) return 0;
	let added = 0;
	for (const item of toolsSampleGears()) {
		const angle = Math.random() * Math.PI * 2;
		const radius = (item.rootR ?? item.r) * (0.45 + Math.random() * 0.4);
		const source = toolsCreateSource(item.x + Math.cos(angle) * radius, item.y + Math.sin(angle) * radius, item);
		if (tools.palette.length) {
			const color = Math.floor(Math.random() * tools.palette.length);
			source.color = tools.palette[color];
			toolsHexRgb(source.color, source.rgb);
			for (const segment of source.timeline.segments) if (segment.color !== null) segment.color = color;
		}
		added++;
	}
	toolsNotify();
	return added;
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
	if (!items.length) return 0;
	for (const source of tools.sources) {
		const item = items[Math.floor(Math.random() * items.length)];
		const angle = Math.random() * Math.PI * 2;
		const radius = Math.sqrt(Math.random()) * (item.rootR ?? item.r) * 0.8;
		source.x = item.x + Math.cos(angle) * radius;
		source.y = item.y + Math.sin(angle) * radius;
		if (source.target) source.target = item;
	}
	toolsNotify();
	return tools.sources.length;
}

function toolsRandomFill() {
	if (!gears.items.length || !tools.palette.length) return 0;
	let painted = 0;
	for (const item of toolsSampleGears()) {
		const hex = tools.palette[Math.floor(Math.random() * tools.palette.length)];
		toolsHexRgb(hex, toolsFillBrush.rgb);
		toolsFillMaterial(item, toolsFillBrush, true);
		if (typeof render !== 'undefined' && render.flash) render.flash(item.id);
		painted++;
	}
	return painted;
}

function toolsHexRgb(hex, out) {
	for (let i = 0; i < 3; i++) out[i] = parseInt(hex.slice(1 + i * 2, 3 + i * 2), 16) / 255;
	return out;
}

// one scene-wide switch for every Living source; brushes keep only their manual flow
function toolsToggleAutoFlow() {
	tools.autoFlow = !tools.autoFlow;
	toolsNotify();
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

// erases one gear's material (ink or particles) and its own color tint
function toolsClearGear(gear) {
	if (!gear) return false;
	if (typeof particles !== 'undefined' && particles.mode !== 'off') particles.clearGear(gear);
	else ink.clearGear(gear);
	gears.setTint(gear, null);
	return true;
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
		ctx.strokeStyle = tools.active === 'remove-source' && selected ? '#ff6a5a' : source.color;
		ctx.lineWidth = (selected ? 2.5 : 1.5) / camera.scale;
		ctx.stroke();
		ctx.beginPath();
		ctx.arc(source.x, source.y, 2 / camera.scale, 0, Math.PI * 2);
		ctx.fillStyle = source.color;
		ctx.fill();
	}
	if (input.mode === 'drag-gear' && input.dragGear) {
		const gear = input.dragGear;
		ctx.beginPath();
		ctx.arc(gear.x, gear.y, (gear.outerR ?? gear.r) + 4 / camera.scale, 0, Math.PI * 2);
		ctx.strokeStyle = '#ffffff';
		ctx.lineWidth = 1.5 / camera.scale;
		ctx.stroke();
	}
	// place tool: the gear being drawn, quantized like the final gear so the preview stays honest
	if (input.mode === 'place-draw' && input.placeR > 0) {
		const radius = typeof gears.shapeFor === 'function' ? gears.shapeFor(Math.max(8, input.placeR)).r : input.placeR;
		ctx.beginPath();
		ctx.arc(input.placeX, input.placeY, radius, 0, Math.PI * 2);
		ctx.moveTo(input.placeX, input.placeY);
		ctx.lineTo(input.worldX, input.worldY);
		ctx.strokeStyle = '#ffffff';
		ctx.lineWidth = 1.5 / camera.scale;
		ctx.stroke();
	}
	if (!input.hovered || tools.active === 'move' || tools.active === 'move-group' || tools.active === 'place') return;
	const editor = toolsEditor();
	ctx.beginPath();
	if (tools.active === 'fill' || tools.active === 'remove-gear') {
		const radius = typeof particles !== 'undefined' && particles.mode === 'gravity' ? input.hovered.r : (input.hovered.outerR ?? input.hovered.r);
		ctx.arc(input.hovered.x, input.hovered.y, radius, 0, Math.PI * 2);
	} else ctx.arc(input.worldX, input.worldY, toolsBrushPaintSize(editor) / 2, 0, Math.PI * 2);
	if (tools.active === 'remove-gear') ctx.strokeStyle = '#ff6a5a';
	else {
		// animated brushes stamp sampled palette colors, so the cursor rides the live element color; off zones fall back to the slot color
		const stamp = toolsStampFor(editor);
		ctx.strokeStyle = tools.active !== 'fill' && stamp && stamp.color ? stamp.color : editor.color;
	}
	ctx.lineWidth = 1.5 / camera.scale;
	ctx.stroke();
}

// envelope geometry: retime adjacent spans, rescale the loop, move a connected point,
// split a span at its midpoint, remove a span and reconnect the rest
function toolsBrushBoundary(brush, index, change) {
	const segments = brush.timeline.segments;
	if (index < 0 || index >= segments.length - 1) return;
	const left = segments[index];
	const right = segments[index + 1];
	const delta = Math.max(50 - left.duration, Math.min(right.duration - 50, Math.round(change)));
	left.duration += delta;
	right.duration -= delta;
}

function toolsBrushResize(brush, target) {
	const segments = brush.timeline.segments;
	const total = toolsBrushDuration(brush);
	target = Math.max(segments.length * 50, Math.min(30000, Math.round(target)));
	let remaining = target - segments.length * 50;
	const spare = remaining;
	const weight = total - segments.length * 50;
	segments.forEach((segment, index) => {
		const share = index === segments.length - 1 ? remaining : Math.min(remaining, Math.round((weight ? (segment.duration - 50) / weight : 1 / segments.length) * spare));
		segment.duration = 50 + share;
		remaining -= share;
	});
}

function toolsBrushPoint(brush, index, edge, size, linked) {
	const segments = brush.timeline.segments;
	size = Math.max(0, Math.min(100, Math.round(size)));
	segments[index][edge === 'start' ? 'sizeStart' : 'sizeEnd'] = size;
	if (!linked) return;
	if (edge === 'start' && index > 0) segments[index - 1].sizeEnd = size;
	if (edge === 'end' && index < segments.length - 1) segments[index + 1].sizeStart = size;
}

function toolsBrushSplit(brush, index) {
	const segments = brush.timeline.segments;
	const segment = segments[index];
	if (segments.length >= 16 || segment.duration < 100) return false;
	const duration = Math.floor(segment.duration / 2);
	const mid = (segment.sizeStart + segment.sizeEnd) / 2;
	segments.splice(index + 1, 0, {...segment, duration: segment.duration - duration, sizeStart: mid});
	segment.duration = duration;
	segment.sizeEnd = mid;
	return true;
}

function toolsBrushRemove(brush, index) {
	const segments = brush.timeline.segments;
	if (segments.length < 2) return false;
	const removed = segments.splice(index, 1)[0];
	segments[Math.min(index, segments.length - 1)].duration += removed.duration;
	segments.forEach((segment, position, all) => { if (position) segment.sizeStart = all[position - 1].sizeEnd; });
	return true;
}

if (typeof module !== 'undefined') module.exports = {tools, toolsDefaultSlots, toolsCreateSource, toolsDragSource, toolsDefaultTimeline, toolsCopyTimeline,
	toolsApplyBrush, toolsBrushDuration, toolsBrushColor, toolsBrushSize, toolsBrushPaintSize, toolsBrushBoundary, toolsBrushResize,
	toolsBrushPoint, toolsBrushSplit, toolsBrushRemove, toolsStampFor};
