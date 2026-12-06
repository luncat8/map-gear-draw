// owns: animation clock, pause and simulation time scaling
// edit for: frame timing and simulation scheduling; the material step routes between ink
// (mode off) and the particle compute/fallback — see gpu.js stepMaterial
const sim = {timeScale: 1, previous: null, start: simulationStart};

function simulationStart() {
	document.addEventListener('visibilitychange', simulationVisibility);
	requestAnimationFrame(simulationFrame);
}

function simulationVisibility() {
	sim.previous = null;
}

// async so the GPU material step can await its readback before sound and the next frame run;
// the next rAF is scheduled only at the end, so exactly one frame is ever in flight
async function simulationFrame(now) {
	const dt = sim.previous === null ? 0 : Math.min(0.05, (now - sim.previous) / 1000);
	sim.previous = now;
	gears.step(dt, sim.timeScale);
	input.step(sim.timeScale === 0);
	tools.step(dt * sim.timeScale);
	if (particles.mode === 'off') await gpu.stepInk(dt * sim.timeScale);
	else if (gpu.available) await gpu.stepMaterial(dt * sim.timeScale);
	else particles.step(dt * sim.timeScale);
	sound.step();
	render.flashStep(dt);
	render.draw();
	brushEditor.tick();
	requestAnimationFrame(simulationFrame);
}
