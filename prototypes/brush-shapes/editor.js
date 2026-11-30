// owns: Atelier shell, shared library and three interaction-study selection
// edit for: library controls, export, study guidance and live preview
const labEditor = {init: shapeEditorInit, refresh: shapeEditorRefresh, tick: shapeEditorTick};
const shapeStudies = {
	ramps: ['A block becomes a gesture.', 'Pull top corners for start / end size. Drag the lower divider for time.', 'Best for rhythmic brushes.', 'Exact holds, gaps and ramps. Each element can begin at a different size.'],
	envelope: ['A few points. A whole motion.', 'Drag a point in time and size. Adjacent spans stay joined. Double-click a span to add a point.', 'Best all-round control.', 'Fewer handles, smooth connections. Color belongs to the span after each point.'],
	pencil: ['Sketch the feeling. Keep the precision.', 'Draw across the plot. X is time; Y is size. Switch to Refine to adjust the sampled points.', 'Best for discovering a gesture.', 'Resampled into editable linear spans, not raw mouse events. Undo a whole stroke in one step.']
};

function labCurrentBrush() {
	return labSession.data.brushes[labSession.brush];
}

function shapeEditorInit() {
	for (const brush of labSession.data.brushes) {
		const button = document.createElement('button');
		button.className = 'brush-slot';
		button.innerHTML = '<span class="brush-dab"></span><span class="slot-text"><span>' + brush.name + '</span><small>SHARED BRUSH</small></span><span class="slot-number">0' + brush.id + '</span>';
		button.addEventListener('click', () => {
			labSession.brush = brush.id - 1;
			shapeShell.selected = 0;
			shapeShell.history.length = 0;
			shapeShell.color = brush.color;
			shapeEditorRefresh();
		});
		lab$('brush-slots').append(button);
	}
	labSession.data.palette.forEach((color, index) => {
		const input = document.createElement('input');
		input.type = 'color'; input.className = 'palette-color'; input.value = color;
		input.setAttribute('aria-label', 'Edit palette color ' + (index + 1));
		input.addEventListener('input', () => { labSession.data.palette[index] = input.value; shapeEditorRefresh(); });
		lab$('palette-swatches').append(input);
		const button = document.createElement('button');
		button.className = 'shape-color'; button.dataset.color = index;
		button.setAttribute('aria-label', 'Paint ' + brushLabModel.names[index]);
		button.addEventListener('click', () => shapeSetColor(index));
		lab$('shape-colors').append(button);
	});
	const off = document.createElement('button'); off.className = 'shape-color off-color'; off.textContent = 'Off';
	off.setAttribute('aria-label', 'No paint'); off.addEventListener('click', () => shapeSetColor(null));
	lab$('shape-colors').append(off);
	document.querySelectorAll('button[data-study]').forEach(button => button.addEventListener('click', () => shapeChooseStudy(button.dataset.study)));
	lab$('snap-mode').addEventListener('click', () => { shapeShell.snap = !shapeShell.snap; shapeEditorRefresh(); });
	lab$('pencil-mode').addEventListener('click', () => { shapeShell.pencil = !shapeShell.pencil; shapeEditorRefresh(); });
	lab$('shape-play').addEventListener('click', () => lab$('pause-stage').click());
	lab$('undo-shape').addEventListener('click', shapeUndo);
	lab$('reset-shape').addEventListener('click', () => {
		shapeRemember();
		const brush = labCurrentBrush(); brush.timeline = shapeCreate(brush.color, shapeShell.study);
		labSession.profiles[shapeShell.study][labSession.brush] = brush.timeline;
		shapeShell.selected = 0; shapeEditorRefresh();
	});
	lab$('add-shape').addEventListener('click', () => { shapeRemember(); shapeSplit(labCurrentBrush(), shapeShell.selected); shapeEditorRefresh(); });
	lab$('delete-shape').addEventListener('click', shapeDelete);
	for (const edge of ['soft', 'firm']) lab$('edge-' + edge).addEventListener('click', () => { labCurrentBrush().edge = edge; shapeEditorRefresh(); });
	lab$('randomize-brushes').addEventListener('click', () => {
		const fresh = brushLabModel.create();
		labSession.data.brushes.forEach((brush, index) => { brush.flow = fresh.brushes[index].flow; brush.edge = fresh.brushes[index].edge; });
		shapeEditorRefresh(); labNotice('Remixed texture and flow. Your curves stay intact.');
	});
	lab$('export-brushes').addEventListener('click', shapeExport);
	shapePlot.init();
	const study = new URLSearchParams(location.search).get('study');
	shapeChooseStudy(Object.hasOwn(shapeStudies, study) ? study : 'envelope');
}

function shapeChooseStudy(study) {
	shapeShell.study = study; shapeShell.selected = 0; shapeShell.history.length = 0;
	labSession.data.brushes.forEach((brush, index) => { brush.timeline = labSession.profiles[study][index]; });
	document.body.dataset.study = study;
	document.querySelectorAll('button[data-study]').forEach(button => button.setAttribute('aria-pressed', button.dataset.study === study));
	const copy = shapeStudies[study];
	for (const [index, id] of ['study-title', 'study-help', 'study-verdict', 'study-tradeoff'].entries()) lab$(id).textContent = copy[index];
	lab$('design-description').textContent = document.querySelector('button[data-study="' + study + '"]').textContent.replace(/\s+/g, ' ').trim();
	if (location.protocol !== 'file:') history.replaceState(null, '', '?study=' + study);
	shapeEditorRefresh();
}

