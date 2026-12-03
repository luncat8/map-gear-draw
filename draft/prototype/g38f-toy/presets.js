// owns: preset scene data and scene loading
// edit for: preset gear layouts, themes

const PRESET_SCENES = [
	{
		id: 'overlap-flux',
		title: 'The Alchemical Triad',
		subtitle: 'Overlapped Gears & Additive Redistribution',
		description: 'Three overlapping glass gears. One holds Arcane Aether, one Solar Brimstone, and one is empty. Watch material redistribute while additive blending preserves color luminosity.',
		theme: 'arcane-cartography',
		gears: [
			{
				id: 'triad-1', name: 'Aether Nexus', x: 380, y: 350, radius: 110, teeth: 18,
				angle: 0, freq: 0.8, isDriver: true, glass: true,
				materials: { aether: 1.2 }, zIndex: 1,
			},
			{
				id: 'triad-2', name: 'Brimstone Crucible', x: 520, y: 350, radius: 95, teeth: 16,
				angle: 0, freq: -0.6, isDriver: false, glass: true,
				materials: { brimstone: 1.1 }, zIndex: 2,
			},
			{
				id: 'triad-3', name: 'Harmonic Vessel', x: 450, y: 470, radius: 100, teeth: 17,
				angle: 0, freq: 0.4, isDriver: false, glass: true,
				materials: {}, zIndex: 3,
			},
		],
	},
	{
		id: 'touch-rim-train',
		title: 'Kinematic Gear Train',
		subtitle: 'Touch Rim Connected & Opposite Ratios',
		description: 'A succession of touching rim gears. Each gear rotates in the OPPOSITE direction of its neighbor, with exact speed inversely proportional to its radius.',
		theme: 'clockwork-blueprint',
		gears: [
			{
				id: 'train-1', name: 'Prime Mover', x: 230, y: 380, radius: 110, teeth: 22,
				angle: 0, freq: 1.0, isDriver: true, glass: true,
				materials: { quicksilver: 0.7 }, zIndex: 1,
			},
			{
				// 110 + 55 = 165: exact rim contact
				id: 'train-2', name: 'Intermediate Pinion', x: 395, y: 380, radius: 55, teeth: 11,
				angle: 0, freq: -2.0, isDriver: false, glass: true,
				materials: {}, zIndex: 2,
			},
			{
				// 55 + 85 = 140
				id: 'train-3', name: 'Resonator Wheel', x: 535, y: 380, radius: 85, teeth: 17,
				angle: 0, freq: 1.29, isDriver: false, glass: true,
				materials: { vitriol: 0.6 }, zIndex: 3,
			},
			{
				// 85 + 65 = 150
				id: 'train-4', name: 'Output Escapement', x: 685, y: 380, radius: 65, teeth: 13,
				angle: 0, freq: -1.69, isDriver: false, glass: true,
				materials: {}, zIndex: 4,
			},
		],
	},
	{
		id: 'concentric-astrolabe',
		title: 'Celestial Orrery Astrolabe',
		subtitle: 'Concentric Gears (>30% Size Diff) Locked Speed',
		description: 'Nested concentric gears sharing the same central axis (>30% size difference) locked to the same rotational frequency, driving an outer ring gear.',
		theme: 'celestial-astrolabe',
		gears: [
			{
				id: 'orrery-outer', name: 'Outer Zodiac Ring', x: 450, y: 380, radius: 140, teeth: 28,
				angle: 0, freq: 0.6, isDriver: true, glass: true,
				materials: { amethyst: 0.9 }, zIndex: 1,
			},
			{
				// 140 -> 85 is 39% diff: valid concentric pair
				id: 'orrery-mid', name: 'Middle Epicycle Wheel', x: 450, y: 380, radius: 85, teeth: 17,
				angle: 0, freq: 0.6, isDriver: false, glass: true,
				materials: { aether: 0.5 }, zIndex: 2,
			},
			{
				// 85 -> 48 is 43% diff
				id: 'orrery-core', name: 'Sun Core Pivot', x: 450, y: 380, radius: 48, teeth: 10,
				angle: 0, freq: 0.6, isDriver: false, glass: true,
				materials: { brimstone: 0.8 }, zIndex: 3,
			},
			{
				// 140 + 60 = 200: touches the outer rim
				id: 'orrery-satellite', name: 'Lunar Follower Pinion', x: 650, y: 380, radius: 60, teeth: 12,
				angle: 0, freq: -1.4, isDriver: false, glass: true,
				materials: {}, zIndex: 4,
			},
		],
	},
	{
		id: 'grand-reactor',
		title: 'Grand Transmuter Reactor',
		subtitle: 'Full System: Overlapped, Connected, Concentric',
		description: 'Complete magical engineering setup with concentric hubs, rim-touching kinematic transfer, and overlapping alchemical distribution chambers.',
		theme: 'arcane-cartography',
		gears: [
			{
				id: 'gr-hub-outer', name: 'Chrono Ring (Outer)', x: 280, y: 320, radius: 120, teeth: 24,
				angle: 0, freq: 0.7, isDriver: true, glass: true,
				materials: { aether: 1.0 }, zIndex: 1,
			},
			{
				// 120 -> 70 is 41% diff: concentric with the outer hub
				id: 'gr-hub-inner', name: 'Core Spindle (Concentric)', x: 280, y: 320, radius: 70, teeth: 14,
				angle: 0, freq: 0.7, isDriver: false, glass: true,
				materials: { cinnabar: 0.75 }, zIndex: 2,
			},
			{
				// 120 + 60 = 180: rim contact with outer hub
				id: 'gr-mesh-pinion', name: 'Meshed Transmission Pinion', x: 460, y: 320, radius: 60, teeth: 12,
				angle: 0, freq: -1.4, isDriver: false, glass: true,
				materials: {}, zIndex: 3,
			},
			{
				id: 'gr-overlap-left', name: 'Crucible Lambda (Overlap)', x: 580, y: 260, radius: 90, teeth: 18,
				angle: 0, freq: 0.5, isDriver: false, glass: true,
				materials: { brimstone: 0.9 }, zIndex: 4,
			},
			{
				id: 'gr-overlap-right', name: 'Crucible Sigma (Overlap)', x: 690, y: 280, radius: 85, teeth: 17,
				angle: 0, freq: -0.4, isDriver: false, glass: true,
				materials: { vitriol: 0.85 }, zIndex: 5,
			},
			{
				// 85 + 50 = 135: rim contact with sigma
				id: 'gr-tail-gear', name: 'Condenser Escapement', x: 825, y: 280, radius: 50, teeth: 10,
				angle: 0, freq: 0.68, isDriver: false, glass: true,
				materials: {}, zIndex: 6,
			},
		],
	},
];

// preset data must stay pristine: the sim mutates gears in place
function cloneGears(gears) {
	return gears.map(g => ({ ...g, materials: { ...g.materials } }));
}

function applyPreset(id) {
	const preset = PRESET_SCENES.find(p => p.id === id) || PRESET_SCENES[0];
	state.activePresetId = preset.id;
	state.gears = cloneGears(preset.gears);
	state.mapTheme = preset.theme;
	state.selectedGearId = null;
	state.dirty = true;
	return preset;
}

function loadPreset(id) {
	applyPreset(id);
	sound.playFluxRedistribution();
}

function resetScene() {
	applyPreset(state.activePresetId);
	sound.playSelect();
}
