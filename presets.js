// owns: built-in preset catalog, partial/full scene application and random settings
// edit for: built-in mode presets, Composition vs Settings loading and Random settings
const presetPalette = ['#3dff9a', '#3d9aff', '#ff5a3d', '#ffd23d', '#c93dff', '#ff3d9a'];

const presetBase = {
	id: 'base',
	name: 'Default study',
	builtin: true,
	hasComposition: true,
	hasSettings: true,
	composition: {
		seed: 34821, placement: 'dense', grouping: 0.8,
		countConnected: 9, countConcentric: 8, countOverlapped: 12,
		radiusAvg: 110, radiusSpread: 0.55, living: []
	},
	settings: {
		gears: {profile: 'flat', toothModule: 6, toothAngle: 20, speedAvg: 0.35, speedSpread: 0.8},
		particles: {mode: 'off', layers: 'top', mass: true, friction: true, countPerStamp: 12, limit: 2000, lifetime: 20, combine: false, recycle: true},
		ink: {redistMode: 'level', transferRate: 0.5, fadeHalfLife: 0, fadeRandomHalfLife: 0, brushMix: 'add', brushCap: true, paintCeiling: 1, rimTrickle: false, gearColor: false, recolorRate: 0.25, recolorKeep: false},
		render: {glass: true, notch: true, fillFlash: false, links: 'rims', toneMap: 'hue', exposure: 1.6},
		sound: {volume: 0.6, instrument: 'mechanical'},
		sim: {timeScale: 1, resumeScale: 1},
		tools: {
			active: 'brush', slot: 0, autoFlow: true, palette: presetPalette.slice(),
			slots: [
				{size: 40, flow: 0.02, falloff: 'cone', animate: true, color: '#3dff9a', timeline: {segments: [{duration: 400, sizeStart: 40, sizeEnd: 40, color: 0}, {duration: 400, sizeStart: 40, sizeEnd: 40, color: 0}]}},
				{size: 44, flow: 0.025, falloff: 'flat', animate: true, color: '#3d9aff', timeline: {segments: [{duration: 806, sizeStart: 40, sizeEnd: 40, color: 1}, {duration: 1474, sizeStart: 40, sizeEnd: 44, color: null}]}},
				{size: 46, flow: 0.02, falloff: 'cone', animate: true, color: '#ff5a3d', timeline: {segments: [{duration: 400, sizeStart: 12, sizeEnd: 46, color: 2}, {duration: 400, sizeStart: 46, sizeEnd: 80, color: 2}]}},
				{size: 45, flow: 0.02, falloff: 'cone', animate: true, color: '#ffd23d', timeline: {segments: [{duration: 450, sizeStart: 15, sizeEnd: 75, color: 3}, {duration: 450, sizeStart: 75, sizeEnd: 15, color: 3}]}},
				{size: 45, flow: 0.025, falloff: 'flat', animate: true, color: '#c93dff', timeline: {segments: [{duration: 350, sizeStart: 80, sizeEnd: 45, color: 4}, {duration: 350, sizeStart: 45, sizeEnd: 10, color: 4}]}},
				{size: 48, flow: 0.02, falloff: 'cone', animate: true, color: '#ff3d9a', timeline: {segments: [{duration: 350, sizeStart: 15, sizeEnd: 75, color: 5}, {duration: 250, sizeStart: 75, sizeEnd: 30, color: 5}, {duration: 300, sizeStart: 30, sizeEnd: 60, color: 5}]}}
			]
		}
	}
};

function presetLiving(slot, x, y, target, overrides = {}) {
	const base = presetBase.settings.tools.slots[slot];
	return {
		size: base.size, flow: base.flow, falloff: base.falloff, animate: base.animate,
		color: base.color, timeline: {segments: base.timeline.segments.map(segment => ({...segment}))},
		x, y, target, ...overrides
	};
}

// a slot's envelope retargeted to one palette color; null segment colors stay null (skip)
function presetSlotColor(slot, colorIndex) {
	const base = presetBase.settings.tools.slots[slot];
	return {
		color: presetPalette[colorIndex],
		timeline: {segments: base.timeline.segments.map(segment => ({...segment, color: segment.color === null ? null : colorIndex}))}
	};
}

// gear rows as [id, x, y, r, angle, omega, parent, group, depth, speedFactor, speedSign, kind];
// flat rows carry teeth 0 and no tint — the engine defaults both
const presetGearRows = rows => rows.map(([id, x, y, r, angle, omega, parent, group, depth, speedFactor, speedSign, kind]) =>
	({id, x, y, r, teeth: 0, angle, omega, parent, group, depth, speedFactor, speedSign, kind}));

const presetCustomGears = presetGearRows([
	[1, 0, 0, 100.699399, 0.326523, 0.824423, 0, 0, 0, 0.561891, 1, null],
	[2, 1.189613, -140.97414, 40.27976, 1.498414, -2.061057, 1, 0, 0, -0.593334, 1, 'connected'],
	[13, 1.189613, -140.97414, 17.090417, 0.727704, -2.061057, 2, 0, 1, -0.959245, 1, 'concentric'],
	[3, -15.125891, 140.165369, 40.27976, 2.627371, -2.061057, 1, 0, 0, -0.02357, 1, 'connected'],
	[4, 140.655458, 9.548054, 40.27976, 0.973857, -2.061057, 1, 0, 0, 0.232164, -1, 'connected'],
	[5, -135.186237, 39.997557, 40.27976, -1.827102, -2.061057, 1, 0, 0, 0.105277, 1, 'connected'],
	[12, -135.186237, 39.997557, 17.332252, 1.18516, -2.061057, 5, 0, 1, -0.333416, -1, 'concentric'],
	[6, -137.264609, -40.535148, 40.27976, -2.526668, 2.061057, 5, 0, 0, -0.430975, -1, 'connected'],
	[14, -137.264609, -40.535148, 21.291927, -2.196585, 2.061057, 6, 0, 1, -0.318528, 1, 'concentric'],
	[7, -233.690878, -151.558763, 87.930102, 1.33589, -0.326123, 0, 1, 0, -0.583625, -1, null],
	[8, -104.235238, -175.612264, 43.741207, -1.518915, 0.655584, 7, 1, 0, 0.132806, -1, 'connected'],
	[9, 75.839542, 118.842279, 40.27976, 2.668679, -2.061057, 1, 0, 0, -0.794862, -1, 'connected'],
	[11, 75.839542, 118.842279, 17.853861, 2.434673, -2.061057, 9, 0, 1, 0.249331, -1, 'concentric'],
	[10, -95.256651, 106.214777, 37.04483, -1.978509, 2.241038, 5, 0, 0, 0.46184, 1, 'connected'],
	[15, 181.757437, -8.231004, 49.718528, 0.578934, -0.789879, 0, 2, 0, 0.48248, -1, null],
	[16, 179.674129, -63.715494, 73.118575, -2.03989, 0.568247, 0, 3, 0, -0.027018, 1, null],
	[17, -36.372529, 169.193804, 28.952234, 1.574591, -0.252613, 0, 4, 0, -0.752615, -1, null],
	[18, 85.270699, 155.391702, 34.183984, -2.58465, 0.433592, 0, 5, 0, -0.33657, 1, null],
	[19, -255.726595, -59.25723, 52.219726, 1.696938, -0.251638, 0, 6, 0, -0.531591, -1, null],
	[20, 25.014968, -213.693868, 74.600086, -1.561808, -0.411766, 0, 7, 0, -0.720752, -1, null],
	[21, 90.623159, 40.990689, 35.956841, 3.061206, 0.876145, 0, 8, 0, 0.680792, 1, null],
	[22, -259.631029, -214.648491, 66.819785, -2.192198, -0.369383, 0, 9, 0, -0.484177, -1, null]
]);

