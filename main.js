// owns: composition root and boot wiring only
// edit for: shared DOM lookup and startup order
const root = document;
const $ = id => root.getElementById(id);

camera.init($('gear-canvas'));
render.init($('gear-canvas'));
input.init($('gear-canvas'));
gears.onGroupMoved = tools.moveWithGroup;
gears.onGroupsChanged = render.refresh;
brushEditor.init();
sound.init();
gui.init();
input.onSelect = guiGearStatus;
if (!share.load(location.href)) {
	gui.regenerate();
	particles.calibrate();
	gui.refresh();
}
window.addEventListener('hashchange', () => share.load(location.href));
sim.start();
