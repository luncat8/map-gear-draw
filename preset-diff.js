// owns: parameter baselines and readable path/value differences for chat
// edit for: comparison scope, transient-state filtering and baseline lifecycle
const presetDiff = {baseline: null, snapshot: presetDiffSnapshot, remember: presetDiffRemember, changes: presetDiffChanges};

function presetDiffSnapshot() {
	const scene = share.snapshot();
	delete scene.v;
	delete scene.settings.tools.active;
	delete scene.settings.tools.slot;
	// Rotation is simulation output, not a parameter edit.
	for (const item of scene.gears.items) delete item.angle;
	return scene;
}

function presetDiffRemember() {
	presetDiff.baseline = presetDiffSnapshot();
}

function presetDiffChanges() {
	if (!presetDiff.baseline) return null;
	return presetDiffValues(presetDiff.baseline, presetDiffSnapshot());
}

function presetDiffValues(before, after, path = '', out = {}) {
	if (Object.is(before, after)) return out;
	const objects = before !== null && after !== null && typeof before === 'object' && typeof after === 'object';
	const arrays = Array.isArray(before) && Array.isArray(after);
	// Resized arrays are copied whole so removals and ordering stay unambiguous.
	if (!objects || Array.isArray(before) !== Array.isArray(after) || arrays && before.length !== after.length) {
		out[path] = after;
		return out;
	}
	if (Object.keys(before).some(key => !Object.hasOwn(after, key))) {
		out[path] = after;
		return out;
	}
	for (const key of Object.keys(after)) {
		const nextPath = arrays ? `${path}[${key}]` : path ? `${path}.${key}` : key;
		presetDiffValues(before[key], after[key], nextPath, out);
	}
	return out;
}

if (typeof module !== 'undefined') module.exports = {presetDiff, presetDiffValues};