const presetHdr2Gears = presetGearRows([
	[1, 0, 0, 71.5, -0.749657, -1.808168, 0, 0, 0, 0.606446, -1, null],
	[2, 44.449818, -94.971107, 49.5, -1.313658, 2.611798, 8, 0, 0, 1, 1, 'connected'],
	[3, 105.813361, 58.69014, 49.5, 2.495267, 2.611798, 1, 0, 0, -0.395409, 1, 'connected'],
	[4, 35.942387, 128.826058, 49.5, -1.102788, -2.611798, 3, 0, 0, -0.690831, 1, 'connected'],
	[5, -70.769714, -38.973835, 49.5, 1.396807, 2.611798, 7, 0, 0, 1, 1, 'connected'],
	[6, -62.742212, 120.929863, 49.5, -2.053649, 2.611798, 4, 0, 0, 0.109274, -1, 'connected'],
	[7, -124.928663, 43.898406, 49.5, 0.52078, -2.611798, 6, 0, 0, 0.267425, 1, 'connected'],
	[8, 125.629313, -38.306396, 49.5, -1.773102, -2.611798, 3, 0, 0, 1, -1, 'connected'],
	[9, -57.200916, -106.625772, 49.5, 2.983206, 2.611798, 1, 0, 0, 1, -1, 'connected'],
	[10, -195.00272, -51.842674, 49.5, -2.571066, -1.181445, 0, 1, 0, 1, -1, null],
	[11, 73.966126, -168.482205, 49.5, 1.196868, -2.611798, 0, 2, 0, 1, -1, null],
	[12, -262.449549, -90.746449, 90.75, 1.636405, 0.361758, 0, 3, 0, 0.782974, 1, null],
	[13, -210.414991, -89.235818, 49.5, 2.245004, 0.16973, 0, 4, 0, -0.643821, 1, null],
	[14, -129.674979, 168.431118, 96.25, -1.094672, 0.122132, 0, 5, 0, -0.813816, 1, null],
	[15, 33.773647, 178.129802, 49.5, 1.946546, 0.286454, 0, 6, 0, -0.226951, 1, null],
	[16, 246.40869, -51.756928, 88, 1.782612, 0.833627, 0, 7, 0, 1, 1, null]
]);

const presetHdr3Gears = presetGearRows([
	[1, 0, 0, 72.196139, 1.812284, -0.232241, 0, 0, 0, -0.420569, -1, null],
	[13, 0, 0, 34.538959, 0.942717, -0.232241, 1, 0, 1, 0.7426, 1, 'concentric'],
	[14, 0, 0, 14.949414, -2.733296, -0.232241, 13, 0, 2, 0.399448, 1, 'concentric'],
	[2, -4.193615, -161.940424, 82.118574, -2.553901, 0.608798, 0, 1, 0, 0.92428, 1, null],
	[3, -116.335292, -74.188316, 60.275907, 1.623196, -0.829414, 2, 1, 0, 0.296113, 1, 'connected'],
	[12, -116.335292, -74.188316, 22.186539, 1.28905, -0.829414, 3, 1, 1, -0.987606, -1, 'concentric'],
	[4, 13.566557, 121.890325, 50.44685, -1.662216, 0.332367, 1, 0, 0, 0.755928, -1, 'connected'],
	[5, 100.310094, -67.118592, 48.497773, -2.697317, 0.345725, 1, 0, 0, -0.967061, 1, 'connected'],
	[6, 120.139654, 27.828363, 48.497773, -2.279655, -0.345725, 5, 0, 0, -0.011034, 1, 'connected'],
	[7, 341.026356, -64.108231, 95.206482, 1.028925, -0.354361, 0, 2, 0, 0.015575, -1, null],
	[15, 341.026356, -64.108231, 54.474373, 1.371725, -0.354361, 7, 2, 1, -0.374134, 1, 'concentric'],
	[16, 341.026356, -64.108231, 20.05126, 1.57487, -0.354361, 15, 2, 2, 0.070902, 1, 'concentric'],
	[8, 224.11566, -51.932284, 48.008419, 0.579339, 0.411718, 19, 5, 0, 1, 1, 'connected'],
	[9, -83.928278, 95.923115, 50.44685, 0.349769, -0.332367, 4, 0, 0, 0.903146, 1, 'connected'],
	[11, -83.928278, 95.923115, 19.975117, 2.360058, -0.332367, 9, 0, 1, 0.381795, 1, 'concentric'],
	[10, 110.56039, 149.670448, 50.44685, -2.847048, -0.332367, 4, 0, 0, -0.918489, -1, 'connected'],
	[17, 30.604373, -234.269711, 46.293558, -2.012363, 0.286894, 0, 3, 0, -0.225378, 1, null],
	[18, -195.182488, -54.156484, 78.968349, 0.206577, -0.496658, 0, 4, 0, 0.523779, -1, null],
	[19, 155.489375, 20.553502, 51.810197, -1.885594, -0.381507, 0, 5, 0, 0.112525, -1, null],
	[20, 10.139569, 166.705513, 57.855697, -2.707725, 0.3854, 0, 6, 0, 0.126428, 1, null],
	[21, -21.532036, -245.08539, 53.431991, 0.089706, 0.442128, 0, 7, 0, 0.329027, 1, null]
]);

