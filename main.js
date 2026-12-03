// owns: composition root and boot wiring only
// edit for: shared DOM lookup and startup order
const root = document;
const $ = id => root.getElementById(id);

camera.init($('gear-canvas'));
render.init($('gear-canvas'));
input.init($('gear-canvas'));
gears.onGroupMoved = (group, dx, dy) => {
	tools.moveWithGroup(group, dx, dy);
	particles.followGroup(group, dx, dy);
};
gears.onProfileShift = particles.followMoves;
gears.onGroupsChanged = render.refresh;
brushEditor.init();
gui.init();
input.onSelect = guiGearStatus;
if (!share.load(location.href)) gui.regenerate();
window.addEventListener('hashchange', () => share.load(location.href));
sim.start();
