// owns: attach/detach, group re-rooting and release relinking regressions
// edit for: move dispatch, magnetic snap, concentric stacking and cycle round-trips
const test = require('node:test');
const assert = require('node:assert/strict');
global.document = {activeElement: null, addEventListener() {}, createElement() {
	return {getContext() { return {
		createImageData(width, height) { return {data: new Uint8ClampedArray(width * height * 4)}; },
		putImageData() {}
	}; }};
}};
const {gears, gearRanges, gearProfiles} = require('../gears');
global.gears = gears;
global.particles = require('../particles').particles;
global.sound = require('../sound').sound;
global.gearRanges = gearRanges;
global.gearProfiles = gearProfiles;
const {camera} = require('../camera');
global.camera = camera;
Object.assign(camera, {x: 0, y: 0, scale: 1, fitScale: 1, width: 800, height: 600});
global.render = {glass: true, notch: true, links: 'rims', toneMap: 'hue', exposure: 1.6, refresh() {}};
global.ink = {redistMode: 'level', transferRate: 0.5, fadeHalfLife: 0, brushMix: 'add', brushCap: true, gearColor: false, recolorRate: 0.25, recolorKeep: false,
	rebuild() {}, reset() {}, fill() {}, paint() {}, surfaces: new Map()};
global.sim = {timeScale: 1, previous: null};
global.gui = {resumeScale: 1, refresh() {}};
const {tools, toolsCreateSource} = require('../tools');
global.tools = tools;
const {input} = require('../input');
global.input = input;
const {share, shareValid} = require('../share');
gears.onGroupMoved = tools.moveWithGroup;

const TAU = Math.PI * 2;
function wrap(angle) { return ((angle % TAU) + TAU) % TAU; }
function meshAngle(a, b) {
	const axis = Math.atan2(b.y - a.y, b.x - a.x);
	return wrap(axis + Math.PI - (Math.PI - a.teeth * (axis - a.angle)) / b.teeth);
}
function item(id, x, y, teeth, angle, omega, parent, group, kind, module = 6) {
	return {id, x, y, r: module * teeth / 2, teeth, angle, omega, parent, group, depth: 0,
		speedFactor: 0, speedSign: omega < 0 ? -1 : 1, kind, neighbors: []};
}
function disc(id, x, y, r, omega, parent, group, kind) {
	return {id, x, y, r, teeth: 0, angle: 0, omega, parent, group, depth: 0,
		speedFactor: 0, speedSign: omega < 0 ? -1 : 1, kind, neighbors: []};
}
function looseGear(id, x, y, r, omega) {
	const gear = disc(id, x, y, r, omega, 0, gears.groups.length, null);
	gears.items.push(gear);
	gears.groups.push({members: [gear], driver: gear});
	return gear;
}
function build(items, drivers, profile = 'teeth') {
	gears.buildFrom({profile, toothModule: 6, toothAngle: 20, items, drivers,
		actual: {connected: 0, concentric: 0, overlapped: 0}});
}
function trainScene() {
	const a = item(1, 0, 0, 20, 0, 0.4, 0, 0, null);
	const b = item(2, 120, 0, 20, meshAngle(a, {x: 120, y: 0, teeth: 20, angle: a.angle}), -0.4, 1, 0, 'connected');
	const c = item(3, 240, 0, 20, meshAngle(b, {x: 240, y: 0, teeth: 20, angle: b.angle}), 0.4, 2, 0, 'connected');
	build([a, b, c], [1]);
	return {a: gears.items[0], b: gears.items[1], c: gears.items[2]};
}

// pointer harness: real input dispatch over a fake canvas, world mapped through the camera
function harness() {
	const handlers = {};
	const canvas = {style: {}, addEventListener(name, handler) { handlers[name] = handler; },
		getBoundingClientRect() { return {left: 0, top: 0}; }, setPointerCapture() {}};
	input.init(canvas);
	input.reset();
	const pointer = (wx, wy) => ({button: 0, pointerId: 1, pointerType: 'mouse',
		clientX: camera.screenX(wx), clientY: camera.screenY(wy), preventDefault() {}});
	return {handlers, pointer};
}
function drag(handlers, pointer, from, to) {
	handlers.pointerdown(pointer(...from));
	handlers.pointermove(pointer(...to));
	handlers.pointerup(pointer(...to));
}

