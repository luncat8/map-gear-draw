// owns: brush preview and scene fade integration checks
// edit for: preview simulation clock and shared ink behavior
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');

test('preview follows scene fade settings, including off, changing rate and pause', () => {
	const ctx = {clearRect() {}, save() {}, restore() {}, translate() {}, rotate() {}, drawImage() {}, beginPath() {}, arc() {}, stroke() {}};
	const document = {createElement() { return {getContext() { return {
		createImageData(width, height) { return {data: new Uint8ClampedArray(width * height * 4)}; },
		putImageData() {}
	}; }}; }};
	const sandbox = vm.createContext({document, console});
	for (const file of ['ink.js', 'render.js', 'tools.js', 'brush-editor.js']) {
		vm.runInContext(fs.readFileSync(path.join(__dirname, '..', file), 'utf8'), sandbox, {filename: file});
	}
	vm.runInContext(`
		const gears = {items: []};
		const item = {x: 0, y: 0, r: 100, angle: 0};
		gears.items.push(item);
		brushGraph.previewCtx = globalThis.previewContext;
		brushGraph.previewWidth = brushGraph.previewHeight = 200;
		const brush = tools.editor();
		brush.animate = false;
		brush.size = 30;
		brush.flow = 0.2;
		brush.falloff = 'flat';
		brushEditorDrawPreview();
	`, Object.assign(sandbox, {previewContext: ctx}));
	for (let i = 0; i < 80; i++) {
		vm.runInContext(`
			ink.fadeHalfLife = ${i < 20 ? 0 : i < 50 ? 0.5 : 0.1};
			tools.elapsed += 1000 / 30;
			item.angle = tools.elapsed * 0.0009;
			ink.paint(item, 50, 0, brush);
			ink.step(1 / 30 + 1e-9);
			brushEditorDrawPreview();
		`, sandbox);
	}
	assert.equal(vm.runInContext('brushGraph.previewSurface.data.every((value, i) => value === ink.surfaces.get(item).data[i])', sandbox), true);
	assert.equal(vm.runInContext(`
		const snapshot = Array.from(brushGraph.previewSurface.data);
		brushEditorDrawPreview();
		brushGraph.previewSurface.data.every((value, i) => value === snapshot[i]);
	`, sandbox), true, 'paused preview does not fade');
});

test('preview applies random-removal fade on the same simulation clock', () => {
	const ctx = {clearRect() {}, save() {}, restore() {}, translate() {}, rotate() {}, drawImage() {}, beginPath() {}, arc() {}, stroke() {}};
	const document = {createElement() { return {getContext() { return {
		createImageData(width, height) { return {data: new Uint8ClampedArray(width * height * 4)}; }, putImageData() {}
	}; }}; }};
	const sandbox = vm.createContext({document, previewContext: ctx});
	for (const file of ['ink.js', 'render.js', 'tools.js', 'brush-editor.js']) {
		vm.runInContext(fs.readFileSync(path.join(__dirname, '..', file), 'utf8'), sandbox, {filename: file});
	}
	vm.runInContext(`
		const gears = {items: [{x: 0, y: 0, r: 100, angle: 0}]};
		const item = gears.items[0];
		brushGraph.previewCtx = previewContext;
		brushGraph.previewWidth = brushGraph.previewHeight = 200;
		const brush = tools.editor();
		brush.animate = false;
		brushEditorDrawPreview();
		ink.fadeRandomHalfLife = 1;
		let state = 42;
		Math.random = () => { state = (Math.imul(state, 1664525) + 1013904223) >>> 0; return state / 4294967296; };
		for (let i = 0; i < 30; i++) {
			tools.elapsed += 1000 / 30;
			item.angle = tools.elapsed * 0.0009;
			ink.paint(item, 50, 0, brush);
			const saved = state;
			ink.step(1 / 30 + 1e-9);
			state = saved;
			brushEditorDrawPreview();
		}
	`, sandbox);
	assert.equal(vm.runInContext('brushGraph.previewSurface.data.every((value, i) => value === ink.surfaces.get(item).data[i])', sandbox), true);
});
