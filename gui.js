// owns: settings panel bindings and explicit scene actions
// edit for: controls, pending-state feedback and regeneration wiring
const gui = {init: guiInit, regenerate: guiRegenerate, pending: false, resumeScale: 1};

function guiRange(container, owner, key, label, min, max, step, structural) {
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
		if (owner === gears) gears.configure(key, value);
		else owner[key] = value;
		output.value = input.value;
		if (structural) guiMarkPending();
		else guiMotionStatus();
	});
}

function guiInit() {
	const bindings = [
		['layout-controls', gears, 'grouping', 'Grouping', 0, 1, 0.05, true],
		['relation-controls', gears, 'countConnected', 'Connected', 0, 12, 1, true],
		['relation-controls', gears, 'countConcentric', 'Concentric', 0, 12, 1, true],
		['relation-controls', gears, 'countOverlapped', 'Overlapped', 0, 12, 1, true],
		['geometry-controls', gears, 'radiusAvg', 'Average radius', 40, 240, 1, true],
		['geometry-controls', gears, 'radiusSpread', 'Size variation', 0, 1, 0.05, true],
		['geometry-controls', gears, 'speedAvg', 'Average speed · rad/s', 0.05, 1.5, 0.05, true],
		['geometry-controls', gears, 'speedSpread', 'Speed variation', 0, 1, 0.05, true],
		['simulation-controls', sim, 'timeScale', 'Time scale', 0, 8, 0.1, false]
	];
	for (const binding of bindings) guiRange(...binding);
	$('composition-form').addEventListener('submit', event => {
		event.preventDefault();
		guiRegenerate();
	});
	$('composition-seed').addEventListener('input', guiMarkPending);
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
	$('pause-motion').addEventListener('click', guiTogglePause);
}

function guiMarkPending() {
	gui.pending = true;
	$('pending-status').textContent = 'Changes pending';
	$('pending-status').classList.add('pending');
}

function guiRegenerate() {
	const field = $('composition-seed');
	if (field.value !== '') gears.configure('seed', Number(field.value));
	field.value = gears.seed;
	gears.regenerate();
	render.refresh();
	camera.fit();
	gui.pending = false;
	$('pending-status').textContent = 'Seed is repeatable';
	$('pending-status').classList.remove('pending');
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
