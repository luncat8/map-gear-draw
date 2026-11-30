// owns: brush library, palette, timeline interactions and design switching
// edit for: brush editing UI and accessible boundary manipulation
const labEditor = {init: labEditorInit, refresh: labEditorRefresh, tick: labEditorTick};
const labUI = {phase: 0, noticeTimer: 0, drag: null, lastReadout: -1};

function labCurrentBrush() {
	return labSession.data.brushes[labSession.brush];
}

function labEditorInit() {
	labSession.data.brushes.forEach((brush, index) => {
		const button = document.createElement('button');
		button.className = 'brush-slot';
		button.innerHTML = '<span class="brush-dab"></span><span class="slot-text"><span></span><small></small></span><span class="slot-number"></span>';
		button.addEventListener('click', () => {
			labSession.brush = index;
			labUI.phase = 0;
			labEditorRefresh();
		});
		lab$('brush-slots').append(button);
	});
	labSession.data.palette.forEach((color, index) => {
		const input = document.createElement('input');
		input.type = 'color';
		input.className = 'palette-color';
		input.value = color;
		input.setAttribute('aria-label', 'Edit palette color ' + (index + 1));
		input.addEventListener('input', () => {
			labSession.data.palette[index] = input.value;
			labEditorRefresh();
		});
		lab$('palette-swatches').append(input);
		lab$('base-color').add(new Option(brushLabModel.names[index], index));
		lab$('zone-color').add(new Option(brushLabModel.names[index], index));
	});
	lab$('zone-color').add(new Option('Off / no paint', 'off'), 0);
	for (const key of ['size', 'flow']) lab$('brush-' + key).addEventListener('input', event => {
		labCurrentBrush()[key] = Number(event.target.value);
		labEditorRefresh(false);
	});
	for (const edge of ['soft', 'firm']) lab$('edge-' + edge).addEventListener('click', () => {
		labCurrentBrush().edge = edge;
		labEditorRefresh(false);
	});
	lab$('base-color').addEventListener('change', event => {
		const brush = labCurrentBrush();
		brush.color = Number(event.target.value);
		labEditorRefresh();
	});
	lab$('animation-enabled').addEventListener('change', event => {
		labCurrentBrush().timeline.enabled = event.target.checked;
		labEditorRefresh();
	});
	lab$('zone-color').addEventListener('change', event => {
		labCurrentBrush().timeline.segments[labUI.phase].color = event.target.value === 'off' ? null : Number(event.target.value);
		labEditorRefresh();
	});
	lab$('zone-duration').addEventListener('change', labSetZoneDuration);
	lab$('loop-duration').addEventListener('change', event => {
		if (!event.target.value || !Number.isFinite(event.target.valueAsNumber)) return labEditorRefresh();
		brushLabModel.resize(labCurrentBrush(), event.target.valueAsNumber);
		labEditorRefresh();
	});
	lab$('split-zone').addEventListener('click', () => {
		if (brushLabModel.split(labCurrentBrush(), labUI.phase)) labUI.phase++;
		labEditorRefresh();
	});
	lab$('remove-zone').addEventListener('click', () => {
		brushLabModel.remove(labCurrentBrush(), labUI.phase);
		labUI.phase = Math.min(labUI.phase, labCurrentBrush().timeline.segments.length - 1);
		labEditorRefresh();
	});
	lab$('randomize-brushes').addEventListener('click', () => {
		const fresh = brushLabModel.create();
		labSession.data.brushes.forEach((brush, index) => {
			brush.size = fresh.brushes[index].size;
			brush.flow = fresh.brushes[index].flow;
			brush.edge = fresh.brushes[index].edge;
		});
		labEditorRefresh();
		labNotice('Six fresh textures. Your colors and rhythms stay intact.');
	});
	document.querySelectorAll('[data-design-choice]').forEach(button => button.addEventListener('click', () => labChooseDesign(button.dataset.designChoice)));
	lab$('export-brushes').addEventListener('click', labExport);
	lab$('timeline-handles').addEventListener('pointerdown', labBeginBoundary);
	lab$('timeline-handles').addEventListener('pointermove', labMoveBoundary);
	lab$('timeline-handles').addEventListener('pointerup', labEndBoundary);
	lab$('timeline-handles').addEventListener('pointercancel', labEndBoundary);
	lab$('timeline-handles').addEventListener('keydown', labKeyBoundary);
	const design = new URLSearchParams(location.search).get('design');
	labChooseDesign(['atelier', 'console', 'folio'].includes(design) ? design : 'atelier');
	labEditorRefresh();
}

function labSetZoneDuration(event) {
	const brush = labCurrentBrush();
	const segment = brush.timeline.segments[labUI.phase];
	const available = 30000 - brushLabModel.duration(brush) + segment.duration;
	if (event.target.value && Number.isFinite(event.target.valueAsNumber)) segment.duration = Math.max(50, Math.min(available, Math.round(event.target.valueAsNumber / 10) * 10));
	labEditorRefresh();
}

