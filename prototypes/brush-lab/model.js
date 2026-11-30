// owns: universal brush presets, shared palette and discrete animation timelines
// edit for: brush schema, randomized defaults and timeline operations
const brushLabModel = {
	colors: ['#e77553', '#e4b95a', '#8fae95', '#7b9dbb', '#ac8cb5', '#c4b6a2'],
	names: ['Ember', 'Marigold', 'Sage', 'Tidal', 'Orchid', 'Limestone'],
	create: labCreate, duration: labDuration, sample: labSample, sizeAt: labSizeAt,
	boundary: labBoundary, resize: labResize, split: labSplit, remove: labRemove
};

function labCreate(random = Math.random) {
	return {
		palette: brushLabModel.colors.slice(),
		brushes: brushLabModel.names.map((name, index) => ({
			id: index + 1, name, size: 16 + Math.floor(random() * 49),
			flow: 25 + Math.floor(random() * 56), edge: random() > 0.5 ? 'soft' : 'firm', color: index,
			timeline: {enabled: true, segments: [{duration: 400, color: index}, {duration: 800, color: null}]}
		}))
	};
}

function labDuration(brush) {
	let total = 0;
	for (const segment of brush.timeline.segments) total += segment.duration;
	return total;
}

// Both manual strokes and Living instances sample this same brush, never a copied settings object.
function labSample(brush, elapsed) {
	if (!brush.timeline.enabled) return brush.color;
	let phase = ((elapsed % labDuration(brush)) + labDuration(brush)) % labDuration(brush);
	for (const segment of brush.timeline.segments) {
		if (phase < segment.duration) return segment.color;
		phase -= segment.duration;
	}
	return brush.color;
}

function labSizeAt(brush, elapsed) {
	if (!brush.timeline.enabled) return brush.size;
	let phase = ((elapsed % labDuration(brush)) + labDuration(brush)) % labDuration(brush);
	for (const segment of brush.timeline.segments) {
		if (phase < segment.duration) {
			if (segment.color === null) return 0;
			const start = segment.sizeStart ?? brush.size;
			return start + ((segment.sizeEnd ?? brush.size) - start) * phase / segment.duration;
		}
		phase -= segment.duration;
	}
	return brush.size;
}

function labBoundary(brush, index, change) {
	const segments = brush.timeline.segments;
	if (index < 0 || index >= segments.length - 1) return;
	const left = segments[index];
	const right = segments[index + 1];
	const delta = Math.max(50 - left.duration, Math.min(right.duration - 50, Math.round(change / 10) * 10));
	left.duration += delta;
	right.duration -= delta;
}

function labResize(brush, duration) {
	const segments = brush.timeline.segments;
	const total = labDuration(brush);
	const target = Math.max(segments.length * 50, Math.min(30000, Math.round(duration / 10) * 10));
	let remaining = target - segments.length * 50;
	const weight = total - segments.length * 50;
	for (let index = 0; index < segments.length; index++) {
		const segment = segments[index];
		const share = index === segments.length - 1 ? remaining : Math.min(remaining, Math.round((weight ? (segment.duration - 50) / weight : 1 / segments.length) * (target - segments.length * 50) / 10) * 10);
		segment.duration = 50 + share;
		remaining -= share;
	}
}

function labSplit(brush, index) {
	const segments = brush.timeline.segments;
	const segment = segments[index];
	if (segment.duration < 100 || segments.length >= 8) return false;
	const duration = Math.floor(segment.duration / 20) * 10;
	segment.duration -= duration;
	segments.splice(index + 1, 0, {duration, color: segment.color === null ? brush.color : null});
	return true;
}

function labRemove(brush, index) {
	const segments = brush.timeline.segments;
	if (segments.length < 2) return false;
	const removed = segments.splice(index, 1)[0];
	segments[Math.min(index, segments.length - 1)].duration += removed.duration;
	return true;
}

if (typeof module !== 'undefined') module.exports = brushLabModel;
