// owns: SVG direct-manipulation size/time elements and pencil gestures
// edit for: geometry, handles, snapping, precision keys and playhead
const shapePlot = {init: shapePlotInit, draw: shapePlotDraw, tick: shapePlotTick};
const shapeGraph = {svg: null, drag: null, axis: 1440, left: 48, width: 500, top: 38, height: 180};

function shapePlotInit() {
	shapeGraph.svg = lab$('shape-plot');
	shapeGraph.svg.addEventListener('pointerdown', shapePlotDown);
	shapeGraph.svg.addEventListener('pointermove', shapePlotMove);
	shapeGraph.svg.addEventListener('pointerup', shapePlotUp);
	shapeGraph.svg.addEventListener('pointercancel', shapePlotCancel);
	shapeGraph.svg.addEventListener('keydown', shapePlotKey);
	shapeGraph.svg.addEventListener('dblclick', event => {
		if (shapeShell.study !== 'envelope') return;
		const target = event.target.closest('[data-select]');
		if (!target) return;
		shapeShell.selected = Number(target.dataset.select);
		shapeRemember(); shapeSplit(labCurrentBrush(), shapeShell.selected); shapeEditorRefresh();
	});
}

function shapeX(time) { return shapeGraph.left + time / shapeGraph.axis * shapeGraph.width; }
function shapeY(size) { return shapeGraph.top + (100 - size) / 100 * shapeGraph.height; }

function shapeHandle(kind, index, edge, x, y, label) {
	const size = kind === 'point' ? labCurrentBrush().timeline.segments[index][edge === 'start' ? 'sizeStart' : 'sizeEnd'] : null;
	const aria = kind === 'point' ? 'size in pixels' : 'time in milliseconds';
	const brush = labCurrentBrush();
	let time = 0;
	for (let i = 0; i <= index; i++) time += brush.timeline.segments[i].duration;
	const value = kind === 'point' ? size : kind === 'length' ? brushLabModel.duration(brush) : time;
	return '<g class="plot-handle ' + kind + '" tabindex="0" role="slider" aria-label="' + label + ' ' + aria + '" aria-valuemin="0" aria-valuemax="' + (kind === 'point' ? 100 : 30000) + '" aria-valuenow="' + value + '" data-kind="' + kind + '" data-index="' + index + '" data-edge="' + edge + '" transform="translate(' + x + ',' + y + ')"><circle class="hit-target" r="19"/><circle class="handle-dot" r="6"/>' + (kind === 'point' && shapeShell.selected === index ? '<text class="point-value" y="-14" text-anchor="middle">' + size + ' px</text>' : '') + '</g>';
}

