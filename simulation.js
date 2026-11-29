// owns: animation clock, pause, fixed-step material scheduling and time scaling
// edit for: frame timing, 30 Hz sim accumulator and pause behavior
const SIM_STEP = 1 / 30;

const sim = {timeScale: 1, previous: null, accumulator: 0, start: simulationStart, tick: simulationTick};

function simulationStart() {
	document.addEventListener('visibilitychange', simulationVisibility);
	requestAnimationFrame(simulationFrame);
}

function simulationVisibility() {
	sim.previous = null;
}

function simulationTick(dt) {
	gears.step(dt, sim.timeScale);
	const scaled = dt * sim.timeScale;
	if (scaled <= 0) {
		input.step(true);
		return;
	}
	sim.accumulator = Math.min(SIM_STEP * 8, sim.accumulator + scaled);
	while (sim.accumulator >= SIM_STEP) {
		sim.accumulator -= SIM_STEP;
		input.step(false);
		tools.step();
		ink.step(SIM_STEP);
	}
}

function simulationFrame(now) {
	const dt = sim.previous === null ? 0 : Math.min(0.05, (now - sim.previous) / 1000);
	sim.previous = now;
	simulationTick(dt);
	render.draw();
	requestAnimationFrame(simulationFrame);
}

if (typeof module !== 'undefined') module.exports = {sim, SIM_STEP};