test('single-gear detach splits a 3-gear train into rooted groups and rim re-attach restores it', () => {
	const {a, b, c} = trainScene();
	const omegas = gears.items.map(gear => gear.omega);
	b.x = 420;
	assert.equal(gears.detach(b), true);
	assert.equal(gears.groups.length, 3, 'the middle gear tears both edges');
	assert.ok(gears.items.every(gear => gear.parent === 0), 'every component gets its own root');
	assert.deepEqual(gears.items.map(gear => gear.omega), omegas, 'omegas continue unchanged');
	assert.equal(gears.groups.some(group => group.driver === a), true, 'the component keeping the driver keeps it');
	assert.equal(gears.groups.find(group => group.members[0] === b).driver, b, 'a split component promotes its root');
	assert.equal(shareValid(share.snapshot()), true, 'split scene validates');
	b.x = 120;
	gears.relink([b]);
	assert.equal(gears.groups.length, 1, 'rim contact merges the train back');
	assert.ok(Math.abs(a.omega * a.r + b.omega * b.r) < 1e-9, 'exact gear ratio');
	assert.ok(Math.abs(gears.phaseError(a, b)) < 1e-4, 'tooth phases re-engage');
	assert.equal(gears.edges.length, 2);
	assert.ok(gears.items.filter(gear => !gear.parent).length === 1 && c.parent === 0 && a.parent !== 0, 're-attach keeps a single root');
	assert.equal(shareValid(share.snapshot()), true);
});

test('concentric attach honors the 0.65 separation rule, stack depth and axis speed', () => {
	build([
		disc(1, 0, 0, 60, 0.4, 0, 0, null),
		disc(2, 400, 0, 30, -0.9, 0, 1, null),
		disc(3, 400, 300, 48, 0.2, 0, 2, null)
	], [1, 2, 3], 'flat');
	const [large, small, medium] = gears.items;
	small.x = 0;
	small.y = 0;
	gears.relink([small]);
	assert.equal(gears.groups.length, 2, 'small onto large with ratio 0.5 attaches');
	assert.equal(small.omega, large.omega, 'axis contact matches speed');
	assert.ok(gears.items.indexOf(large) < gears.items.indexOf(small), 'larger gear renders first');
	assert.equal(small.depth, 1);
	medium.x = 0;
	medium.y = 0;
	gears.relink([medium]);
	assert.equal(gears.groups.length, 2, 'ratio 48/60 exceeds 0.65 and is refused');
	assert.notEqual(medium.group, large.group);
	const tight = looseGear(4, 700, 0, 18, 0.7);
	tight.x = 0;
	tight.y = 0;
	gears.relink([tight]);
	assert.equal(tight.group, large.group, '18/60 fits inside 0.65 against every axis gear');
	assert.equal(tight.depth, 2, 'stack depth reaches 2');
	const deepest = looseGear(5, 900, 0, 11, -0.3);
	deepest.x = 0;
	deepest.y = 0;
	gears.relink([deepest]);
	assert.notEqual(deepest.group, large.group, 'a third stack level past depth 2 is refused');
	const tower = looseGear(6, 900, 400, 60, 0.5);
	const lonely = looseGear(7, 900, 800, 30, 0.5);
	lonely.x = 900;
	lonely.y = 400;
	gears.relink([lonely]);
	assert.equal(lonely.group, tower.group, 'large onto small with ratio 0.5 attaches');
	assert.equal(lonely.omega, tower.omega);
	assert.ok(gears.items.indexOf(tower) < gears.items.indexOf(lonely), 'the moved large gear renders under the small axis');
});

test('single Move drags one gear and leaves its partners and Living brushes behind', () => {
	build([
		disc(1, 0, 0, 60, 0.4, 0, 0, null),
		disc(2, 120, 0, 60, -0.4, 1, 0, 'connected')
	], [1], 'flat');
	const [a, b] = gears.items;
	const {handlers, pointer} = harness();
	tools.reset();
	const targeted = toolsCreateSource(10, 0, a);
	const loose = toolsCreateSource(120, 0, null);
	const outside = toolsCreateSource(500, 0, null);
	tools.active = 'move';
	drag(handlers, pointer, [-30, 0], [170, 0]);
	assert.ok(Math.abs(a.x - 200) < 1e-9, 'the grabbed gear follows the pointer');
	assert.equal(b.x, 120, 'the partner stays at its world position');
	assert.equal(gears.groups.length, 2, 'the edge tears on release resolution');
	assert.equal(targeted.x, 10, 'targeted brushes stay put in single Move');
	assert.equal(loose.x, 120);
	assert.equal(outside.x, 500);
});

test('Move group translates the whole train with its Living brushes', () => {
	build([
		disc(1, 0, 0, 60, 0.4, 0, 0, null),
		disc(2, 120, 0, 60, -0.4, 1, 0, 'connected')
	], [1], 'flat');
	const [a, b] = gears.items;
	const {handlers, pointer} = harness();
	tools.reset();
	const targeted = toolsCreateSource(10, 0, a);
	const loose = toolsCreateSource(120, 0, null);
	const outside = toolsCreateSource(500, 0, null);
	tools.active = 'move-group';
	drag(handlers, pointer, [-30, 0], [70, 0]);
	assert.ok(Math.abs(a.x - 100) < 1e-9 && Math.abs(b.x - 220) < 1e-9, 'Move group translates the whole train');
	assert.ok(Math.abs(targeted.x - 110) < 1e-9, 'targeted brushes ride along');
	assert.ok(Math.abs(loose.x - 220) < 1e-9, 'brushes over members ride along by hit test');
	assert.equal(outside.x, 500, 'brushes off the group stay behind');
	assert.equal(gears.groups.length, 1, 'internal contacts survive the rigid move');
});