const presetBuiltins = [
	presetBase,
	{
		id: 'custom-1', name: 'Custom #1', builtin: true,
		composition: {seed: 62041, placement: 'dense', grouping: 0.8, countConnected: 8, countConcentric: 4, countOverlapped: 8, radiusAvg: 90, radiusSpread: 0.6,
			gears: {profile: 'flat', toothModule: 6, toothAngle: 22, items: presetCustomGears,
				drivers: [1, 7, 15, 16, 17, 18, 19, 20, 21, 22], actual: {connected: 8, overlapped: 8, concentric: 4}},
			camera: {x: 105.151743, y: -113.769912, scale: 1.030211},
			living: [
				presetLiving(2, 52, 0, 1, {flow: 0.035}),
				presetLiving(4, -50.212287, 34.307334, 1),
				presetLiving(1, 67.01037, -189.42219, null, {size: 30, flow: 0.136, timeline: {segments: [{duration: 744, sizeStart: 25, sizeEnd: 25, color: 1}, {duration: 1456, sizeStart: 25, sizeEnd: 44, color: null}]}}),
				presetLiving(2, -294.766499, -122.311843, null, {timeline: {segments: [{duration: 730, sizeStart: 5, sizeEnd: 35, color: 2}, {duration: 770, sizeStart: 35, sizeEnd: 80, color: 2}]}})
			]},
		settings: {gears: {profile: 'flat', toothModule: 6, toothAngle: 20, speedAvg: 0.58, speedSpread: 0.75},
			ink: {redistMode: 'swap', transferRate: 0.19, fadeHalfLife: 0, brushMix: 'add', brushCap: false, rimTrickle: true},
			render: {toneMap: 'reinhard', exposure: 1.85}, tools: {active: 'move', slot: 2}}
	},
	{
		id: 'teeth-trickle', name: 'Toothed rim trickle', builtin: true,
		composition: {seed: 18427, placement: 'dense', grouping: 0.85, countConnected: 11, countConcentric: 3, countOverlapped: 2, radiusAvg: 84, radiusSpread: 0.5,
			living: [presetLiving(2, 40, -10, 1), presetLiving(1, 112, 114, 3), presetLiving(0, 128, -94, 5)]},
		settings: {gears: {profile: 'teeth', toothModule: 6, toothAngle: 20, speedAvg: 0.52, speedSpread: 0.5},
			ink: {redistMode: 'level', transferRate: 0.22, fadeHalfLife: 2.5, rimTrickle: true, brushCap: false},
			render: {links: 'rims', exposure: 1.7}, tools: {active: 'living', slot: 2}}
	},
	{
		id: 'color-swap', name: 'Gear color swap', builtin: true,
		composition: {seed: 49213, placement: 'dense', grouping: 0.7, countConnected: 8, countConcentric: 5, countOverlapped: 7, radiusAvg: 92, radiusSpread: 0.5,
			tints: [[1, [61, 255, 154]], [3, [255, 122, 61]], [5, [61, 154, 255]], [8, [255, 210, 61]], [11, [255, 61, 154]], [14, [168, 255, 61]]],
			living: [presetLiving(0, 42, 18, 1), presetLiving(1, -122, 248, 11), presetLiving(3, 132, 192, 14)]},
		settings: {gears: {profile: 'sine', toothModule: 6, toothAngle: 22, speedAvg: 0.48, speedSpread: 0.65},
			ink: {redistMode: 'swap', transferRate: 0.32, fadeHalfLife: 0, gearColor: true, recolorRate: 0.45, recolorKeep: true, brushCap: true},
			render: {fillFlash: true, exposure: 1.6}, tools: {active: 'fill', slot: 0}}
	},
	{
		id: 'empty-cascade', name: 'Empty-gear cascade', builtin: true,
		composition: {seed: 62041, placement: 'dense', grouping: 0.8, countConnected: 8, countConcentric: 4, countOverlapped: 8, radiusAvg: 90, radiusSpread: 0.6,
			living: [presetLiving(2, 52, 0, 1, {flow: 0.035}), presetLiving(4, -44, 18, 1)]},
		settings: {gears: {profile: 'flat', speedAvg: 0.58, speedSpread: 0.75},
			ink: {redistMode: 'empty', transferRate: 0.28, fadeHalfLife: 2, rimTrickle: true, brushCap: false},
			render: {toneMap: 'reinhard', exposure: 1.85}, tools: {active: 'living', slot: 2}}
	},
	{
		id: 'free-particles', name: 'Free particle drift', builtin: true,
		composition: {seed: 73519, placement: 'dense', grouping: 0.75, countConnected: 9, countConcentric: 4, countOverlapped: 6, radiusAvg: 86, radiusSpread: 0.55,
			living: [presetLiving(1, 46, -12, 1), presetLiving(3, 148, 8, 2), presetLiving(5, -166, -6, 4)]},
		settings: {gears: {profile: 'triangles', toothModule: 6, toothAngle: 24, speedAvg: 0.55, speedSpread: 0.7},
			particles: {mode: 'free', layers: 'random', mass: true, friction: true, countPerStamp: 16, limit: 2400, lifetime: 24, combine: true, recycle: true},
			ink: {gearColor: false, brushCap: false}, render: {glass: true, links: 'rims', exposure: 1.6}, tools: {active: 'brush', slot: 1}}
	},
	{
		id: 'gravity-wells', name: 'Gravity wells', builtin: true,
		composition: {seed: 91408, placement: 'classic', grouping: 0.4, countConnected: 6, countConcentric: 3, countOverlapped: 4, radiusAvg: 82, radiusSpread: 0.65,
			living: [presetLiving(0, 54, 0, 1), presetLiving(2, -102, 212, 4), presetLiving(4, -134, 76, 7)]},
		settings: {gears: {profile: 'flat', speedAvg: 0.68, speedSpread: 0.8},
			particles: {mode: 'gravity', layers: 'top', mass: true, friction: false, countPerStamp: 14, limit: 2600, lifetime: 30, combine: false, recycle: true},
			render: {glass: true, notch: true, links: 'rims+axes', exposure: 1.55}, tools: {active: 'living', slot: 0}}
	},
	{
		id: 'solid-cover', name: 'Opaque poster', builtin: true,
		composition: {seed: 27654, placement: 'dense', grouping: 0.6, countConnected: 7, countConcentric: 6, countOverlapped: 5, radiusAvg: 96, radiusSpread: 0.5,
			living: [presetLiving(4, 36, 10, 1), presetLiving(1, 38, -152, 2), presetLiving(2, -84, -64, 3)]},
		settings: {gears: {profile: 'flat', speedAvg: 0.36, speedSpread: 0.55},
			ink: {redistMode: 'level', transferRate: 0.14, fadeHalfLife: 0, brushMix: 'cover', brushCap: true},
			render: {glass: false, notch: true, toneMap: 'clamp', exposure: 1.15},
			tools: {active: 'brush', slot: 4, palette: ['#f94144', '#f8961e', '#f9c74f', '#90be6d', '#43aa8b', '#577590']}}
	},
	{
		id: 'color-drone', name: 'Chromatic drone', builtin: true,
		composition: {seed: 55102, placement: 'dense', grouping: 0.9, countConnected: 10, countConcentric: 4, countOverlapped: 5, radiusAvg: 86, radiusSpread: 0.5,
			living: [presetLiving(3, 38, -14, 1), presetLiving(5, 84, -98, 2), presetLiving(0, 130, 68, 3)]},
		settings: {gears: {profile: 'sine', toothModule: 5.5, toothAngle: 20, speedAvg: 0.44, speedSpread: 0.5},
			ink: {redistMode: 'level', transferRate: 0.2, fadeHalfLife: 1.5, rimTrickle: true, brushCap: false},
			render: {glass: true, links: 'rims', toneMap: 'hue', exposure: 1.75},
			sound: {volume: 0.4, instrument: 'color'}, tools: {active: 'living', slot: 3}}
	},
	{
		id: 'hdr-pop', name: 'HDR pop', builtin: true,
		settings: {
			// settings only: keeps the current scene. Uncapped strokes store up to paintCeiling so
			// painting itself exceeds SDR white, and reinhard 2.5 folds overlaps into the display
			// headroom without washing the mixed hues toward white.
			ink: {brushCap: false, paintCeiling: 4},
			render: {toneMap: 'reinhard', exposure: 2.5}
		}
	},
	{
		id: 'custom-2', name: 'hdr #2', builtin: true,
		composition: {seed: 55102, grouping: 0.9, countConnected: 10, countConcentric: 4, countOverlapped: 5, radiusAvg: 86, radiusSpread: 0.5,
			gears: {profile: 'flat', toothModule: 5.5, toothAngle: 20, items: presetHdr2Gears,
				drivers: [8, 10, 11, 12, 13, 14, 15, 16], actual: {connected: 10, overlapped: 5, concentric: 0}},
			camera: {x: 92.411819, y: 51.316503, scale: 1.188093},
			living: [
				presetLiving(3, 38, -14, 1),
				presetLiving(5, 84, -98, 2, {flow: 0.12}),
				presetLiving(0, 130, 67.326662, 3, {flow: 0.059}),
				presetLiving(3, 151.178392, -62.10411, 8, {flow: 0.096}),
				presetLiving(3, 19.47678, 97.517663, 4, {flow: 0.035, ...presetSlotColor(3, 4)}),
				presetLiving(3, -217.223967, -50.513178, 12, {flow: 0.074, ...presetSlotColor(3, 5)}),
				presetLiving(3, -174.116262, -52.82687, 10, {flow: 0.074, ...presetSlotColor(3, 2)}),
				presetLiving(3, -175.729993, 120.552064, 14),
				presetLiving(3, 85.526252, -161.679671, null),
				presetLiving(3, -77.944546, -147.511032, 9, presetSlotColor(3, 2)),
				presetLiving(3, -219.923398, -116.561895, 13, presetSlotColor(3, 4)),
				presetLiving(0, -173.657227, -81.790006, 10),
				presetLiving(0, 208.03801, -11.684828, 16),
				presetLiving(0, 7.418846, 113.896004, 4, {flow: 0.082, ...presetSlotColor(0, 3)}),
				presetLiving(0, -39.292699, -122.134039, 9, presetSlotColor(0, 1)),
				presetLiving(0, 133.546871, -61.702497, 8, presetSlotColor(0, 3)),
				presetLiving(0, -71.972044, 118.382025, 14, {flow: 0.083, ...presetSlotColor(0, 5)}),
				presetLiving(0, 143.023655, 73.105208, 3, {flow: 0.152, ...presetSlotColor(0, 4)}),
				presetLiving(0, -114.799709, 64.168798, 7, presetSlotColor(0, 2))
			]},
		settings: {gears: {toothModule: 5.5},
			ink: {redistMode: 'swap', transferRate: 0.15, fadeRandomHalfLife: 3, brushCap: false, paintCeiling: 4},
			render: {toneMap: 'reinhard', exposure: 2.5},
			sim: {timeScale: 1.4},
			tools: {active: 'move', slots: [
				{size: 40, flow: 0.112, falloff: 'cone', animate: true, color: '#3dff9a', timeline: {segments: [{duration: 400, sizeStart: 40, sizeEnd: 40, color: 0}, {duration: 400, sizeStart: 40, sizeEnd: 40, color: 0}]}},
				{size: 44, flow: 0.025, falloff: 'flat', animate: true, color: '#3d9aff', timeline: {segments: [{duration: 806, sizeStart: 40, sizeEnd: 40, color: 1}, {duration: 1474, sizeStart: 40, sizeEnd: 44, color: null}]}},
				{size: 46, flow: 0.02, falloff: 'cone', animate: true, color: '#ff5a3d', timeline: {segments: [{duration: 400, sizeStart: 12, sizeEnd: 46, color: 2}, {duration: 400, sizeStart: 46, sizeEnd: 80, color: 2}]}},
				{size: 45, flow: 0.02, falloff: 'cone', animate: true, color: '#ffd23d', timeline: {segments: [{duration: 450, sizeStart: 15, sizeEnd: 75, color: 3}, {duration: 450, sizeStart: 75, sizeEnd: 15, color: 3}]}},
				{size: 45, flow: 0.025, falloff: 'flat', animate: true, color: '#c93dff', timeline: {segments: [{duration: 350, sizeStart: 80, sizeEnd: 45, color: 4}, {duration: 350, sizeStart: 45, sizeEnd: 10, color: 4}]}},
				{size: 48, flow: 0.02, falloff: 'cone', animate: true, color: '#ff3d9a', timeline: {segments: [{duration: 350, sizeStart: 15, sizeEnd: 75, color: 5}, {duration: 250, sizeStart: 75, sizeEnd: 30, color: 5}, {duration: 300, sizeStart: 30, sizeEnd: 60, color: 5}]}}
			]}}
	},
	{
		id: 'custom-3', name: 'HDR 3', builtin: true,
		composition: {seed: 27654, grouping: 0.6, countConnected: 7, countConcentric: 6, countOverlapped: 5, radiusAvg: 96, radiusSpread: 0.5,
			gears: {profile: 'flat', toothModule: 6, toothAngle: 20, items: presetHdr3Gears,
				drivers: [1, 2, 7, 17, 18, 19, 20, 21], actual: {connected: 7, overlapped: 5, concentric: 6}},
			camera: {x: 24.630024, y: -96.470879, scale: 1.143557},
			living: [
				presetLiving(4, 36, 10, 1),
				presetLiving(1, 38, -152, 2),
				presetLiving(2, -84, -64, 3),
				presetLiving(3, 313.04181, -49.386791, null, {color: '#00c4f5'}),
				presetLiving(3, 304.118671, -33.213633, null, {color: '#09f630'}),
				presetLiving(3, 299.657101, -9.232814, null, {color: '#ffd23d'}),
				presetLiving(3, 276.79161, -3.098187, null, {animate: true, color: '#ffd23d', timeline: {segments: [{duration: 450, sizeStart: 15, sizeEnd: 75, color: 4}, {duration: 450, sizeStart: 75, sizeEnd: 15, color: 5}]}}),
				presetLiving(3, 348.176468, 10.844164, null, {flow: 0.4})
			]},
		settings: {
			ink: {redistMode: 'swap', brushCap: false, paintCeiling: 4},
			render: {toneMap: 'reinhard', exposure: 2.5},
			sim: {timeScale: 8},
			tools: {active: 'move', slot: 3, slots: [
				{size: 40, flow: 0.02, falloff: 'cone', animate: true, color: '#3dff9a', timeline: {segments: [{duration: 400, sizeStart: 40, sizeEnd: 40, color: 0}, {duration: 400, sizeStart: 40, sizeEnd: 40, color: 0}]}},
				{size: 44, flow: 0.025, falloff: 'flat', animate: true, color: '#3d9aff', timeline: {segments: [{duration: 806, sizeStart: 40, sizeEnd: 40, color: 1}, {duration: 1474, sizeStart: 40, sizeEnd: 44, color: null}]}},
				{size: 46, flow: 0.02, falloff: 'cone', animate: true, color: '#ff5a3d', timeline: {segments: [{duration: 400, sizeStart: 12, sizeEnd: 46, color: 2}, {duration: 400, sizeStart: 46, sizeEnd: 80, color: 2}]}},
				{size: 19, flow: 0.02, falloff: 'cone', animate: false, color: '#474747', timeline: {segments: [{duration: 450, sizeStart: 15, sizeEnd: 75, color: 3}, {duration: 450, sizeStart: 75, sizeEnd: 15, color: 3}]}},
				{size: 45, flow: 0.025, falloff: 'flat', animate: true, color: '#c93dff', timeline: {segments: [{duration: 350, sizeStart: 80, sizeEnd: 45, color: 4}, {duration: 350, sizeStart: 45, sizeEnd: 10, color: 4}]}},
				{size: 48, flow: 0.02, falloff: 'cone', animate: true, color: '#ff3d9a', timeline: {segments: [{duration: 350, sizeStart: 15, sizeEnd: 75, color: 5}, {duration: 250, sizeStart: 75, sizeEnd: 30, color: 5}, {duration: 300, sizeStart: 30, sizeEnd: 60, color: 5}]}}
			]}}
	}
];

