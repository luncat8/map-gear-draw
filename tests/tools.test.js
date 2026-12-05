// owns: Living source and tool-action regressions
// edit for: independent settings, stamping and source lifecycle
const test = require('node:test');
const assert = require('node:assert/strict');
global.document = {activeElement: null, addEventListener() {}};
global.camera = {scale: 1, worldX: x => x, worldY: y => y};
global.gears = {items: []};
global.sim = {timeScale: 1};
const stamps = [];
global.ink = {paint: (item, x, y, brush) => stamps.push({item, x, y, brush}), fill() {}};
const {tools, toolsCreateSource, toolsDragSource, toolsDefaultTimeline, toolsBrushDuration, toolsBrushColor, toolsBrushSize,
	toolsBrushBoundary, toolsBrushResize, toolsBrushPoint, toolsBrushSplit, toolsBrushRemove, toolsApplyBrush} = require('../tools');
const {input} = require('../input');
global.tools = tools;
global.input = input;
const handlers = {};
input.init({style: {}, addEventListener(name, handler) { handlers[name] = handler; },
	getBoundingClientRect() { return {left: 0, top: 0}; }, setPointerCapture() {}});
let clock = 0;
input.now = () => clock;
const pointer = (x, y) => ({button: 0, pointerId: 1, pointerType: 'mouse', clientX: x, clientY: y, preventDefault() {}});

// hover first, then press once the 180 ms draw gate has expired
function pressGated(x, y) {
	handlers.pointermove(pointer(x, y));
	clock += 200;
	handlers.pointerdown(pointer(x, y));
	handlers.pointerup(pointer(x, y));
}

function reset() {
	clock = 0;
	input.reset();
	tools.reset();
	tools.active = 'brush';
	tools.slot = 0;
	// gears here carry no omega; stamp-identity tests use manual flow, auto flow has its own test
	tools.autoFlow = false;
	toolsApplyBrush({size: 36, flow: 0.35, falloff: 'cone', animate: true, color: '#3dff9a', timeline: toolsDefaultTimeline()}, tools.slots[0]);
	gears.items = [{id: 1, x: 100, y: 100, r: 80}, {id: 2, x: 300, y: 100, r: 80}];
	sim.timeScale = 1;
	stamps.length = 0;
}

test('auto flow starts on as one scene-wide setting, not a brush property', () => {
	assert.equal(tools.autoFlow, true);
	reset();
	const source = toolsCreateSource(140, 100, null);
	assert.equal('autoFlow' in source, false);
	assert.equal('autoFlow' in tools.slots[0], false);
});

test('Living source persists and paints after release and tool changes, but not when paused', () => {
	reset();
	tools.select('living');
	pressGated(120, 100);
	assert.equal(tools.sources.length, 1);
	tools.select('brush');
	tools.step(1 / 30);
	assert.equal(stamps.length, 1);
	assert.equal(stamps[0].item, gears.items[0]);
	tools.step(0);
	assert.equal(stamps.length, 1);
	tools.step(0.1);
	assert.equal(stamps.length, 4);
});

test('source settings are independent; selecting, dragging and removing do not create duplicates', () => {
	reset();
	tools.select('living');
	tools.set('color', '#ff0000');
	pressGated(120, 100);
	tools.set('size', 70);
	assert.equal(tools.sources[0].size, 70);
	assert.equal(tools.slots[tools.slot].size, 36, 'editing a selected source does not reach its slot');
	tools.select('brush');
	assert.equal(tools.slots[0].color, '#ff0000', 'a new source is seeded from the active slot');
	assert.equal(tools.slots[0].size, 36);
	tools.select('move');
	sim.timeScale = 0;
	handlers.pointerdown(pointer(120, 100));
	handlers.pointermove(pointer(140, 100));
	handlers.pointerup(pointer(140, 100));
	assert.equal(tools.sources.length, 1);
	assert.equal(tools.sources[0].x, 140);
	assert.equal(stamps.length, 0);
	tools.removeSelected();
	assert.equal(tools.sources.length, 0);
});

test('random sources target distinct gears and accumulate without changing selection or tool', () => {
	reset();
	gears.items.push({id: 3, x: 500, y: 100, r: 80});
	tools.select('brush');
	const original = toolsCreateSource(100, 100, null);
	tools.selected = original;
	tools.addRandom();
	assert.equal(tools.active, 'brush');
	assert.equal(tools.selected, original);
	assert.equal(tools.sources.length, 3);
	assert.equal(new Set(tools.sources.slice(1).map(source => source.target)).size, 2);
	tools.addRandom();
	assert.equal(tools.sources.length, 5);
	tools.clearSources();
	assert.equal(tools.sources.length, 0);
	gears.items.length = 0;
	tools.addRandom();
	assert.equal(tools.sources.length, 0);
});

