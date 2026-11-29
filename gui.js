// owns: settings panel bindings and explicit scene actions
// edit for: controls, immediate updates and regeneration wiring
const gui = {init: guiInit, regenerate: guiRegenerate, resumeScale: 1};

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
	input.value = owner[key];
	output.htmlFor = input.id;
	output.value = input.value;
	row.append(caption, output, input);
	$(container).append(row);
	input.addEventListener('input', () => {
		const value = Number(input.value);
		if (owner.configure) owner.configure(key, value);
		else owner[key] = value;
		output.value = owner[key];
		if (mode === 'regen') guiRegenerate();
		else if (mode === 'speed') gears.applySpeeds();
		else if (mode === 'motion') guiMotionStatus();
	});
}

function guiSyncModes() {
	$('setting-exposure').disabled = render.toneMap === 'clamp';
	$('setting-transferRate').disabled = ink.redistMode !== 'level';
}

function guiInit() {
	const bindings = [
		['layout-controls', gears, 'grouping', 'Grouping', 0, 1, 0.05, 'regen'],
		['relation-controls', gears, 'countConnected', 'Connected', 0, 12, 1, 'regen'],
		['relation-controls', gears, 'countConcentric', 'Concentric', 0, 12, 1, 'regen'],
		['relation-controls', gears, 'countOverlapped', 'Overlapped', 0, 12, 1, 'regen'],
		['geometry-controls', gears, 'radiusAvg', 'Average radius', 40, 240, 1, 'regen'],
		['geometry-controls', gears, 'radiusSpread', 'Size variation', 0, 1, 0.05, 'regen'],
		['geometry-controls', gears, 'speedAvg', 'Average speed · rad/s', 0.05, 1.5, 0.05, 'speed'],
		['geometry-controls', gears, 'speedSpread', 'Speed variation', 0, 1, 0.05, 'speed'],
		['appearance-controls', render, 'exposure', 'Exposure', 0.5, 3, 0.1, 'live'],
		['material-controls', ink, 'transferRate', 'Transfer rate', 0.05, 0.95, 0.05, 'live'],
		['material-controls', ink, 'fadeHalfLife', 'Fade half-life · s', 0, 30, 0.5, 'live'],
		['simulation-controls', sim, 'timeScale', 'Time scale', 0, 8, 0.1, 'motion']
	];
	for (const binding of bindings) guiRange(...binding);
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
	$('glass-surface').addEventListener('change', event => { render.glass = event.target.checked; });
	$('rotation-marks').addEventListener('change', event => { render.notch = event.target.checked; });
	$('connection-style').addEventListener('change', event => { render.links = event.target.value; });
	$('tone-map').addEventListener('change', event => {
		render.configure('toneMap', event.target.value);
		guiSyncModes();
	});
	$('redist-mode').addEventListener('change', event => {
		ink.configure('redistMode', event.target.value);
		guiSyncModes();
	});
	$('pause-motion').addEventListener('click', guiTogglePause);
	guiSyncModes();
}

function guiRegenerate() {
	const field = $('composition-seed');
	if (field.value !== '') gears.configure('seed', Number(field.value));
	field.value = gears.seed;
	gears.regenerate();
	ink.reset();
	input.reset();
	render.refresh();
	camera.fit();
	$('empty-scene').hidden = gears.items.length !== 0;
	$('scene-summary').textContent = `${gears.items.length} gears / ${gears.actual.connected}/${gears.countConnected} connected · ${gears.actual.concentric}/${gears.countConcentric} concentric · ${gears.actual.overlapped}/${gears.countOverlapped} overlapped`;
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
