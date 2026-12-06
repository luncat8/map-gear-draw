// owns: canvas pointer/touch/wheel dispatch, gear hover/selection, cursors, shortcuts and draw gating
// edit for: selection rules, 180 ms draw delay, move dispatch, wheel speed and pan/zoom gestures
const INPUT_DELAY = 180;
const INPUT_OMEGA_MIN = 0.05;
const INPUT_OMEGA_MAX = 4;
const INPUT_PINCH_MIN = 8;
const INPUT_SNAP_MIN = 12;
const INPUT_SNAP_PX = 18;
const INPUT_PLACE_MIN = 8;
const INPUT_KEYS_IGNORED = ['INPUT', 'SELECT', 'TEXTAREA'];

const inputTouches = [{id: -1, x: 0, y: 0}, {id: -1, x: 0, y: 0}];

const input = {
	canvas: null,
	hovered: null, selected: null, gateUntil: 0,
	mode: 'idle', pointerId: -1, cursor: '', onSelect: null,
	screenX: 0, screenY: 0, worldX: 0, worldY: 0,
	lastX: 0, lastY: 0, dragDX: 0, dragDY: 0, dragOX: 0, dragOY: 0,
	stamped: false, dragGear: null,
	placeX: 0, placeY: 0, placeR: 0,
	pinchDist: INPUT_PINCH_MIN, pinchMidX: 0, pinchMidY: 0, pinchGear: null,
	now: () => performance.now(),
	init: inputInit, reset: inputReset, step: inputStep,
	hitGear: inputHitGear, drawOpen: inputDrawOpen, select: gear => inputSelect(gear, input.now()),
	dropGear: inputDropGear
};

function inputInit(canvas) {
	input.canvas = canvas;
	canvas.addEventListener('pointerdown', inputDown);
	canvas.addEventListener('pointermove', inputMove);
	canvas.addEventListener('pointerup', inputUp);
	canvas.addEventListener('pointercancel', inputUp);
	canvas.addEventListener('lostpointercapture', inputUp);
	canvas.addEventListener('pointerleave', inputLeave);
	canvas.addEventListener('wheel', inputWheel, {passive: false});
	canvas.addEventListener('contextmenu', event => event.preventDefault());
	document.addEventListener('keydown', inputKeydown);
}

function inputReset() {
	input.hovered = null;
	input.selected = null;
	input.gateUntil = 0;
	input.mode = 'idle';
	input.pointerId = -1;
	input.cursor = '';
	input.stamped = false;
	input.dragGear = null;
	input.pinchGear = null;
	input.placeR = 0;
	inputTouches[0].id = -1;
	inputTouches[1].id = -1;
}

function inputLocate(event) {
	const rect = input.canvas.getBoundingClientRect();
	input.screenX = event.clientX - rect.left;
	input.screenY = event.clientY - rect.top;
	input.worldX = camera.worldX(input.screenX);
	input.worldY = camera.worldY(input.screenY);
}

function inputHitGear(wx, wy) {
	let hit = null;
	for (let i = gears.items.length - 1; i >= 0; i--) {
		const item = gears.items[i];
		const dx = wx - item.x;
		const dy = wy - item.y;
		let inside;
		if (!item.contour || typeof particles !== 'undefined' && particles.mode === 'gravity') {
			inside = dx * dx + dy * dy <= item.r * item.r;
		} else {
			if (dx * dx + dy * dy > item.outerR * item.outerR) continue;
			const cosine = Math.cos(item.angle);
			const sine = Math.sin(item.angle);
			inside = gears.containsLocal(item, dx * cosine + dy * sine, -dx * sine + dy * cosine);
		}
		if (!inside) continue;
		// a disc fully inside the current pick is the visually inner gear of a nested pair and wins
		if (!hit || inputInner(item, hit)) hit = item;
	}
	return hit;
}

// a's whole pitch disc sits inside b's: stack order alone would hide a nested inner gear from picking
function inputInner(a, b) {
	const dx = a.x - b.x;
	const dy = a.y - b.y;
	const gap = b.r - a.r;
	return gap > 0 && dx * dx + dy * dy <= gap * gap;
}

// a selection change reopens the draw gate and breaks the stroke so the next
// stamp starts fresh instead of interpolating from the previous gear
function inputSelect(gear, now) {
	if (gear === input.selected) return;
	input.selected = gear;
	input.gateUntil = gear ? now + INPUT_DELAY : 0;
	input.stamped = false;
	tools.strokeEnd();
	if (input.onSelect) input.onSelect();
}