test('explicit target cannot paint an overlapping neighbor and dragging across empty space leaves no teleport stroke', () => {
	reset();
	gears.items[1] = {id: 2, x: 100, y: 100, r: 60};
	const source = toolsCreateSource(100, 100, gears.items[0]);
	tools.step(1 / 30);
	assert.equal(stamps[0].item, gears.items[0]);
	stamps.length = 0;
	toolsDragSource(source, 400, 100);
	assert.equal(source.target, null);
	assert.ok(stamps.every(stamp => stamp.x <= 180));
	tools.step(1 / 30);
	assert.ok(stamps.every(stamp => stamp.x <= 180));
});

test('random fill hits ceil(n/2) distinct gears with palette colors through the shared fill API', () => {
	reset();
	gears.items.push({id: 3, x: 500, y: 100, r: 80});
	const fills = [];
	global.ink.fill = (item, brush, replace) => fills.push({item, rgb: [...brush.rgb], replace});
	try {
		tools.randomFill();
		assert.equal(fills.length, 2);
		assert.notEqual(fills[0].item, fills[1].item);
		const palette = [[61 / 255, 1, 154 / 255], [61 / 255, 154 / 255, 1], [1, 90 / 255, 61 / 255],
			[1, 210 / 255, 61 / 255], [201 / 255, 61 / 255, 1], [1, 61 / 255, 154 / 255]];
		for (const entry of fills) {
			assert.equal(entry.replace, true);
			assert.ok(palette.some(color => color.every((channel, index) => Math.abs(channel - entry.rgb[index]) < 1e-6)));
		}
		assert.equal(tools.active, 'brush', 'random actions never change the active tool');
	} finally {
		global.ink.fill = () => {};
	}
});

test('with gear color on, manual and random fills assign the fill color as the gear color', () => {
	reset();
	gears.items.push({id: 3, x: 500, y: 100, r: 80});
	const tints = new Map();
	gears.setTint = (item, rgb) => tints.set(item, [...rgb]);
	try {
		tools.randomFill();
		assert.equal(tints.size, 0, 'gear color off leaves gears uncolored');
		global.ink.gearColor = true;
		const filled = [];
		global.ink.fill = (item, brush) => filled.push({item, rgb: [...brush.rgb]});
		tools.randomFill();
		assert.equal(tints.size, 2);
		for (const entry of filled) assert.deepEqual(tints.get(entry.item), entry.rgb);
	} finally {
		global.ink.gearColor = false;
		global.ink.fill = () => {};
		delete gears.setTint;
	}
});

test('randomize sources repositions every source inside some gear and keeps identity', () => {
	reset();
	tools.addRandom();
	assert.equal(tools.sources.length, 1);
	const source = tools.sources[0];
	tools.randomizeSources();
	assert.equal(tools.sources.length, 1);
	assert.ok(tools.sources[0] === source);
	assert.ok(gears.items.some(item => Math.hypot(source.x - item.x, source.y - item.y) <= item.r * 0.8 + 1e-6));
	assert.ok(gears.items.includes(source.target), 'explicit target re-evaluates to the chosen gear');
});

test('timeline stamps sample palette color and interpolated size; off zones emit no stamp', () => {
	reset();
	tools.select('living');
	pressGated(120, 100);
	stamps.length = 0;
	tools.step(0.05);
	assert.equal(stamps.length, 1);
	const stamp = stamps[0].brush;
	assert.equal(stamp.color, tools.palette[0], 'first segment paints palette color 0');
	assert.ok(stamp.size > 10 && stamp.size < 80, 'size interpolates between the segment corners');
	tools.sources[0].timeline.segments[0].color = null;
	stamps.length = 0;
	tools.elapsed = 0;
	tools.step(0.05);
	assert.equal(stamps.length, 0, 'off segments emit no stamp');
	tools.sources[0].timeline.segments[0].color = 0;
	tools.sources[0].timeline.segments[0].sizeStart = 0;
	tools.sources[0].timeline.segments[0].sizeEnd = 0;
	stamps.length = 0;
	tools.elapsed = 100;
	tools.step(0.05);
	assert.equal(stamps.length, 0, 'zero size emits no stamp');
});

test('fixed-step clock advances timeline in milliseconds and freezes when paused', () => {
	reset();
	tools.slots[0].timeline = {segments: [
		{duration: 100, sizeStart: 10, sizeEnd: 10, color: 0},
		{duration: 100, sizeStart: 20, sizeEnd: 20, color: 1},
		{duration: 100, sizeStart: 30, sizeEnd: 30, color: null}
	]};
	const source = toolsCreateSource(120, 100, null);
	tools.step(0.1);
	assert.ok(Math.abs(tools.elapsed - 100) < 1e-6);
	assert.equal(toolsBrushColor(source, tools.elapsed), 1);
	tools.step(0.1);
	assert.equal(toolsBrushColor(source, tools.elapsed), null);
	const elapsed = tools.elapsed;
	tools.step(0);
	assert.equal(tools.elapsed, elapsed);
	tools.step(0.1);
	assert.equal(toolsBrushColor(source, tools.elapsed), 0);
});