test('Move group attaches its train to an outside gear on drop', () => {
	build([
		disc(1, 0, 0, 60, 0.4, 0, 0, null),
		disc(2, 120, 0, 60, -0.4, 1, 0, 'connected'),
		disc(3, 600, 0, 60, 0.5, 0, 1, null)
	], [1, 3], 'flat');
	const [a, b] = gears.items;
	const {handlers, pointer} = harness();
	tools.active = 'move-group';
	drag(handlers, pointer, [-30, 0], [330, 0]);
	assert.equal(gears.groups.length, 1, 'the dropped train merges with the outside gear');
	assert.equal(gears.edges.length, 2);
	assert.ok(Math.abs(b.x - 480) < 1e-9 && Math.abs(a.x - 360) < 1e-9, 'the magnet seats the rim contact');
	assert.equal(shareValid(share.snapshot()), true);
});

test('two trains attach at non-root, re-root parents and round-trip a valid 4-gear cycle', () => {
	const a1 = item(1, 0, 0, 20, 0, 0.4, 0, 0, null);
	const a2 = item(2, 120, 0, 20, meshAngle(a1, {x: 120, y: 0, teeth: 20, angle: a1.angle}), -0.4, 1, 0, 'connected');
	const b1 = item(3, 0, 120, 20, 0, 0.3, 0, 1, null);
	const b2 = item(4, 120, 120, 20, meshAngle(b1, {x: 120, y: 120, teeth: 20, angle: b1.angle}), -0.3, 3, 1, 'connected');
	build([a1, a2, b1, b2], [1, 3]);
	const [train1, train2, moved1, moved2] = gears.items;
	gears.relink([moved1, moved2]);
	assert.equal(gears.groups.length, 1, 'the square train merges');
	assert.equal(gears.edges.length, 4, 'both contacts close a 4-gear even cycle');
	assert.equal(gears.items.filter(gear => !gear.parent).length, 1, 'exactly one root survives the re-root');
	assert.equal(moved1.parent, train1.id, 'the moved side re-roots onto the anchor');
	assert.equal(gears.edges.some(edge => edge.a === train2 && edge.b === moved2), true, 'the second contact rides as a cycle edge');
	assert.equal(shareValid(share.snapshot()), true, 'even cycle validates');
	tools.active = 'move-group';
	const scene = share.snapshot();
	const url = share.url();
	assert.notEqual(share.parse(url), null);
	assert.equal(share.load(url), true, 'the relinked cycle round-trips through share.load');
	assert.deepEqual(share.snapshot(), scene, 'load rebuilds identical parents, drivers and cycles');
});

test('odd loops and interleave-band drops leave teeth clear', () => {
	const a = item(1, 0, 0, 20, 0, 0.4, 0, 0, null);
	const b = item(2, 120, 0, 20, meshAngle(a, {x: 120, y: 0, teeth: 20, angle: a.angle}), -0.4, 1, 0, 'connected');
	const height = Math.sqrt(120 * 120 - 60 * 60);
	const c = item(3, 60, height, 20, 0, 0.6, 0, 1, null);
	build([a, b, c], [1, 3]);
	const [first, second, moved] = gears.items;
	gears.relink([moved]);
	assert.ok(gears.edges.length < 3, 'the odd loop is refused');
	assert.ok(Math.hypot(moved.x - second.x, moved.y - second.y) >= 134 - 1e-6, 'the refused contact gets nudged out of the interleave band');
	assert.ok(Math.hypot(moved.x - first.x, moved.y - first.y) >= 134 - 1e-6, 'the other side of the refused loop also clears');
	assert.equal(shareValid(share.snapshot()), true);
	const solo = item(4, 0, 0, 20, 0, 0.4, 0, 0, null);
	const far = item(5, 400, 0, 20, 0, -0.4, 0, 1, null);
	build([solo, far], [1, 4]);
	const dropped = gears.items[1];
	dropped.x = 121;
	gears.relink([dropped], 0, 0);
	assert.ok(dropped.x >= 134 - 1e-6, 'a band drop is pushed clear');
	assert.equal(gears.edges.length, 0, 'no half-formed contact survives');
	dropped.x = 100;
	gears.relink([dropped], 0, 0);
	assert.equal(dropped.x, 100, 'a deep overlap is valid and stays put');
});

