// owns: settings panel bindings and explicit scene actions
// edit for: controls, immediate updates and regeneration wiring
const gui = {init: guiInit, regenerate: guiRegenerate, refresh: guiRefresh, backendStatus: guiBackendStatus, sceneStatus: guiSceneStatus, resumeScale: 1};

let guiRegenTimer = 0;
let guiProfileTimer = 0;

// transient count feedback in the tool hint (kept until the next tool reselect)
function guiFeedback(message) {
	$('tool-hint').textContent = message;
}

// 220 ms trailing debounce for layout regeneration submits
function guiRegenSoon() {
	clearTimeout(guiRegenTimer);
	guiRegenTimer = setTimeout(guiRegenerate, 220);
}

// 120 ms trailing debounce for live tooth-shape applies
function guiProfileSoon() {
	clearTimeout(guiProfileTimer);
	guiProfileTimer = setTimeout(() => {
		gears.applyProfile();
		if (gears.applyPending) guiRegenerate();
		guiSyncLive();
		guiSceneStatus();
	}, 120);
}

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
		else if (owner === particles && key === 'limit') particles.setLimit(value);
		else owner[key] = value;
		output.value = input.value;
		if (mode === 'regen') guiRegenSoon();
		else if (mode === 'profile') guiProfileSoon();
		else if (mode === 'speed') gearApplySpeeds();
		else if (mode === 'motion') guiMotionStatus();
		else if (mode === 'backend') guiBackendStatus();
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
		else if (owner === particles && key === 'mode') {
			particles.setMode(select.value);
			tools.strokeEnd();
			guiSceneStatus();
		} else if (owner === sound && key === 'instrument') sound.setInstrument(select.value);
		else owner[key] = select.value;
		guiSyncLive();
	});
}

// render backend readout (WebGPU or CPU fallback reason); refreshed after async GPU init, on
// fallback and when the display headroom changes. Headroom is a device setting, not scene state.
function guiBackendStatus() {
	$('gpu-status').textContent = 'Backend: ' + gpu.status();
	guiSetRange('headroom', gpu.headroom);
	$('setting-headroom').disabled = !gpu.available || !gpu.extended;
}

// animate brushes edit the envelope with palette swatches; static brushes stamp their ink color,
// so the panel swaps the envelope editor for the ink picker and the swatches switch roles
function guiAnimateStatus() {
	const animate = tools.editor().animate !== false;
	$('brush-animate').checked = animate;
	$('envelope-panel').hidden = !animate;
	$('brush-color-row').hidden = animate;
}

