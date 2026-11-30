// owns: per-study brush geometry, direct-edit operations and pencil resampling
// edit for: ramp/envelope defaults, time bounds and curve sampling
const shapeProfiles = {create: shapeCreate, resize: shapeResize, boundary: shapeBoundary, point: shapePoint, pencil: shapePencil, split: shapeSplit};

function shapeCreate(color, study) {
	if (study === 'pencil') {
		const sizes = [15, 25, 50, 85, 70, 40, 25, 35, 65, 80, 45, 20, 10];
		return {enabled: true, segments: sizes.slice(0, -1).map((size, index) => ({duration: 100, sizeStart: size, sizeEnd: sizes[index + 1], color: index < 6 ? color : (color + 2) % 6}))};
	}
	if (study === 'envelope') return {enabled: true, segments: [
		{duration: 400, sizeStart: 10, sizeEnd: 80, color},
		{duration: 300, sizeStart: 80, sizeEnd: 30, color: (color + 1) % 6},
		{duration: 300, sizeStart: 30, sizeEnd: 65, color: (color + 2) % 6},
		{duration: 200, sizeStart: 65, sizeEnd: 10, color}
	]};
	return {enabled: true, segments: [
		{duration: 400, sizeStart: 15, sizeEnd: 80, color},
		{duration: 400, sizeStart: 60, sizeEnd: 60, color: (color + 1) % 6},
		{duration: 200, sizeStart: 70, sizeEnd: 10, color: (color + 2) % 6},
		{duration: 200, sizeStart: 0, sizeEnd: 0, color: null}
	]};
}

function shapeResize(brush, target) {
	const segments = brush.timeline.segments;
	const total = segments.reduce((sum, segment) => sum + segment.duration, 0);
	target = Math.max(segments.length * 50, Math.min(30000, Math.round(target)));
	let remaining = target - segments.length * 50;
	const spare = remaining;
	const weight = total - segments.length * 50;
	segments.forEach((segment, index) => {
		const share = index === segments.length - 1 ? remaining : Math.min(remaining, Math.round((weight ? (segment.duration - 50) / weight : 1 / segments.length) * spare));
		segment.duration = 50 + share;
		remaining -= share;
	});
}

function shapeBoundary(brush, index, delta) {
	const segments = brush.timeline.segments;
	if (index < 0 || index >= segments.length - 1) return;
	const change = Math.max(50 - segments[index].duration, Math.min(segments[index + 1].duration - 50, Math.round(delta)));
	segments[index].duration += change;
	segments[index + 1].duration -= change;
}

function shapePoint(brush, index, edge, size, linked) {
	const segments = brush.timeline.segments;
	size = Math.max(0, Math.min(100, Math.round(size)));
	segments[index][edge === 'start' ? 'sizeStart' : 'sizeEnd'] = size;
	if (!linked) return;
	if (edge === 'start' && index > 0) segments[index - 1].sizeEnd = size;
	if (edge === 'end' && index < segments.length - 1) segments[index + 1].sizeStart = size;
}

// Resample the swept X interval, not pointer-event frequency; right-to-left strokes work identically.
function shapePencil(brush, fromTime, fromSize, toTime, toSize, color) {
	const segments = brush.timeline.segments;
	const left = Math.min(fromTime, toTime);
	const right = Math.max(fromTime, toTime);
	let elapsed = 0;
	for (let index = 0; index <= segments.length; index++) {
		if (elapsed >= left && elapsed <= right) {
			const ratio = toTime === fromTime ? 1 : (elapsed - fromTime) / (toTime - fromTime);
			const size = Math.max(0, Math.min(100, Math.round(fromSize + (toSize - fromSize) * ratio)));
			if (index > 0) segments[index - 1].sizeEnd = size;
			if (index < segments.length) segments[index].sizeStart = size;
		}
		if (index < segments.length) {
			const overlaps = left === right ? elapsed <= left && elapsed + segments[index].duration > left : elapsed < right && elapsed + segments[index].duration > left;
			if (overlaps) segments[index].color = color;
			elapsed += segments[index].duration;
		}
	}
}

function shapeSplit(brush, index) {
	const segments = brush.timeline.segments;
	const segment = segments[index];
	if (segments.length >= 16 || segment.duration < 100) return;
	const duration = Math.floor(segment.duration / 2);
	const mid = (segment.sizeStart + segment.sizeEnd) / 2;
	segments.splice(index + 1, 0, {...segment, duration: segment.duration - duration, sizeStart: mid});
	segment.duration = duration;
	segment.sizeEnd = mid;
}

if (typeof module !== 'undefined') module.exports = shapeProfiles;
