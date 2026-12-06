// owns: canvas dispatch, draw gating and gesture regressions
// edit for: selection delay, wheel speed and pan/zoom checks
const test = require('node:test');
const assert = require('node:assert/strict');
global.document = {activeElement: null, addEventListener() {}};
const {camera} = require('../camera');
global.camera = camera;
const speeds = [];
const gear = {id: 1, x: 100, y: 100, r: 50, omega: 1, group: 0};
global.gears = {
	items: [gear], groups: [{members: [gear]}],
	setSpeed(target, omega) { speeds.push(omega); target.omega = omega; },
	translateGroup(group, dx, dy) { for (const item of group.members) { item.x += dx; item.y += dy; } },
	snapOffset() { return {dx: 0, dy: 0}; },
	snapGroup() { return {dx: 0, dy: 0}; },
	detach() { return false; },
	relink() {}
};
const strokes = [];
const placed = [];
global.tools = {
	active: 'brush', selected: null,
	stroke(target, x, y) { strokes.push({target, x, y}); },
	strokeEnd() {},
	fillGear() {},
	hitSource() { return null; },
	selectSource(source) { tools.selected = source; },
	placeSource(x, y) { placed.push([x, y]); },
	dragSource() {}
};
global.ink = {fill() {}, rebuild() {}};
const {input} = require('../input');
const handlers = {};
input.init({style: {}, addEventListener(name, handler) { handlers[name] = handler; },
	getBoundingClientRect() { return {left: 0, top: 0}; }, setPointerCapture() {}});
let clock = 0;
input.now = () => clock;
const pointer = (x, y, pointerType = 'mouse') => ({button: 0, pointerId: 1, pointerType, clientX: x, clientY: y, preventDefault() {}});
const wheel = (x, y, deltaY) => handlers.wheel({clientX: x, clientY: y, deltaY, deltaMode: 0, preventDefault() {}});

function reset() {
	clock = 0;
	input.reset();
	tools.active = 'brush';
	tools.selected = null;
	gear.x = 100;
	gear.y = 100;
	gear.omega = 1;
	speeds.length = 0;
	strokes.length = 0;
	placed.length = 0;
	camera.x = 0;
	camera.y = 0;
	camera.scale = 1;
	camera.fitScale = 1;
}

test('hover selects the topmost gear and the 180 ms gate drops strokes until it expires', () => {
	reset();
	handlers.pointermove(pointer(100.5, 100.5));
	assert.equal(input.hovered, gear, 'mouse hover selects the gear under the cursor');
	assert.equal(input.selected, gear);
	handlers.pointerdown(pointer(100.5, 100.5));
	handlers.pointermove(pointer(102.5, 100.5));
	assert.equal(strokes.length, 0, 'a press inside the gate paints nothing');
	clock += 200;
	handlers.pointermove(pointer(104.5, 100.5));
	assert.ok(strokes.length > 0, 'dwell past the delay starts the stroke');
	assert.equal(strokes[0].target, gear);
	handlers.pointerup(pointer(104.5, 100.5));
	assert.equal(input.mode, 'idle');
});

test('touch press selects and places a source only after the delay while still held', () => {
	reset();
	tools.active = 'living';
	handlers.pointerdown(pointer(100.5, 100.5, 'touch'));
	assert.equal(input.selected, gear, 'first touch press selects the gear');
	assert.equal(placed.length, 0, 'the first press is gated');
	clock += 200;
	input.step(true);
	assert.equal(placed.length, 1, 'holding past the delay places the source');
	handlers.pointerup(pointer(100.5, 100.5, 'touch'));
	assert.equal(input.selected, gear, 'touch selection persists after release');
});