// structural gear removal clears hover/selection so highlights and the readout never go stale
function inputDropGear(gear) {
	if (input.hovered === gear) input.hovered = null;
	if (input.selected === gear) inputSelect(null, input.now());
}

function inputDrawOpen() {
	return input.mode === 'draw' && input.now() >= input.gateUntil && input.selected !== null;
}

function inputScaleSpeed(gear, factor) {
	const sign = gear.omega < 0 ? -1 : 1;
	const base = Math.max(INPUT_OMEGA_MIN, Math.abs(gear.omega));
	const next = Math.max(INPUT_OMEGA_MIN, Math.min(INPUT_OMEGA_MAX, base * factor));
	gears.setSpeed(gear, sign * next);
	if (input.onSelect) input.onSelect();
}

// Delete/Backspace drops the selected Living source, Escape clears source and gear selection;
// typing focus and the brush plot keep their own keyboard behaviour
function inputKeydown(event) {
	const focus = document.activeElement;
	if (focus && (INPUT_KEYS_IGNORED.includes(focus.tagName) || focus.id === 'brush-plot' || focus.closest && focus.closest('#brush-plot'))) return;
	if (event.key === 'Delete' || event.key === 'Backspace') {
		tools.removeSelected();
		return;
	}
	if (event.key === 'Escape') {
		tools.selectSource(null);
		inputSelect(null, input.now());
	}
}

// written only on change: grabbing while panning or dragging, grab over markers, gears and
// background, crosshair over a paint target
function inputCursor() {
	let next;
	if (input.mode === 'pan' || input.mode === 'drag' || input.mode === 'drag-gear') next = 'grabbing';
	else if (tools.active === 'move' || tools.active === 'move-group') next = 'grab';
	else if (tools.active === 'living') next = tools.hitSource(input.worldX, input.worldY) || !input.hovered ? 'grab' : 'crosshair';
	else if (tools.active === 'remove-source') next = tools.hitSource(input.worldX, input.worldY) ? 'crosshair' : 'grab';
	else if (tools.active === 'place') next = 'crosshair';
	else next = input.hovered ? 'crosshair' : 'grab';
	if (next === input.cursor) return;
	input.cursor = next;
	input.canvas.style.cursor = next;
}

function inputStamp(now) {
	if (input.mode !== 'draw' || now < input.gateUntil) return;
	const tool = tools.active;
	if (tool === 'brush') {
		if (input.selected) tools.stroke(input.selected, input.worldX, input.worldY);
		return;
	}
	if (input.stamped || !input.selected) return;
	if (tool === 'fill') {
		tools.fillGear(input.selected);
		input.stamped = true;
	} else if (tool === 'erase') {
		tools.clearGear(input.selected);
		input.stamped = true;
	} else if (tool === 'remove-gear') {
		const gear = input.selected;
		if (gear && gears.remove(gear)) {
			input.dropGear(gear);
			input.stamped = true;
		}
	} else if (tool === 'living') {
		tools.placeSource(input.worldX, input.worldY);
		input.stamped = true;
	}
}

// one-shot actions wait out the gate on the frame loop so a hold longer than
// the delay acts even while the simulation is paused; the running brush stroke
// stamps from tools.step at 30 Hz instead
function inputStep(paused) {
	if (input.mode !== 'draw') return;
	const now = input.now();
	if (now < input.gateUntil) return;
	if (tools.active !== 'brush') {
		inputStamp(now);
		return;
	}
	if (!paused || input.stamped || !input.selected) return;
	tools.stroke(input.selected, input.worldX, input.worldY);
	input.stamped = true;
}

function inputTouchCount() {
	return (inputTouches[0].id !== -1 ? 1 : 0) + (inputTouches[1].id !== -1 ? 1 : 0);
}

function inputTrackTouch(id, sx, sy) {
	for (let i = 0; i < 2; i++) {
		if (inputTouches[i].id !== id) continue;
		inputTouches[i].x = sx;
		inputTouches[i].y = sy;
		return;
	}
	for (let i = 0; i < 2; i++) {
		if (inputTouches[i].id !== -1) continue;
		inputTouches[i].id = id;
		inputTouches[i].x = sx;
		inputTouches[i].y = sy;
		return;
	}
}

