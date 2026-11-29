// owns: settings panel bindings and explicit scene actions
// edit for: controls, immediate updates and regeneration wiring
const gui = {init: guiInit, regenerate: guiRegenerate, resumeScale: 1};
const guiToolButtons = new Map();
const guiRandomButtons = {};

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

function guiSelect(container, owner, key, label, options, mode) {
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
		if (owner.configure) owner.configure(key, select.value);
		else owner[key] = select.value;
		if (mode === 'sync') guiSyncModes();
	});
}

function guiCheck(container, owner, key, label, mode) {
	const row = document.createElement('label');
	row.className = 'check-row';
	const caption = document.createElement('span');
	caption.textContent = label;
	const input = document.createElement('input');
	input.id = `setting-${key}`;
	input.type = 'checkbox';
	input.checked = Boolean(owner[key]);
	row.append(caption, input);
	$(container).append(row);
	input.addEventListener('change', () => {
		if (owner.configure) owner.configure(key, input.checked);
		else owner[key] = input.checked;
		if (mode === 'sync') guiSyncModes();
	});
}

function guiColor(container, owner, key, label) {
	const row = document.createElement('label');
	row.className = 'color-row';
	const caption = document.createElement('span');
	caption.textContent = label;
	const input = document.createElement('input');
	input.id = `setting-${key}`;
	input.type = 'color';
	input.value = owner[key];
	row.append(caption, input);
	$(container).append(row);
	input.addEventListener('input', () => {
		owner.configure(key, input.value);
	});
}

function guiSyncModes() {
	$('setting-exposure').disabled = render.toneMap === 'clamp';
	$('setting-transferRate').disabled = ink.redistMode !== 'level';
}

function guiInit() {
	tools.onchange = guiSyncTools;
	guiToolRow();

	// Appearance
	guiCheck('appearance-controls', render, 'glass', 'Glass surface');
	guiCheck('appearance-controls', render, 'notch', 'Rotation marks');
	guiSelect('appearance-controls', render, 'links', 'Connections',
		[['off', 'Off'], ['rims', 'Rims'], ['rims+axes', 'Rims + axes']]);
	guiSelect('appearance-controls', render, 'toneMap', 'Tone map',
		[['hue', 'Hue'], ['reinhard', 'Reinhard'], ['clamp', 'Clamp']], 'sync');
	guiRange('appearance-controls', render, 'exposure', 'Exposure', 0.5, 3, 0.1, 'live');

	// Material
	guiSelect('material-controls', ink, 'redistMode', 'Redistribution',
		[['empty', 'Empty gear'], ['level', 'Leveling']], 'sync');
	guiRange('material-controls', ink, 'transferRate', 'Transfer rate', 0.05, 0.95, 0.05, 'live');
	guiRange('material-controls', ink, 'fadeHalfLife', 'Fade half-life · s', 0, 30, 0.5, 'live');

	// Simulation
	guiRange('simulation-controls', sim, 'timeScale', 'Time scale', 0, 8, 0.1, 'motion');

	// Composition ranges
	guiRange('layout-controls', gears, 'grouping', 'Grouping', 0, 1, 0.05, 'regen');
	guiRange('relation-controls', gears, 'countConnected', 'Connected', 0, 12, 1, 'regen');
	guiRange('relation-controls', gears, 'countConcentric', 'Concentric', 0, 12, 1, 'regen');
	guiRange('relation-controls', gears, 'countOverlapped', 'Overlapped', 0, 12, 1, 'regen');
	guiRange('geometry-controls', gears, 'radiusAvg', 'Average radius', 40, 240, 1, 'regen');
	guiRange('geometry-controls', gears, 'radiusSpread', 'Size variation', 0, 1, 0.05, 'regen');
	guiRange('geometry-controls', gears, 'speedAvg', 'Average speed · rad/s', 0.05, 1.5, 0.05, 'speed');
	guiRange('geometry-controls', gears, 'speedSpread', 'Speed variation', 0, 1, 0.05, 'speed');

	// Brush / Living edit target
	guiRange('brush-controls', tools, 'size', 'Size', 4, 160, 1, 'live');
	guiRange('brush-controls', tools, 'flow', 'Flow', 0.05, 1, 0.05, 'live');
	guiSelect('brush-controls', tools, 'falloff', 'Falloff',
		[['cone', 'Cone'], ['flat', 'Flat']]);
	guiCheck('brush-controls', tools, 'animate', 'Animate color');
	guiColor('brush-controls', tools, 'color', 'Color');
	guiPaletteRow();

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
	$('pause-motion').addEventListener('click', guiTogglePause);
	guiSyncModes();
	guiSyncTools();
}

