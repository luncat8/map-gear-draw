// owns: compact brush shape editor — rotating-circle preview, envelope plot, swatches
// edit for: plot gestures, snapping, precision keys, live preview and readouts
const brushEditor = {init: brushEditorInit, refresh: brushEditorRefresh, tick: brushEditorTick};
const brushGraph = {svg: null, preview: null, previewCtx: null, drag: null, snap: true, selected: 0, history: [], brush: null,
	previewWidth: 0, previewHeight: 0, previewSurface: null, previewBrush: null, previewTime: 0,
	previewGear: {x: 0, y: 0, r: 100, angle: 0}, left: 30, width: 300, top: 30, height: 160, axis: 1200};

function brushEditorBrush() {
	return tools.editor();
}

function brushEditorInit() {
	brushGraph.svg = $('brush-plot');
	brushGraph.preview = $('brush-preview');
	brushGraph.previewCtx = brushGraph.preview.getContext('2d');
	new ResizeObserver(brushEditorResize).observe(brushGraph.preview);
	tools.slots.forEach((slot, index) => {
		const button = document.createElement('button');
		button.type = 'button';
		button.className = 'brush-slot';
		button.innerHTML = '<span class="slot-dab"></span><span class="slot-index"></span>';
		button.addEventListener('click', () => tools.selectSlot(index));
		$('brush-slots').append(button);
	});
	$('random-slots').addEventListener('click', tools.randomSlots);
	tools.palette.forEach((color, index) => {
		const button = document.createElement('button');
		button.type = 'button';
		button.className = 'brush-swatch';
		button.dataset.color = index;
		button.style.backgroundColor = color;
		button.setAttribute('aria-label', 'Paint element ' + color);
		button.addEventListener('click', () => brushSwatchPick(index));
		$('brush-swatches').append(button);
	});
	const off = document.createElement('button');
	off.type = 'button';
	off.className = 'brush-swatch off';
	off.textContent = 'Off';
	off.setAttribute('aria-label', 'No paint');
	off.addEventListener('click', () => brushPlotSetColor(null));
	$('brush-swatches').append(off);
	for (const edge of ['soft', 'firm']) $('edge-' + edge).addEventListener('click', () => {
		tools.set('falloff', edge === 'soft' ? 'cone' : 'flat');
		brushEditorRefresh();
	});
	$('snap-mode').addEventListener('click', () => { brushGraph.snap = !brushGraph.snap; brushEditorRefresh(); });
	$('undo-shape').addEventListener('click', brushPlotUndo);
	$('reset-shape').addEventListener('click', () => {
		brushPlotRemember();
		brushEditorBrush().timeline = toolsDefaultTimeline();
		brushEditorRefresh();
	});
	$('add-shape').addEventListener('click', () => { brushPlotRemember(); toolsBrushSplit(brushEditorBrush(), brushGraph.selected); brushEditorRefresh(); });
	$('delete-shape').addEventListener('click', brushPlotRemove);
	brushGraph.svg.addEventListener('pointerdown', brushPlotDown);
	brushGraph.svg.addEventListener('pointermove', brushPlotMove);
	brushGraph.svg.addEventListener('pointerup', brushPlotUp);
	brushGraph.svg.addEventListener('pointercancel', brushPlotCancel);
	brushGraph.svg.addEventListener('keydown', brushPlotKey);
	brushGraph.svg.addEventListener('dblclick', event => {
		const target = event.target.closest('[data-select]');
		if (!target) return;
		brushGraph.selected = Number(target.dataset.select);
		brushPlotRemember();
		toolsBrushSplit(brushEditorBrush(), brushGraph.selected);
		brushEditorRefresh();
	});
	brushEditorResize();
	brushEditorRefresh();
}

function brushEditorResize() {
	const rect = brushGraph.preview.getBoundingClientRect();
	if (!rect.width) return;
	const ratio = Math.min(devicePixelRatio || 1, 2);
	brushGraph.previewWidth = rect.width;
	brushGraph.previewHeight = rect.height;
	brushGraph.preview.width = Math.round(rect.width * ratio);
	brushGraph.preview.height = Math.round(rect.height * ratio);
	brushGraph.previewCtx.setTransform(ratio, 0, 0, ratio, 0, 0);
	brushEditorDrawPreview();
}

