// owns: gear-local material regression checks
// edit for: brush, fill and display texture invariants
const test = require('node:test');
const assert = require('node:assert/strict');
global.document = {createElement() {
	return {getContext() { return {
		createImageData(width, height) { return {data: new Uint8ClampedArray(width * height * 4)}; },
		putImageData() {}
	}; }};
}};
const {ink} = require('../ink');
const brush = {size: 24, flow: 0.5, falloff: 'cone', rgb: [1, 0.5, 0]};
const gear = () => ({x: 10, y: 20, r: 100, angle: 0});

function channelAt(item, x, y, channel = 0) {
	return ink.surfaces.get(item).data[(y * ink.tex + x) * 3 + channel];
}

test('stamps are additive, bounded, and rotated into the local frame', () => {
	ink.reset();
	const item = gear();
	ink.paint(item, 60, 20, brush);
	assert.ok(channelAt(item, 120, 80) > 0);
	assert.equal(channelAt(item, 80, 40), 0);
	const before = channelAt(item, 120, 80);
	for (let i = 0; i < 10; i++) ink.paint(item, 60, 20, brush);
	assert.ok(channelAt(item, 120, 80) > before);
	assert.equal(channelAt(item, 120, 80), 1);
	ink.reset();
	item.angle = Math.PI / 2;
	ink.paint(item, 60, 20, brush);
	assert.ok(channelAt(item, 80, 40) > 0);
	assert.equal(channelAt(item, 120, 80), 0);
});

test('fill replaces the disc only and display preserves transparency', () => {
	ink.reset();
	const item = gear();
	ink.fill(item, brush);
	assert.equal(channelAt(item, 80, 80), 0.5);
	assert.equal(channelAt(item, 80, 80, 1), 0.25);
	assert.equal(channelAt(item, 0, 0), 0);
	ink.image(item);
	const pixels = ink.surfaces.get(item).pixels.data;
	assert.equal(pixels[3], 0);
	assert.equal(pixels[(80 * 160 + 80) * 4 + 3], 128);
	ink.reset();
	assert.equal(ink.image(item), null);
});
