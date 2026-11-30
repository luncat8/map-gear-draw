// owns: direct-edit brush profile and size sampling regressions
// edit for: interpolation, continuity, pencil resampling and duration bounds
const test = require('node:test');
const assert = require('node:assert/strict');
const profiles = require('../prototypes/brush-shapes/profiles');
const model = require('../prototypes/brush-lab/model');
const brush = (study = 'ramps') => ({size: 36, color: 0, timeline: profiles.create(0, study)});

test('ramp size interpolates, rectangle holds, off is zero, and bypass preserves base size', () => {
	const item = brush();
	assert.equal(model.sizeAt(item, 0), 15);
	assert.equal(model.sizeAt(item, 200), 47.5);
	assert.equal(model.sizeAt(item, 400), 60);
	assert.equal(model.sizeAt(item, 1100), 0);
	assert.equal(model.sizeAt(item, 1200), 15);
	item.timeline.enabled = false;
	assert.equal(model.sizeAt(item, 1100), 36);
});

test('original brush presets retain constant base size during on zones', () => {
	const item = model.create(() => .5).brushes[0];
	assert.equal(model.sizeAt(item, 100), item.size);
	assert.equal(model.sizeAt(item, 500), 0);
});

test('ramp corners are independent; envelope points join their neighbors', () => {
	const item = brush('envelope');
	profiles.point(item, 0, 'end', 94, true);
	assert.equal(item.timeline.segments[0].sizeEnd, 94);
	assert.equal(item.timeline.segments[1].sizeStart, 94);
	profiles.point(item, 0, 'end', 20, false);
	assert.equal(item.timeline.segments[1].sizeStart, 94);
	profiles.point(item, 0, 'start', -90, false);
	assert.equal(item.timeline.segments[0].sizeStart, 0);
});

test('on-plot length and boundaries support exact 1 ms changes and bounded sizes', () => {
	const item = brush();
	profiles.resize(item, 1301);
	assert.equal(model.duration(item), 1301);
	profiles.boundary(item, 0, 1);
	assert.equal(model.duration(item), 1301);
	profiles.boundary(item, 0, -9999);
	assert.equal(item.timeline.segments[0].duration, 50);
	profiles.resize(item, 100000);
	assert.equal(model.duration(item), 30000);
	profiles.resize(item, 1);
	assert.equal(model.duration(item), 200);
});

test('splitting an envelope preserves sampled size and continuity', () => {
	const item = brush('envelope');
	const before = model.sizeAt(item, 200);
	profiles.split(item, 0);
	assert.equal(model.duration(item), 1200);
	assert.equal(item.timeline.segments.length, 5);
	assert.equal(model.sizeAt(item, 200), before);
	assert.equal(item.timeline.segments[0].sizeEnd, item.timeline.segments[1].sizeStart);
});

test('pencil resamples a sparse stroke with correct X/Y and colors in either direction', () => {
	const forward = brush('pencil'); const backward = brush('pencil');
	profiles.pencil(forward, 200, 10, 800, 70, 4);
	profiles.pencil(backward, 800, 70, 200, 10, 4);
	assert.deepEqual(forward, backward);
	assert.equal(forward.timeline.segments[5].sizeStart, 40);
	assert.equal(model.sample(forward, 550), 4);
	assert.equal(model.sizeAt(forward, 550), 45);
	assert.equal(forward.timeline.segments[1].color, 0);
	profiles.pencil(forward, 200, 0, 800, 0, null);
	assert.equal(model.sample(forward, 550), null);
	assert.equal(model.sizeAt(forward, 550), 0);
});
