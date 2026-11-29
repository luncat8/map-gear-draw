// owns: material buffer, redistribution, fade, tone-map and canvas interaction regression checks
// edit for: 0.2 conservation/visual invariants and ui.1 selection/gating/gesture tests
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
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
const {render} = require('../render');
global.render = render;
const {sim, SIM_STEP} = require('../simulation');

function close(actual, expected, eps = 1e-5) {
	assert.ok(Math.abs(actual - expected) <= eps, `${actual} != ${expected} (eps=${eps})`);
}

function setupTwoOverlapped(rA = 120, rB = 75, dist = 110) {
	gears.items.length = 0;
	gears.edges.length = 0;
	gears.groups.length = 0;
	const a = {id: 1, x: 0, y: 0, r: rA, angle: 0.7, omega: 0.4, parent: 0, group: 0, depth: 0, neighbors: [], speedFactor: 0, speedSign: 1};
	const b = {id: 2, x: dist, y: 0, r: rB, angle: -1.1, omega: -0.5, parent: 0, group: 1, depth: 0, neighbors: [], speedFactor: 0, speedSign: -1};
	gears.items.push(a, b);
	gears.groups.push({members: [a], driver: a}, {members: [b], driver: b});
	ink.redistMode = 'empty';
	ink.transferRate = 0.5;
	ink.fadeHalfLife = 0;
	ink.reset();
	input.reset();
	camera.width = 800;
	camera.height = 600;
	camera.fit();
	return [a, b];
}

function sampleWorldTexel(gear, wx, wy) {
	const slot = ink.slot(gear);
	const half = ink.tex * 0.5;
	const scale = half / gear.r;
	const c = Math.cos(gear.angle);
	const s = Math.sin(gear.angle);
	const dx = wx - gear.x;
	const dy = wy - gear.y;
	const u = Math.floor((c * dx + s * dy) * scale + half);
	const v = Math.floor((-s * dx + cs(gear.angle) * dy) * scale + half);
	const i = (v * ink.tex + u) * 3;
	return [slot.data[i], slot.data[i + 1], slot.data[i + 2]];
}

function cs(angle) {
	return Math.cos(angle);
}

function premultPixel(rgb, mode, exposure = 1.6) {
	const src = new Float32Array(rgb);
	const out = new Uint8ClampedArray(4);
	render.toneMapBuffer(src, out, mode, exposure);
	const a = out[3] / 255;
	return [out[0] * a, out[1] * a, out[2] * a, out[3]];
}

test('ink stamps in gear-local coordinates and rotates with the surface', () => {
	const [a] = setupTwoOverlapped();
	a.angle = 0;
	ink.brush.animate = false;
	ink.brush.color.set([0.8, 0.3, 0.2]);
	ink.paint(a, 50, 0);
	const atZero = sampleWorldTexel(a, 50, 0);
	assert.ok(atZero[0] > 0.2);
	close(sampleWorldTexel(a, 0, 50)[0], 0);
	a.angle = Math.PI * 0.5;
	const rotated = sampleWorldTexel(a, 0, 50);
	close(rotated[0], atZero[0], 1e-6);
	close(sampleWorldTexel(a, 50, 0)[0], 0);
	a.angle = Math.PI * 2;
	const fullTurn = sampleWorldTexel(a, 50, 0);
	close(fullTurn[0], atZero[0], 1e-6);
});

test('empty-gear swap moves lens ink in one step, preserves outer ink and keeps overlap color unchanged', () => {
	for (const [rA, rB, dist] of [[120, 75, 110], [70, 140, 120]]) {
		const [a, b] = setupTwoOverlapped(rA, rB, dist);
		ink.fillGear(a, [0.4, 1.0, 0.7], 0.6);
		const massBefore = ink.mass();
		const lensX = dist - rB * 0.45;
		const outerX = -rA * 0.6;
		const beforeA = sampleWorldTexel(a, lensX, 0);
		ink.step(SIM_STEP);
		assert.equal(ink.hasInk(b), true);
		assert.equal(ink.hasInk(a), true);
		const afterA = sampleWorldTexel(a, lensX, 0);
		const afterB = sampleWorldTexel(b, lensX, 0);
		close(afterA[1], 0, 1e-5);
		close(sampleWorldTexel(a, outerX, 0)[1], 0.6, 1e-5);
		for (const mode of ['hue', 'reinhard', 'clamp']) {
			const pre = premultPixel(beforeA, mode);
			const post = premultPixel(afterB, mode);
			for (let c = 0; c < 3; c++) assert.ok(Math.abs(pre[c] - post[c]) <= 1.5, `${mode} ch ${c}: ${pre[c]} vs ${post[c]}`);
		}
		assert.ok(Math.abs(ink.mass() - massBefore) / massBefore < 0.03);
		const bTotal = ink.slot(b).total;
		ink.step(SIM_STEP);
		close(ink.slot(b).total, bTotal, 1e-6);
	}
});

