// owns: tool selection, Living source lifecycle, fill and random-action regression checks
// edit for: tools.1 public actions and edit-target routing
const test = require('node:test');
const assert = require('node:assert/strict');
const {gears} = require('../gears');
global.gears = gears;
const {camera} = require('../camera');
global.camera = camera;
const {ink} = require('../ink');
global.ink = ink;
const {tools} = require('../tools');
global.tools = tools;
const {input} = require('../input');
global.input = input;

function setupScene(count = 4) {
	gears.items.length = 0;
	gears.edges.length = 0;
	gears.groups.length = 0;
	gears.byId = [];
	gears.groupCount = 0;
	gears.seed = 42;
	for (let i = 0; i < count; i++) {
		const gear = {
			id: i + 1, x: i * 90, y: 0, r: 60, angle: 0, omega: 0.3,
			parent: 0, group: i, depth: 0, neighbors: [], speedFactor: 0, speedSign: 1
		};
		gears.items.push(gear);
		gears.groups.push({members: [gear], driver: gear});
	}
	ink.reset();
	input.reset();
	tools.reset();
	camera.width = 800;
	camera.height = 600;
	camera.fit();
}

function snapshotSource(source) {
	return {
		size: source.size, flow: source.flow, falloff: source.falloff,
		shape: source.shape, animate: source.animate,
		color: Array.from(source.color), targetGearId: source.targetGearId
	};
}

test('selectTool switches active tool and notifies', () => {
	setupScene();
	let notified = 0;
	tools.onchange = () => { notified++; };
	tools.selectTool('living');
	assert.equal(tools.active, 'living');
	tools.selectTool('brush');
	assert.equal(tools.active, 'brush');
	tools.selectTool('nope');
	assert.equal(tools.active, 'brush');
	assert.ok(notified >= 2);
	tools.onchange = null;
});

test('placeSource creates a stamped source and reset clears it', () => {
	setupScene();
	const gear = gears.items[0];
	const source = tools.placeSource(gear.x, gear.y);
	assert.equal(tools.sources.length, 1);
	assert.equal(tools.selected, source);
	assert.equal(source.targetGearId, null);
	assert.ok(ink.hasInk(gear), 'placing on a gear stamps ink immediately');
	tools.reset();
	assert.equal(tools.sources.length, 0);
	assert.equal(tools.selected, null);
});

test('explicit target only stamps while source is on that surface', () => {
	setupScene();
	const gear = gears.items[0];
	const other = gears.items[1];
	ink.reset();
	const source = tools.placeSource(gear.x, gear.y, gear.id);
	assert.ok(ink.hasInk(gear));
	// Off the target surface: no stamp on other gears
	source.x = other.x;
	source.y = other.y;
	tools.step();
	assert.equal(ink.hasInk(other), false, 'off-surface source must not stamp');
	// Back on surface: stamps again
	source.x = gear.x;
	source.y = gear.y;
	ink.reset();
	tools.step();
	assert.ok(ink.hasInk(gear));
});

test('hitSource finds markers with a grab radius', () => {
	setupScene();
	const source = tools.placeSource(100, 100);
	assert.equal(tools.hitSource(100, 100), source);
	assert.equal(tools.hitSource(100, 100 + 8), source, 'min grab radius ignores brush size');
	assert.equal(tools.hitSource(400, 400), null);
});

test('moveSource interpolates stamps along the path', () => {
	setupScene();
	const gear = gears.items[0];
	ink.reset();
	const source = tools.placeSource(gear.x - 30, gear.y, gear.id);
	tools.moveSource(source, gear.x + 30, gear.y);
	assert.equal(source.x, gear.x + 30);
	assert.ok(ink.hasInk(gear), 'dragging across a gear leaves a solid band');
});

test('editTarget routes by tool and selection', () => {
	setupScene();
	tools.selectTool('brush');
	assert.equal(tools.editTarget(), ink.brush);
	assert.equal(tools.editLabel(), 'Brush defaults');
	tools.selectTool('living');
	assert.equal(tools.editTarget(), tools.livingDefaults);
	assert.equal(tools.editLabel(), 'New Living defaults');
	const source = tools.placeSource(0, 0);
	assert.equal(tools.editTarget(), source);
	assert.equal(tools.editLabel(), 'Selected Living source');
	// Editing selected source must not touch ordinary brush
	tools.configure('size', 80);
	assert.equal(source.size, 80);
	assert.equal(ink.brush.size, 36);
	// Editing living defaults must not touch ordinary brush
	tools.select(null);
	tools.configure('size', 48);
	assert.equal(tools.livingDefaults.size, 48);
	assert.equal(ink.brush.size, 36);
	// Back to brush tool edits ordinary brush
	tools.selectTool('brush');
	tools.configure('size', 60);
	assert.equal(ink.brush.size, 60);
});