function shapeRemember() {
	shapeShell.history.push(JSON.stringify(labCurrentBrush().timeline));
	if (shapeShell.history.length > 30) shapeShell.history.shift();
}

function shapeUndo() {
	const previous = shapeShell.history.pop();
	if (!previous) return;
	labCurrentBrush().timeline = JSON.parse(previous);
	labSession.profiles[shapeShell.study][labSession.brush] = labCurrentBrush().timeline;
	shapeShell.selected = 0; shapeEditorRefresh();
}

function shapeSetColor(color) {
	shapeRemember(); shapeShell.color = color;
	labCurrentBrush().timeline.segments[shapeShell.selected].color = color;
	shapeEditorRefresh();
}

function shapeDelete() {
	const brush = labCurrentBrush();
	if (brush.timeline.segments.length < 2) return;
	shapeRemember(); brushLabModel.remove(brush, shapeShell.selected);
	shapeShell.selected = Math.min(shapeShell.selected, brush.timeline.segments.length - 1);
	if (shapeShell.study !== 'ramps') brush.timeline.segments.forEach((segment, index, all) => { if (index) segment.sizeStart = all[index - 1].sizeEnd; });
	shapeEditorRefresh();
}

function shapeEditorRefresh() {
	const brush = labCurrentBrush();
	Array.from(lab$('brush-slots').children).forEach((button, index) => {
		button.setAttribute('aria-pressed', index === labSession.brush);
		button.style.setProperty('--brush-color', labSession.data.palette[index]);
	});
	lab$('editor-name').innerHTML = brush.name + ' <span>0' + brush.id + '</span>';
	lab$('snap-mode').setAttribute('aria-pressed', shapeShell.snap);
	lab$('snap-mode').textContent = shapeShell.snap ? 'Snap 20 ms / 5 px' : 'Free · 1 ms / 1 px';
	lab$('pencil-mode').hidden = shapeShell.study !== 'pencil';
	lab$('pencil-mode').textContent = shapeShell.pencil ? '✎ Pencil' : '↗ Refine';
	lab$('pencil-mode').setAttribute('aria-pressed', shapeShell.pencil);
	lab$('undo-shape').disabled = !shapeShell.history.length;
	lab$('delete-shape').disabled = brush.timeline.segments.length < 2;
	lab$('add-shape').disabled = brush.timeline.segments.length >= 16 || brush.timeline.segments[shapeShell.selected].duration < 100;
	for (const edge of ['soft', 'firm']) lab$('edge-' + edge).setAttribute('aria-pressed', brush.edge === edge);
	Array.from(lab$('shape-colors').children).forEach((button, index) => {
		const color = index === 6 ? null : index;
		button.style.backgroundColor = color === null ? '' : labSession.data.palette[index];
		button.setAttribute('aria-pressed', brush.timeline.segments[shapeShell.selected].color === color);
	});
	lab$('selected-span').textContent = 'ELEMENT ' + (shapeShell.selected + 1);
	const shortest = Math.min(...brush.timeline.segments.map(segment => segment.duration));
	lab$('precision-note').textContent = (shapeShell.study === 'pencil' ? brush.timeline.segments.length + ' linear spans · shortest ' + shortest + ' ms. Split in Refine for finer detail. ' : '') + 'Drag END for loop length. Focus a handle: arrows adjust; Shift ×10, Alt 1 ms / 1 px.';
	let count = 0;
	for (const source of labStage.sources) if (source.brushId === brush.id) count++;
	lab$('linked-count').textContent = 'Shared with manual brush + ' + count + ' Living source' + (count === 1 ? '' : 's');
	shapePlot.draw(); shapeDrawPreview();
}

function shapeDrawPreview() {
	const ctx = lab$('brush-preview').getContext('2d'); const brush = labCurrentBrush();
	ctx.clearRect(0, 0, 600, 120); ctx.globalAlpha = .6;
	const duration = brushLabModel.duration(brush);
	for (let x = 0; x < 560; x += 2) {
		const time = x / 560 * duration; const color = brushLabModel.sample(brush, time);
		if (color === null) continue;
		ctx.fillStyle = labSession.data.palette[color];
		const size = brushLabModel.sizeAt(brush, time) * .7;
		ctx.fillRect(x + 20, 60 - size / 2, 2, size);
	}
}

function shapeEditorTick() {
	shapePlot.tick();
	lab$('shape-play').textContent = labSession.paused ? '▶ Preview' : 'Ⅱ Preview';
	lab$('shape-play').setAttribute('aria-pressed', !labSession.paused);
}

function labNotice(message) {
	clearTimeout(shapeShell.noticeTimer); lab$('lab-notice').textContent = message;
	shapeShell.noticeTimer = setTimeout(() => { lab$('lab-notice').textContent = ''; }, 3500);
}

function shapeExport() {
	const url = URL.createObjectURL(new Blob([JSON.stringify({schema: 'map-gears/brush-shapes/1', study: shapeShell.study, ...labSession.data, studies: labSession.profiles}, null, '\t')], {type: 'application/json'}));
	const link = document.createElement('a'); link.href = url; link.download = 'brush-shapes.json'; link.click();
	setTimeout(() => URL.revokeObjectURL(url), 1000);
}