function guiInit() {
	$('force-cpu').checked = gpu.forceCPU === true;
	$('force-cpu').addEventListener('change', event => {
		const params = new URLSearchParams(location.search);
		if (event.target.checked) params.set('forcecpu', '1'); else params.delete('forcecpu');
		history.replaceState(null, '', location.pathname + (params.toString() ? '?' + params.toString() : ''));
		location.reload();
	});
	sound.onChange = guiSoundStatus;
	$('sound-toggle').addEventListener('click', sound.toggle);
	guiSoundStatus();
	for (const button of document.querySelectorAll('[data-panel]')) {
		button.addEventListener('click', () => {
			for (const tab of document.querySelectorAll('[data-panel]')) {
				const active = tab === button;
				tab.setAttribute('aria-pressed', String(active));
				$(`panel-${tab.dataset.panel}`).hidden = !active;
			}
		});
	}
	$('setting-placement').addEventListener('change', event => {
		gears.configure('placement', event.target.value);
		guiRegenerate();
	});
	const bindings = [
		['layout-controls', gears, 'grouping', 'Grouping', 0, 1, 0.05, 'regen'],
		['relation-controls', gears, 'countConnected', 'Connected', 0, 12, 1, 'regen'],
		['relation-controls', gears, 'countConcentric', 'Concentric', 0, 12, 1, 'regen'],
		['relation-controls', gears, 'countOverlapped', 'Overlapped', 0, 12, 1, 'regen'],
		['geometry-controls', gears, 'radiusAvg', 'Average radius', 40, 240, 1, 'regen'],
		['geometry-controls', gears, 'radiusSpread', 'Size variation', 0, 1, 0.05, 'regen'],
		['profile-controls', gears, 'toothModule', 'Tooth module · px', 2, 12, 0.5, 'profile'],
		['profile-controls', gears, 'toothAngle', 'Tooth angle · deg', 15, 60, 1, 'profile'],
		['brush-controls', tools, 'size', 'Brush size', 8, 160, 1, 'paint'],
		['brush-controls', tools, 'flow', 'Ink flow', 0.001, 0.4, 0.001, 'paint'],
		['sound-controls', sound, 'volume', 'Sound volume', 0, 1, 0.01, ''],
		['tone-controls', render, 'exposure', 'Exposure', 0.5, 3, 0.1, ''],
		['tone-controls', gpu, 'headroom', 'HDR headroom · ×', 1, 6, 0.5, 'backend'],
		['particle-controls', particles, 'limit', 'Particle limit', 100, 20000, 100, ''],
		['particle-controls', particles, 'lifetime', 'Lifetime · s (0 = unlimited)', 0, 120, 1, ''],
		['particle-controls', particles, 'countPerStamp', 'Particles per stamp', 1, 100, 1, ''],
		['ink-controls', ink, 'fadeHalfLife', 'Fade half-life · s', 0, 7, 0.5, 'ink'],
		['ink-controls', ink, 'fadeRandomHalfLife', 'Random removal half-life · s (0 = off)', 0, 7, 0.5, 'ink'],
		['ink-controls', ink, 'transferRate', 'Transfer rate', 0.01, 0.5, 0.01, 'ink'],
		['ink-controls', ink, 'paintCeiling', 'Paint ceiling · ×', 1, 4, 0.5, ''],
		['gear-color-controls', ink, 'recolorRate', 'Recolor rate · /s', 0.01, 2, 0.01, 'ink'],
		['simulation-controls', sim, 'timeScale', 'Time scale', 0, 8, 0.1, 'motion'],
		['simulation-controls', gears, 'speedAvg', 'Average speed · rad/s', 0.05, 1.5, 0.05, 'speed'],
		['simulation-controls', gears, 'speedSpread', 'Speed variation', 0, 1, 0.05, 'speed']
	];
	guiSelect('particle-controls', particles, 'mode', 'Material', [['off', 'Ink'], ['free', 'Free particles'], ['gravity', 'Gravity particles']]);
	guiSelect('particle-controls', particles, 'layers', 'Free layers', [['top', 'Top of stack'], ['random', 'Random exchange']]);
	for (const binding of bindings) guiRange(...binding);
	guiBackendStatus();
	guiSelect('sound-controls', sound, 'instrument', 'Instrument', [['mechanical', 'Mechanical'], ['color', 'Color drone']]);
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
	for (const name of ['move', 'move-group', 'place', 'brush', 'living', 'fill', 'erase', 'remove-gear', 'remove-source']) {
		$(`tool-${name}`).addEventListener('click', () => tools.select(name));
	}
	$('brush-color').addEventListener('input', event => {
		tools.set('color', event.target.value);
		brushEditor.refresh();
	});
	$('brush-animate').addEventListener('change', event => {
		tools.set('animate', event.target.checked);
		guiAnimateStatus();
		brushEditor.refresh();
	});
	$('add-random-living').addEventListener('click', () => guiFeedback(`Added ${tools.addRandom()} sources (${tools.sources.length} total)`));
	$('random-living-positions').addEventListener('click', () => guiFeedback(`Moved ${tools.randomizeSources()} sources`));
	$('random-gear-positions').addEventListener('click', () => {
		const moved = gears.randomizePositions();
		ink.rebuild();
		camera.fit();
		guiFeedback(`Moved ${moved} groups`);
	});
	$('random-speeds').addEventListener('click', () => guiFeedback(`Respun ${gears.randomizeSpeeds()} drivers`));
	$('random-fill').addEventListener('click', () => guiFeedback(`Painted ${tools.randomFill()} of ${gears.items.length} gears`));
	$('remove-gears-all').addEventListener('click', () => {
		const count = gears.items.length;
		gears.removeAll();
		ink.reset();
		particles.reset();
		tools.reset();
		input.reset();
		guiFeedback(count ? `Removed ${count} gears` : 'No gears to remove');
	});
	$('auto-flow').addEventListener('click', tools.toggleAutoFlow);
	$('clear-sources').addEventListener('click', tools.clearSources);
	guiToolStatus();
	$('clear-ink').addEventListener('click', () => {
		if (particles.mode === 'off') ink.reset();
		else particles.reset();
	});
	$('particle-recycle').addEventListener('change', event => { particles.recycle = event.target.checked; guiSyncLive(); });
	$('particle-combine').addEventListener('change', event => { particles.combine = event.target.checked; });
	$('particle-mass').addEventListener('change', event => { particles.mass = event.target.checked; });
	$('particle-friction').addEventListener('change', event => { particles.friction = event.target.checked; });
	$('redist-mode').addEventListener('change', event => { ink.redistMode = event.target.value; guiSyncLive(); });
	$('ink-rim-trickle').addEventListener('change', event => { ink.rimTrickle = event.target.checked; ink.rebuild(); });
	$('gear-color').addEventListener('change', event => { ink.gearColor = event.target.checked; guiSyncLive(); });
	$('recolor-keep').addEventListener('change', event => { ink.recolorKeep = event.target.checked; });
	$('clear-gear-colors').addEventListener('click', () => guiFeedback(`Cleared ${gears.clearTints()} gear colors`));
	$('brush-mix').addEventListener('change', event => { ink.brushMix = event.target.value; guiSyncLive(); });
	$('brush-cap').addEventListener('change', event => { ink.brushCap = event.target.checked; guiSyncLive(); });
	$('glass-surface').addEventListener('change', event => { render.glass = event.target.checked; });
	$('rotation-marks').addEventListener('change', event => { render.notch = event.target.checked; });
	$('connection-style').addEventListener('change', event => { render.links = event.target.value; });
	$('pause-motion').addEventListener('click', guiTogglePause);
	$('random-settings').addEventListener('click', () => {
		const mode = presets.randomSettings();
		guiFeedback(`Randomized settings (${mode === 'off' ? 'ink' : `${mode} particles`})`);
	});
	$('preset-select').addEventListener('change', event => {
		presets.selected = event.target.value;
		guiPresetSync();
		if (!$('preset-all').checked) return;
		presets.apply(presets.selected, 'all');
		guiFeedback(`Loaded ${presets.find(presets.selected).name}`);
	});
	$('preset-reload').addEventListener('click', () => {
		if (!$('preset-all').checked) return;
		presets.apply(presets.selected, 'all');
		guiFeedback(`Reloaded ${presets.find(presets.selected).name}`);
	});
	$('preset-all').addEventListener('change', guiPresetSync);
	$('preset-load-composition').addEventListener('click', () => {
		if (presets.apply(presets.selected, 'composition')) guiFeedback(`Loaded composition: ${presets.find(presets.selected).name}`);
	});
	$('preset-load-settings').addEventListener('click', () => {
		if (presets.apply(presets.selected, 'settings')) guiFeedback(`Loaded settings: ${presets.find(presets.selected).name}`);
	});
	$('preset-save-file').addEventListener('click', guiPresetSaveFile);
	$('preset-load-file').addEventListener('click', () => $('preset-file').click());
	$('preset-file').addEventListener('change', guiPresetLoadFile);
	$('preset-copy').addEventListener('click', guiPresetCopy);
	$('preset-diff-baseline').addEventListener('click', guiPresetDiffBaseline);
	$('preset-diff-copy').addEventListener('click', guiPresetDiffCopy);
	$('preset-paste').addEventListener('click', guiPresetPaste);
	$('share-copy').addEventListener('click', guiShareCopy);
	$('share-form').addEventListener('submit', guiShareImport);
	$('fill-flash').addEventListener('change', event => { render.fillFlash = event.target.checked; });
	for (const profile of ['flat', 'teeth', 'triangles', 'sine']) {
		$(`profile-${profile}`).addEventListener('click', () => {
			gears.configure('profile', profile);
			gears.applyProfile();
			if (gears.applyPending) guiRegenerate();
			guiSyncLive();
			guiSceneStatus();
		});
	}
	guiSyncLive();
}

