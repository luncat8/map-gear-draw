// owns: isolated rotating-circle playground and universal brush stamping
// edit for: manual drawing, Living source placement and visual brush feedback
const labStage = {
	canvas: null, ctx: null, gears: [], sources: [], width: 0, height: 0,
	mode: 'manual', drawing: false, pointerX: 0, pointerY: 0, lastTime: 0, accumulator: 0,
	line: '', ink: '', muted: '', frame: 0,
	init: labStageInit, theme: labStageTheme, resize: labStageResize
};

function labStageInit() {
	labStage.canvas = lab$('lab-canvas');
	labStage.ctx = labStage.canvas.getContext('2d');
	const placements = [[.49, .49, .275, 1], [.19, .73, .17, -1.6], [.79, .78, .19, -1.45], [.86, .37, .115, -2.4], [.39, .94, .105, 2.6]];
	for (let index = 0; index < placements.length; index++) {
		const placement = placements[index];
		const layer = document.createElement('canvas');
		layer.width = layer.height = 512;
		labStage.gears.push({nx: placement[0], ny: placement[1], nr: placement[2], speed: placement[3] * .00006,
			x: 0, y: 0, radius: 1, angle: 0, layer, ctx: layer.getContext('2d')});
	}
	labStage.sources.push({gear: 0, x: .6, y: -.1, brushId: 1}, {gear: 1, x: .35, y: .25, brushId: 3}, {gear: 2, x: -.25, y: -.3, brushId: 4});
	labStageSeed();
	new ResizeObserver(labStageResize).observe(labStage.canvas.parentElement);
	labStage.canvas.addEventListener('pointerdown', labStageDown);
	labStage.canvas.addEventListener('pointermove', labStageMove);
	labStage.canvas.addEventListener('pointerup', labStageUp);
	labStage.canvas.addEventListener('pointercancel', labStageUp);
	lab$('manual-mode').addEventListener('click', () => labStageMode('manual'));
	lab$('living-mode').addEventListener('click', () => labStageMode('living'));
	lab$('pause-stage').addEventListener('click', () => {
		labSession.paused = !labSession.paused;
		lab$('pause-stage').setAttribute('aria-pressed', labSession.paused);
		lab$('pause-stage').textContent = labSession.paused ? 'Play' : 'Pause';
		lab$('stage-status').textContent = labSession.paused ? 'PAUSED' : 'IN MOTION';
	});
	lab$('clear-stage').addEventListener('click', () => {
		for (const gear of labStage.gears) gear.ctx.clearRect(0, 0, 512, 512);
		labNotice(labSession.paused || !labStage.sources.length ? 'Ink cleared.' : 'Ink cleared. Living sources keep painting.');
	});
	lab$('remove-sources').addEventListener('click', () => {
		labStage.sources.length = 0;
		labStageCounts();
		labEditor.refresh(false);
		labNotice('Living sources removed. Your brush presets are unchanged.');
	});
	if (labSession.paused) {
		lab$('pause-stage').textContent = 'Play';
		lab$('pause-stage').setAttribute('aria-pressed', 'true');
		lab$('stage-status').textContent = 'PAUSED';
	}
	labStageResize();
	requestAnimationFrame(labStageFrame);
}

function labStageTheme() {
	const css = getComputedStyle(document.body);
	labStage.line = css.getPropertyValue('--line');
	labStage.ink = css.getPropertyValue('--ink');
	labStage.muted = css.getPropertyValue('--muted');
}

function labStageResize() {
	const rect = labStage.canvas.parentElement.getBoundingClientRect();
	labStage.width = rect.width;
	labStage.height = rect.height;
	const ratio = Math.min(devicePixelRatio || 1, 2);
	labStage.canvas.width = Math.round(rect.width * ratio);
	labStage.canvas.height = Math.round(rect.height * ratio);
	labStage.ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
	for (const gear of labStage.gears) {
		gear.x = gear.nx * rect.width;
		gear.y = gear.ny * rect.height;
		gear.radius = gear.nr * Math.min(rect.width, rect.height);
	}
	labStageTheme();
}

