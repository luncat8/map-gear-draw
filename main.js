// owns: composition root and boot wiring only
// edit for: shared DOM lookup and startup order
const root = document;
const $ = id => root.getElementById(id);

camera.init($('gear-canvas'));
ink.init();
render.init($('gear-canvas'));
input.init($('gear-canvas'));
gui.init();
gui.regenerate();
sim.start();