function guiSoundStatus() {
	const button = $('sound-toggle');
	const running = sound.context && sound.context.state === 'running';
	button.disabled = !sound.available;
	button.setAttribute('aria-pressed', String(!sound.muted));
	button.textContent = sound.starting ? 'Starting…' : sound.muted ? 'Sound off' : running ? 'Sound on' : 'Resume sound';
	button.title = sound.muted ? 'Enable connected-gear sound' : !running && !sound.starting ? 'Resume connected-gear sound' : 'Mute connected-gear sound';
	const status = $('sound-status');
	if (sound.error) { status.textContent = sound.error; return; }
	if (sound.muted) {
		status.textContent = sound.instrument === 'color' ? 'Muted. Color drone follows active ink or particles; empty gears are silent.' : 'Muted. Only rim-connected gears produce sound.';
		return;
	}
	if (sound.starting) { status.textContent = 'Starting audio… Tap Sound again to cancel.'; return; }
	if (!running) { status.textContent = 'Audio suspended. Tap Sound to resume.'; return; }
	if (sound.paused) { status.textContent = 'Paused — sound is silent.'; return; }
	const count = sound.voices.length;
	const mapping = sound.instrument === 'color' ? 'material amount, color and change shape the sound; empty gears are silent.' : 'size sets pitch, speed sets tremolo.';
	status.textContent = count ? `${count} rim ${count === 1 ? 'voice' : 'voices'} · ${mapping}` : 'No rim contacts — silent.';
}