function shapePlotDraw() {
	const brush = labCurrentBrush(); const segments = brush.timeline.segments;
	if (!shapeGraph.drag) shapeGraph.axis = brushLabModel.duration(brush) * 1.2;
	const focused = document.activeElement?.closest?.('[data-kind]');
	const focusKey = focused ? [focused.dataset.kind, focused.dataset.index, focused.dataset.edge] : null;
	let html = '<defs><pattern id="off-hatch" width="7" height="7" patternUnits="userSpaceOnUse"><path d="M0 7L7 0" stroke="var(--line)"/></pattern></defs><rect class="plot-paper" x="48" y="38" width="500" height="180"/>';
	for (let size = 0; size <= 100; size += 25) html += '<line class="grid-line" x1="48" x2="548" y1="' + shapeY(size) + '" y2="' + shapeY(size) + '"/><text class="axis-label" x="36" y="' + (shapeY(size) + 3) + '" text-anchor="end">' + size + '</text>';
	html += '<text class="axis-title" x="48" y="18">SIZE / PX</text><text class="axis-title" x="548" y="18" text-anchor="end">TIME →</text>';
	for (let tick = 0; tick <= 4; tick++) {
		const time = brushLabModel.duration(brush) * tick / 4;
		html += '<line class="grid-line vertical" x1="' + shapeX(time) + '" x2="' + shapeX(time) + '" y1="38" y2="218"/><text class="axis-label" x="' + shapeX(time) + '" y="265" text-anchor="middle">' + Math.round(time) + '</text>';
	}
	let time = 0; let handles = '';
	segments.forEach((segment, index) => {
		const x1 = shapeX(time); const x2 = shapeX(time + segment.duration);
		const y1 = shapeY(segment.sizeStart); const y2 = shapeY(segment.sizeEnd);
		const color = segment.color === null ? 'url(#off-hatch)' : labSession.data.palette[segment.color];
		const selected = index === shapeShell.selected ? ' selected' : '';
		const points = segment.color === null ? x1 + ',218 ' + x1 + ',200 ' + x2 + ',200 ' + x2 + ',218' : x1 + ',218 ' + x1 + ',' + y1 + ' ' + x2 + ',' + y2 + ' ' + x2 + ',218';
		html += '<polygon class="size-element' + selected + '" data-select="' + index + '" points="' + points + '" fill="' + color + '"/>';
		html += '<rect class="color-element' + selected + '" data-select="' + index + '" x="' + x1 + '" y="230" width="' + Math.max(1, x2 - x1) + '" height="14" fill="' + color + '"/>';
		if (x2 - x1 > 55) html += '<text class="element-duration" pointer-events="none" x="' + ((x1 + x2) / 2) + '" y="240" text-anchor="middle">' + (segment.color === null ? 'OFF' : segment.duration + ' ms') + '</text>';
		if (shapeShell.study === 'pencil' && shapeShell.pencil) html += '<circle class="sample-dot" cx="' + x1 + '" cy="' + y1 + '" r="3"/>';
		if (segment.color !== null) html += '<line class="curve-line" x1="' + x1 + '" x2="' + x2 + '" y1="' + y1 + '" y2="' + y2 + '"/>';
		if (shapeShell.study === 'ramps' || index === 0) handles += shapeHandle('point', index, 'start', x1, y1, 'Element ' + (index + 1) + ' start');
		handles += shapeHandle('point', index, 'end', x2, y2, 'Element ' + (index + 1) + ' end');
		if (shapeShell.study === 'ramps' && index < segments.length - 1) handles += shapeHandle('boundary', index, '', x2, 237, 'Divider ' + (index + 1));
		time += segment.duration;
	});
	const endX = shapeX(time);
	html += '<line class="end-line" x1="' + endX + '" x2="' + endX + '" y1="30" y2="298"/>';
	html += '<g class="loop-cap" data-kind="length" data-index="0" data-edge="" tabindex="0" role="slider" aria-label="Loop length in milliseconds" aria-valuemin="' + (segments.length * 50) + '" aria-valuemax="30000" aria-valuenow="' + time + '" transform="translate(' + endX + ',295)"><rect x="-70" y="-13" width="140" height="29" rx="4"/><text text-anchor="middle" y="5">↔ END ' + time + ' ms</text></g>';
	html += '<line id="shape-playhead" x1="48" x2="48" y1="30" y2="247"/>';
	const hideHandles = shapeShell.study === 'pencil' && shapeShell.pencil;
	shapeGraph.svg.innerHTML = html + '<g class="point-handles"' + (hideHandles ? ' visibility="hidden"' : '') + '>' + handles + '</g>';
	shapeGraph.svg.classList.toggle('pencil-active', hideHandles);
	if (focusKey) shapeGraph.svg.querySelector('[data-kind="' + focusKey[0] + '"][data-index="' + focusKey[1] + '"][data-edge="' + focusKey[2] + '"]')?.focus({preventScroll: true});
	const selected = segments[shapeShell.selected];
	lab$('plot-readout').textContent = selected.duration + ' ms · ' + selected.sizeStart + ' → ' + selected.sizeEnd + ' px · ' + (selected.color === null ? 'off' : brushLabModel.names[selected.color]);
	shapePlotTick();
}

function shapePlotPosition(event) {
	const matrix = shapeGraph.svg.getScreenCTM();
	const point = new DOMPoint(event.clientX, event.clientY).matrixTransform(matrix.inverse());
	return {time: Math.max(0, Math.min(brushLabModel.duration(labCurrentBrush()), (point.x - shapeGraph.left) / shapeGraph.width * shapeGraph.axis)), size: Math.max(0, Math.min(100, (1 - (point.y - shapeGraph.top) / shapeGraph.height) * 100)), x: point.x, y: point.y};
}

function shapeQuant(value, unit, event) {
	const step = event.altKey || !shapeShell.snap ? 1 : unit === 'time' ? 20 : 5;
	return Math.round(value / step) * step;
}