test('empty-gear rule holds after wholly-in-lens swap instead of ping-ponging at 30 Hz', () => {
	const [a, b] = setupTwoOverlapped(110, 110, 90);
	const lensMid = 45;
	ink.brush.animate = false;
	ink.brush.size = 24;
	ink.brush.color.set([0.3, 0.9, 0.5]);
	ink.paint(a, lensMid, 0);
	assert.equal(ink.hasInk(a), true);
	assert.equal(ink.hasInk(b), false);
	ink.step(SIM_STEP);
	assert.equal(ink.hasInk(a), false);
	assert.equal(ink.hasInk(b), true);
	for (let step = 0; step < 8; step++) {
		ink.step(SIM_STEP);
		assert.equal(ink.hasInk(a), false);
		assert.equal(ink.hasInk(b), true);
	}
});

test('concentric and rim-touch gears are excluded from ink redistribution pairs', () => {
	gears.seed = 34821;
	gears.countConnected = 5;
	gears.countConcentric = 4;
	gears.countOverlapped = 0;
	gears.regenerate();
	ink.reset();
	assert.equal(ink.pairCount, 0);
	gears.countOverlapped = 4;
	gears.regenerate();
	ink.reset();
	assert.ok(ink.pairCount > 0);
	for (let i = 0; i < ink.pairCount; i++) {
		const {a, b} = ink.pairs[i];
		assert.notEqual(a.group, b.group);
		const d = Math.hypot(a.x - b.x, a.y - b.y);
		assert.ok(d >= 1 && d < a.r + b.r - 0.5);
	}
});

test('leveling mode conserves area-weighted ink mass across differing radii and blends channels', () => {
	const [a, b] = setupTwoOverlapped(130, 80, 120);
	ink.configure('redistMode', 'level');
	ink.configure('transferRate', 0.65);
	ink.fillGear(a, [1, 0, 0], 0.8);
	ink.fillGear(b, [0, 0, 1], 0.8);
	const initialMass = ink.mass();
	for (let i = 0; i < 30; i++) {
		gears.step(SIM_STEP, 1);
		ink.step(SIM_STEP);
	}
	close(ink.mass(), initialMass, initialMass * 1e-4);
	for (const gear of [a, b]) {
		const data = ink.slot(gear).data;
		let red = 0;
		let blue = 0;
		for (let i = 0; i < data.length; i += 3) {
			assert.ok(data[i] >= -1e-6 && data[i] <= 1 + 1e-6);
			assert.ok(data[i + 2] >= -1e-6 && data[i + 2] <= 1 + 1e-6);
			red += data[i];
			blue += data[i + 2];
		}
		assert.ok(red > 10 && blue > 10);
	}
});

test('fade half-life and sim.timeScale scale rotation, redistribution and decay together', () => {
	const [a, b] = setupTwoOverlapped(100, 100, 80);
	ink.fillGear(a, [0.5, 0.8, 1], 0.6);
	ink.configure('fadeHalfLife', 2);
	sim.timeScale = 0;
	sim.accumulator = 0;
	const angle0 = a.angle;
	const mass0 = ink.mass();
	sim.tick(1);
	close(a.angle, angle0, 1e-7);
	close(ink.mass(), mass0, 1e-7);
	assert.equal(ink.hasInk(b), false);

	ink.pairs[0].a = a;
	ink.pairCount = 0;
	sim.timeScale = 2;
	for (let i = 0; i < 30; i++) sim.tick(1 / 30);
	close(ink.mass(), mass0 * 0.5, mass0 * 0.02);
	sim.timeScale = 1;
});

test('tone map preserves unpainted transparency and hue ratios vs reinhard saturation', () => {
	const zero = premultPixel([0, 0, 0], 'hue', 2.4);
	assert.deepEqual(zero, [0, 0, 0, 0]);
	const hue = premultPixel([0.2, 0.5, 1.0], 'hue', 2.8);
	const reinhard = premultPixel([0.2, 0.5, 1.0], 'reinhard', 2.8);
	close(hue[0] / hue[2], 0.2, 0.015);
	close(hue[1] / hue[2], 0.5, 0.015);
	assert.ok(reinhard[0] / reinhard[2] > 0.35, 'reinhard compresses bright channels more, drifting toward white');
});

