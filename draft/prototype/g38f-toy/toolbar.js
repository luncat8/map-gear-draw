// owns: top toolbar controls and global tool shortcuts
// edit for: toolbar layout, key bindings

const toolRefs = {};
const ADD_SIZES = { small: 50, medium: 85, large: 120 };

function initToolbar() {
	const r = toolRefs;
	r.presets = $('btn-presets');
	r.modeDraw = $('mode-draw');
	r.modeSelect = $('mode-select');
	r.palette = $('palette-row');
	r.addWrap = $('add-wrap');
	r.addBtn = $('add-btn');
	r.addMenu = $('add-menu');
	r.play = $('btn-play');
	r.playIcon = $('play-icon');
	r.speedBtn = $('btn-speed');
	r.fluxWrap = $('flux-wrap');
	r.fluxPop = $('flux-pop');
	r.fluxSlider = $('flux-slider');
	r.fluxVal = $('flux-val');
	r.fluxBtn = $('btn-flux');
	r.theme = $('theme-select');
	r.sound = $('btn-sound');
	r.reset = $('btn-reset');
	r.help = $('btn-help');
	r.hint = $('hint-text');

	buildPalette();

	r.presets.addEventListener('click', () => openModal('presets'));
	r.help.addEventListener('click', () => openModal('help'));
	r.modeDraw.addEventListener('click', () => setToolMode('draw'));
	r.modeSelect.addEventListener('click', () => setToolMode('select'));
	r.play.addEventListener('click', () => {
		state.isPlaying = !state.isPlaying;
		syncToolbar();
	});
	r.addBtn.addEventListener('click', () => {
		r.addMenu.hidden = !r.addMenu.hidden;
	});
	for (const btn of r.addMenu.querySelectorAll('[data-size]')) {
		btn.addEventListener('click', () => {
			addGear(btn.dataset.size);
			r.addMenu.hidden = true;
		});
	}
	r.speedBtn.addEventListener('click', () => {
		r.fluxPop.hidden = !r.fluxPop.hidden;
	});
	r.fluxSlider.addEventListener('input', () => {
		state.fluxSpeedMultiplier = Number(r.fluxSlider.value);
		syncToolbar();
	});
	r.fluxBtn.addEventListener('click', () => {
		state.showHiddenFlux = !state.showHiddenFlux;
		syncToolbar();
	});
	r.theme.addEventListener('change', () => {
		state.mapTheme = r.theme.value;
	});
	r.sound.addEventListener('click', () => {
		sound.enabled = !sound.enabled;
		syncToolbar();
	});
	r.reset.addEventListener('click', resetScene);

	// toolbar buttons keep focus; shortcuts must not double-fire on Space/Enter
	document.addEventListener('click', e => {
		if (!r.addWrap.contains(e.target)) r.addMenu.hidden = true;
		if (!r.fluxWrap.contains(e.target)) r.fluxPop.hidden = true;
	});
}

function buildPalette() {
	for (const mat of ALCHEMICAL_MATERIALS) {
		const btn = document.createElement('button');
		btn.className = 'swatch';
		btn.style.backgroundColor = mat.color;
		btn.title = `${mat.name} (${mat.magicSchool}) - ${mat.description}`;
		btn.textContent = mat.symbol;
		btn.dataset.mat = mat.id;
		btn.addEventListener('click', () => {
			state.selectedMaterial = mat;
			setToolMode('draw');
		});
		toolRefs.palette.appendChild(btn);
	}
}

function setToolMode(mode) {
	state.toolMode = mode;
	syncToolbar();
}

function addGear(size) {
	const radius = ADD_SIZES[size];
	const teeth = Math.max(6, Math.round(radius / 6));
	let maxZ = 0;
	for (const g of state.gears) if ((g.zIndex || 0) > maxZ) maxZ = g.zIndex;
	const center = canvasCenter();
	const gear = {
		id: 'gear-' + Date.now().toString(36),
		name: size.charAt(0).toUpperCase() + size.slice(1) + ' Wheel',
		x: center.x + (Math.random() - 0.5) * 120,
		y: center.y + (Math.random() - 0.5) * 120,
		radius,
		teeth,
		angle: 0,
		freq: 0.6,
		isDriver: false,
		glass: true,
		materials: {},
		zIndex: maxZ + 1,
	};
	state.gears.push(gear);
	state.selectedGearId = gear.id;
	state.dirty = true;
	sound.playSelect();
}

function syncToolbar() {
	const r = toolRefs;
	r.modeDraw.classList.toggle('on', state.toolMode === 'draw');
	r.modeSelect.classList.toggle('on', state.toolMode === 'select');
	r.playIcon.textContent = state.isPlaying ? '⏸' : '▶';
	r.fluxBtn.classList.toggle('on', state.showHiddenFlux);
	r.fluxVal.textContent = state.fluxSpeedMultiplier.toFixed(1) + 'x';
	if (document.activeElement !== r.fluxSlider) r.fluxSlider.value = state.fluxSpeedMultiplier;
	r.theme.value = state.mapTheme;
	r.sound.classList.toggle('off', !sound.enabled);
	r.hint.textContent = state.toolMode === 'draw'
		? 'Press & Hold to Draw Material on Gears'
		: 'Click to select top gear • Scroll wheel to tune speed • Drag to move';

	for (const btn of r.palette.children) {
		btn.classList.toggle('on', btn.dataset.mat === state.selectedMaterial.id);
	}
}

// global tool keys; returns true when the event was consumed
function handleShortcut(e) {
	if (e.target && e.target.closest && e.target.closest('input,select,textarea,button')) return false;
	const code = e.code;
	if (code === 'Space') {
		e.preventDefault();
		state.isPlaying = !state.isPlaying;
	} else if (code === 'KeyD') {
		setToolMode('draw');
	} else if (code === 'KeyS') {
		setToolMode('select');
	} else if (code === 'KeyG') {
		state.globalGlassMode = !state.globalGlassMode;
	} else if (code === 'KeyF') {
		state.showHiddenFlux = !state.showHiddenFlux;
	} else if (e.key >= '1' && e.key <= '6') {
		const mat = ALCHEMICAL_MATERIALS[Number(e.key) - 1];
		if (!mat) return false;
		state.selectedMaterial = mat;
		setToolMode('draw');
	} else {
		return false;
	}
	syncToolbar();
	return true;
}