// The brush stays in world space while the accumulated ink rotates with the disc.
function brushEditorDrawPreview() {
	const ctx = brushGraph.previewCtx;
	const width = brushGraph.previewWidth;
	const height = brushGraph.previewHeight;
	if (!width || !height) return;
	const brush = brushEditorBrush();
	// rebuild when brush or time continuity breaks; a long gap (hidden panel, paused rAF) snaps forward instead of replaying every missed step
	if (!brushGraph.previewSurface || brushGraph.previewBrush !== brush || tools.elapsed < brushGraph.previewTime || tools.elapsed - brushGraph.previewTime > 1000) {
		brushGraph.previewSurface = ink.createSurface();
		brushGraph.previewBrush = brush;
		brushGraph.previewTime = tools.elapsed;
	}
	const gear = brushGraph.previewGear;
	const step = 1000 / 30;
	while (brushGraph.previewTime + step <= tools.elapsed + 1e-6) {
		brushGraph.previewTime += step;
		gear.angle = brushGraph.previewTime * 0.0009;
		const stamp = toolsStampFor(brush, brushGraph.previewTime);
		if (stamp && stamp.size > 0) ink.paintSurface(brushGraph.previewSurface, gear, 50, 0, stamp);
		ink.fadeSurface(brushGraph.previewSurface);
	}
	gear.angle = tools.elapsed * 0.0009;
	const radius = Math.max(0, Math.min(width, height) / 2 - 12);
	ctx.clearRect(0, 0, width, height);
	ctx.save();
	ctx.translate(width / 2, height / 2);
	ctx.save();
	ctx.rotate(gear.angle);
	ctx.drawImage(ink.surfaceImage(brushGraph.previewSurface), -radius, -radius, radius * 2, radius * 2);
	ctx.restore();
	ctx.strokeStyle = '#657779';
	ctx.lineWidth = 1;
	ctx.beginPath();
	ctx.arc(0, 0, radius, 0, Math.PI * 2);
	ctx.stroke();
	ctx.strokeStyle = '#b4c8c6';
	ctx.globalAlpha = 0.7;
	ctx.beginPath();
	ctx.arc(radius * 0.5, 0, toolsBrushPaintSize(brush) * radius / 200, 0, Math.PI * 2);
	ctx.stroke();
	ctx.restore();
}

function brushEditorRefresh() {
	const brush = brushEditorBrush();
	// undo snapshots belong to one brush; a slot or source switch starts a fresh history
	if (brushGraph.brush !== brush) {
		brushGraph.brush = brush;
		brushGraph.history.length = 0;
	}
	const segments = brush.timeline.segments;
	brushGraph.selected = Math.min(brushGraph.selected, segments.length - 1);
	const edge = brush.falloff === 'flat' ? 'firm' : 'soft';
	for (const name of ['soft', 'firm']) $('edge-' + name).setAttribute('aria-pressed', String(name === edge));
	$('snap-mode').setAttribute('aria-pressed', String(brushGraph.snap));
	$('snap-mode').textContent = brushGraph.snap ? 'Snap' : 'Free';
	$('undo-shape').disabled = !brushGraph.history.length;
	$('delete-shape').disabled = segments.length < 2;
	$('add-shape').disabled = segments.length >= 16 || segments[brushGraph.selected].duration < 100;
	Array.from($('brush-slots').children).forEach((button, index) => {
		const slot = tools.slots[index];
		const label = Math.round(slot.size) + ' px · flow ' + (Math.round(slot.flow * 1000) / 10) + '% · ' + (slot.falloff === 'flat' ? 'firm' : 'soft');
		button.querySelector('.slot-dab').style.backgroundColor = slot.color;
		button.querySelector('.slot-index').textContent = index + 1;
		button.title = label;
		button.setAttribute('aria-label', 'Brush slot ' + (index + 1) + ', ' + label);
		button.setAttribute('aria-pressed', String(index === tools.slot));
	});
	// static brushes have no envelope elements, so the circles pick the ink color and the Off swatch is meaningless
	const animate = brush.animate !== false;
	$('brush-swatches').setAttribute('aria-label', animate ? 'Element color' : 'Ink color');
	Array.from($('brush-swatches').children).forEach((button, index) => {
		const color = index === tools.palette.length ? null : index;
		button.hidden = color === null && !animate;
		button.style.backgroundColor = color === null ? '' : tools.palette[index];
		if (color !== null) button.setAttribute('aria-label', (animate ? 'Paint element ' : 'Set ink color ') + tools.palette[index]);
		const picked = color !== null && (animate ? segments[brushGraph.selected].color === color : brush.color.toLowerCase() === tools.palette[index]);
		button.setAttribute('aria-pressed', String(picked));
	});
	brushPlotDraw();
}