const presetCompKeys = ['seed', 'placement', 'grouping', 'countConnected', 'countConcentric', 'countOverlapped', 'radiusAvg', 'radiusSpread'];
const presetGearSettingKeys = ['profile', 'toothModule', 'toothAngle', 'speedAvg', 'speedSpread'];

function presetIoRef() {
	return typeof presetIo !== 'undefined' ? presetIo : require('./preset-io').presetIo;
}

function presetCloneBrush(brush) {
	return {size: brush.size, flow: brush.flow, falloff: brush.falloff, animate: brush.animate,
		color: brush.color, timeline: {segments: brush.timeline.segments.map(segment => ({...segment}))}};
}

function presetMergeDefaults(raw) {
	const hasComposition = Boolean(raw.composition && typeof raw.composition === 'object');
	const hasSettings = Boolean(raw.settings && typeof raw.settings === 'object');
	const comp = raw.composition || {};
	const set = raw.settings || {};
	const palette = Array.isArray(set.tools?.palette) ? set.tools.palette.map(color => color.toLowerCase()) : presetBase.settings.tools.palette.slice();
	const rawSlots = Array.isArray(set.tools?.slots) ? set.tools.slots : presetBase.settings.tools.slots;
	const slots = rawSlots.map((slot, index) => {
		const copy = presetCloneBrush(slot);
		if (!Array.isArray(set.tools?.slots) && Array.isArray(set.tools?.palette) && palette[index]) copy.color = palette[index];
		return copy;
	});
	return {
		id: typeof raw.id === 'string' && raw.id ? raw.id : 'custom',
		name: typeof raw.name === 'string' && raw.name ? raw.name : 'Custom preset',
		builtin: Boolean(raw.builtin),
		hasComposition,
		hasSettings,
		composition: {
			seed: comp.seed ?? presetBase.composition.seed,
			placement: comp.placement ?? presetBase.composition.placement,
			grouping: comp.grouping ?? presetBase.composition.grouping,
			countConnected: comp.countConnected ?? presetBase.composition.countConnected,
			countConcentric: comp.countConcentric ?? presetBase.composition.countConcentric,
			countOverlapped: comp.countOverlapped ?? presetBase.composition.countOverlapped,
			radiusAvg: comp.radiusAvg ?? presetBase.composition.radiusAvg,
			radiusSpread: comp.radiusSpread ?? presetBase.composition.radiusSpread,
			...(comp.camera ? {camera: {...comp.camera}} : {}),
			...(comp.gears ? {gears: JSON.parse(JSON.stringify(comp.gears))} : {}),
			...(comp.tints ? {tints: comp.tints.map(([id, rgb]) => [id, rgb.slice()])} : {}),
			living: Array.isArray(comp.living) ? comp.living.map(source => ({...presetCloneBrush(source), x: source.x, y: source.y, target: source.target ?? null})) : []
		},
		settings: {
			gears: {...presetBase.settings.gears, ...set.gears},
			particles: {...presetBase.settings.particles, ...set.particles},
			ink: {...presetBase.settings.ink, ...set.ink},
			render: {...presetBase.settings.render, ...set.render},
			sound: {...presetBase.settings.sound, ...set.sound},
			sim: {...presetBase.settings.sim, ...set.sim},
			tools: {active: set.tools?.active ?? presetBase.settings.tools.active, slot: set.tools?.slot ?? presetBase.settings.tools.slot,
				autoFlow: set.tools?.autoFlow ?? presetBase.settings.tools.autoFlow, palette, slots}
		}
	};
}