function labChooseDesign(design) {
	document.body.dataset.design = design;
	labStage.theme();
	document.querySelectorAll('[data-design-choice]').forEach(button => button.setAttribute('aria-pressed', button.dataset.designChoice === design));
	const descriptions = {atelier: '01 — Atelier · Everything in its own place.', console: '02 — Console · Compose your rhythm beneath the canvas.', folio: '03 — Folio · A shelf of brushes, a page of possibilities.'};
	lab$('design-description').textContent = descriptions[design];
	// file:// has an opaque origin in some browsers; layout selection does not depend on history support.
	if (location.protocol !== 'file:') history.replaceState(null, '', '?design=' + design);
}

function labEditorRefresh(rebuild = true) {
	const brush = labCurrentBrush();
	const palette = labSession.data.palette;
	const buttons = lab$('brush-slots').children;
	labSession.data.brushes.forEach((preset, index) => {
		const button = buttons[index];
		button.classList.toggle('soft', preset.edge === 'soft');
		button.style.setProperty('--brush-color', palette[preset.color]);
		button.setAttribute('aria-pressed', index === labSession.brush);
		button.setAttribute('aria-label', preset.name + ', brush ' + (index + 1));
		button.querySelector('.slot-text > span').textContent = preset.name;
		button.querySelector('small').textContent = preset.size + ' px / ' + preset.edge;
		button.querySelector('.slot-number').textContent = '0' + (index + 1);
	});
	lab$('editor-name').innerHTML = brush.name + ' <span>0' + brush.id + '</span>';
	for (const key of ['size', 'flow']) {
		lab$('brush-' + key).value = brush[key];
		lab$(key + '-value').textContent = brush[key] + (key === 'size' ? ' px' : '%');
	}
	lab$('edge-soft').setAttribute('aria-pressed', brush.edge === 'soft');
	lab$('edge-firm').setAttribute('aria-pressed', brush.edge === 'firm');
	lab$('base-color').value = brush.color;
	lab$('animation-enabled').checked = brush.timeline.enabled;
	document.querySelector('.animation-section').classList.toggle('disabled', !brush.timeline.enabled);
	lab$('preview-caption').textContent = brush.edge.toUpperCase() + ' / ' + brush.size + ' PX';
	labPaintPreview(brush);
	let linked = 0;
	for (const source of labStage.sources) if (source.brushId === brush.id) linked++;
	lab$('linked-count').textContent = 'Used by manual brush + ' + linked + ' Living source' + (linked === 1 ? '' : 's');
	if (rebuild) labBuildTimeline();
	labUpdateTimeline();
	labUI.lastReadout = -1;
}

function labPaintPreview(brush) {
	const canvas = lab$('brush-preview');
	const ctx = canvas.getContext('2d');
	ctx.clearRect(0, 0, canvas.width, canvas.height);
	ctx.fillStyle = labSession.data.palette[brush.color];
	ctx.globalAlpha = brush.flow / 400;
	ctx.filter = brush.edge === 'soft' ? 'blur(5px)' : 'none';
	for (let step = 0; step < 100; step++) {
		const x = 55 + step * 4.9;
		const y = 77 - Math.sin(step / 99 * Math.PI * 2) * 22;
		ctx.beginPath();
		ctx.arc(x, y, brush.size * .5, 0, Math.PI * 2);
		ctx.fill();
	}
	ctx.filter = 'none';
	ctx.globalAlpha = 1;
}

function labBuildTimeline() {
	const brush = labCurrentBrush();
	lab$('timeline-zones').replaceChildren();
	lab$('timeline-handles').replaceChildren();
	brush.timeline.segments.forEach((segment, index) => {
		const zone = document.createElement('button');
		zone.className = 'zone';
		zone.addEventListener('click', () => {
			labUI.phase = index;
			labUpdateTimeline();
		});
		lab$('timeline-zones').append(zone);
		if (index === brush.timeline.segments.length - 1) return;
		const handle = document.createElement('button');
		handle.className = 'timeline-handle';
		handle.dataset.boundary = index;
		handle.setAttribute('role', 'slider');
		handle.setAttribute('aria-label', 'Boundary ' + (index + 1) + ' time in milliseconds');
		handle.setAttribute('aria-orientation', 'horizontal');
		lab$('timeline-handles').append(handle);
	});
}

