// owns: settings panel bindings and explicit scene actions
// edit for: controls, immediate updates and regeneration wiring
const gui = {init: guiInit, regenerate: guiRegenerate, refresh: guiRefresh, resumeScale: 1};

function guiRange(container, owner, key, label, min, max, step, mode) {
	const row = document.createElement('label');
	row.className = 'range-row';
	const caption = document.createElement('span');
	caption.textContent = label;
	const output = document.createElement('output');
	const input = document.createElement('input');
	input.id = `setting-${key}`;
	input.type = 'range';
	input.min = min;
	input.max = max;
	input.step = step;
	input.value = (owner === tools ? tools.editor()[key] : owner[key]);
	output.htmlFor = input.id;
	output.value = input.value;
	row.append(caption, output, input);
	$(container).append(row);
	input.addEventListener('input', () => {
		const value = Number(input.value);
		if (owner === gears) gears.configure(key, value);
		else if (owner === tools) tools.set(key, value);
		else owner[key] = value;
		output.value = input.value;
		if (mode === 'regen') guiRegenerate();
		else if (mode === 'speed') gearApplySpeeds();
		else if (mode === 'motion') guiMotionStatus();
		else if (mode === 'pending') guiSceneStatus();
	});
}

function guiSelect(container, owner, key, label, options, mode = '') {
	const row = document.createElement('label');
	row.className = 'select-row';
	const caption = document.createElement('span');
	caption.textContent = label;
	const select = document.createElement('select');
	select.id = `setting-${key}`;
	for (const [value, text] of options) {
		const option = document.createElement('option');
		option.value = value;
		option.textContent = text;
		select.append(option);
	}
	select.value = owner[key];
	row.append(caption, select);
	$(container).append(row);
	select.addEventListener('change', () => {
		if (owner === gears) gears.configure(key, select.value);
		else owner[key] = select.value;
		guiSyncLive();
		if (mode === 'pending') guiSceneStatus();
	});
}

function guiInit() {
	guiSelect('profile-controls', gears, 'profile', 'Contact profile', [['flat', 'Flat'], ['teeth', 'Teeth'], ['triangles', 'Triangles'], ['sine', 'Sine teeth']], 'pending');
	const bindings = [
		['layout-controls', gears, 'grouping', 'Grouping', 0, 1, 0.05, 'regen'],
		['relation-controls', gears, 'countConnected', 'Connected', 0, 12, 1, 'regen'],
		['relation-controls', gears, 'countConcentric', 'Concentric', 0, 12, 1, 'regen'],
		['relation-controls', gears, 'countOverlapped', 'Overlapped', 0, 12, 1, 'regen'],
		['geometry-controls', gears, 'radiusAvg', 'Average radius', 40, 240, 1, 'regen'],
		['geometry-controls', gears, 'radiusSpread', 'Size variation', 0, 1, 0.05, 'regen'],
		['geometry-controls', gears, 'speedAvg', 'Average speed · rad/s', 0.05, 1.5, 0.05, 'speed'],
		['geometry-controls', gears, 'speedSpread', 'Speed variation', 0, 1, 0.05, 'speed'],
		['profile-controls', gears, 'toothModule', 'Tooth module · px', 2, 12, 0.5, 'pending'],
		['profile-controls', gears, 'toothAngle', 'Tooth angle · deg', 15, 60, 1, 'pending'],
		['brush-controls', tools, 'size', 'Brush size', 8, 160, 1, 'paint'],
		['brush-controls', tools, 'flow', 'Ink flow', 0.001, 0.2, 0.001, 'paint'],
		['tone-controls', render, 'exposure', 'Exposure', 0.5, 3, 0.1, ''],
		['ink-controls', ink, 'fadeHalfLife', 'Fade half-life · s', 0, 4, 0.5, 'ink'],
		['ink-controls', ink, 'transferRate', 'Transfer rate', 0.01, 0.5, 0.01, 'ink'],
		['simulation-controls', sim, 'timeScale', 'Time scale', 0, 8, 0.1, 'motion']
	];
	for (const binding of bindings) guiRange(...binding);
	guiSelect('tone-controls', render, 'toneMap', 'Tone map', [['hue', 'Hue'], ['reinhard', 'Reinhard'], ['clamp', 'Clamp']]);
	$('composition-form').addEventListener('submit', event => {
		event.preventDefault();
		guiRegenerate();
	});
	$('composition-seed').addEventListener('change', guiRegenerate);
	$('new-seed').addEventListener('click', () => {
		const seed = new Uint32Array(1);
		crypto.getRandomValues(seed);
		$('composition-seed').value = seed[0];
		guiRegenerate();
	});
	$('fit-view').addEventListener('click', camera.fit);
	tools.onChange = guiToolStatus;
	for (const name of ['move', 'move-group', 'brush', 'living', 'fill']) {
		$(`tool-${name}`).addEventListener('click', () => {
			tools.select(name);
		});
	}
	$('brush-color').addEventListener('input', event => {
		tools.set('color', event.target.value);
		brushEditor.refresh();
	});
	$('brush-animate').addEventListener('change', event => tools.set('animate', event.target.checked));
	$('add-random-living').addEventListener('click', tools.addRandom);
	$('random-living-positions').addEventListener('click', tools.randomizeSources);
	$('random-gear-positions').addEventListener('click', () => {
		gears.randomizePositions();
		ink.rebuild();
		camera.fit();
	});
	$('random-speeds').addEventListener('click', gears.randomizeSpeeds);
	$('random-fill').addEventListener('click', tools.randomFill);
	$('remove-source').addEventListener('click', tools.removeSelected);
	$('auto-flow').addEventListener('click', tools.toggleAutoFlow);
	$('clear-sources').addEventListener('click', tools.clearSources);
	guiToolStatus();
	$('clear-ink').addEventListener('click', ink.reset);
	$('redist-mode').addEventListener('change', event => { ink.redistMode = event.target.value; guiSyncLive(); });
	$('ink-rim-trickle').addEventListener('change', event => { ink.rimTrickle = event.target.checked; ink.rebuild(); });
	$('brush-mix').addEventListener('change', event => { ink.brushMix = event.target.value; guiSyncLive(); });
	$('brush-cap').addEventListener('change', event => { ink.brushCap = event.target.checked; guiSyncLive(); });
	$('glass-surface').addEventListener('change', event => { render.glass = event.target.checked; });
	$('rotation-marks').addEventListener('change', event => { render.notch = event.target.checked; });
	$('connection-style').addEventListener('change', event => { render.links = event.target.value; });
	$('pause-motion').addEventListener('click', guiTogglePause);
	$('share-copy').addEventListener('click', guiShareCopy);
	$('share-form').addEventListener('submit', guiShareImport);
	guiSyncLive();
}

