// owns: fill-flash ring regressions (gui.2)
// edit for: Appearance gating, ring decay and paused-clock behaviour
const test = require('node:test');
const assert = require('node:assert/strict');
global.document = {activeElement: null, addEventListener() {}, createElement() {
	return {getContext() { return {createImageData(width, height) { return {data: new Uint8ClampedArray(width * height * 4)}; }, putImageData() {}}; }};
}};
global.camera = {scale: 1};
global.gears = {items: []};
global.sim = {timeScale: 1};
global.ink = null;
const {ink} = require('../ink');
global.ink = ink;
const {render} = require('../render');
global.render = render;
const {tools} = require('../tools');
global.tools = tools;
global.particles = {mode: 'off'};

const item = {id: 7, x: 0, y: 0, r: 50, angle: 0};

test('fill flash is off by default and rings only when the Appearance setting allows it', () => {
	assert.equal(render.fillFlash, false);
	ink.reset();
	ink.paint(item, 0, 0, {size: 20, flow: 0.5, falloff: 'cone', rgb: [1, 0, 0]});
	render.flash(7);
	assert.equal(render.flashCount(), 0, 'no ring while disabled');
	tools.fillGear(item);
	assert.equal(render.flashCount(), 0, 'fill does not ring while disabled');
	render.fillFlash = true;
	tools.fillGear(item);
	assert.ok(render.flashCount() >= 1, 'fill rings when enabled');
	render.flash(9);
	assert.ok(render.flashCount() >= 2, 'each fill gets its own ring slot');
});

test('flash rings decay on wall-clock time so they clear even while paused', () => {
	render.fillFlash = true;
	render.flash(1);
	render.flash(2);
	assert.ok(render.flashCount() >= 1);
	// flashStep consumes unscaled wall-clock dt — sim.timeScale never enters the decay
	sim.timeScale = 0;
	for (let i = 0; i < 3; i++) render.flashStep(0.1);
	assert.equal(render.flashCount(), 0, 'rings are gone after ~0.3 s');
	render.flash(3);
	render.flashStep(0.1);
	assert.ok(render.flashCount() >= 1, 'a young ring survives a short step');
	render.flashStep(5);
	assert.equal(render.flashCount(), 0, 'a long step clears the ring');
	render.flashStep(0);
	assert.equal(render.flashCount(), 0, 'a zero step is ignored');
	render.fillFlash = false;
	render.flash(4);
	assert.equal(render.flashCount(), 0);
});