// builds deterministic gears without mutating live scene state or rasterizing full 160x160 masks
function presetBuildGears(gearConfig, tints = null) {
	const saved = {
		placement: gears.placement, profile: gears.profile,
		activeProfile: gears.activeProfile, activeModule: gears.activeModule, activeAngle: gears.activeAngle,
		applyPending: gears.applyPending, items: gears.items, groups: gears.groups,
		edges: gears.edges, actual: gears.actual, onGroupMoved: gears.onGroupMoved
	};
	for (const key of Object.keys(gearRanges)) saved[key] = gears[key];
	const gearSettings = {...presetBase.composition, ...presetBase.settings.gears, ...gearConfig};
	const hadInk = typeof ink !== 'undefined' && ink;
	const savedTex = hadInk ? ink.tex : undefined;
	try {
		if (hadInk) ink.tex = 1;
		else globalThis.ink = {tex: 1};
		// Regeneration clears these containers in place; never lend it the live scene.
		gears.items = [];
		gears.edges = [];
		gears.groups = [];
		gears.actual = {connected: 0, overlapped: 0, concentric: 0};
		gears.onGroupMoved = null;
		gears.profile = gearSettings.profile;
		gears.placement = gearSettings.placement ?? 'dense';
		for (const key of Object.keys(gearRanges)) gears[key] = gearSettings[key];
		gears.regenerate();
		if (tints) {
			const tintMap = new Map(tints);
			for (const item of gears.items) {
				if (tintMap.has(item.id)) gears.setTint(item, tintMap.get(item.id).map(channel => channel / 255));
			}
		}
		return gears.snapshot();
	} finally {
		if (hadInk) ink.tex = savedTex;
		else delete globalThis.ink;
		Object.assign(gears, saved);
	}
}