// sliders that a sibling setting makes meaningless stay disabled so the panel reads truthfully
function guiSyncLive() {
	const flat = gears.profile === 'flat';
	$('setting-toothModule').disabled = flat;
	$('setting-toothAngle').disabled = flat;
	$('setting-transferRate').disabled = ink.redistMode !== 'level';
	$('setting-exposure').disabled = render.toneMap === 'clamp';
	const cover = ink.brushMix === 'cover';
	$('brush-cap').disabled = cover;
	$('brush-mix-hint').textContent = cover ? 'Strokes blend existing ink toward the brush color.' : (ink.brushCap ? 'Strokes brighten up to the brush color.' : 'Strokes keep adding light toward white.');
}

function guiToolStatus() {
	for (const name of ['move', 'move-group', 'brush', 'living', 'fill']) {
		$(`tool-${name}`).setAttribute('aria-pressed', String(tools.active === name));
	}
	const hints = {
		brush: 'Click or drag on a gear to paint.',
		fill: 'Click a gear to fill it with color.',
		living: 'Click a gear to place a Living brush; it paints while motion runs.',
		move: 'Drag a gear to reposition it alone (snaps to rim contact and to axes); pull far to unattach. Drag a Living marker to move it.',
		'move-group': 'Drag a gear to move its whole connected group with Living brushes (snaps to contact and attaches on drop).'
	};
	$('tool-hint').textContent = hints[tools.active];
	const living = toolsEditing();
	$('brush-editor').textContent = living ? (tools.selected ? 'SELECTED LIVING BRUSH' : 'NEW LIVING BRUSH') : 'BRUSH SETTINGS';
	const editor = tools.editor();
	for (const key of ['size', 'flow']) {
		const input = $(`setting-${key}`);
		input.value = editor[key];
		input.previousElementSibling.value = input.value;
	}
	$('brush-color').value = editor.color;
	$('brush-animate').checked = editor.animate !== false;
	brushEditor.refresh();
	$('source-count').textContent = `${tools.sources.length} ${tools.sources.length === 1 ? 'source' : 'sources'}`;
	$('auto-flow').setAttribute('aria-pressed', String(tools.autoFlow));
	$('auto-flow').textContent = tools.autoFlow ? 'Auto flow: on' : 'Auto flow: off';
	$('auto-flow-hint').textContent = tools.autoFlow ? 'Living flow follows surface speed; zero at the center or when rotation stops.' : 'Living brushes paint at their own flow.';
	$('remove-source').disabled = !tools.selected;
	$('clear-hint').hidden = !tools.sources.length;
	$('clear-sources').disabled = !tools.sources.length;
	const locked = !gears.items.length;
	for (const id of ['add-random-living', 'random-living-positions', 'random-gear-positions', 'random-speeds', 'random-fill']) $(id).disabled = locked;
}

