// owns: Living source and pointer interaction regressions
// edit for: independent settings, stamping and source lifecycle
const test = require('node:test');
const assert = require('node:assert/strict');
global.camera = {scale: 1, worldX: x => x, worldY: y => y};
global.gears = {items: []};
global.sim = {timeScale: 1};
const stamps = [];
global.ink = {paint: (item, x, y, brush) => stamps.push({item, x, y, brush}), fill() {}};
const {tools, toolsCreateSource, toolsDragSource} = require('../tools');
const handlers = {};
tools.init({addEventListener(name, handler) { handlers[name] = handler; },
	getBoundingClientRect() { return {left: 0, top: 0}; }, setPointerCapture() {}});
const pointer = (x, y) => ({button: 0, pointerId: 1, pointerType: 'mouse', clientX: x, clientY: y, preventDefault() {}});

function reset() {
	tools.reset();
	tools.select('brush');
	tools.size = 36; tools.flow = 0.35; tools.color = '#3dff9a';
	Object.assign(tools.livingDefaults, {size: 36, flow: 0.35, falloff: 'cone', color: '#3dff9a', rgb: [61 / 255, 1, 154 / 255]});
	gears.items = [{id: 1, x: 100, y: 100, r: 80}, {id: 2, x: 300, y: 100, r: 80}];
	sim.timeScale = 1;
	stamps.length = 0;
}

test('Living source persists and paints after release and tool changes, but not when paused', () => {
	reset();
	tools.select('living');
	handlers.pointerdown(pointer(120, 100));
	handlers.pointerup(pointer(120, 100));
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
	handlers.pointerdown(pointer(120, 100));
	handlers.pointerup(pointer(120, 100));
	tools.set('size', 70);
	assert.equal(tools.sources[0].size, 70);
	assert.equal(tools.livingDefaults.size, 36);
	tools.select('brush');
	assert.equal(tools.color, '#3dff9a');
	assert.equal(tools.size, 36);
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
