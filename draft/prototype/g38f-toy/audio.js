// owns: synthesized UI/interaction sounds
// edit for: sound character, throttles

class SoundController {
	constructor() {
		this.ctx = null;
		this.enabled = true;
		this.lastTickTime = 0;
	}

	// created lazily: browsers keep the context suspended until first gesture
	init() {
		if (!this.ctx) {
			const Ctx = window.AudioContext || window.webkitAudioContext;
			if (Ctx) this.ctx = new Ctx();
		}
		if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume();
	}

	playGearTick(freq = 1) {
		if (!this.enabled) return;
		const now = performance.now();
		if (now - this.lastTickTime < 60) return;
		this.lastTickTime = now;
		this.init();
		if (!this.ctx) return;

		const osc = this.ctx.createOscillator();
		const gain = this.ctx.createGain();
		const baseFreq = 400 + Math.min(800, Math.abs(freq) * 120);
		osc.type = 'triangle';
		osc.frequency.setValueAtTime(baseFreq, this.ctx.currentTime);
		osc.frequency.exponentialRampToValueAtTime(baseFreq * 0.4, this.ctx.currentTime + 0.04);
		gain.gain.setValueAtTime(0.03, this.ctx.currentTime);
		gain.gain.exponentialRampToValueAtTime(0.0001, this.ctx.currentTime + 0.04);
		osc.connect(gain);
		gain.connect(this.ctx.destination);
		osc.start();
		osc.stop(this.ctx.currentTime + 0.05);
	}

	playMaterialSplash(freqPitch = 1) {
		if (!this.enabled) return;
		this.init();
		if (!this.ctx) return;

		const osc = this.ctx.createOscillator();
		const gain = this.ctx.createGain();
		const f0 = 550 * freqPitch;
		osc.type = 'sine';
		osc.frequency.setValueAtTime(f0, this.ctx.currentTime);
		osc.frequency.exponentialRampToValueAtTime(f0 * 1.8, this.ctx.currentTime + 0.15);
		gain.gain.setValueAtTime(0.06, this.ctx.currentTime);
		gain.gain.exponentialRampToValueAtTime(0.001, this.ctx.currentTime + 0.2);
		osc.connect(gain);
		gain.connect(this.ctx.destination);
		osc.start();
		osc.stop(this.ctx.currentTime + 0.2);
	}

	playSelect() {
		if (!this.enabled) return;
		this.init();
		if (!this.ctx) return;

		const osc = this.ctx.createOscillator();
		const gain = this.ctx.createGain();
		osc.type = 'sine';
		osc.frequency.setValueAtTime(600, this.ctx.currentTime);
		osc.frequency.exponentialRampToValueAtTime(900, this.ctx.currentTime + 0.08);
		gain.gain.setValueAtTime(0.04, this.ctx.currentTime);
		gain.gain.exponentialRampToValueAtTime(0.001, this.ctx.currentTime + 0.09);
		osc.connect(gain);
		gain.connect(this.ctx.destination);
		osc.start();
		osc.stop(this.ctx.currentTime + 0.1);
	}

	playFluxRedistribution() {
		if (!this.enabled) return;
		this.init();
		if (!this.ctx) return;

		const osc = this.ctx.createOscillator();
		const filter = this.ctx.createBiquadFilter();
		const gain = this.ctx.createGain();
		osc.type = 'sawtooth';
		osc.frequency.setValueAtTime(220, this.ctx.currentTime);
		filter.type = 'lowpass';
		filter.frequency.setValueAtTime(400, this.ctx.currentTime);
		filter.frequency.exponentialRampToValueAtTime(1200, this.ctx.currentTime + 0.3);
		gain.gain.setValueAtTime(0.02, this.ctx.currentTime);
		gain.gain.exponentialRampToValueAtTime(0.0001, this.ctx.currentTime + 0.3);
		osc.connect(filter);
		filter.connect(gain);
		gain.connect(this.ctx.destination);
		osc.start();
		osc.stop(this.ctx.currentTime + 0.32);
	}
}

const sound = new SoundController();