// sliders that a sibling setting makes meaningless stay disabled so the panel reads truthfully
function guiSyncLive() {
	guiBackendStatus();
	const active = particles.mode !== 'off';
	const gravity = particles.mode === 'gravity';
	const flat = gears.profile === 'flat' || gravity;
	$('setting-mode').value = particles.mode;
	$('setting-layers').value = particles.layers;
	$('setting-layers').disabled = particles.mode !== 'free';
	$('particle-mass').checked = particles.mass;
	$('particle-mass').disabled = particles.mode !== 'free';
	$('particle-friction').checked = particles.friction;
	$('particle-friction').disabled = !active;
	for (const key of ['countPerStamp', 'limit', 'lifetime']) $(`setting-${key}`).disabled = !active;
	$('particle-recycle').checked = particles.recycle;
	$('particle-recycle').disabled = !active;
	$('particle-combine').checked = particles.combine;
	$('particle-combine').disabled = !active;
	const atLimit = particles.recycle ? 'At the limit the oldest particles are recycled' : 'At the limit spawning stops';
	$('particle-budget-hint').textContent = `Suggested limit: ${particles.defaultLimit.toLocaleString()}. ${atLimit}; combine merges each retiree into a nearby particle.`;
	$('setting-fadeHalfLife').disabled = active;
	for (const id of ['redist-mode', 'ink-rim-trickle', 'brush-mix', 'brush-cap']) $(id).disabled = active;
	$('particle-hint').textContent = gravity ? 'Y is down; Z is stack depth. Hollow circles exchange particles into empty overlapping layers.' : active ? 'Inertia lets particles roll off rims. Layer exchange happens only where gears overlap.' : 'Material is Ink. Particle sliders and Free layers are inactive until Material switches to Free or Gravity particles.';
	$('ink-hint').textContent = active ? 'Material is particles. Overlap transfer, Transfer rate and Fade are inactive until Material switches to Ink.' : 'Fade 0 keeps ink · Rate: level and swap';
	$('setting-toothModule').disabled = flat;
	$('setting-toothAngle').disabled = flat;
	$('setting-transferRate').disabled = active || ink.redistMode === 'empty';
	$('gear-color').checked = ink.gearColor;
	$('recolor-keep').checked = ink.recolorKeep;
	$('setting-recolorRate').disabled = !ink.gearColor;
	$('recolor-keep').disabled = !ink.gearColor;
	$('gear-color-hint').textContent = !ink.gearColor ? 'Off. Gears keep whatever material they carry.'
		: active ? 'Fill sets a gear color. Particles a gear carries turn its color over time.'
		: ink.redistMode === 'swap' ? 'Fill sets a gear color. Swapped texels ride away and get recolored back.'
		: 'Fill sets a gear color. Painted texels turn its color over time; Swap pixels keeps colors moving.';
	$('setting-exposure').disabled = active || render.toneMap === 'clamp';
	$('setting-toneMap').disabled = active;
	$('glass-surface').disabled = gravity;
	const cover = ink.brushMix === 'cover';
	$('brush-cap').disabled = active || cover;
	$('setting-paintCeiling').disabled = active || cover;
	$('brush-mix-hint').textContent = active ? 'Brush mix is inactive while Material is particles.' : cover ? 'Strokes blend existing ink toward the brush color.' : (ink.brushCap ? 'Strokes brighten up to the brush color.' : 'Strokes keep adding light up to the paint ceiling.');
	$('fill-flash').checked = render.fillFlash === true;
	for (const profile of ['flat', 'teeth', 'triangles', 'sine']) {
		$(`profile-${profile}`).setAttribute('aria-pressed', String(gears.profile === profile));
		$(`profile-${profile}`).disabled = gravity;
	}
}

