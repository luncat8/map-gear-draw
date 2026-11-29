// owns: composition root and boot wiring only
// edit for: shared DOM lookup and startup order
const root = document;
const $ = id => root.getElementById(id);

camera.init($('gear-canvas'));
render.init($('gear-canvas'));
tools.init($('gear-canvas'));
gui.init();
gui.regenerate();
sim.start();