function inputReleaseTouch(id) {
	for (let i = 0; i < 2; i++) {
		if (inputTouches[i].id === id) inputTouches[i].id = -1;
	}
}

function inputStartPinch(now) {
	const a = inputTouches[0];
	const b = inputTouches[1];
	const mx = (a.x + b.x) * 0.5;
	const my = (a.y + b.y) * 0.5;
	input.pointerId = -1;
	input.stamped = false;
	input.pinchMidX = mx;
	input.pinchMidY = my;
	input.pinchDist = Math.max(INPUT_PINCH_MIN, Math.hypot(b.x - a.x, b.y - a.y));
	input.pinchGear = inputHitGear(camera.worldX(mx), camera.worldY(my));
	input.mode = input.pinchGear ? 'pinch-gear' : 'pinch-view';
	if (input.pinchGear) inputSelect(input.pinchGear, now);
}

function inputUpdatePinch() {
	if (inputTouchCount() < 2) return;
	const a = inputTouches[0];
	const b = inputTouches[1];
	const mx = (a.x + b.x) * 0.5;
	const my = (a.y + b.y) * 0.5;
	const dist = Math.max(INPUT_PINCH_MIN, Math.hypot(b.x - a.x, b.y - a.y));
	const ratio = dist / input.pinchDist;
	if (input.mode === 'pinch-gear' && input.pinchGear) inputScaleSpeed(input.pinchGear, ratio);
	else {
		camera.pan(mx - input.pinchMidX, my - input.pinchMidY);
		camera.zoomAt(mx, my, ratio);
	}
	input.pinchMidX = mx;
	input.pinchMidY = my;
	input.pinchDist = dist;
}

function inputDown(event) {
	if (event.pointerType === 'mouse' && event.button === 1) {
		// the middle button pans anywhere on the canvas, in every tool
		event.preventDefault();
		inputLocate(event);
		input.canvas.setPointerCapture(event.pointerId);
		input.pointerId = event.pointerId;
		input.mode = 'pan';
		input.lastX = input.screenX;
		input.lastY = input.screenY;
		inputCursor();
		return;
	}
	if (event.pointerType === 'mouse' && event.button !== 0) return;
	event.preventDefault();
	inputLocate(event);
	const now = input.now();
	if (event.pointerType !== 'mouse') {
		inputTrackTouch(event.pointerId, input.screenX, input.screenY);
		if (inputTouchCount() === 2) {
			inputStartPinch(now);
			return;
		}
		if (input.mode === 'pinch-gear' || input.mode === 'pinch-view') return;
	}
	const hit = inputHitGear(input.worldX, input.worldY);
	if (event.pointerType === 'mouse') input.hovered = hit;
	input.canvas.setPointerCapture(event.pointerId);
	input.pointerId = event.pointerId;
	input.stamped = false;
	if (tools.active === 'place') {
		// the place tool draws a new gear from the press point; drag distance sets the size
		input.mode = 'place-draw';
		input.placeX = input.worldX;
		input.placeY = input.worldY;
		input.placeR = 0;
		inputCursor();
		return;
	}
	// marker hits precede gear hits: Move drags a marker, Living selects it, Remove-source deletes it
	const moveTool = tools.active === 'move' || tools.active === 'move-group';
	const sourceTool = tools.active === 'living' || tools.active === 'remove-source';
	const source = moveTool || sourceTool ? tools.hitSource(input.worldX, input.worldY) : null;
	if (source) {
		tools.selectSource(source);
		if (moveTool) {
			input.mode = 'drag';
			input.dragDX = source.x - input.worldX;
			input.dragDY = source.y - input.worldY;
		} else if (tools.active === 'remove-source') {
			tools.removeSelected();
			input.mode = 'idle';
		} else input.mode = 'idle';
		inputCursor();
		return;
	}
	if (!hit) {
		tools.selectSource(null);
		inputSelect(null, now);
	}
	if (moveTool) {
		if (hit) {
			input.mode = 'drag-gear';
			input.dragGear = hit;
			input.dragDX = hit.x - input.worldX;
			input.dragDY = hit.y - input.worldY;
			input.dragOX = hit.x;
			input.dragOY = hit.y;
			inputCursor();
			return;
		}
		input.mode = 'pan';
		input.lastX = input.screenX;
		input.lastY = input.screenY;
		inputCursor();
		return;
	}
	inputSelect(hit, now);
	if (!hit) {
		input.mode = 'pan';
		input.lastX = input.screenX;
		input.lastY = input.screenY;
		inputCursor();
		return;
	}
	input.mode = 'draw';
	inputStamp(now);
	inputCursor();
}