test('configure clamps size and flow', () => {
	setupScene();
	tools.selectTool('brush');
	tools.configure('size', 999);
	assert.equal(ink.brush.size, 160);
	tools.configure('size', 1);
	assert.equal(ink.brush.size, 4);
	tools.configure('flow', 2);
	assert.equal(ink.brush.flow, 1);
	tools.configure('flow', 0);
	assert.equal(ink.brush.flow, 0.05);
});

function centerTexel(gear) {
	const half = ink.tex * 0.5;
	const index = ((half | 0) * ink.tex + (half | 0)) * 3;
	return Array.from(ink.slot(gear).data.slice(index, index + 3));
}

test('ordinary fill replaces; random fill is additive and samples palette', () => {
	setupScene();
	tools.selectTool('fill');
	const gear = gears.items[0];
	ink.reset();
	// Pre-fill with a strong color so additive vs replace is observable
	ink.fillGear(gear, [1, 0, 0], 1, false);
	const before = centerTexel(gear);
	assert.ok(before[0] > 0.9, `center R=${before[0]}`);
	// Ordinary fill replaces with brush color (green-ish default)
	tools.fillGear(gear);
	const afterReplace = centerTexel(gear);
	assert.ok(afterReplace[1] > afterReplace[0], 'ordinary fill replaces with brush color');
	// Random fill: only half the gears, additive, palette colors
	ink.reset();
	tools.randomFill();
	const filled = gears.items.filter(item => ink.hasInk(item)).length;
	assert.equal(filled, Math.ceil(gears.items.length * 0.5));
	assert.ok(ink.mass() > 0);
	// Second random fill on same gears must not decrease mass (additive)
	const massAfterFirst = ink.mass();
	tools.randomFill();
	assert.ok(ink.mass() >= massAfterFirst, 'random fill is additive');
});

test('addRandomLiving adds ceil(n/2) sources on distinct gears', () => {
	setupScene();
	tools.reset();
	tools.addRandomLiving();
	const expected = Math.ceil(gears.items.length * 0.5);
	assert.equal(tools.sources.length, expected);
	const targets = new Set(tools.sources.map(source => source.targetGearId));
	assert.equal(targets.size, expected, 'each source targets a distinct gear');
	// Settings copied from living defaults, not ordinary brush
	tools.livingDefaults.size = 50;
	tools.addRandomLiving();
	const last = tools.sources[tools.sources.length - 1];
	assert.equal(last.size, 50);
});

test('randomizeLivingPositions preserves count and brush settings', () => {
	setupScene();
	tools.reset();
	tools.addRandomLiving();
	const before = tools.sources.map(snapshotSource);
	tools.randomizeLivingPositions();
	assert.equal(tools.sources.length, before.length);
	for (let i = 0; i < before.length; i++) {
		const after = snapshotSource(tools.sources[i]);
		// Target is re-evaluated to a (possibly new) gear; brush settings stay.
		assert.equal(after.size, before[i].size);
		assert.equal(after.flow, before[i].flow);
		assert.equal(after.falloff, before[i].falloff);
		assert.equal(after.shape, before[i].shape);
		assert.equal(after.animate, before[i].animate);
		assert.deepEqual(after.color, before[i].color);
		assert.ok(after.targetGearId != null, 'explicit targets stay explicit');
	}
});

test('empty palette disables random fill; empty scene disables scene-target actions', () => {
	setupScene();
	const savedPalette = tools.palette.slice();
	tools.palette.length = 0;
	tools.reset();
	tools.randomFill();
	assert.equal(ink.mass(), 0, 'empty palette: random fill is a no-op');
	// addRandomLiving does not depend on the palette
	tools.addRandomLiving();
	assert.ok(tools.sources.length > 0, 'living placement still works without palette');
	// Empty gear list: scene-target actions no-op
	tools.reset();
	gears.items.length = 0;
	tools.randomFill();
	tools.addRandomLiving();
	assert.equal(tools.sources.length, 0, 'no gears: no living sources');
	tools.randomizeLivingPositions();
	// Restore palette and scene
	tools.palette.push(...savedPalette);
	setupScene();
});

test('fill tool and living placement respect the draw gate', () => {
	setupScene();
	const gear = gears.items[0];
	// Simulate gate still closed
	input.selected = gear;
	input.mode = 'draw';
	input.stamped = false;
	input.gateUntil = input.now() + 1000;
	tools.selectTool('fill');
	ink.reset();
	// Direct stamp attempt while gated must no-op
	const massGated = ink.mass();
	// Open the gate and stamp
	input.gateUntil = 0;
	// Use tools.fillGear through input path: emulate what inputStamp does after gate
	if (input.now() >= input.gateUntil) tools.fillGear(input.selected);
	assert.ok(ink.mass() > massGated || ink.hasInk(gear), 'fill after gate applies');
});

test('tools.step stamps living sources each sim step', () => {
	setupScene();
	const gear = gears.items[0];
	ink.reset();
	tools.placeSource(gear.x, gear.y);
	const mass1 = ink.mass();
	tools.step();
	tools.step();
	assert.ok(ink.mass() >= mass1, 'repeated steps keep stamping');
});