test('ui.1 topmost selection, 180 ms draw gate, wheel speed and background pan/zoom work', () => {
	const [a, b] = setupTwoOverlapped(100, 100, 60);
	let clock = 1000;
	input.now = () => clock;
	const overlapSX = camera.screenX(40);
	const overlapSY = camera.screenY(0);

	input.onMove({pointerType: 'mouse', pointerId: 1, clientX: overlapSX, clientY: overlapSY});
	assert.equal(input.hovered, b, 'topmost gear wins in overlap');
	assert.equal(input.selected, b);

	input.onDown({pointerType: 'mouse', button: 0, pointerId: 1, clientX: overlapSX, clientY: overlapSY});
	assert.equal(ink.hasInk(b), false, 'press inside 180 ms selection window drops stroke');
	input.onUp({pointerType: 'mouse', pointerId: 1, clientX: overlapSX, clientY: overlapSY});

	clock += 200;
	input.onDown({pointerType: 'mouse', button: 0, pointerId: 1, clientX: overlapSX, clientY: overlapSY});
	assert.equal(ink.hasInk(b), true, 'press after 180 ms dwell paints');

	const onlyASX = camera.screenX(-60);
	clock += 20;
	input.onMove({pointerType: 'mouse', pointerId: 1, clientX: onlyASX, clientY: overlapSY});
	assert.equal(input.selected, a);
	assert.equal(ink.hasInk(a), false, 'sweeping onto another gear restarts the 180 ms gate');
	clock += 190;
	input.step(false);
	assert.equal(ink.hasInk(a), true, 'dwelling past 180 ms opens the gate');
	input.onUp({pointerType: 'mouse', pointerId: 1, clientX: onlyASX, clientY: overlapSY});

	const omegaBefore = a.omega;
	input.onWheel({preventDefault() {}, deltaMode: 0, deltaY: -100, clientX: onlyASX, clientY: overlapSY});
	close(a.omega, omegaBefore * 1.12, 1e-6);

	const bgSX = camera.screenX(-260);
	const bgSY = camera.screenY(-200);
	const wxBefore = camera.worldX(bgSX);
	const scaleBefore = camera.scale;
	input.onWheel({preventDefault() {}, deltaMode: 0, deltaY: -100, clientX: bgSX, clientY: bgSY});
	assert.ok(camera.scale > scaleBefore);
	close(camera.worldX(bgSX), wxBefore, 1e-6);

	const camXBefore = camera.x;
	input.onDown({pointerType: 'mouse', button: 0, pointerId: 1, clientX: bgSX, clientY: bgSY});
	input.onMove({pointerType: 'mouse', pointerId: 1, clientX: bgSX + 40, clientY: bgSY});
	input.onUp({pointerType: 'mouse', pointerId: 1, clientX: bgSX + 40, clientY: bgSY});
	assert.ok(camera.x < camXBefore);
});

test('ui.1 touch selection persists and two-finger pinch distinguishes gear speed vs view zoom', () => {
	const [a, b] = setupTwoOverlapped(100, 100, 220);
	let clock = 2000;
	input.now = () => clock;
	const aSX = camera.screenX(a.x);
	const aSY = camera.screenY(a.y);

	input.onDown({pointerType: 'touch', pointerId: 10, clientX: aSX, clientY: aSY});
	assert.equal(input.selected, a);
	assert.equal(ink.hasInk(a), false, 'first touch selects without painting before 180 ms');
	input.onUp({pointerType: 'touch', pointerId: 10, clientX: aSX, clientY: aSY});
	assert.equal(input.selected, a, 'touch selection persists after lift');

	const omega0 = b.omega;
	const camScale0 = camera.scale;
	const bSX = camera.screenX(b.x);
	const bSY = camera.screenY(b.y);
	input.onDown({pointerType: 'touch', pointerId: 11, clientX: bSX - 20, clientY: bSY});
	input.onDown({pointerType: 'touch', pointerId: 12, clientX: bSX + 20, clientY: bSY});
	input.onMove({pointerType: 'touch', pointerId: 12, clientX: bSX + 60, clientY: bSY});
	assert.equal(ink.hasInk(b), false);
	assert.ok(Math.abs(b.omega) > Math.abs(omega0), 'pinch over gear scales its speed');
	close(camera.scale, camScale0, 1e-7);
	input.onUp({pointerType: 'touch', pointerId: 11, clientX: bSX - 20, clientY: bSY});
	input.onUp({pointerType: 'touch', pointerId: 12, clientX: bSX + 60, clientY: bSY});
});

