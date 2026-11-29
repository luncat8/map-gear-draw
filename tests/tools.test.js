// owns: Living source and tool-action regressions
// edit for: independent settings, stamping and source lifecycle
const test = require('node:test');
const assert = require('node:assert/strict');
global.camera = {scale: 1, worldX: x => x, worldY: y => y};
global.gears = {items: []};
global.sim = {timeScale: 1};
const stamps = [];
global.ink = {paint: (item, x, y, brush) => stamps.push({item, x, y, brush}), fill() {}};
const {tools, toolsCreateSource, toolsDragSource} = require('../tools');
const {input} = require('../input');
global.tools = tools;
global.input = input;
const handlers = {};
input.init({addEventListener(name, handler) { handlers[name] = handler; },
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

test('random fill hits ceil(n/2) distinct gears with palette colors, additively', () => {
	reset();
	gears.items.push({id: 3, x: 500, y: 100, r: 80});
	const fills = [];
	global.ink.fill = (item, brush, additive) => fills.push({item, rgb: [...brush.rgb], additive});
	try {
		tools.randomFill();
		assert.equal(fills.length, 2);
		assert.notEqual(fills[0].item, fills[1].item);
		const palette = [[61 / 255, 1, 154 / 255], [61 / 255, 154 / 255, 1]];
		for (const entry of fills) {
			assert.equal(entry.additive, true);
			assert.ok(palette.some(color => color.every((channel, index) => Math.abs(channel - entry.rgb[index]) < 1e-6)));
		}
		assert.equal(tools.active, 'brush', 'random actions never change the active tool');
	} finally {
		global.ink.fill = () => {};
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

test('animated stamps drift the color with the sim clock and can be switched off', () => {
	reset();
	tools.select('living');
	pressGated(120, 100);
	stamps.length = 0;
	tools.step(0.05);
	assert.equal(stamps.length, 1);
	const green = stamps[0].brush.rgb[1];
	assert.ok(green < 1 && green > 0.98, 'drift starts near the base color');
	tools.set('animate', false);
	stamps.length = 0;
	tools.step(1 / 30);
	assert.equal(stamps[0].brush, tools.sources[0], 'animate off stamps with the brush itself');
});