function inputMove(event) {
	inputLocate(event);
	const now = input.now();
	if (event.pointerType !== 'mouse') {
		inputTrackTouch(event.pointerId, input.screenX, input.screenY);
		if (input.mode === 'pinch-gear' || input.mode === 'pinch-view') {
			inputUpdatePinch();
			return;
		}
	}
	const hit = inputHitGear(input.worldX, input.worldY);
	if (event.pointerType === 'mouse') {
		input.hovered = hit;
		inputSelect(hit, now);
	} else if (input.mode === 'draw') inputSelect(hit, now);
	inputCursor(); // hover feedback must run even when no pointer is captured
	if (event.pointerId !== input.pointerId) return;
	if (input.mode === 'pan') {
		camera.pan(input.screenX - input.lastX, input.screenY - input.lastY);
		input.lastX = input.screenX;
		input.lastY = input.screenY;
	} else if (input.mode === 'drag') {
		tools.dragSource(tools.selected, input.worldX + input.dragDX, input.worldY + input.dragDY);
	} else if (input.mode === 'drag-gear') {
		const gear = input.dragGear;
		let tx = input.worldX + input.dragDX;
		let ty = input.worldY + input.dragDY;
		const threshold = Math.max(INPUT_SNAP_MIN, INPUT_SNAP_PX / camera.scale);
		if (tools.active === 'move-group') {
			const group = gears.groups[gear.group];
			const snap = gears.snapGroup(group, tx - gear.x, ty - gear.y, threshold);
			tx += snap.dx;
			ty += snap.dy;
			const dx = tx - gear.x;
			const dy = ty - gear.y;
			if (dx || dy) {
				gears.translateGroup(group, dx, dy);
				ink.rebuild();
			}
		} else {
			const snap = gears.snapOffset(gear, tx, ty, threshold, true);
			tx += snap.dx;
			ty += snap.dy;
			if (tx !== gear.x || ty !== gear.y) {
				gear.x = tx;
				gear.y = ty;
				if (gears.detach(gear)) ink.rebuild();
			}
		}
	} else if (input.mode === 'place-draw') {
		input.placeR = Math.hypot(input.worldX - input.placeX, input.worldY - input.placeY);
	} else if (input.mode === 'draw') inputStamp(now);
}

function inputUp(event) {
	if (event.pointerType !== 'mouse') {
		inputReleaseTouch(event.pointerId);
		if (input.mode === 'pinch-gear' || input.mode === 'pinch-view') {
			if (inputTouchCount() === 0) input.mode = 'idle';
			return;
		}
	}
	if (event.pointerId !== input.pointerId) return;
	if (input.mode === 'place-draw') {
		const radius = input.placeR;
		const x = input.placeX;
		const y = input.placeY;
		input.mode = 'idle';
		input.placeR = 0;
		if (radius >= INPUT_PLACE_MIN) tools.placeGear(x, y, radius);
		inputCursor();
		return;
	}
	const released = input.mode === 'drag-gear' ? input.dragGear : null;
	input.mode = 'idle';
	input.pointerId = -1;
	input.stamped = false;
	input.dragGear = null;
	if (released) {
		const moved = tools.active === 'move-group' ? gears.groups[released.group].members.slice() : [released];
		gears.relink(moved, released.x - input.dragOX, released.y - input.dragOY);
		ink.rebuild();
	}
	tools.strokeEnd();
	inputCursor();
}

function inputLeave(event) {
	if (event.pointerType !== 'mouse' || input.mode !== 'idle') return;
	input.hovered = null;
	inputSelect(null, input.now());
	inputCursor();
}

function inputWheel(event) {
	event.preventDefault();
	inputLocate(event);
	const now = input.now();
	const hit = inputHitGear(input.worldX, input.worldY);
	input.hovered = hit;
	inputSelect(hit, now);
	const raw = event.deltaMode === 1 ? event.deltaY * 32 : event.deltaY;
	const notch = Math.max(-2, Math.min(2, -raw / 100));
	if (notch === 0) return;
	const factor = Math.pow(1.12, notch);
	if (hit) inputScaleSpeed(hit, factor);
	else camera.zoomAt(input.screenX, input.screenY, factor);
}

if (typeof module !== 'undefined') module.exports = {input};