test('place tool draws gears with drag-set size, including a nested non-coaxial drop', () => {
	build([disc(1, 0, 0, 120, 0.4, 0, 0, null)], [1], 'flat');
	const big = gears.items[0];
	const {handlers, pointer} = harness();
	tools.reset();
	tools.active = 'place';
	drag(handlers, pointer, [-200, -100], [-120, -100]);
	assert.equal(gears.items.length, 2);
	const placed = gears.items[1];
	assert.equal(placed.r, 80, 'the drag distance becomes the radius');
	assert.ok(Math.abs(placed.x + 200) < 1e-9 && Math.abs(placed.y + 100) < 1e-9);
	assert.equal(placed.parent, 0);
	assert.equal(gears.groups.length, 2, 'each drawn gear is its own root group');
	assert.equal(big.omega, 0.4, 'placing never disturbs existing speeds');
	drag(handlers, pointer, [20, 0], [45, 0]);
	const small = gears.items[2];
	assert.equal(small.r, 25);
	assert.equal(small.x, 20);
	assert.equal(small.parent, 0, 'a nested non-coaxial drop stays unattached');
	assert.equal(Math.hypot(small.x - big.x, small.y - big.y) + small.r <= big.r, true, 'fully inside the big gear');
	assert.equal(gears.groups.length, 3);
	tools.active = 'move';
});

test('place tool drops in the interleave band clear it like a Move release', () => {
	gears.buildFrom({profile: 'teeth', toothModule: 6, toothAngle: 20, items: [item(1, 0, 0, 20, 0, 0.4, 0, 0, null)], drivers: [1],
		actual: {connected: 0, concentric: 0, overlapped: 0}});
	const {handlers, pointer} = harness();
	tools.reset();
	tools.active = 'place';
	drag(handlers, pointer, [125, 0], [149, 0]);
	const placed = gears.items[1];
	assert.equal(placed.r, 54, 'drag length 24 quantizes up to the minimum tooth count');
	const other = gears.items[0];
	assert.ok(Math.hypot(placed.x, placed.y) >= other.outerR + placed.outerR + 2 - 1e-6, 'the band drop is pushed clear of the train');
	assert.equal(gears.edges.length, 0);
});

test('manual add places a standalone root gear and remove tears its edges cleanly', () => {
	build([
		disc(1, 0, 0, 60, 0.4, 0, 0, null),
		disc(2, 120, 0, 60, -0.4, 1, 0, 'connected')
	], [1], 'flat');
	const [a, b] = gears.items;
	const added = gears.add(300, 0, 40);
	assert.equal(added.r, 40);
	assert.equal(added.parent, 0);
	assert.equal(added.group, 1);
	assert.equal(gears.groups.length, 2);
	assert.equal(gears.groups[1].driver, added);
	assert.ok(added.omega !== 0, 'a placed gear turns with a random speed identity');
	assert.equal(gears.remove(b), true);
	assert.equal(gears.items.length, 2);
	assert.equal(gears.edges.length, 0, 'both edges of the removed gear go with it');
	assert.equal(gears.groups.length, 2);
	assert.ok(gears.items.every(entry => !entry.parent), 'each surviving component gets its own root');
	assert.deepEqual(gears.items.map(entry => entry.omega), [0.4, added.omega], 'omegas continue unchanged');
	const another = gears.add(0, -200, 30);
	assert.equal(new Set(gears.items.map(entry => entry.id)).size, gears.items.length, 'ids never collide after removal');
	assert.equal(gears.remove(a), true);
	gears.removeAll();
	assert.equal(gears.items.length, 0);
	assert.equal(gears.groups.length, 0);
	assert.deepEqual(gears.actual, {connected: 0, overlapped: 0, concentric: 0});
	assert.equal(gears.remove(another), false, 'removing a cleared gear reports a no-op');
});

test('remove shifts particle layers down with the spliced gear array', () => {
	const {particlesSpawn} = require('../particles');
	build([disc(1, 0, 0, 60, 0.4, 0, 0, null), disc(2, 300, 0, 60, -0.4, 0, 1, null)], [1, 2], 'flat');
	particles.reset();
	const pbrush = {rgb: [0.2, 0.6, 1]};
	particlesSpawn(10, 0, 0, pbrush);
	particlesSpawn(20, 0, 0, pbrush);
	particlesSpawn(310, 0, 1, pbrush);
	assert.equal(gears.remove(gears.items[0]), true);
	assert.equal(particles.count, 1);
	assert.equal(particles.gearId[0], 0, 'the survivor layer follows its gear down one slot');
	assert.equal(gears.remove(gears.items[0]), true);
	assert.equal(particles.count, 0);
});
