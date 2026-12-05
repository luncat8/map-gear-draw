// owns: gear repositioning, magnetic alignment and Living brush transport regressions
// edit for: moving groups, snapping and random source colors
const test = require('node:test');
const assert = require('node:assert/strict');
const {gears} = require('../gears');
global.gears = gears;
global.particles = require('../particles').particles;
global.sound = require('../sound').sound;
global.camera = {scale: 1};
global.input = {hitGear(x, y) {
	return [...gears.items].reverse().find(item => Math.hypot(x - item.x, y - item.y) <= item.r) || null;
}};
const {tools, toolsCreateSource, toolsStampFor} = require('../tools');

test('manual and random group moves carry targeted and placed Living brushes', () => {
	Object.assign(gears, {profile: 'flat', countConnected: 1, countConcentric: 0, countOverlapped: 0, seed: 123});
	gears.regenerate();
	tools.reset();
	gears.onGroupMoved = tools.moveWithGroup;
	const group = gears.groups[0], gear = group.members[0];
	const a = toolsCreateSource(gear.x + 2, gear.y, gear);
	const b = toolsCreateSource(gear.x + 1, gear.y, null);
	const outside = toolsCreateSource(gear.x + 10000, gear.y, null);
	const old = [a.x, b.x, outside.x, gear.x];
	gears.translateGroup(group, 20, 10);
	assert.equal(a.x - old[0], 20);
	assert.equal(b.x - old[1], 20);
	assert.equal(outside.x, old[2]);
	const before = [a.x, a.y, b.x, b.y, gear.x, gear.y];
	const random = Math.random;
	try { Math.random = () => 0.7; gears.randomizePositions(); } finally { Math.random = random; }
	assert.notEqual(gear.x, before[4]);
	assert.ok(Math.abs((a.x - before[0]) - (gear.x - before[4])) < 1e-9);
	assert.ok(Math.abs((a.y - before[1]) - (gear.y - before[5])) < 1e-9);
	assert.ok(Math.abs((b.x - before[2]) - (gear.x - before[4])) < 1e-9);
	assert.ok(Math.abs((b.y - before[3]) - (gear.y - before[5])) < 1e-9);
});

test('magnetic alignment uses pitch contact and centers, not gears in the same group', () => {
	const a = {x: 0, y: 0, r: 40, group: 0};
	const b = {x: 200, y: 0, r: 60, group: 1};
	gears.items = [a, b];
	let snap = gears.snapOffset(a, 105, 0);
	assert.ok(Math.abs(105 + snap.dx - 100) < 1e-9);
	assert.ok(Math.abs(snap.dy) < 1e-9);
	snap = gears.snapOffset(a, 202, 3);
	assert.equal(202 + snap.dx, 200);
	assert.equal(3 + snap.dy, 0);
	b.group = 0;
	assert.deepEqual(gears.snapOffset(a, 105, 0), {dx: 0, dy: 0});
});

test('random Living sources use the chosen random color even when animated', () => {
	gears.items = [{id: 1, x: 0, y: 0, r: 100}];
	tools.reset();
	tools.slot = 0;
	const random = Math.random;
	try { Math.random = () => 0.8; tools.addRandom(); } finally { Math.random = random; }
	const source = tools.sources[0];
	const index = Math.floor(0.8 * tools.palette.length);
	assert.equal(source.color, tools.palette[index]);
	assert.ok(source.timeline.segments.every(segment => segment.color === null || segment.color === index));
	assert.equal(toolsStampFor(source, 0).color, source.color);
});

test('high-angle scene links validate and round-trip', () => {
	const {gearRanges, gearProfiles} = require('../gears');
	global.gearRanges = gearRanges;
	global.gearProfiles = gearProfiles;
	global.tools = tools;
	global.render = {glass: true, notch: true, links: 'off', fillFlash: false, toneMap: 'hue', exposure: 1, refresh() {}};
	global.ink = {redistMode: 'empty', transferRate: 0.1, fadeHalfLife: 1, brushMix: 'add', brushCap: true, gearColor: false, recolorRate: 0.25, recolorKeep: false, reset() {}};
	global.sim = {timeScale: 1};
	global.gui = {resumeScale: 1};
	Object.assign(camera, {x: 0, y: 0, scale: 1});
	Object.assign(gears, {profile: 'teeth', toothAngle: 55, toothModule: 6, countConnected: 1, countConcentric: 0, countOverlapped: 0});
	gears.regenerate();
	tools.reset();
	const {share, shareValid} = require('../share');
	render.fillFlash = true;
	const scene = share.snapshot();
	assert.equal(scene.gears.toothAngle, 55);
	assert.equal(scene.settings.render.fillFlash, true, 'the flash flag rides the link');
	assert.equal(shareValid(scene), true);
	const url = share.url();
	assert.deepEqual(share.parse(url), scene);
	const parsed = share.parse(url);
	// legacy links without the flag load with the flash off
	const legacy = JSON.parse(JSON.stringify(parsed));
	delete legacy.settings.render.fillFlash;
	assert.equal(shareValid(legacy), true, 'links from before gui.2 still validate');
	// a non-boolean flag is rejected
	const bad = JSON.parse(JSON.stringify(parsed));
	bad.settings.render.fillFlash = 'yes';
	assert.equal(shareValid(bad), false);
	// load applies the flag back onto the render settings
	input.reset = () => {};
	camera.fit = () => {};
	gui.refresh = () => {};
	assert.equal(share.load(url), true);
	assert.equal(render.fillFlash, true, 'load restores the flash setting');
	render.fillFlash = false;
	assert.equal(share.load(share.url()), true);
	assert.equal(render.fillFlash, false, 'a link with the flash off restores off');
});

test('gear colors and recolor settings ride scene links; legacy links and bad tints are handled', () => {
	const {share, shareValid} = require('../share');
	Object.assign(ink, {gearColor: true, recolorRate: 0.5, recolorKeep: true, redistMode: 'swap'});
	gears.setTint(gears.items[0], [1, 0.5, 0]);
	const scene = share.snapshot();
	assert.deepEqual(scene.gears.items[0].tint, [255, 128, 0]);
	assert.equal(scene.gears.items[1].tint, null);
	assert.equal(shareValid(scene), true);
	const legacy = JSON.parse(JSON.stringify(scene));
	for (const item of legacy.gears.items) delete item.tint;
	for (const key of ['gearColor', 'recolorRate', 'recolorKeep']) delete legacy.settings.ink[key];
	legacy.settings.ink.redistMode = 'level';
	assert.equal(shareValid(legacy), true, 'links from before gear color still validate');
	const bad = JSON.parse(JSON.stringify(scene));
	bad.gears.items[0].tint = [256, 0, 0];
	assert.equal(shareValid(bad), false);
	const url = share.url();
	gears.clearTints();
	Object.assign(ink, {gearColor: false, recolorRate: 0.25, recolorKeep: false, redistMode: 'empty'});
	assert.equal(share.load(url), true);
	assert.deepEqual(Array.from(gears.items[0].tint, channel => Math.round(channel * 255)), [255, 128, 0]);
	assert.equal(gears.items[0].tintStyle, 'rgb(255,128,0)');
	assert.equal(gears.items[1].tint, null);
	assert.deepEqual([ink.gearColor, ink.recolorRate, ink.recolorKeep, ink.redistMode], [true, 0.5, true, 'swap']);
});