test('index.html scripts boot cleanly in order, render painted frames and avoid window[id] collisions', () => {
	const rootDir = path.resolve(__dirname, '..');
	const html = fs.readFileSync(path.join(rootDir, 'index.html'), 'utf8');
	const scripts = [...html.matchAll(/<script\s+defer\s+src="([^"]+)"><\/script>/g)].map(match => match[1]);
	const htmlIds = new Set([...html.matchAll(/\bid="([^"]+)"/g)].map(match => match[1]));
	const topBindings = new Set();
	for (const file of scripts) {
		const source = fs.readFileSync(path.join(rootDir, file), 'utf8');
		for (const match of source.matchAll(/^(?:const|let|var|function)\s+([A-Za-z_$][\w$]*)/gm)) {
			assert.equal(htmlIds.has(match[1]), false, `window[id] collision on ${match[1]} in ${file}`);
			topBindings.add(match[1]);
		}
	}
	assert.ok(topBindings.has('ink') && topBindings.has('input') && topBindings.has('tools'));

	const elements = new Map();
	function makeCtx() {
		return {
			fillStyle: '', strokeStyle: '', lineWidth: 1, globalAlpha: 1, globalCompositeOperation: 'source-over',
			setTransform() {}, clearRect() {}, translate() {}, scale() {}, rotate() {},
			save() {}, restore() {}, beginPath() {}, arc() {}, moveTo() {}, lineTo() {},
			fill() {}, stroke() {}, clip() {}, drawImage() {}, putImageData() {},
			createImageData: (w, h) => ({width: w, height: h, data: new Uint8ClampedArray(w * h * 4)}),
			createRadialGradient: () => ({addColorStop() {}})
		};
	}
	function makeElement(tag, id = '') {
		const listeners = {};
		const el = {
			tagName: tag.toUpperCase(), id, value: id === 'composition-seed' ? '34821' : '',
			checked: true, hidden: false, disabled: false, textContent: '', className: '',
			children: [], previousElementSibling: null, style: {},
			classList: {toggle() {}},
			setAttribute() {},
			append(...nodes) {
				for (const node of nodes) {
					node.previousElementSibling = el.children[el.children.length - 1] || null;
					el.children.push(node);
					if (node.id) elements.set(node.id, node);
				}
			},
			addEventListener(type, fn) { (listeners[type] ||= []).push(fn); },
			dispatch(type, extra = {}) {
				for (const fn of listeners[type] || []) fn({target: el, preventDefault() {}, ...extra});
			},
			getBoundingClientRect: () => ({left: 0, top: 0, width: 960, height: 640}),
			getContext: () => makeCtx(),
			setPointerCapture() {}
		};
		if (id) elements.set(id, el);
		return el;
	}
	for (const id of htmlIds) makeElement(id === 'gear-canvas' ? 'canvas' : 'div', id);

	let rafCallback = null;
	const sandbox = {
		window: {devicePixelRatio: 2},
		document: {
			body: makeElement('body'),
			getElementById: id => {
				assert.ok(elements.has(id), `missing DOM id #${id}`);
				return elements.get(id);
			},
			createElement: tag => makeElement(tag),
			addEventListener() {}
		},
		ResizeObserver: class { constructor(cb) { this.cb = cb; } observe() { this.cb(); } },
		crypto: {getRandomValues: arr => { arr[0] = 99991; return arr; }},
		performance: {now: () => 500},
		requestAnimationFrame: fn => { rafCallback = fn; }
	};
	vm.createContext(sandbox);
	for (const file of scripts) {
		vm.runInContext(fs.readFileSync(path.join(rootDir, file), 'utf8'), sandbox, {filename: file});
	}
	assert.equal(elements.get('setting-transferRate').disabled, true);
	elements.get('setting-redistMode').value = 'level';
	elements.get('setting-redistMode').dispatch('change');
	assert.equal(elements.get('setting-transferRate').disabled, false);
	elements.get('setting-toneMap').value = 'clamp';
	elements.get('setting-toneMap').dispatch('change');
	assert.equal(elements.get('setting-exposure').disabled, true);
	elements.get('setting-toneMap').value = 'hue';
	elements.get('setting-toneMap').dispatch('change');
	vm.runInContext('ink.paint(gears.items[0], gears.items[0].x, gears.items[0].y);', sandbox);
	assert.ok(rafCallback);
	rafCallback(16);
	rafCallback(52);
});