function brushEditorTick() {
	// the envelope panel owns the preview and playhead; skip their per-frame work while hidden
	if ($('envelope-panel').hidden) return;
	brushEditorDrawPreview();
	brushPlotTick();
}

function brushPlotX(time) { return brushGraph.left + time / brushGraph.axis * brushGraph.width; }
function brushPlotY(size) { return brushGraph.top + (100 - size) / 100 * brushGraph.height; }

function brushPlotHandle(kind, index, edge, x, y, label) {
	const size = brushEditorBrush().timeline.segments[index][edge === 'start' ? 'sizeStart' : 'sizeEnd'];
	const aria = kind === 'point' ? 'size in pixels' : 'time in milliseconds';
	const value = kind === 'point' ? size : toolsBrushDuration(brushEditorBrush());
	return '<g class="plot-handle ' + kind + '" tabindex="0" role="slider" aria-label="' + label + ' ' + aria + '" aria-valuemin="0" aria-valuemax="' + (kind === 'point' ? 100 : 30000) + '" aria-valuenow="' + value + '" data-kind="' + kind + '" data-index="' + index + '" data-edge="' + edge + '" transform="translate(' + x + ',' + y + ')"><circle class="hit-target" r="19"/><circle class="handle-dot" r="6"/>' + (kind === 'point' && brushGraph.selected === index ? '<text class="point-value" y="-14" text-anchor="middle">' + size + ' px</text>' : '') + '</g>';
}

