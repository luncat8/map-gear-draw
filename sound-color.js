// owns: active-material audio summaries, color/activity history and color-drone mapping
// edit for: material sampling, concentric aggregation and color instrument targets
const soundColor = {reset: soundColorReset, sample: soundColorSample, targets: soundColorTargets};
const soundColorRaw = new Float64Array(128 * 4);
const soundColorPrevious = new Float64Array(128 * 4);
const soundColorGroups = new Float64Array(128 * 5);
const soundColorActivity = new Float64Array(128);
const soundColorParents = new Int32Array(128);
const soundColorCounts = new Int32Array(128);
const soundColorItems = [];
let soundColorSampledAt = -Infinity;
let soundColorMaterial = '';

function soundColorReset() {
	soundColorSampledAt = -Infinity;
	soundColorItems.length = 0;
	soundColorPrevious.fill(0);
	soundColorActivity.fill(0);
	soundColorGroups.fill(0);
}

function soundColorRoot(index) {
	while (soundColorParents[index] !== index) index = soundColorParents[index];
	return index;
}

function soundColorLayoutChanged() {
	if (soundColorMaterial !== particles.mode || soundColorItems.length !== gears.items.length) return true;
	for (let i = 0; i < gears.items.length; i++) if (soundColorItems[i] !== gears.items[i]) return true;
	return false;
}

function soundColorSample(now) {
	if (soundColorLayoutChanged()) soundColorReset();
	if (now - soundColorSampledAt < 0.1) return;
	const first = soundColorSampledAt === -Infinity;
	const dt = first ? 0.1 : Math.max(0.01, Math.min(0.5, now - soundColorSampledAt));
	soundColorMaterial = particles.mode;
	if (particles.mode === 'off') ink.summarize(gears.items, soundColorRaw);
	else particles.summarize(gears.items, soundColorRaw);
	soundColorSampledAt = now;
	soundColorItems.length = gears.items.length;
	soundColorGroups.fill(0);
	soundColorCounts.fill(0);
	for (let i = 0; i < gears.items.length; i++) {
		soundColorItems[i] = gears.items[i];
		soundColorParents[i] = i;
	}
	for (let i = 0; i < gears.edges.length; i++) {
		const edge = gears.edges[i];
		if (edge.kind !== 'concentric') continue;
		const a = gears.items.indexOf(edge.a), b = gears.items.indexOf(edge.b);
		if (a >= 0 && b >= 0) soundColorParents[soundColorRoot(b)] = soundColorRoot(a);
	}
	for (let i = 0; i < gears.items.length; i++) {
		const root = soundColorRoot(i);
		let delta = 0;
		for (let channel = 0; channel < 4; channel++) {
			const offset = i * 4 + channel;
			const value = soundColorRaw[offset];
			delta += Math.abs(value - soundColorPrevious[offset]);
			soundColorPrevious[offset] = value;
			soundColorGroups[root * 5 + channel] += value;
		}
		soundColorActivity[i] = Math.max(first ? 0 : Math.min(1, delta / dt * 0.25), soundColorActivity[i] * Math.exp(-5 * dt));
		soundColorGroups[root * 5 + 4] = Math.max(soundColorGroups[root * 5 + 4], soundColorActivity[i]);
		soundColorCounts[root]++;
	}
	for (let i = 0; i < gears.items.length; i++) {
		if (!soundColorCounts[i]) continue;
		for (let channel = 0; channel < 4; channel++) soundColorGroups[i * 5 + channel] /= soundColorCounts[i];
	}
}

function soundColorMap(r, g, b, amount, activity, out) {
	const sum = r + g + b;
	const high = Math.max(r, g, b);
	const saturation = high > 0 ? (high - Math.min(r, g, b)) / high : 0;
	const depth = 0.04 + 0.32 * activity;
	out[0] = 110;
	out[1] = sum > 0 ? 220 + (900 * g + 1900 * b) / sum : 1150;
	out[2] = 0.1 + 0.65 * saturation;
	out[3] = 0.35 + 5.65 * activity;
	out[4] = depth;
	out[5] = 1 - depth;
	out[6] = Math.sqrt(Math.max(0, Math.min(1, amount * 2)));
	return out;
}

function soundColorTargets(edge, out) {
	const a = soundColorItems.indexOf(edge.a), b = soundColorItems.indexOf(edge.b);
	if (a < 0 || b < 0) return soundColorMap(0, 0, 0, 0, 0, out);
	const left = soundColorRoot(a) * 5, right = soundColorRoot(b) * 5;
	return soundColorMap((soundColorGroups[left] + soundColorGroups[right]) * 0.5,
		(soundColorGroups[left + 1] + soundColorGroups[right + 1]) * 0.5,
		(soundColorGroups[left + 2] + soundColorGroups[right + 2]) * 0.5,
		(soundColorGroups[left + 3] + soundColorGroups[right + 3]) * 0.5,
		Math.max(soundColorGroups[left + 4], soundColorGroups[right + 4]), out);
}

if (typeof module !== 'undefined') module.exports = {soundColor, soundColorMap};