test('animate off stamps with the brush itself at the base color and size', () => {
	reset();
	tools.select('living');
	pressGated(120, 100);
	tools.set('animate', false);
	stamps.length = 0;
	tools.step(1 / 30);
	assert.equal(stamps.length, 1);
	assert.equal(stamps[0].brush, tools.sources[0], 'animate off stamps with the brush itself');
});

test('envelope operations keep continuity, bounds and duration', () => {
	const brush = {size: 36, timeline: toolsDefaultTimeline()};
	assert.equal(toolsBrushDuration(brush), 1200);
	assert.equal(toolsBrushColor(brush, 0), 0);
	assert.equal(toolsBrushColor(brush, 1300), 0, 'the loop repeats on the sim clock');
	assert.equal(toolsBrushSize(brush, 200), 45, 'size interpolates linearly');
	toolsBrushPoint(brush, 0, 'end', 94, true);
	assert.equal(brush.timeline.segments[1].sizeStart, 94, 'envelope points join their neighbors');
	toolsBrushSplit(brush, 0);
	assert.equal(brush.timeline.segments.length, 5);
	assert.equal(brush.timeline.segments[0].sizeEnd, brush.timeline.segments[1].sizeStart, 'splitting keeps continuity');
	toolsBrushRemove(brush, 0);
	assert.equal(brush.timeline.segments.length, 4);
	assert.equal(brush.timeline.segments[1].sizeStart, brush.timeline.segments[0].sizeEnd, 'removal reconnects the envelope');
	toolsBrushBoundary(brush, 0, -9999);
	assert.equal(brush.timeline.segments[0].duration, 50, 'boundaries keep the 50 ms floor on both sides');
	assert.equal(toolsBrushDuration(brush), 1200, 'boundary moves preserve the loop length');
	toolsBrushResize(brush, 100000);
	assert.equal(toolsBrushDuration(brush), 30000, 'resize caps at 30 s');
	toolsBrushResize(brush, 1);
	assert.equal(toolsBrushDuration(brush), 200, 'resize floors at segment count × 50 ms');
});

test('Living sources carry an independent copy of the slot timeline', () => {
	reset();
	tools.select('living');
	pressGated(120, 100);
	const source = tools.sources[0];
	source.timeline.segments[0].color = 1;
	tools.slots[0].timeline.segments[0].color = 2;
	assert.equal(source.timeline.segments[0].color, 1, 'slot edits do not reach placed sources');
	assert.equal(tools.slots[0].timeline.segments[0].color, 2, 'source edits do not reach the slot');
});

test('six slots start deterministic (flat, meander on/off, saw) and reroll randomizes them', () => {
	const {toolsDefaultSlots} = require('../tools');
	const defaults = toolsDefaultSlots();
	assert.equal(defaults.length, tools.palette.length);
	assert.equal(new Set(defaults.map(slot => slot.color)).size, tools.palette.length, 'one palette color per default slot');
	assert.ok(defaults[0].timeline.segments.every(seg => seg.sizeStart === defaults[0].size && seg.sizeEnd === defaults[0].size && seg.color === 0), '1st slot is steady flat');
	assert.equal(defaults[1].timeline.segments.length, 2, '2nd slot is meander on/off');
	assert.equal(defaults[1].timeline.segments[0].color, 1);
	assert.equal(defaults[1].timeline.segments[1].color, null);
	assert.ok(defaults[2].timeline.segments[0].sizeStart < defaults[2].timeline.segments.at(-1).sizeEnd, '3rd slot is saw ramp');
	tools.randomSlots();
	assert.equal(tools.slots.length, tools.palette.length);
	assert.equal(new Set(tools.slots.map(slot => slot.color)).size, tools.palette.length, 'one palette color per slot');
	for (const slot of tools.slots) {
		assert.ok(slot.size >= 8 && slot.size <= 160);
		assert.ok(slot.flow >= 0.01 && slot.flow <= 0.03);
		assert.ok(slot.timeline.segments.length >= 2, 'random envelopes keep at least two elements');
		for (const segment of slot.timeline.segments) {
			assert.ok(segment.duration >= 50);
			assert.equal(segment.color, tools.palette.indexOf(slot.color), 'segments paint the slot color');
			assert.ok(segment.sizeStart >= 0 && segment.sizeStart <= 100 && segment.sizeEnd >= 0 && segment.sizeEnd <= 100);
		}
	}
	const before = tools.slots[1];
	tools.randomSlots();
	assert.equal(tools.slots.length, tools.palette.length);
	assert.notEqual(tools.slots[1], before, 'reroll replaces the slot presets');
	assert.equal(new Set(tools.slots.map(slot => slot.color)).size, tools.palette.length);
});