function labStageSeed() {
	for (let index = 0; index < labStage.gears.length; index++) {
		const ctx = labStage.gears[index].ctx;
		ctx.lineCap = 'round';
		for (let ring = 0; ring < 12; ring++) {
			ctx.strokeStyle = labSession.data.palette[(index + Math.floor(ring / 4)) % 6];
			ctx.globalAlpha = .23;
			ctx.lineWidth = 12 + (ring % 3) * 6;
			ctx.beginPath();
			ctx.arc(256, 256, 65 + ring * 12, -.8 + index + ring * .05, 2 + index - ring * .03);
			ctx.stroke();
		}
		ctx.globalAlpha = 1;
	}
}

function labStageMode(mode) {
	labStage.mode = mode;
	lab$('manual-mode').setAttribute('aria-pressed', mode === 'manual');
	lab$('living-mode').setAttribute('aria-pressed', mode === 'living');
	lab$('stage-hint').textContent = mode === 'manual' ? 'Drag on a circle to try your brush.' : 'Click a circle to plant this brush. Edits stay linked.';
}

function labStageCounts() {
	lab$('source-count').textContent = labStage.sources.length + ' LIVING SOURCES';
}

function labStageDown(event) {
	if (event.button !== 0) return;
	const rect = labStage.canvas.getBoundingClientRect();
	labStage.pointerX = event.clientX - rect.left;
	labStage.pointerY = event.clientY - rect.top;
	const index = labStageHit(labStage.pointerX, labStage.pointerY);
	if (index < 0) return;
	labStage.canvas.setPointerCapture(event.pointerId);
	if (labStage.mode === 'manual') {
		labStage.drawing = true;
		labStageManualStamp(labStage.pointerX, labStage.pointerY);
		return;
	}
	const gear = labStage.gears[index];
	const dx = (labStage.pointerX - gear.x) / gear.radius;
	const dy = (labStage.pointerY - gear.y) / gear.radius;
	const cos = Math.cos(-gear.angle);
	const sin = Math.sin(-gear.angle);
	labStage.sources.push({gear: index, x: dx * cos - dy * sin, y: dx * sin + dy * cos, brushId: labCurrentBrush().id});
	labStageCounts();
	labEditor.refresh(false);
}

function labStageMove(event) {
	if (!labStage.drawing) return;
	const rect = labStage.canvas.getBoundingClientRect();
	const x = event.clientX - rect.left;
	const y = event.clientY - rect.top;
	const dx = x - labStage.pointerX;
	const dy = y - labStage.pointerY;
	const steps = Math.max(1, Math.ceil(Math.hypot(dx, dy) / Math.max(2, labCurrentBrush().size * .2)));
	for (let step = 1; step <= steps; step++) labStageManualStamp(labStage.pointerX + dx * step / steps, labStage.pointerY + dy * step / steps);
	labStage.pointerX = x;
	labStage.pointerY = y;
}

function labStageUp() {
	labStage.drawing = false;
}

function labStageHit(x, y) {
	for (let index = labStage.gears.length - 1; index >= 0; index--) {
		const gear = labStage.gears[index];
		if (Math.hypot(x - gear.x, y - gear.y) <= gear.radius) return index;
	}
	return -1;
}

function labStageManualStamp(x, y) {
	const index = labStageHit(x, y);
	if (index < 0) return;
	const gear = labStage.gears[index];
	const dx = (x - gear.x) / gear.radius;
	const dy = (y - gear.y) / gear.radius;
	const cos = Math.cos(-gear.angle);
	const sin = Math.sin(-gear.angle);
	labStageStamp(gear, dx * cos - dy * sin, dx * sin + dy * cos, labCurrentBrush());
}

