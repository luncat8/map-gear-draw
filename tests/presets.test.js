// owns: preset catalog, JS literal I/O, partial loading, readable diff URLs and Random settings regressions
// edit for: built-in presets, eval-free JS parser, Composition/Settings split and URL diffing
const test = require('node:test');
const assert = require('node:assert/strict');

const {gears, gearRanges, gearProfiles} = require('../gears');
global.gears = gears;
global.gearRanges = gearRanges;
global.gearProfiles = gearProfiles;
const {camera} = require('../camera');
global.camera = camera;
camera.width = 1280;
camera.height = 800;
camera.pixelRatio = 1;
camera.canvas = {width: 1280, height: 800, style: {}};
camera.fit = () => Object.assign(camera, camera.fitBounds(gears.items));

global.document = {
	createElement() {
		return {
			width: 0, height: 0,
			getContext() {
				return {createImageData: (w, h) => ({data: new Uint8ClampedArray(w * h * 4)}), putImageData() {}};
			}
		};
	}
};
const {ink} = require('../ink');
global.ink = ink;
const {particles} = require('../particles');
global.particles = particles;
const {soundColor} = require('../sound-color');
global.soundColor = soundColor;
const {sound} = require('../sound');
global.sound = sound;

global.render = {glass: true, notch: true, fillFlash: false, links: 'off', toneMap: 'hue', exposure: 1.5, refresh() {}};
global.sim = {timeScale: 1, previous: null};
global.gui = {resumeScale: 1, refreshCount: 0, refresh() { this.refreshCount++; }};
global.input = {
	selected: null, hovered: null,
	reset() { this.selected = null; this.hovered = null; },
	hitGear(x, y) {
		return [...gears.items].reverse().find(item => gears.containsLocal(item,
			(x - item.x) * Math.cos(item.angle) + (y - item.y) * Math.sin(item.angle),
			-(x - item.x) * Math.sin(item.angle) + (y - item.y) * Math.cos(item.angle))) || null;
	}
};

const {tools, toolsCreateSource} = require('../tools');
global.tools = tools;
const {presetIo} = require('../preset-io');
global.presetIo = presetIo;
const {presets} = require('../presets');
global.presets = presets;
const {share, shareValid} = require('../share');
global.share = share;
global.shareValid = shareValid;

test('all built-in presets validate, phase-align toothed trains and place Living brushes on valid targets', () => {
	assert.ok(presets.list.length >= 8);
	assert.equal(presets.base.id, 'base');
	for (const entry of presets.list) {
		const scene = presets.toScene(entry);
		assert.equal(shareValid(scene), true, `built-in preset ${entry.id} produces a valid scene`);
		assert.equal(presets.apply(entry.id, 'all'), true);
		for (const edge of gears.edges) {
			if (edge.kind === 'connected' && gears.activeProfile !== 'flat') {
				assert.ok(Math.abs(gears.phaseError(edge.a, edge.b)) <= 1e-4, `${entry.id} rim edge phase error within tolerance`);
			}
		}
		for (const source of tools.sources) {
			if (!source.target) {
				assert.ok(['custom-1', 'custom-2', 'custom-3'].includes(entry.id), 'only Custom #1, hdr #2 and HDR 3 have world-space Living brushes');
				continue;
			}
			assert.ok(Math.hypot(source.x - source.target.x, source.y - source.target.y) <= source.target.r, `${entry.id} Living brush sits inside target gear`);
		}
	}
	presets.apply('color-swap', 'all');
	const tinted = gears.items.filter(item => item.tint);
	assert.equal(tinted.length, 6, 'color-swap applies six gear tints');
	assert.match(tinted[0].tintStyle, /^rgb\(\d+,\d+,\d+\)$/);
});

test('HDR pop is a settings-only patch that survives share links, ceiling included', () => {
	const entry = presets.find('hdr-pop');
	assert.ok(entry && entry.builtin);
	assert.deepEqual([entry.hasComposition, entry.hasSettings], [false, true]);
	presets.apply('base', 'all');
	const ids = gears.items.map(item => item.id);
	assert.equal(presets.apply('hdr-pop'), true);
	assert.deepEqual(gears.items.map(item => item.id), ids, 'settings-only apply keeps the scene');
	assert.equal(render.toneMap, 'reinhard');
	assert.equal(render.exposure, 2.5);
	assert.equal(ink.brushCap, false);
	assert.equal(ink.paintCeiling, 4);
	const url = share.url();
	presets.apply('base', 'all');
	assert.equal(ink.paintCeiling, 1);
	assert.equal(share.load(url), true);
	assert.equal(render.toneMap, 'reinhard', 'the link restores the tone');
	assert.equal(ink.paintCeiling, 4, 'the link restores the paint ceiling');
	presets.apply('base', 'all');
});