function brushPlotDraw() {
	const brush = brushEditorBrush();
	const segments = brush.timeline.segments;
	if (!brushGraph.drag) brushGraph.axis = toolsBrushDuration(brush) * 1.2;
	const focused = document.activeElement?.closest?.('[data-kind]');
	const focusKey = focused ? [focused.dataset.kind, focused.dataset.index, focused.dataset.edge] : null;
	let html = '<defs><pattern id="off-hatch" width="7" height="7" patternUnits="userSpaceOnUse"><path d="M0 7L7 0" stroke="#3a4a4e"/></pattern></defs>';
	html += '<rect class="plot-paper" x="30" y="30" width="300" height="160"/>';
	for (let size = 0; size <= 100; size += 25) html += '<line class="grid-line" x1="30" x2="330" y1="' + brushPlotY(size) + '" y2="' + brushPlotY(size) + '"/><text class="axis-label" x="22" y="' + (brushPlotY(size) + 3) + '" text-anchor="end">' + size + '</text>';
	for (let tick = 0; tick <= 4; tick++) {
		const time = toolsBrushDuration(brush) * tick / 4;
		html += '<line class="grid-line vertical" x1="' + brushPlotX(time) + '" x2="' + brushPlotX(time) + '" y1="30" y2="190"/><text class="axis-label" x="' + brushPlotX(time) + '" y="232" text-anchor="middle">' + Math.round(time) + '</text>';
	}
	let time = 0;
	let handles = '';
	segments.forEach((segment, index) => {
		const x1 = brushPlotX(time);
		const x2 = brushPlotX(time + segment.duration);
		const y1 = brushPlotY(segment.sizeStart);
		const y2 = brushPlotY(segment.sizeEnd);
		const color = segment.color === null ? 'url(#off-hatch)' : tools.palette[segment.color];
		const selected = index === brushGraph.selected ? ' selected' : '';
		const points = segment.color === null ? x1 + ',190 ' + x1 + ',172 ' + x2 + ',172 ' + x2 + ',190' : x1 + ',190 ' + x1 + ',' + y1 + ' ' + x2 + ',' + y2 + ' ' + x2 + ',190';
		html += '<polygon class="size-element' + selected + '" data-select="' + index + '" points="' + points + '" fill="' + color + '"/>';
		html += '<rect class="color-element' + selected + '" data-select="' + index + '" x="' + x1 + '" y="202" width="' + Math.max(1, x2 - x1) + '" height="14" fill="' + color + '"/>';
		if (x2 - x1 > 40) html += '<text class="element-duration" pointer-events="none" x="' + ((x1 + x2) / 2) + '" y="212" text-anchor="middle">' + (segment.color === null ? 'OFF' : segment.duration + ' ms') + '</text>';
		if (segment.color !== null) html += '<line class="curve-line" x1="' + x1 + '" x2="' + x2 + '" y1="' + y1 + '" y2="' + y2 + '"/>';
		if (index === 0) handles += brushPlotHandle('point', index, 'start', x1, y1, 'Element ' + (index + 1) + ' start');
		handles += brushPlotHandle('point', index, 'end', x2, y2, 'Element ' + (index + 1) + ' end');
		time += segment.duration;
	});
	const endX = brushPlotX(time);
	html += '<line class="end-line" x1="' + endX + '" x2="' + endX + '" y1="24" y2="292"/>';
	html += '<g class="loop-cap" data-kind="length" data-index="0" data-edge="" tabindex="0" role="slider" aria-label="Loop length in milliseconds" aria-valuemin="' + (segments.length * 50) + '" aria-valuemax="30000" aria-valuenow="' + time + '" transform="translate(' + endX + ',292)"><rect x="-70" y="-13" width="140" height="29" rx="4"/><text text-anchor="middle" y="5">↔ END ' + time + ' ms</text></g>';
	html += '<line id="brush-playhead" x1="30" x2="30" y1="24" y2="230"/>';
	brushGraph.svg.innerHTML = html + '<g class="point-handles">' + handles + '</g>';
	if (focusKey) brushGraph.svg.querySelector('[data-kind="' + focusKey[0] + '"][data-index="' + focusKey[1] + '"][data-edge="' + focusKey[2] + '"]')?.focus({preventScroll: true});
	const selected = segments[brushGraph.selected];
	$('plot-readout').textContent = selected.duration + ' ms · ' + selected.sizeStart + ' → ' + selected.sizeEnd + ' px · ' + (selected.color === null ? 'off' : tools.palette[selected.color]);
	brushPlotTick();
}

function brushPlotPosition(event) {
	const matrix = brushGraph.svg.getScreenCTM();
	const point = new DOMPoint(event.clientX, event.clientY).matrixTransform(matrix.inverse());
	return {time: Math.max(0, Math.min(toolsBrushDuration(brushEditorBrush()), (point.x - brushGraph.left) / brushGraph.width * brushGraph.axis)),
		size: Math.max(0, Math.min(100, (1 - (point.y - brushGraph.top) / brushGraph.height) * 100)), x: point.x, y: point.y};
}

function brushPlotQuant(value, unit, event) {
	const step = event.altKey || !brushGraph.snap ? 1 : unit === 'time' ? 20 : 5;
	return Math.round(value / step) * step;
}

function brushPlotRemember() {
	brushGraph.history.push(JSON.stringify(brushEditorBrush().timeline));
	if (brushGraph.history.length > 30) brushGraph.history.shift();
}

function brushPlotUndo() {
	const previous = brushGraph.history.pop();
	if (!previous) return;
	brushEditorBrush().timeline = JSON.parse(previous);
	brushEditorRefresh();
}

function brushPlotSetColor(color) {
	brushPlotRemember();
	brushEditorBrush().timeline.segments[brushGraph.selected].color = color;
	brushEditorRefresh();
}

// circles color the selected envelope element; a static brush stamps its own ink color instead
function brushSwatchPick(index) {
	if (brushEditorBrush().animate === false) {
		tools.set('color', tools.palette[index]);
		$('brush-color').value = tools.palette[index];
		brushEditorRefresh();
		return;
	}
	brushPlotSetColor(index);
}

