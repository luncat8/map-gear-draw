// owns: composition root and boot wiring only
// edit for: shared DOM lookup and startup order
const root = document;
const $ = id => root.getElementById(id);

// dev toggle: ?forcecpu=1 exercises the CPU fallback on WebGPU-capable machines
if (new URLSearchParams(location.search).get('forcecpu') === '1') gpu.forceCPU = true;

camera.init($('gear-canvas'));
render.init($('gear-canvas'));
input.init($('gear-canvas'));
gpu.onChange = gui.backendStatus;
gpu.init($('gpu-canvas'), $('gear-canvas')).then(() => {
	gpu.onChange();
	// an HDR display starts on the HDR pop look unless a share link restored its own tone settings
	if (!restored && gpu.available && gpu.extended && gpu.headroom > 1) {
		presets.selected = 'hdr-pop';
		presets.apply('hdr-pop');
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