function presetSceneFit(builtGears) {
	if (typeof camera.fitBounds !== 'function') return {x: camera.x, y: camera.y, scale: camera.scale};
	return camera.fitBounds(builtGears.items.map(item => ({
		x: item.x, y: item.y, r: item.r,
		outerR: builtGears.profile === 'flat' || !item.teeth ? item.r : gears.bounds(builtGears.profile, item.r, builtGears.toothModule, builtGears.toothAngle).outerR
	})));
}

function presetToScene(preset) {
	const normalized = preset.settings && preset.composition ? preset : presetMergeDefaults(preset);
	const comp = normalized.composition, set = normalized.settings;
	const gearSettings = {...set.gears};
	for (const key of presetCompKeys) gearSettings[key] = comp[key];
	if (normalized.builtin && !comp.gears && !normalized._builtGears) {
		normalized._builtGears = presetBuildGears(gearSettings, comp.tints);
	}
	const builtGears = comp.gears ? JSON.parse(JSON.stringify(comp.gears))
		: normalized._builtGears ? JSON.parse(JSON.stringify(normalized._builtGears))
		: presetBuildGears(gearSettings, comp.tints);
	// literals may omit tint; the canonical scene shape always carries it, as gearSnapshot does
	for (const item of builtGears.items) if (item.tint === undefined) item.tint = null;
	const fitCam = comp.camera ? {...comp.camera} : presetSceneFit(builtGears);
	return {
		v: 1,
		settings: {
			gears: gearSettings,
			render: {...set.render}, ink: {...set.ink}, particles: {...set.particles},
			sound: {...set.sound}, sim: {...set.sim},
			tools: {active: set.tools.active, slot: set.tools.slot, autoFlow: set.tools.autoFlow,
				palette: set.tools.palette.slice(), slots: set.tools.slots.map(presetCloneBrush)}
		},
		gears: builtGears,
		camera: fitCam,
		living: comp.living.map(source => ({...presetCloneBrush(source), x: source.x, y: source.y, target: source.target}))
	};
}

function presetWrapAngle(angle) {
	const tau = Math.PI * 2;
	const wrapped = ((angle % tau) + tau) % tau;
	return wrapped > Math.PI ? wrapped - tau : wrapped;
}

