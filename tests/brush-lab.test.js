// owns: isolated brush lab model regressions
// edit for: universal brush sampling and timeline invariants
const test = require('node:test');
const assert = require('node:assert/strict');
const model = require('../prototypes/brush-lab/model');

function brush() {
	return model.create(() => .5).brushes[0];
}

test('six independent randomized presets start with six shared palette colors', () => {
	const data = model.create(() => .5);
	assert.equal(data.brushes.length, 6);
	assert.equal(new Set(data.palette).size, 6);
	assert.equal(new Set(data.brushes.map(item => item.color)).size, 6);
	assert.equal(new Set(data.brushes.map(item => item.id)).size, 6);
	assert.equal(data.brushes[0].size, 40);
	assert.equal(data.brushes[0].flow, 53);
	data.brushes[0].timeline.segments[0].duration = 700;
	assert.equal(data.brushes[1].timeline.segments[0].duration, 400);
	assert.notEqual(model.create(() => 0).brushes[0].size, model.create(() => .99).brushes[0].size);
});

test('400 ms color, 800 ms off loops with exact boundaries', () => {
	const preset = brush();
	assert.equal(model.duration(preset), 1200);
	for (const time of [0, 1, 399, 1200, 1599, 120000]) assert.equal(model.sample(preset, time), 0);
	for (const time of [400, 800, 1199, 1600, -1]) assert.equal(model.sample(preset, time), null);
	preset.timeline.enabled = false;
	preset.color = 4;
	assert.equal(model.sample(preset, 800), 4);
});

test('Living instance references the same brush as manual sampling', () => {
	const data = model.create();
	const instance = {brushId: data.brushes[0].id};
	const manual = data.brushes[0];
	const living = data.brushes.find(item => item.id === instance.brushId);
	assert.equal(living, manual);
	manual.size = 84;
	manual.timeline.segments[0].color = 3;
	assert.equal(living.size, 84);
	assert.equal(model.sample(living, 100), 3);
	data.palette[3] = '#ff0000';
	assert.equal(data.palette[model.sample(living, 100)], '#ff0000');
});

test('moving a divider preserves total duration and clamps both adjacent zones', () => {
	const preset = brush();
	model.boundary(preset, 0, 100);
	assert.deepEqual(preset.timeline.segments.map(item => item.duration), [500, 700]);
	model.boundary(preset, 0, -5000);
	assert.deepEqual(preset.timeline.segments.map(item => item.duration), [50, 1150]);
	model.boundary(preset, 0, 5000);
	assert.deepEqual(preset.timeline.segments.map(item => item.duration), [1150, 50]);
	assert.equal(model.duration(preset), 1200);
});

test('splitting and removing zones preserve the loop, including all-off loops', () => {
	const preset = brush();
	assert.equal(model.split(preset, 0), true);
	assert.deepEqual(preset.timeline.segments.map(item => item.duration), [200, 200, 800]);
	assert.equal(preset.timeline.segments[1].color, null);
	assert.equal(model.remove(preset, 0), true);
	assert.equal(model.duration(preset), 1200);
	model.remove(preset, 0);
	assert.equal(model.remove(preset, 0), false);
	assert.equal(model.sample(preset, 0), null);
});

test('resizing many-zone loops maintains minimums, maximums and 10 ms quantization', () => {
	const preset = brush();
	for (let index = 0; index < 6; index++) model.split(preset, preset.timeline.segments.length - 1);
	for (let length = 50; length <= 31000; length += 70) {
		model.resize(preset, length);
		assert.equal(model.duration(preset), Math.max(preset.timeline.segments.length * 50, Math.min(length, 30000)));
		for (const segment of preset.timeline.segments) {
			assert.ok(segment.duration >= 50);
			assert.equal(segment.duration % 10, 0);
		}
	}
});
