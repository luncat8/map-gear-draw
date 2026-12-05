// owns: deterministic color-instrument candidate comparison without browser/audio permission
// edit for: continuity and headroom decisions before changing the color mapping
const {soundColorMap} = require('../sound-color');
const target = new Float64Array(7);
for (const candidate of ['drone', 'notes']) {
	let previous = 110, jump = 0, peak = 0;
	for (let i = 0; i <= 6000; i++) {
		const t = i / 6000;
		soundColorMap(1 - t, 0, t, 1, 1, target);
		if (candidate === 'notes') target[0] = 110 * 2 ** (Math.floor(t * 6) * 2 / 12);
		jump = Math.max(jump, Math.abs(1200 * Math.log2(target[0] / previous)));
		previous = target[0];
		const phase = i / 48000 * target[0] * 2 * Math.PI;
		const triangle = 2 / Math.PI * Math.asin(Math.sin(phase));
		const wave = Math.sin(phase) * (1 - target[2]) + triangle * target[2];
		peak = Math.max(peak, Math.abs(wave * (target[5] + target[4] * Math.sin(i / 48000 * target[3] * 2 * Math.PI)) * 0.15));
	}
	console.log(`plan=sound.2 candidate=${candidate} sweep_samples=6001 pitch_step_max_cents=${jump.toFixed(3)} unfiltered_peak=${peak.toFixed(6)} modulation_gain_max=${(target[4] + target[5]).toFixed(3)}`);
}