function labUpdateTimeline() {
	const brush = labCurrentBrush();
	const segments = brush.timeline.segments;
	const total = brushLabModel.duration(brush);
	let elapsed = 0;
	segments.forEach((segment, index) => {
		const zone = lab$('timeline-zones').children[index];
		zone.style.width = (segment.duration / total * 100) + '%';
		zone.style.setProperty('--zone-color', segment.color === null ? 'var(--off)' : labSession.data.palette[segment.color]);
		zone.style.backgroundColor = segment.color === null ? '' : labSession.data.palette[segment.color];
		zone.classList.toggle('off', segment.color === null);
		zone.setAttribute('aria-pressed', index === labUI.phase);
		zone.setAttribute('aria-label', 'Zone ' + (index + 1) + ', ' + segment.duration + ' ms, ' + (segment.color === null ? 'off' : brushLabModel.names[segment.color]));
		zone.textContent = segment.color === null ? 'OFF' : segment.duration + ' ms';
		const handle = lab$('timeline-handles').children[index];
		if (handle) {
			handle.style.left = ((elapsed + segment.duration) / total * 100) + '%';
			handle.setAttribute('aria-valuemin', elapsed + 50);
			handle.setAttribute('aria-valuemax', elapsed + segment.duration + segments[index + 1].duration - 50);
			handle.setAttribute('aria-valuenow', elapsed + segment.duration);
			handle.setAttribute('aria-valuetext', (elapsed + segment.duration) + ' milliseconds');
		}
		elapsed += segment.duration;
	});
	const selected = segments[labUI.phase];
	lab$('zone-label').textContent = 'ZONE 0' + (labUI.phase + 1);
	lab$('zone-duration').value = selected.duration;
	lab$('zone-duration').max = 30000 - total + selected.duration;
	lab$('zone-color').value = selected.color === null ? 'off' : selected.color;
	lab$('loop-duration').value = total;
	lab$('loop-duration').min = segments.length * 50;
	lab$('timeline-total').textContent = total.toLocaleString('en') + ' ms';
	lab$('rhythm-summary').textContent = brush.timeline.enabled ? segments.map(segment => segment.duration + ' ms ' + (segment.color === null ? 'off' : 'on')).join(' · ') : 'Continuous base color · rhythm bypassed';
	lab$('rhythm-summary').title = lab$('rhythm-summary').textContent;
	lab$('remove-zone').disabled = segments.length === 1;
	lab$('split-zone').disabled = selected.duration < 100 || segments.length >= 8;
}

function labBeginBoundary(event) {
	const handle = event.target.closest('[data-boundary]');
	if (!handle || event.button !== 0) return;
	const index = Number(handle.dataset.boundary);
	labUI.drag = {index, x: event.clientX, total: brushLabModel.duration(labCurrentBrush()), width: lab$('timeline').getBoundingClientRect().width};
	handle.setPointerCapture(event.pointerId);
}

function labMoveBoundary(event) {
	const drag = labUI.drag;
	if (!drag) return;
	const change = Math.round((event.clientX - drag.x) / drag.width * drag.total / 10) * 10;
	if (!change) return;
	const before = labCurrentBrush().timeline.segments[drag.index].duration;
	brushLabModel.boundary(labCurrentBrush(), drag.index, change);
	const applied = labCurrentBrush().timeline.segments[drag.index].duration - before;
	drag.x += applied / drag.total * drag.width;
	labUpdateTimeline();
}

function labEndBoundary() {
	labUI.drag = null;
}

function labKeyBoundary(event) {
	const handle = event.target.closest('[data-boundary]');
	if (!handle || !['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
	event.preventDefault();
	let change = (event.key === 'ArrowLeft' ? -1 : 1) * (event.shiftKey ? 100 : 10);
	if (event.key === 'Home') change = -30000;
	if (event.key === 'End') change = 30000;
	brushLabModel.boundary(labCurrentBrush(), Number(handle.dataset.boundary), change);
	labUpdateTimeline();
}

function labEditorTick() {
	const brush = labCurrentBrush();
	const total = brushLabModel.duration(brush);
	lab$('timeline-playhead').style.transform = 'translateX(' + (labSession.elapsed % total / total * lab$('timeline').clientWidth) + 'px)';
	const color = brushLabModel.sample(brush, labSession.elapsed);
	if (labUI.lastReadout === color) return;
	labUI.lastReadout = color;
	lab$('playback-label').textContent = color === null ? 'OFF' : 'ON';
}

function labNotice(message) {
	clearTimeout(labUI.noticeTimer);
	lab$('lab-notice').textContent = message;
	labUI.noticeTimer = setTimeout(() => { lab$('lab-notice').textContent = ''; }, 3500);
}

function labExport() {
	const payload = {schema: 'map-gears/brush-lab/1', ...labSession.data};
	const url = URL.createObjectURL(new Blob([JSON.stringify(payload, null, '\t')], {type: 'application/json'}));
	const link = document.createElement('a');
	link.href = url;
	link.download = 'map-gears-brushes.json';
	link.click();
	setTimeout(() => URL.revokeObjectURL(url), 1000);
	labNotice('Brush library exported with all six colors and rhythms.');
}