test('compact JS literal formatter and eval-free parser round-trip files, arrays and comments while blocking unsafe input', () => {
	presets.apply('teeth-trickle', 'all');
	const captured = presets.capture('Workshop study');
	const jsText = presets.format(captured);
	assert.match(jsText, /^\{\n\tname: 'Workshop study'/);
	assert.equal(jsText.includes('"name":'), false, 'uses JS object literal keys rather than JSON');
	const fileText = presets.formatFile(captured);
	assert.match(fileText, /^const preset = \{/);
	const parsed = presets.parse(fileText);
	assert.ok(parsed);
	assert.equal(parsed.name, 'Workshop study');
	assert.deepEqual(presets.toScene(parsed), presets.toScene(captured));

	const withComments = `// exported preset catalog\nexport default [\n\t/* first */ ${jsText},\n\t{name: 'Settings patch', settings: {ink: {redistMode: 'swap', gearColor: true,},},},\n];`;
	const batch = presets.parse(withComments);
	assert.equal(Array.isArray(batch), true);
	assert.equal(batch.length, 2);
	assert.deepEqual([batch[1].hasComposition, batch[1].hasSettings], [false, true]);

	for (const unsafe of [
		'{__proto__: {polluted: true}, settings: {}}',
		'{"constructor": {}, settings: {}}',
		'{name: alert(1), settings: {}}',
		'{name: "x", settings: {ink: {transferRate: 0.1 + 0.1}}}',
		'{name: "bad", settings: {ink: {transferRate: 99}}}',
		'{'.repeat(20) + '}'.repeat(20)
	]) {
		assert.equal(presets.parse(unsafe), null, `rejects unsafe or invalid input: ${unsafe.slice(0, 32)}`);
	}
	assert.equal(({}).polluted, undefined);
});

test('snapshots and presets exclude transient ink, particles and elapsed time while wrapping spun toothed angles cleanly', () => {
	presets.apply('teeth-trickle', 'all');
	ink.fill(gears.items[0], tools.slots[0]);
	particles.setMode('free');
	tools.randomFill();
	tools.elapsed = 9876.5;
	gears.step(10000, 1);
	gears.translateGroup(gears.groups[0], 15, -10);

	const snap = share.snapshot();
	assert.equal(snap.settings.tools.elapsed, undefined);
	assert.equal('surfaces' in snap, false);

	const saved = presets.capture('Spun train');
	assert.ok(saved.composition.gears, 'manually moved train stores explicit gear snapshot');
	assert.ok(saved.composition.gears.items.every(item => Math.abs(item.angle) <= Math.PI + 1e-9), 'angles wrap into [-pi, pi]');
	assert.equal(shareValid(presets.toScene(saved)), true, 'wrapped angles preserve toothed mesh phase');

	assert.equal(presets.apply(saved, 'all'), true);
	assert.equal(tools.elapsed, 0);
	assert.equal(ink.surfaces.size, 0);
	assert.equal(particles.count, 0);
});

test('readable diff URLs stay compact for presets and settings edits, preserve + values and round-trip custom scenes', () => {
	presets.apply('base', 'all');
	const baseUrl = share.url();
	assert.equal(new URL(baseUrl).hash, '#p=base');

	presets.apply('color-swap', 'all');
	gears.step(12.5, 1);
	const spunPresetUrl = share.url();
	assert.equal(new URL(spunPresetUrl).hash, '#p=color-swap', 'spinning gears do not emit g= when layout matches preset');

	presets.apply('base', 'all');
	gears.configure('seed', 77777);
	gears.regenerate();
	camera.fit();
	ink.redistMode = 'swap';
	render.links = 'rims+axes';
	const diffUrl = share.url();
	const hash = new URL(diffUrl).hash;
	assert.match(hash, /seed=77777/);
	assert.match(hash, /redist=swap/);
	assert.match(hash, /links=rims\+axes/);
	assert.equal(hash.includes('g='), false, 'seeded layout omits explicit gear array');
	assert.equal(hash.includes('cam='), false, 'fit camera omits cam=');
	assert.equal(share.load(diffUrl), true);
	assert.equal(render.links, 'rims+axes', 'plus sign in rims+axes is preserved');
	assert.equal(gears.seed, 77777);
	assert.equal(ink.redistMode, 'swap');

	sim.timeScale = 0;
	gears.translateGroup(gears.groups[0], 33.25, -19.5);
	camera.x = 42.125;
	camera.y = -17.5;
	camera.scale = 0.85;
	tools.slots[0].size = 44;
	toolsCreateSource(gears.items[0].x + 5, gears.items[0].y, gears.items[0]);
	const customScene = share.snapshot();
	const customUrl = share.url();
	assert.match(new URL(customUrl).hash, /g=/);
	assert.match(new URL(customUrl).hash, /b=/);
	assert.match(new URL(customUrl).hash, /l=/);
	assert.match(new URL(customUrl).hash, /cam=/);
	presets.apply('base', 'all');
	assert.equal(share.load(customUrl), true);
	assert.deepEqual(share.snapshot(), customScene);

	assert.equal(share.parse('#unknown=1'), null);
	assert.equal(share.parse('#seed=10&seed=20'), null);
	assert.equal(share.parse('#p=nonexistent'), null);
});

test('partial Composition and Settings loads update only their half and Random settings stays on valid slider steps', () => {
	presets.apply('base', 'all');
	const customSource = toolsCreateSource(gears.items[0].x + 12, gears.items[0].y - 8, gears.items[0]);
	const layoutBefore = gears.items.map(item => ({id: item.id, x: item.x, y: item.y}));
	const sourcePosBefore = {x: customSource.x, y: customSource.y, id: customSource.target.id};

	assert.equal(presets.apply('solid-cover', 'settings'), true);
	assert.deepEqual(gears.items.map(item => ({id: item.id, x: item.x, y: item.y})), layoutBefore, 'Settings load keeps current gear positions');
	assert.equal(tools.sources.length, 1, 'Settings load keeps current Living sources');
	assert.deepEqual({x: tools.sources[0].x, y: tools.sources[0].y, id: tools.sources[0].target.id}, sourcePosBefore);
	assert.equal(render.glass, false);
	assert.equal(ink.brushMix, 'cover');
	assert.deepEqual(tools.palette, presets.find('solid-cover').settings.tools.palette);
	assert.equal(tools.sources[0].color, tools.palette[0], 'existing Living source updates to new palette slot color');

	const savedPalette = tools.palette.slice();
	assert.equal(presets.apply('teeth-trickle', 'composition'), true);
	assert.equal(gears.seed, 18427, 'Composition load updates layout seed and gears');
	assert.equal(render.glass, false, 'Composition load keeps current appearance settings');
	assert.equal(ink.brushMix, 'cover', 'Composition load keeps current brush mix');
	assert.deepEqual(tools.palette, savedPalette, 'Composition load keeps current palette');
	assert.equal(tools.sources.length, 3, 'Composition load brings preset Living brush positions');
	assert.equal(tools.sources[0].color, savedPalette[2], 'loaded Living source adopts active palette color');

	const compBeforeRandom = gears.items.map(item => ({id: item.id, x: item.x, y: item.y}));
	const slotsBeforeRandom = share.snapshot().settings.tools.slots;
	let state = 123456789;
	const origRandom = Math.random;
	try {
		Math.random = () => {
			state = (state * 1664525 + 1013904223) >>> 0;
			return state / 4294967296;
		};
		for (let i = 0; i < 25; i++) {
			presets.randomSettings();
			const current = share.snapshot();
			assert.equal(shareValid(current), true, `randomSettings roll ${i} produces valid scene settings`);
			assert.deepEqual(gears.items.map(item => ({id: item.id, x: item.x, y: item.y})), compBeforeRandom, 'randomSettings preserves gear positions');
			assert.deepEqual(current.settings.tools.slots, slotsBeforeRandom, 'randomSettings preserves brush slots');
			assert.equal(sound.muted, true, 'randomSettings never unmutes audio');
		}
	} finally {
		Math.random = origRandom;
	}
});

test('Custom #1 retains its saved scene and new fade settings round-trip', () => {
	const preset = presets.find('custom-1');
	const scene = presets.toScene(preset);
	assert.equal(scene.gears.items.length, 22);
	assert.deepEqual(scene.gears.drivers, [1, 7, 15, 16, 17, 18, 19, 20, 21, 22]);
	assert.equal(scene.gears.toothAngle, 22);
	assert.equal(scene.settings.gears.toothAngle, 20);
	assert.deepEqual(scene.living.map(source => source.target), [1, 1, null, null]);
	assert.equal(scene.living[2].flow, 0.136);
	assert.equal(presets.apply('custom-1', 'all'), true);
	assert.equal(gears.items.length, 22);
	assert.deepEqual(tools.sources.map(source => source.target?.id ?? null), [1, 1, null, null]);
	assert.equal(ink.redistMode, 'swap');
	ink.fadeHalfLife = 7;
	ink.fadeRandomHalfLife = 7;
	tools.slots[2].flow = 0.4;
	const captured = presets.capture('New scene');
	assert.notEqual(captured.id, 'custom-1');
	assert.equal(presets.parse(presets.format(captured)).settings.ink.fadeRandomHalfLife, 7);
	const current = share.snapshot();
	assert.equal(shareValid(current), true);
	assert.deepEqual(share.parse(share.url(current)), current);
	assert.equal(share.parse('#fadeRandom=8'), null);
	assert.equal(presets.apply('base', 'settings'), true);
	assert.equal(ink.fadeRandomHalfLife, 0);
});


test('reference builds, capture and share preserve live containers, material and source targets', () => {
	presets.apply('teeth-trickle', 'all');
	const item = gears.items[0];
	ink.fill(item, tools.slots[0]);
	tools.placeSource(item.x, item.y, item);
	input.selected = item;
	gears.items[0].angle += Math.PI * 4;
	gears.configure('profile', 'sine');
	const refs = [gears.items, gears.edges, gears.groups, gears.actual, ink.surfaces, tools.sources, tools.sources.at(-1).target];
	const scene = share.snapshot();
	const surface = ink.surfaces.get(item);
	assert.ok(surface);
	const material = surface.data.slice();
	const edges = gears.edges.slice();
	const groups = gears.groups.slice();
	for (const action of [() => presets.buildGears(presets.toScene('base').settings.gears), () => presets.capture(), () => share.url()]) {
		action();
		assert.deepEqual(share.snapshot(), scene, 'export does not regenerate or change the scene');
		const current = [gears.items, gears.edges, gears.groups, gears.actual, ink.surfaces, tools.sources, tools.sources.at(-1).target];
		current.forEach((value, index) => assert.equal(value, refs[index]));
		assert.deepEqual(gears.edges, edges);
		assert.deepEqual(gears.groups, groups);
		assert.equal(input.selected, item);
		assert.deepEqual(surface.data, material);
	}
});

test('temporary reference generation restores the live scene even if generation fails', () => {
	presets.apply('base', 'all');
	const refs = [gears.items, gears.edges, gears.groups, gears.actual];
	const before = share.snapshot();
	const regenerate = gears.regenerate;
	try {
		gears.regenerate = () => { gears.items.length = 0; gears.edges.length = 0; throw new Error('generation failed'); };
		assert.throws(() => presets.buildGears(before.settings.gears), /generation failed/);
	} finally {
		gears.regenerate = regenerate;
	}
	[gears.items, gears.edges, gears.groups, gears.actual].forEach((value, index) => assert.equal(value, refs[index]));
	assert.deepEqual(share.snapshot(), before);
});

test('parameter differences capture only edited values and keep the baseline until reset', () => {
	const {presetDiff} = require('../preset-diff');
	presets.apply('base', 'all');
	assert.equal(presetDiff.changes(), null);
	presetDiff.remember();
	gears.step(1);
	tools.elapsed += 1000;
	tools.active = 'move';
	tools.slot = 1;
	assert.deepEqual(presetDiff.changes(), {}, 'rotation, elapsed time and tool selection are ignored');
	tools.slots[1].timeline.segments[0].duration = 999;
	const expected = {'settings.tools.slots[1].timeline.segments[0].duration': 999};
	assert.deepEqual(presetDiff.changes(), expected);
	assert.deepEqual(presetDiff.changes(), expected, 'copying does not advance the baseline');
	ink.transferRate = 0.2;
	assert.deepEqual(presetDiff.changes(), {...expected, 'settings.ink.transferRate': 0.2});
	presetDiff.remember();
	assert.deepEqual(presetDiff.changes(), {});
	tools.slots[1].timeline.segments[1].color = 1;
	presetDiff.remember();
	tools.slots[1].timeline.segments[1].color = null;
	assert.deepEqual(presetDiff.changes(), {'settings.tools.slots[1].timeline.segments[1].color': null});
});

test('blue default envelope matches tool defaults without changing its other parameters', () => {
	const {toolsDefaultSlots} = require('../tools');
	const blue = presets.base.settings.tools.slots[1];
	const {rgb, ...defaultBlue} = toolsDefaultSlots()[1];
	assert.deepEqual(blue, defaultBlue);
	assert.deepEqual(blue.timeline.segments, [
		{duration: 806, sizeStart: 40, sizeEnd: 40, color: 1},
		{duration: 1474, sizeStart: 40, sizeEnd: 44, color: null}
	]);
	assert.equal(blue.flow, 0.025);
	assert.equal(blue.size, 44);
});


test('path differences keep additions, null colors and resized or removed collections unambiguous', () => {
	const {presetDiffValues} = require('../preset-diff');
	assert.deepEqual(presetDiffValues({living: [1, 2]}, {living: []}), {living: []});
	assert.deepEqual(presetDiffValues({living: []}, {living: [{size: 12}]}), {living: [{size: 12}]});
	assert.deepEqual(presetDiffValues({gears: {cycles: [1], items: []}}, {gears: {items: []}}), {gears: {items: []}});
	assert.deepEqual(presetDiffValues({camera: {x: 0}}, {camera: {x: 4}}), {'camera.x': 4});
	assert.deepEqual(presetDiffValues({segments: [{color: 1}]}, {segments: [{color: null}]}), {'segments[0].color': null});
});