function guiRegenerate() {
	const field = $('composition-seed');
	if (field.value !== '') gears.configure('seed', Number(field.value));
	field.value = gears.seed;
	gears.regenerate();
	ink.reset();
	tools.reset();
	input.reset();
	render.refresh();
	camera.fit();
	guiSceneStatus();
}

function guiSceneStatus() {
	const modeLabels = {flat: 'FLAT / FRICTION', teeth: 'TEETH / INVOLUTE', triangles: 'TRIANGLES / MESH', sine: 'SINE TEETH / MESH'};
	$('mode-label').textContent = modeLabels[gears.activeProfile];
	const pending = gears.profile !== gears.activeProfile || (gears.profile !== 'flat' && (gears.toothModule !== gears.activeModule || gears.toothAngle !== gears.activeAngle));
	$('pending-status').textContent = pending ? 'Regenerate to apply profile' : 'Seed is repeatable';
	$('empty-scene').hidden = gears.items.length !== 0;
	$('scene-summary').textContent = `${gears.items.length} gears / ${gears.actual.connected}/${gears.countConnected} connected · ${gears.actual.concentric}/${gears.countConcentric} concentric · ${gears.actual.overlapped}/${gears.countOverlapped} overlapped`;
}

function guiRefresh() {
	for (const key of ['grouping', 'countConnected', 'countConcentric', 'countOverlapped', 'radiusAvg', 'radiusSpread', 'speedAvg', 'speedSpread', 'toothModule', 'toothAngle']) guiSetRange(key, gears[key]);
	for (const key of ['exposure']) guiSetRange(key, render[key]);
	for (const key of ['fadeHalfLife', 'transferRate']) guiSetRange(key, ink[key]);
	guiSetRange('timeScale', sim.timeScale);
	$('composition-seed').value = gears.seed;
	$('setting-profile').value = gears.profile;
	$('setting-toneMap').value = render.toneMap;
	$('redist-mode').value = ink.redistMode;
	$('brush-mix').value = ink.brushMix;
	$('brush-cap').checked = ink.brushCap;
	$('ink-rim-trickle').checked = ink.rimTrickle;
	$('glass-surface').checked = render.glass;
	$('rotation-marks').checked = render.notch;
	$('connection-style').value = render.links;
	guiSyncLive();
	guiMotionStatus();
	guiSceneStatus();
	guiToolStatus();
}

function guiSetRange(key, value) {
	const field = $(`setting-${key}`);
	field.value = value;
	field.previousElementSibling.value = field.value;
}

async function guiShareCopy() {
	const field = $('share-url');
	field.value = share.url();
	history.replaceState(null, '', field.value);
	field.focus();
	field.select();
	try {
		if (!navigator.clipboard) throw new Error('Clipboard unavailable');
		await navigator.clipboard.writeText(field.value);
		$('share-status').textContent = 'Link copied. Ink is not included.';
	} catch {
		$('share-status').textContent = 'Select and copy the link above. Ink is not included.';
	}
}

function guiShareImport(event) {
	event.preventDefault();
	if (!share.load($('share-url').value)) {
		$('share-status').textContent = 'Invalid or unsupported scene link. Nothing was changed.';
		return;
	}
	$('share-status').textContent = 'Scene loaded. Ink starts empty.';
}

function guiTogglePause() {
	if (sim.timeScale > 0) {
		gui.resumeScale = sim.timeScale;
		sim.timeScale = 0;
	} else sim.timeScale = gui.resumeScale;
	const input = $('setting-timeScale');
	input.value = sim.timeScale;
	input.previousElementSibling.value = input.value;
	guiMotionStatus();
}

function guiMotionStatus() {
	const paused = sim.timeScale === 0;
	$('pause-motion').textContent = paused ? '▶ Resume motion' : 'Ⅱ Pause motion';
	$('pause-motion').setAttribute('aria-pressed', String(paused));
	$('motion-status').textContent = paused ? 'PAUSED' : 'IN MOTION';
	document.body.classList.toggle('paused', paused);
}