function labStageStamp(gear, x, y, brush) {
	const color = brushLabModel.sample(brush, labSession.elapsed);
	if (color === null) return;
	const ctx = gear.ctx;
	const size = brushLabModel.sizeAt(brush, labSession.elapsed);
	if (size <= 0) return;
	const radius = size * 128 / gear.radius;
	ctx.save();
	ctx.beginPath();
	ctx.arc(256, 256, 253, 0, Math.PI * 2);
	ctx.clip();
	ctx.fillStyle = labSession.data.palette[color];
	ctx.globalAlpha = brush.flow / 400;
	ctx.shadowColor = ctx.fillStyle;
	ctx.shadowBlur = brush.edge === 'soft' ? radius * .7 : 0;
	ctx.beginPath();
	ctx.arc(256 + x * 256, 256 + y * 256, radius, 0, Math.PI * 2);
	ctx.fill();
	ctx.restore();
}

function labStageStep(delta) {
	labSession.elapsed += delta;
	for (const gear of labStage.gears) gear.angle += delta * gear.speed;
	labStage.accumulator += delta;
	if (labStage.accumulator < 1000 / 30) return;
	labStage.accumulator %= 1000 / 30;
	for (const source of labStage.sources) {
		const brush = labSession.data.brushes[source.brushId - 1];
		// A Living source stays in world space while ink rotates beneath it.
		const gear = labStage.gears[source.gear];
		const cos = Math.cos(-gear.angle);
		const sin = Math.sin(-gear.angle);
		labStageStamp(gear, source.x * cos - source.y * sin, source.x * sin + source.y * cos, brush);
	}
	if (labStage.drawing) labStageManualStamp(labStage.pointerX, labStage.pointerY);
}

function labStageDraw() {
	const ctx = labStage.ctx;
	ctx.clearRect(0, 0, labStage.width, labStage.height);
	for (const gear of labStage.gears) {
		ctx.save();
		ctx.translate(gear.x, gear.y);
		ctx.rotate(gear.angle);
		ctx.strokeStyle = labStage.line;
		ctx.lineWidth = 1;
		ctx.beginPath();
		ctx.arc(0, 0, gear.radius, 0, Math.PI * 2);
		ctx.stroke();
		ctx.drawImage(gear.layer, -gear.radius, -gear.radius, gear.radius * 2, gear.radius * 2);
		ctx.beginPath();
		ctx.arc(0, 0, gear.radius * .93, 0, Math.PI * 2);
		ctx.stroke();
		for (let tooth = 0; tooth < 48; tooth++) {
			const angle = tooth * Math.PI / 24;
			const cos = Math.cos(angle);
			const sin = Math.sin(angle);
			ctx.beginPath();
			ctx.moveTo(cos * gear.radius * .95, sin * gear.radius * .95);
			ctx.lineTo(cos * gear.radius * .985, sin * gear.radius * .985);
			ctx.stroke();
		}
		ctx.strokeStyle = labStage.muted;
		ctx.globalAlpha = .4;
		ctx.beginPath();
		ctx.moveTo(-4, 0); ctx.lineTo(4, 0); ctx.moveTo(0, -4); ctx.lineTo(0, 4);
		ctx.stroke();
		ctx.restore();
	}
	for (const source of labStage.sources) {
		const gear = labStage.gears[source.gear];
		const brush = labSession.data.brushes[source.brushId - 1];
		const x = gear.x + source.x * gear.radius;
		const y = gear.y + source.y * gear.radius;
		ctx.fillStyle = labSession.data.palette[brush.color];
		ctx.strokeStyle = labStage.ink;
		ctx.lineWidth = 1.5;
		ctx.beginPath();
		ctx.arc(x, y, 5, 0, Math.PI * 2);
		ctx.fill(); ctx.stroke();
		ctx.beginPath();
		ctx.arc(x, y, 9, 0, Math.PI * 2);
		ctx.globalAlpha = .3;
		ctx.stroke();
		ctx.globalAlpha = 1;
	}
}

function labStageFrame(time) {
	const delta = labStage.lastTime ? Math.min(time - labStage.lastTime, 60) : 0;
	labStage.lastTime = time;
	if (!labSession.paused) labStageStep(delta);
	labStageDraw();
	if (labStage.frame++ % 3 === 0) labEditor.tick();
	requestAnimationFrame(labStageFrame);
}