function shapePlotDown(event) {
	if (event.button !== 0) return;
	const target = event.target.closest('[data-kind]'); const position = shapePlotPosition(event);
	const selected = event.target.closest('[data-select]');
	if (selected) shapeShell.selected = Number(selected.dataset.select);
	if (!target && !(shapeShell.study === 'pencil' && shapeShell.pencil && position.y >= 38 && position.y <= 218)) { shapeEditorRefresh(); return; }
	event.preventDefault(); shapeRemember();
	target?.focus({preventScroll: true});
	const kind = target?.dataset.kind || 'pencil';
	const index = Number(target?.dataset.index || 0); const edge = target?.dataset.edge || '';
	if (kind === 'point' || kind === 'boundary') shapeShell.selected = index;
	shapeGraph.drag = {kind, index, edge, startX: position.x, startTime: position.time, startSize: position.size, total: brushLabModel.duration(labCurrentBrush()), original: JSON.stringify(labCurrentBrush().timeline)};
	if (kind === 'pencil') {
		let nearest = 0; let distance = Infinity; let time = 0;
		for (const segment of labCurrentBrush().timeline.segments) {
			if (Math.abs(time - position.time) < distance) { nearest = time; distance = Math.abs(time - position.time); }
			time += segment.duration;
		}
		if (Math.abs(time - position.time) < distance) nearest = time;
		shapeGraph.drag.startTime = nearest;
		shapePencil(labCurrentBrush(), nearest, shapeQuant(position.size, 'size', event), nearest, shapeQuant(position.size, 'size', event), shapeShell.color);
	}
	shapeGraph.svg.setPointerCapture(event.pointerId);
	shapeEditorRefresh();
}

function shapePlotMove(event) {
	const drag = shapeGraph.drag;
	if (!drag) return;
	const brush = labCurrentBrush(); const position = shapePlotPosition(event);
	if (drag.kind === 'length') {
		const raw = drag.total + (position.x - drag.startX) / shapeGraph.width * shapeGraph.axis;
		brush.timeline = JSON.parse(drag.original);
		shapeResize(brush, shapeQuant(raw, 'time', event));
		labSession.profiles[shapeShell.study][labSession.brush] = brush.timeline;
	}
	if (drag.kind === 'boundary' || (drag.kind === 'point' && shapeShell.study !== 'ramps')) {
		const boundary = drag.kind === 'boundary' ? drag.index : drag.edge === 'start' ? drag.index - 1 : drag.index;
		const delta = shapeQuant((position.x - drag.startX) / shapeGraph.width * shapeGraph.axis, 'time', event);
		brush.timeline = JSON.parse(drag.original);
		shapeBoundary(brush, boundary, delta);
		labSession.profiles[shapeShell.study][labSession.brush] = brush.timeline;
	}
	if (drag.kind === 'point') shapePoint(brush, drag.index, drag.edge, shapeQuant(position.size, 'size', event), shapeShell.study !== 'ramps');
	if (drag.kind === 'pencil') {
		const time = shapeQuant(position.time, 'time', event); const size = shapeQuant(position.size, 'size', event);
		shapePencil(brush, drag.startTime, drag.startSize, time, size, shapeShell.color);
		drag.startTime = time; drag.startSize = size;
	}
	shapeEditorRefresh();
}

function shapePlotUp() {
	shapeGraph.drag = null; shapeEditorRefresh();
}

function shapePlotCancel() {
	if (!shapeGraph.drag) return;
	shapeGraph.drag = null; shapeUndo();
}

function shapePlotKey(event) {
	const target = event.target.closest('[data-kind]');
	if (!target || !['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(event.key)) return;
	event.preventDefault(); shapeRemember();
	const kind = target.dataset.kind; const index = Number(target.dataset.index); const edge = target.dataset.edge;
	const brush = labCurrentBrush(); const segment = brush.timeline.segments[index];
	shapeShell.selected = index;
	const direction = ['ArrowLeft', 'ArrowDown'].includes(event.key) ? -1 : 1;
	const timeStep = event.altKey ? 1 : event.shiftKey ? 100 : 10;
	const sizeStep = event.shiftKey ? 10 : 1;
	if (kind === 'length') shapeResize(brush, brushLabModel.duration(brush) + direction * timeStep);
	if (kind === 'boundary') shapeBoundary(brush, index, direction * timeStep);
	if (kind === 'point' && ['ArrowUp', 'ArrowDown'].includes(event.key)) shapePoint(brush, index, edge, segment[edge === 'start' ? 'sizeStart' : 'sizeEnd'] + direction * sizeStep, shapeShell.study !== 'ramps');
	if (kind === 'point' && ['ArrowLeft', 'ArrowRight'].includes(event.key) && shapeShell.study !== 'ramps') shapeBoundary(brush, edge === 'start' ? index - 1 : index, direction * timeStep);
	shapeEditorRefresh();
}

function shapePlotTick() {
	const brush = labCurrentBrush();
	const time = labSession.elapsed % brushLabModel.duration(brush);
	const line = lab$('shape-playhead');
	if (line) { line.setAttribute('x1', shapeX(time)); line.setAttribute('x2', shapeX(time)); }
	lab$('live-sample').textContent = Math.round(time) + ' ms / ' + Math.round(brushLabModel.sizeAt(brush, time)) + ' px';
}