test('wheel over a gear scales its speed with sign kept and clamped; over background it zooms', () => {
	reset();
	gear.omega = 3.9;
	wheel(100.5, 100.5, -200);
	assert.equal(speeds.at(-1), 4, 'speed clamps at 4 rad/s');
	assert.equal(input.selected, gear, 'wheel selects the gear under the cursor');
	gear.omega = -0.06;
	wheel(100.5, 100.5, 200);
	assert.equal(speeds.at(-1), -0.05, 'speed clamps at 0.05 rad/s with the sign kept');
	const before = camera.scale;
	wheel(0.5, 0.5, -400);
	assert.ok(camera.scale > before, 'wheel over background zooms in');
	for (let i = 0; i < 40; i++) wheel(0.5, 0.5, -400);
	assert.equal(camera.scale, camera.fitScale * 12, 'zoom clamps at 12x fit');
	for (let i = 0; i < 80; i++) wheel(0.5, 0.5, 400);
	assert.equal(camera.scale, camera.fitScale * 0.5, 'zoom clamps at 0.5x fit');
});

test('dragging the background pans the view in every tool', () => {
	reset();
	handlers.pointerdown(pointer(0.5, 0.5));
	handlers.pointermove(pointer(20.5, 10.5));
	assert.equal(camera.x, -20, 'brush background drag pans');
	assert.equal(camera.y, -10);
	handlers.pointerup(pointer(20.5, 10.5));
	tools.active = 'move';
	handlers.pointerdown(pointer(0.5, 0.5));
	handlers.pointermove(pointer(10.5, 0.5));
	assert.equal(camera.x, -30, 'move tool still pans the background');
	handlers.pointerup(pointer(10.5, 0.5));
	handlers.pointerdown(pointer(100.5, 100.5));
	handlers.pointermove(pointer(120.5, 100.5));
	assert.equal(gear.x, 120, 'move tool drags a gear under the cursor');
	assert.equal(camera.x, -30, 'dragging a gear does not pan the view');
	handlers.pointerup(pointer(120.5, 100.5));
});

test('touch on empty space clears gear and Living selection without disabling pan', () => {
	reset();
	tools.active = 'living';
	tools.selected = {x: 100, y: 100};
	handlers.pointerdown(pointer(100.5, 100.5, 'touch'));
	handlers.pointerup(pointer(100.5, 100.5, 'touch'));
	assert.equal(input.selected, gear);
	handlers.pointerdown(pointer(0.5, 0.5, 'touch'));
	assert.equal(tools.selected, null);
	assert.equal(input.selected, null);
	handlers.pointermove(pointer(10.5, 10.5, 'touch'));
	assert.equal(camera.x, -10);
	handlers.pointerup(pointer(10.5, 10.5, 'touch'));
});

test('visible-contour hit-testing selects tooth tips and ignores tooth gaps', () => {
	reset();
	const {gears: realGears} = require('../gears');
	Object.assign(realGears, {profile: 'teeth', toothModule: 8, toothAngle: 20, countConnected: 1, countConcentric: 0, countOverlapped: 0, seed: 11});
	realGears.regenerate();
	const previousItems = gears.items;
	gears.containsLocal = realGears.containsLocal;
	const target = realGears.items[0];
	target.x = 0;
	target.y = 0;
	target.angle = 0;
	gears.items = [target];
	const midRing = (target.rootR + target.outerR) * 0.5;
	const gapAngle = Math.PI / target.teeth;
	assert.equal(input.hitGear(midRing, 0), target, 'tooth crest hits the gear');
	assert.equal(input.hitGear(Math.cos(gapAngle) * midRing, Math.sin(gapAngle) * midRing), null, 'tooth gap misses the gear');
	assert.equal(input.hitGear(target.rootR * 0.9, 0), target, 'inner disc hits the gear');
	gears.items = previousItems;
	delete gears.containsLocal;
	realGears.profile = 'flat';
	realGears.regenerate();
});

test('a gear fully inside another wins the hit regardless of stack order', () => {
	reset();
	const inner = {id: 2, x: 125, y: 100, r: 20};
	gears.items = [inner, gear];
	assert.equal(input.hitGear(125, 100), inner);
	assert.equal(input.hitGear(140, 100), inner, 'a point both discs cover still picks the inner gear');
	assert.equal(input.hitGear(95, 100), gear, 'a point only the container covers picks the container');
	const outer = {id: 3, x: 160, y: 100, r: 50};
	gears.items = [outer, gear];
	assert.equal(input.hitGear(130, 100), gear, 'partial overlaps keep topmost picking');
	gears.items = [gear];
});