function presetFromScene(scene, name = 'Saved preset', id = 'saved', wrapAngles = true) {
	const gearSettings = {};
	for (const key of presetGearSettingKeys) gearSettings[key] = scene.settings.gears[key];
	const comp = {};
	for (const key of presetCompKeys) comp[key] = scene.settings.gears[key];
	const expected = presetBuildGears(scene.settings.gears, null);
	const sameDeterministic = expected.profile === scene.gears.profile &&
		expected.toothModule === scene.gears.toothModule && expected.toothAngle === scene.gears.toothAngle &&
		expected.items.length === scene.gears.items.length &&
		JSON.stringify(expected.drivers) === JSON.stringify(scene.gears.drivers) &&
		JSON.stringify(expected.actual) === JSON.stringify(scene.gears.actual) &&
		JSON.stringify(expected.cycles || []) === JSON.stringify(scene.gears.cycles || []) &&
		scene.gears.items.every((item, idx) => {
			const ref = expected.items[idx];
			return item.id === ref.id && item.x === ref.x && item.y === ref.y && item.r === ref.r &&
				item.teeth === ref.teeth && item.omega === ref.omega && item.parent === ref.parent &&
				item.group === ref.group && item.depth === ref.depth && item.speedFactor === ref.speedFactor &&
				item.speedSign === ref.speedSign && item.kind === ref.kind &&
				(wrapAngles || item.angle === ref.angle);
		});
	if (sameDeterministic) {
		const tints = scene.gears.items.filter(item => item.tint).map(item => [item.id, item.tint.slice()]);
		if (tints.length) comp.tints = tints;
	} else {
		const copy = JSON.parse(JSON.stringify(scene.gears));
		if (wrapAngles) {
			for (const item of copy.items) item.angle = presetWrapAngle(item.angle);
		}
		comp.gears = copy;
	}
	const fitCam = presetSceneFit(scene.gears);
	if (Math.abs(scene.camera.x - fitCam.x) > 1e-6 || Math.abs(scene.camera.y - fitCam.y) > 1e-6 || Math.abs(scene.camera.scale - fitCam.scale) > 1e-6) {
		comp.camera = {x: scene.camera.x, y: scene.camera.y, scale: scene.camera.scale};
	}
	comp.living = scene.living.map(source => ({...presetCloneBrush(source), x: source.x, y: source.y, target: source.target}));
	return {
		id, name, builtin: false, hasComposition: true, hasSettings: true, composition: comp,
		settings: {
			gears: gearSettings, particles: {...scene.settings.particles}, ink: {...scene.settings.ink},
			render: {...scene.settings.render}, sound: {...scene.settings.sound}, sim: {...scene.settings.sim},
			tools: {active: scene.settings.tools.active, slot: scene.settings.tools.slot, autoFlow: scene.settings.tools.autoFlow,
				palette: scene.settings.tools.palette.slice(), slots: scene.settings.tools.slots.map(presetCloneBrush)}
		}
	};
}

function presetValidator() {
	return typeof shareValid === 'function' ? shareValid : require('./share').shareValid;
}

function presetShareRef() {
	return typeof share !== 'undefined' ? share : require('./share').share;
}

function presetNormalize(raw) {
	if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
	if (raw.v !== undefined && raw.settings && raw.gears && raw.camera && Array.isArray(raw.living)) {
		if (!presetValidator()(raw)) return null;
		return presetFromScene(raw, typeof raw.name === 'string' ? raw.name : 'Saved preset', typeof raw.id === 'string' ? raw.id : 'saved');
	}
	if (!raw.composition && !raw.settings) return null;
	const merged = presetMergeDefaults(raw);
	return presetValidator()(presetToScene(merged)) ? merged : null;
}

function presetApplySettingsData(set, keepGears) {
	sound.mute();
	sound.volume = set.sound.volume;
	sound.setInstrument(set.sound.instrument);
	Object.assign(render, {glass: set.render.glass, notch: set.render.notch, fillFlash: set.render.fillFlash === true,
		links: set.render.links, toneMap: set.render.toneMap, exposure: set.render.exposure});
	Object.assign(ink, {redistMode: set.ink.redistMode, transferRate: set.ink.transferRate, fadeHalfLife: set.ink.fadeHalfLife, fadeRandomHalfLife: set.ink.fadeRandomHalfLife ?? 0,
		brushMix: set.ink.brushMix, brushCap: set.ink.brushCap, paintCeiling: set.ink.paintCeiling ?? 1, rimTrickle: set.ink.rimTrickle === true,
		gearColor: set.ink.gearColor === true, recolorRate: set.ink.recolorRate ?? 0.25, recolorKeep: set.ink.recolorKeep === true});
	particles.layers = set.particles.layers;
	particles.mass = set.particles.mass;
	particles.friction = set.particles.friction;
	particles.countPerStamp = set.particles.countPerStamp;
	particles.setLimit(set.particles.limit ?? 2000);
	particles.lifetime = set.particles.lifetime ?? 20;
	particles.combine = set.particles.combine ?? false;
	particles.recycle = set.particles.recycle ?? true;
	particles.setMode(set.particles.mode);
	particles.reset();
	sim.timeScale = set.sim.timeScale;
	sim.previous = null;
	gui.resumeScale = set.sim.resumeScale;
	for (const key of presetGearSettingKeys) gears.configure(key, set.gears[key]);
	if (!keepGears) return;
	gears.applySpeeds();
	if (particles.mode !== 'gravity') {
		gears.applyProfile();
		if (gears.applyPending) {
			gears.profile = gears.activeProfile;
			gears.toothModule = gears.activeModule;
			gears.toothAngle = gears.activeAngle;
			gears.applyPending = false;
		}
	}
	ink.rebuild();
	tools.restoreSettings(set.tools);
	for (const source of tools.sources) {
		const index = source.timeline.segments.find(segment => segment.color !== null)?.color;
		if (Number.isInteger(index) && tools.palette[index]) {
			source.color = tools.palette[index];
			for (let i = 0; i < 3; i++) source.rgb[i] = tools.paletteRgb[index][i];
		}
	}
}

function presetApplyCompositionData(comp, set, keepSettings) {
	gears.configure('placement', comp.placement);
	for (const key of ['seed', 'grouping', 'countConnected', 'countConcentric', 'countOverlapped', 'radiusAvg', 'radiusSpread']) {
		gears.configure(key, comp[key]);
	}
	if (comp.gears) {
		gears.buildFrom(comp.gears);
		if (keepSettings && particles.mode === 'gravity' && gears.activeProfile !== 'flat') {
			gears.profile = 'flat';
			gears.applyProfile();
			gears.profile = set?.gears?.profile ?? gears.profile;
		}
	} else {
		const savedProfile = gears.profile;
		if (particles.mode === 'gravity') gears.profile = 'flat';
		gears.regenerate();
		gears.profile = savedProfile;
		if (comp.tints) {
			const tintMap = new Map(comp.tints);
			for (const item of gears.items) {
				if (tintMap.has(item.id)) gears.setTint(item, tintMap.get(item.id).map(channel => channel / 255));
			}
		}
	}
	ink.reset();
	particles.reset();
	input.reset();
	const living = comp.living.map(source => {
		const copy = {...presetCloneBrush(source), x: source.x, y: source.y, target: source.target};
		if (keepSettings) {
			const idx = copy.timeline.segments.find(segment => segment.color !== null)?.color;
			if (Number.isInteger(idx) && tools.palette[idx]) copy.color = tools.palette[idx];
		}
		return copy;
	});
	tools.restoreSources(living, gears.items);
	render.refresh();
	camera.fit();
	if (comp.camera) {
		camera.x = comp.camera.x;
		camera.y = comp.camera.y;
		camera.scale = comp.camera.scale;
	}
}

