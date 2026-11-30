// owns: direct-edit study session and boot wiring only
// edit for: startup and shared session composition
const lab$ = id => document.getElementById(id);
const shapeShell = {study: 'envelope', selected: 0, color: 0, snap: true, pencil: true, history: [], noticeTimer: 0};
const labSession = {
	data: brushLabModel.create(), brush: 0, elapsed: 0,
	paused: matchMedia('(prefers-reduced-motion: reduce)').matches,
	profiles: {
		ramps: brushLabModel.names.map((name, index) => shapeProfiles.create(index, 'ramps')),
		envelope: brushLabModel.names.map((name, index) => shapeProfiles.create(index, 'envelope')),
		pencil: brushLabModel.names.map((name, index) => shapeProfiles.create(index, 'pencil'))
	}
};

labStage.init();
labEditor.init();