function brushPlotRemove() {
	const brush = brushEditorBrush();
	if (brush.timeline.segments.length < 2) return;
	brushPlotRemember();
	toolsBrushRemove(brush, brushGraph.selected);
	brushGraph.selected = Math.min(brushGraph.selected, brush.timeline.segments.length - 1);
	brushEditorRefresh();
}

function brushPlotDown(event) {
	if (event.button !== 0) return;
	const target = event.target.closest('[data-kind]');
	const position = brushPlotPosition(event);
	const selected = event.target.closest('[data-select]');
	if (selected) brushGraph.selected = Number(selected.dataset.select);
	if (!target) { brushEditorRefresh(); return; }
	event.preventDefault();
	brushPlotRemember();
	target.focus({preventScroll: true});
	const kind = target.dataset.kind;
	const index = Number(target.dataset.index);
	const edge = target.dataset.edge;
	if (kind === 'point') brushGraph.selected = index;
	brushGraph.drag = {kind, index, edge, startX: position.x, startTime: position.time, startSize: position.size,
		total: toolsBrushDuration(brushEditorBrush()), original: JSON.stringify(brushEditorBrush().timeline)};
	brushGraph.svg.setPointerCapture(event.pointerId);
	brushEditorRefresh();
}

function brushPlotMove(event) {
	const drag = brushGraph.drag;
	if (!drag) return;
	const brush = brushEditorBrush();
	const position = brushPlotPosition(event);
	if (drag.kind === 'length') {
		const raw = drag.total + (position.x - drag.startX) / brushGraph.width * brushGraph.axis;
		brush.timeline = JSON.parse(drag.original);
		toolsBrushResize(brush, brushPlotQuant(raw, 'time', event));
	}
	if (drag.kind === 'point') {
		const boundary = drag.edge === 'start' ? drag.index - 1 : drag.index;
		const delta = brushPlotQuant((position.x - drag.startX) / brushGraph.width * brushGraph.axis, 'time', event);
		brush.timeline = JSON.parse(drag.original);
		toolsBrushBoundary(brush, boundary, delta);
		toolsBrushPoint(brush, drag.index, drag.edge, brushPlotQuant(position.size, 'size', event), true);
	}
	brushEditorRefresh();
}

function brushPlotUp() {
	brushGraph.drag = null;
	brushEditorRefresh();
}

function brushPlotCancel() {
	if (!brushGraph.drag) return;
	brushGraph.drag = null;
	brushPlotUndo();
}

function brushPlotKey(event) {
	const target = event.target.closest('[data-kind]');
	if (!target || !['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(event.key)) return;
	event.preventDefault();
	brushPlotRemember();
	const kind = target.dataset.kind;
	const index = Number(target.dataset.index);
	const edge = target.dataset.edge;
	const brush = brushEditorBrush();
	const segment = brush.timeline.segments[index];
	brushGraph.selected = index;
	const direction = ['ArrowLeft', 'ArrowDown'].includes(event.key) ? -1 : 1;
	const timeStep = event.altKey ? 1 : event.shiftKey ? 100 : 10;
	const sizeStep = event.shiftKey ? 10 : 1;
	if (kind === 'length') toolsBrushResize(brush, toolsBrushDuration(brush) + direction * timeStep);
	if (kind === 'point' && ['ArrowUp', 'ArrowDown'].includes(event.key)) toolsBrushPoint(brush, index, edge, segment[edge === 'start' ? 'sizeStart' : 'sizeEnd'] + direction * sizeStep, true);
	if (kind === 'point' && ['ArrowLeft', 'ArrowRight'].includes(event.key)) toolsBrushBoundary(brush, edge === 'start' ? index - 1 : index, direction * timeStep);
	brushEditorRefresh();
}

function brushPlotTick() {
	const brush = brushEditorBrush();
	const time = tools.elapsed % toolsBrushDuration(brush);
	const line = $('brush-playhead');
	if (line) {
		line.setAttribute('x1', brushPlotX(time));
		line.setAttribute('x2', brushPlotX(time));
	}
	$('plot-phase').textContent = Math.round(time) + ' ms · ' + Math.round(toolsBrushPaintSize(brush)) + ' px';
}