function guiToolStatus() {
	for (const name of ['move', 'move-group', 'place', 'brush', 'living', 'fill', 'erase', 'remove-gear', 'remove-source']) {
		$(`tool-${name}`).setAttribute('aria-pressed', String(tools.active === name));
	}
	const hints = {
		brush: 'Click or drag on a gear to paint.',
		fill: 'Click a gear to fill it with color.',
		erase: 'Click or drag over gears to erase their material and color.',
		'remove-gear': 'Click one or more gears to remove them.',
		'remove-source': 'Click one or more Living sources to remove them.',
		living: 'Click a gear to place a Living brush; it paints while motion runs.',
		place: 'Press and drag to draw a gear; the drag length sets its size. Draw one or more gears.',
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
	guiAnimateStatus();
	brushEditor.refresh();
	$('source-count').textContent = `${tools.sources.length} ${tools.sources.length === 1 ? 'source' : 'sources'}`;
	$('auto-flow').setAttribute('aria-pressed', String(tools.autoFlow));
	$('auto-flow').textContent = tools.autoFlow ? 'Auto flow: on' : 'Auto flow: off';
	$('auto-flow-hint').textContent = tools.autoFlow ? 'Living flow follows surface speed; zero at the center or when rotation stops.' : 'Living brushes paint at their own flow.';
	$('clear-hint').hidden = !tools.sources.length;
	$('clear-sources').disabled = !tools.sources.length;
	const locked = !gears.items.length;
	for (const id of ['add-random-living', 'random-living-positions', 'random-gear-positions', 'random-speeds', 'random-fill']) $(id).disabled = locked;
}

function guiRegenerate() {
	clearTimeout(guiRegenTimer);
	clearTimeout(guiProfileTimer);
	const field = $('composition-seed');
	if (field.value !== '') gears.configure('seed', Number(field.value));
	field.value = gears.seed;
	gears.regenerate();
	ink.reset();
	particles.reset();
	tools.reset();
	input.reset();
	render.refresh();
	camera.fit();
	guiSceneStatus();
}

function guiSceneStatus() {
	const modeLabels = {flat: 'FLAT / FRICTION', teeth: 'TEETH / INVOLUTE', triangles: 'TRIANGLES / MESH', sine: 'SINE TEETH / MESH'};
	$('mode-label').textContent = particles.mode === 'gravity' ? 'GRAVITY / HOLLOW' : modeLabels[gears.activeProfile];
	$('pending-status').textContent = 'Seed is repeatable';
	guiGearList();
	guiGearStatus();
	$('empty-scene').hidden = gears.items.length !== 0;
	$('remove-gears-all').disabled = !gears.items.length;
	$('scene-summary').textContent = `${gears.items.length} gears / ${gears.actual.connected}/${gears.countConnected} connected · ${gears.actual.concentric}/${gears.countConcentric} concentric · ${gears.actual.overlapped}/${gears.countOverlapped} overlapped`;
}

function guiGearList() {
	const list = $('gear-list');
	list.replaceChildren();
	for (const gear of gears.items) {
		const button = document.createElement('button');
		button.type = 'button';
		button.dataset.gearId = gear.id;
		button.textContent = `#${gear.id} · r ${Math.round(gear.r)}`;
		button.addEventListener('click', () => input.select(gear));
		list.append(button);
	}
}

// stage-footer gear readout; driven by input.onSelect and scene status, never per-frame
function guiGearStatus() {
	const gear = input.selected || input.hovered;
	for (const button of $('gear-list').children) button.setAttribute('aria-pressed', String(!!input.selected && Number(button.dataset.gearId) === input.selected.id));
	const field = $('gear-status');
	if (!gear) {
		field.textContent = '';
		return;
	}
	const size = gear.teeth ? `${gear.teeth}T` : `r ${Math.round(gear.r)}`;
	field.textContent = `#${gear.id} · ${size} · ω ${gear.omega >= 0 ? '+' : ''}${gear.omega.toFixed(2)}`;
}

function guiRefresh() {
	clearTimeout(guiRegenTimer);
	clearTimeout(guiProfileTimer);
	$('setting-placement').value = gears.placement;
	for (const key of ['grouping', 'countConnected', 'countConcentric', 'countOverlapped', 'radiusAvg', 'radiusSpread', 'speedAvg', 'speedSpread', 'toothModule', 'toothAngle']) guiSetRange(key, gears[key]);
	for (const key of ['exposure']) guiSetRange(key, render[key]);
	for (const key of ['fadeHalfLife', 'fadeRandomHalfLife', 'transferRate', 'paintCeiling', 'recolorRate']) guiSetRange(key, ink[key]);
	guiSetRange('timeScale', sim.timeScale);
	guiSetRange('volume', sound.volume);
	$('setting-instrument').value = sound.instrument;
	for (const key of ['countPerStamp', 'limit', 'lifetime']) guiSetRange(key, particles[key]);
	$('composition-seed').value = gears.seed;
	$('setting-toneMap').value = render.toneMap;
	$('redist-mode').value = ink.redistMode;
	$('brush-mix').value = ink.brushMix;
	$('brush-cap').checked = ink.brushCap;
	$('ink-rim-trickle').checked = ink.rimTrickle;
	$('glass-surface').checked = render.glass;
	$('rotation-marks').checked = render.notch;
	$('connection-style').value = render.links;
	guiPresetSync();
	guiSyncLive();
	guiMotionStatus();
	guiSceneStatus();
	guiToolStatus();
	guiSoundStatus();
}

function guiSetRange(key, value) {
	const field = $(`setting-${key}`);
	field.value = value;
	field.previousElementSibling.value = field.value;
}

function guiPresetSync() {
	const select = $('preset-select');
	select.replaceChildren();
	for (const item of presets.list) {
		const option = document.createElement('option');
		option.value = item.id;
		option.textContent = item.name;
		select.append(option);
	}
	if (!presets.find(presets.selected)) presets.selected = presets.base.id;
	select.value = presets.selected;
	const loadAll = $('preset-all').checked;
	const current = presets.find(presets.selected);
	$('preset-reload').hidden = !loadAll;
	$('preset-load-composition').hidden = loadAll;
	$('preset-load-settings').hidden = loadAll;
	$('preset-load-composition').disabled = !current || !current.hasComposition;
	$('preset-load-settings').disabled = !current || !current.hasSettings;
}

function guiPresetSaveFile() {
	const preset = presets.capture();
	const blob = new Blob([presets.formatFile(preset)], {type: 'text/javascript;charset=utf-8'});
	const url = URL.createObjectURL(blob);
	const link = document.createElement('a');
	link.href = url;
	link.download = `${preset.id || 'preset'}.js`;
	document.body.append(link);
	link.click();
	link.remove();
	URL.revokeObjectURL(url);
	$('share-status').textContent = `Saved ${link.download}. Ink, particles and time are excluded.`;
}

async function guiPresetLoadFile(event) {
	const file = event.target.files && event.target.files[0];
	event.target.value = '';
	if (!file) return;
	const label = file.name.replace(/\.[^.]+$/, '');
	guiImportText(await file.text(), label);
}

async function guiPresetCopy() {
	await guiCopyText(presets.format(presets.capture()), 'Preset JS object');
}

function guiPresetDiffBaseline() {
	presetDiff.remember();
	$('preset-diff-copy').disabled = false;
	$('share-status').textContent = 'Baseline set. Earlier changes skipped. Edit parameters, then Copy difference.';
}

async function guiPresetDiffCopy() {
	const difference = presetDiff.changes();
	if (!difference || !Object.keys(difference).length) {
		$('share-status').textContent = difference ? 'No parameter changes since baseline.' : 'Click Skip previous to set a baseline first.';
		return;
	}
	await guiCopyText(JSON.stringify(difference, null, '\t'), 'Parameter difference');
}

async function guiCopyText(text, label) {
	try {
		if (!navigator.clipboard) throw new Error('Clipboard unavailable');
		await navigator.clipboard.writeText(text);
		$('share-status').textContent = `${label} copied to clipboard.`;
	} catch {
		const field = $('share-url');
		field.value = text;
		field.focus();
		field.select();
		$('share-status').textContent = `Select and copy the ${label.toLowerCase()} above.`;
	}
}

async function guiPresetPaste() {
	let text = '';
	try {
		if (navigator.clipboard && navigator.clipboard.readText) text = await navigator.clipboard.readText();
	} catch {}
	if (!text) text = $('share-url').value;
	guiImportText(text);
}

function guiImportText(text, fallbackName = '') {
	if (share.load(text)) {
		$('share-status').textContent = 'Scene loaded. Material starts empty.';
		return true;
	}
	const parsed = presets.parse(text);
	if (!parsed) {
		$('share-status').textContent = 'Invalid or unsupported scene link or preset. Nothing was changed.';
		return false;
	}
	const items = Array.isArray(parsed) ? parsed : [parsed];
	let firstId = null;
	for (const entry of items) {
		if (fallbackName && entry.name === 'Custom preset') entry.name = fallbackName.slice(0, 60);
		const saved = presets.register(entry);
		if (!firstId) firstId = saved.id;
	}
	presets.selected = firstId;
	guiPresetSync();
	if ($('preset-all').checked) {
		presets.apply(firstId, 'all');
		$('share-status').textContent = 'Preset loaded. Material starts empty.';
	} else {
		$('share-status').textContent = 'Preset staged in list — choose Composition or Settings.';
	}
	return true;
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
		$('share-status').textContent = 'Link copied. Ink and particles are not included.';
	} catch {
		$('share-status').textContent = 'Select and copy the link above. Ink and particles are not included.';
	}
}

function guiShareImport(event) {
	event.preventDefault();
	guiImportText($('share-url').value);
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