test('selecting a slot switches the manual brush and applies to the selected living brush', () => {
	reset();
	tools.select('living');
	pressGated(120, 100);
	const source = tools.sources[0];
	tools.set('size', 90);
	assert.equal(source.size, 90, 'edits save immediately onto the selected brush');
	tools.selectSlot(3);
	assert.equal(source.size, tools.slots[3].size, 'slot selection applies to the selected living brush');
	assert.equal(source.timeline.segments[0].duration, tools.slots[3].timeline.segments[0].duration);
	assert.notEqual(source.timeline, tools.slots[3].timeline, 'the applied timeline is an independent copy');
	tools.select('brush');
	assert.equal(tools.editor(), tools.slots[3], 'the slot is the manual brush');
	tools.selectSlot(3);
	assert.equal(tools.editor(), tools.slots[3], 're-selecting the active slot without a selection is a no-op');
});


test('auto flow tracks surface speed, current target, brush size and stops at the center', () => {
	reset();
	const [a, b] = gears.items;
	a.omega = 1;
	b.omega = -2;
	const source = toolsCreateSource(140, 100, a);
	source.animate = false;
	source.size = 40;
	source.flow = 0.02;
	const other = toolsCreateSource(340, 100, b);
	other.animate = false;
	other.size = 40;
	other.flow = 0.02;
	tools.selectSource(source);
	tools.toggleAutoFlow();
	assert.equal(tools.autoFlow, true);
	tools.selectSource(null);
	const flows = [];
	const original = ink.paint;
	ink.paint = (item, x, y, brush) => flows.push({item, flow: brush.flow});
	try {
		tools.step(1 / 30);
		assert.equal(flows.at(-2).flow, 0.02);
		assert.equal(flows.at(-1).item, b);
		assert.equal(flows.at(-1).flow, 0.04, 'unselected sources follow the same global switch');
		tools.sources.splice(tools.sources.indexOf(other), 1);
		a.omega = -2;
		tools.step(1 / 30);
		assert.equal(flows.at(-1).flow, 0.04, 'speed magnitude scales flow live');
		source.size = 80;
		tools.step(1 / 30);
		assert.equal(flows.at(-1).flow, 0.02, 'wider brushes spread ink over longer');
		source.target = b;
		source.x = 340;
		tools.step(1 / 30);
		assert.equal(flows.at(-1).item, b);
		assert.equal(flows.at(-1).flow, 0.02, 'explicit targets use their own speed');
		source.target = null;
		b.omega = 1;
		tools.step(1 / 30);
		assert.equal(flows.at(-1).flow, 0.01, 'manual sources use the topmost gear');
		const count = flows.length;
		source.x = 300;
		tools.step(1 / 30);
		b.omega = 0;
		source.x = 340;
		tools.step(1 / 30);
		assert.equal(flows.length, count, 'no surface travel means no paint');
		tools.toggleAutoFlow();
		tools.step(1 / 30);
		assert.equal(flows.at(-1).flow, 0.02, 'manual flow is preserved');
	} finally { ink.paint = original; }
});

test('empty canvas clears source and gear selection before choosing a new slot', () => {
	reset();
	tools.select('living');
	pressGated(120, 100);
	const source = tools.selected;
	assert.ok(source);
	handlers.pointerdown(pointer(0, 0));
	handlers.pointerup(pointer(0, 0));
	assert.equal(tools.selected, null);
	assert.equal(input.selected, null);
	const oldSize = source.size;
	tools.selectSlot(2);
	assert.equal(source.size, oldSize, 'choosing a slot does not alter the old source');
	pressGated(320, 100);
	assert.equal(tools.sources.length, 2);
	assert.equal(tools.selected.size, tools.slots[2].size);
	tools.select('move');
	input.selected = gears.items[0];
	handlers.pointerdown(pointer(0, 0));
	handlers.pointerup(pointer(0, 0));
	assert.equal(tools.selected, null);
	assert.equal(input.selected, null);
});

test('random actions return counts for the tool hint', () => {
	reset();
	gears.items.push({id: 3, x: 500, y: 100, r: 80});
	const added = tools.addRandom();
	assert.ok(Number.isInteger(added) && added >= 1);
	assert.equal(tools.sources.length, added);
	assert.equal(tools.randomizeSources(), tools.sources.length, 'moved count matches the source count');
	const painted = tools.randomFill();
	assert.ok(Number.isInteger(painted) && painted >= 1 && painted <= gears.items.length);
});
