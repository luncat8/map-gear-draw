// owns: composition root and boot wiring only
// edit for: shared DOM lookup and startup order
const root = document;
const $ = id => root.getElementById(id);

// dev toggle: ?forcecpu=1 exercises the CPU fallback on WebGPU-capable machines
if (new URLSearchParams(location.search).get('forcecpu') === '1') gpu.forceCPU = true;

camera.init($('gear-canvas'));
render.init($('gear-canvas'));
input.init($('gear-canvas'));
save.init();
hdrView.init();
// backend or display changes re-gate the HDR save items alongside the status line
gpu.onChange = () => {
	gui.backendStatus();
	save.sync();
};
gpu.init($('gpu-canvas'), $('gear-canvas')).then(() => {
	gpu.onChange();
	// an HDR display starts on hdr #2 unless a share link restored its own scene
	if (!restored && gpu.available && gpu.extended && gpu.headroom > 1) {
		presets.selected = 'custom-2';
		presets.apply('custom-2');
	}
});
gears.onGroupMoved = tools.moveWithGroup;
// structural changes (place, remove, attach, detach) refresh group colors and the gear list/status
gears.onGroupsChanged = () => {
	render.refresh();
	gui.sceneStatus();
};
brushEditor.init();
sound.init();
gui.init();
input.onSelect = guiGearStatus;
const restored = share.load(location.href);
if (!restored) {
	gui.regenerate();
	particles.calibrate();
	gui.refresh();
}
window.addEventListener('hashchange', () => share.load(location.href));
sim.start();
