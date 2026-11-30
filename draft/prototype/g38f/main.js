// owns: shared state, system refresh, wiring and boot tail
// edit for: wiring, boot order, UI tick

const $ = id => document.getElementById(id);

const state = {
	gears: [],
	rels: [],
	stats: null,
	activeIds: new Set(),
	activePresetId: 'overlap-flux',
	selectedGearId: null,
	toolMode: 'draw',
	selectedMaterial: null,
	mapTheme: 'arcane-cartography',
	showHiddenFlux: true,
	globalGlassMode: true,
	isPlaying: true,
	fluxSpeedMultiplier: 1,
	presetsOpen: false,
	helpOpen: false,
	dirty: true,
};

function refreshSystem() {
	const r = analyzeGearSystem(state.gears);
	state.rels = r.relationships;
	state.stats = r.stats;
	state.activeIds.clear();
	for (const rel of r.relationships) {
		if (rel.type === 'mesh' || rel.type === 'concentric') {
			state.activeIds.add(rel.gear1Id);
			state.activeIds.add(rel.gear2Id);
		}
	}
}

function selectGear(id) {
	state.selectedGearId = id;
}

function onKeyDown(e) {
	if (handleShortcut(e)) return;
	if (e.target && e.target.closest && e.target.closest('input,select,textarea')) return;
	if (e.key === 'Escape') {
		selectGear(null);
		closeAll();
	}
}

function boot() {
	state.selectedMaterial = ALCHEMICAL_MATERIALS[0];
	state.gears = cloneGears(PRESET_SCENES[0].gears);
	refreshSystem();

	initCanvas($('map'));
	initToolbar();
	initStats();
	initInspector();
	initModals();
	window.addEventListener('keydown', onKeyDown);
	setInterval(syncPanels, 100);

	syncToolbar();
	syncStats();
	syncInspector();
	syncModals();
	startLoop();
}

function syncPanels() {
	syncToolbar();
	syncStats();
	syncInspector();
	syncModals();
}

boot();