function guiToolRow() {
	const row = $('tool-row');
	const defs = [
		{tool: 'move', label: 'Move', actions: [
			{key: 'livingPositions', icon: '⌖', title: 'Random Living positions', run: () => tools.randomizeLivingPositions()},
			{key: 'gearPositions', icon: '⇄', title: 'Random gear positions', run: guiRandomGearPositions},
			{key: 'speeds', icon: '↻', title: 'Random rotation speeds', run: () => gears.randomizeSpeeds()}
		]},
		{tool: 'brush', label: 'Brush', actions: []},
		{tool: 'living', label: 'Living', actions: [
			{key: 'addLiving', icon: '＋', title: 'Add random Living', run: () => tools.addRandomLiving()}
		]},
		{tool: 'fill', label: 'Fill', actions: [
			{key: 'randomFill', icon: '◫', title: 'Random palette fill', run: () => tools.randomFill()}
		]}
	];
	for (const def of defs) {
		const btn = document.createElement('button');
		btn.type = 'button';
		btn.className = 'tool-btn';
		btn.textContent = def.label;
		btn.setAttribute('aria-pressed', String(tools.active === def.tool));
		btn.addEventListener('click', () => tools.selectTool(def.tool));
		row.append(btn);
		guiToolButtons.set(def.tool, btn);
		for (const action of def.actions) {
			const icon = document.createElement('button');
			icon.type = 'button';
			icon.className = 'tool-icon';
			icon.textContent = action.icon;
			icon.title = action.title;
			icon.setAttribute('aria-label', action.title);
			icon.addEventListener('click', () => {
				action.run();
				guiSyncTools();
			});
			row.append(icon);
			guiRandomButtons[action.key] = icon;
		}
	}
}

function guiRandomGearPositions() {
	gears.randomizePositions();
	ink.rebuildPairs();
	camera.fit();
}

function guiPaletteRow() {
	const row = document.createElement('div');
	row.className = 'palette-row';
	row.setAttribute('aria-label', 'Palette colors used by random fill');
	for (const hex of tools.palette) {
		const swatch = document.createElement('span');
		swatch.className = 'palette-swatch';
		swatch.style.background = hex;
		swatch.title = hex;
		row.append(swatch);
	}
	$('brush-controls').append(row);
}

function guiSyncTools() {
	for (const [tool, btn] of guiToolButtons) {
		btn.setAttribute('aria-pressed', String(tools.active === tool));
	}
	const hasGears = gears.items.length > 0;
	const hasSources = tools.sources.length > 0;
	const hasPalette = tools.palette.length > 0;
	const buttons = guiRandomButtons;
	if (buttons.livingPositions) buttons.livingPositions.disabled = !hasSources;
	if (buttons.gearPositions) buttons.gearPositions.disabled = !hasGears;
	if (buttons.speeds) buttons.speeds.disabled = !hasGears;
	if (buttons.addLiving) buttons.addLiving.disabled = !hasGears;
	if (buttons.randomFill) buttons.randomFill.disabled = !hasGears || !hasPalette;
	const target = tools.editTarget();
	$('tool-edit-target').textContent = tools.editLabel();
	const sizeInput = $('setting-size');
	if (sizeInput) {
		sizeInput.value = target.size;
		sizeInput.previousElementSibling.value = sizeInput.value;
	}
	const flowInput = $('setting-flow');
	if (flowInput) {
		flowInput.value = target.flow;
		flowInput.previousElementSibling.value = flowInput.value;
	}
	const falloffInput = $('setting-falloff');
	if (falloffInput) falloffInput.value = target.falloff;
	const animateInput = $('setting-animate');
	if (animateInput) animateInput.checked = target.animate;
	const colorInput = $('setting-color');
	if (colorInput) colorInput.value = toolsRgbToHex(target.color);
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
	$('empty-scene').hidden = gears.items.length !== 0;
	$('scene-summary').textContent = `${gears.items.length} gears / ${gears.actual.connected}/${gears.countConnected} connected · ${gears.actual.concentric}/${gears.countConcentric} concentric · ${gears.actual.overlapped}/${gears.countOverlapped} overlapped`;
	$('pending-status').textContent = 'Seed is repeatable';
	guiSyncTools();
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