function presetApply(target, part = 'all') {
	const preset = typeof target === 'string' ? presets.find(target) : target;
	if (!preset) return false;
	const mode = part === 'all' && (!preset.hasComposition || !preset.hasSettings)
		? (preset.hasComposition ? 'composition' : 'settings') : part;
	if (mode === 'settings') {
		if (!preset.hasSettings) return false;
		presetApplySettingsData(preset.settings, true);
		render.refresh();
		gui.refresh();
		return true;
	}
	if (mode === 'composition') {
		if (!preset.hasComposition) return false;
		presetApplyCompositionData(preset.composition, preset.settings, true);
		gui.refresh();
		return true;
	}
	presetApplySettingsData(preset.settings, false);
	tools.restoreSettings(preset.settings.tools);
	presetApplyCompositionData(preset.composition, preset.settings, false);
	gui.refresh();
	return true;
}

function presetRandomStep(min, max, step) {
	const count = Math.round((max - min) / step);
	return Number((min + Math.floor(Math.random() * (count + 1)) * step).toFixed(6));
}

function presetPick(values) {
	return values[Math.floor(Math.random() * values.length)];
}

function presetRandomSettings() {
	const roll = Math.random();
	const mode = roll < 0.55 ? 'off' : roll < 0.8 ? 'free' : 'gravity';
	particles.setMode(mode);
	particles.layers = presetPick(['top', 'random']);
	particles.mass = Math.random() < 0.75;
	particles.friction = Math.random() < 0.75;
	particles.recycle = Math.random() < 0.8;
	particles.combine = Math.random() < 0.35;
	particles.countPerStamp = presetRandomStep(4, 32, 1);
	particles.lifetime = Math.random() < 0.25 ? 0 : presetRandomStep(8, 45, 1);
	particles.setLimit(presetRandomStep(800, 4000, 100));
	ink.redistMode = presetPick(['empty', 'level', 'swap']);
	ink.transferRate = presetRandomStep(0.05, 0.5, 0.01);
	ink.fadeHalfLife = Math.random() < 0.3 ? 0 : presetRandomStep(0.5, 4, 0.5);
	ink.rimTrickle = Math.random() < 0.45;
	ink.brushMix = Math.random() < 0.75 ? 'add' : 'cover';
	ink.brushCap = Math.random() < 0.65;
	ink.paintCeiling = presetRandomStep(1, 4, 0.5);
	ink.gearColor = ink.redistMode === 'swap' ? Math.random() < 0.8 : Math.random() < 0.4;
	ink.recolorRate = presetRandomStep(0.08, 1.2, 0.01);
	ink.recolorKeep = Math.random() < 0.4;
	render.glass = mode === 'gravity' ? true : Math.random() < 0.78;
	render.notch = Math.random() < 0.8;
	render.fillFlash = Math.random() < 0.4;
	render.links = presetPick(['off', 'rims', 'rims+axes']);
	render.toneMap = presetPick(['hue', 'reinhard', 'clamp']);
	render.exposure = presetRandomStep(0.8, 2.6, 0.1);
	sound.setInstrument(presetPick(['mechanical', 'color']));
	gears.configure('speedAvg', presetRandomStep(0.15, 1.05, 0.05));
	gears.configure('speedSpread', presetRandomStep(0.2, 1, 0.05));
	gears.applySpeeds();
	if (mode !== 'gravity') {
		gears.configure('profile', presetPick(gearProfiles));
		gears.configure('toothModule', presetRandomStep(4, 10, 0.5));
		gears.configure('toothAngle', presetRandomStep(18, 34, 1));
		gears.applyProfile();
		if (gears.applyPending) {
			gears.profile = gears.activeProfile;
			gears.toothModule = gears.activeModule;
			gears.toothAngle = gears.activeAngle;
			gears.applyPending = false;
		}
	}
	ink.rebuild();
	render.refresh();
	gui.refresh();
	return mode;
}

function presetParse(source) {
	const raw = presetIoRef().parseJs(source);
	if (!raw) return null;
	if (Array.isArray(raw)) {
		if (!raw.length || raw.length > 64) return null;
		const list = raw.map(presetNormalize);
		return list.every(Boolean) ? list : null;
	}
	return presetNormalize(raw);
}

const presets = {
	base: presetBase,
	list: presetBuiltins.map(item => item === presetBase ? item : presetMergeDefaults(item)),
	selected: 'base',
	customSeq: 2,
	find(id) { return presets.list.find(item => item.id === id) || null; },
	buildGears: presetBuildGears,
	toScene: presetToScene,
	fromScene: presetFromScene,
	apply: presetApply,
	randomSettings: presetRandomSettings,
	format(preset) { return presetIoRef().format(preset); },
	formatFile(preset) { return presetIoRef().formatFile(preset); },
	parseJs(source) { return presetIoRef().parseJs(source); },
	parse: presetParse,
	capture(name) {
		const scene = presetShareRef().snapshot();
		const label = name || `Custom #${presets.customSeq + 1}`;
		presets.customSeq++;
		return presetFromScene(scene, label, `custom-${presets.customSeq}`);
	},
	register(raw, fallbackName = '') {
		const normalized = raw.hasComposition !== undefined ? raw : presetNormalize(raw);
		if (!normalized) return null;
		if (fallbackName && normalized.name === 'Custom preset') normalized.name = fallbackName;
		if (!normalized.id || normalized.id === 'custom' || normalized.id === 'saved' || presets.find(normalized.id)?.builtin) {
			normalized.id = `custom-${++presets.customSeq}`;
		}
		const existing = presets.list.findIndex(item => item.id === normalized.id && !item.builtin);
		if (existing >= 0) presets.list[existing] = normalized;
		else presets.list.push(normalized);
		return normalized;
	}
};

if (typeof module !== 'undefined') module.exports = {presets};
