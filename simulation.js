// owns: animation clock, pause and simulation time scaling
// edit for: frame timing and simulation scheduling
const sim = {timeScale: 1, previous: null, start: simulationStart};

function simulationStart() {
	document.addEventListener('visibilitychange', simulationVisibility);
	requestAnimationFrame(simulationFrame);
}

function simulationVisibility() {
	sim.previous = null;
}

function simulationFrame(now) {
	const dt = sim.previous === null ? 0 : Math.min(0.05, (now - sim.previous) / 1000);
	sim.previous = now;
	gears.step(dt, sim.timeScale);
	input.step(sim.timeScale === 0);
	tools.step(dt * sim.timeScale);
	if (particles.mode === 'off') ink.step(dt * sim.timeScale);
	else particles.step(dt * sim.timeScale);
	sound.step();
	render.flashStep(dt);
	render.draw();
	brushEditor.tick();
	requestAnimationFrame(simulationFrame);
}
