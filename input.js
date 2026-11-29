// owns: canvas pointer/touch/wheel interaction, gear selection, draw gating and gestures
// edit for: hover/selection rules, 180 ms draw delay, wheel speed and pan/zoom dispatch
const INPUT_DELAY = 180;
const INPUT_OMEGA_MIN = 0.05;
const INPUT_OMEGA_MAX = 4;

const inputTouches = [{id: -1, x: 0, y: 0}, {id: -1, x: 0, y: 0}];

const input = {
	canvas: null, rectLeft: 0, rectTop: 0,
	hovered: null, selected: null, gateUntil: 0,
	mode: 'idle', pointerId: -1,
	screenX: 0, screenY: 0, worldX: 0, worldY: 0,
	lastX: 0, lastY: 0, stamped: false,
	over: false,
	pinchDist: 8, pinchMidX: 0, pinchMidY: 0, pinchGear: null,
	now: () => performance.now(),
	init: inputInit, reset: inputReset, step: inputStep, hitGear: inputHitGear,
	onDown: inputDown, onMove: inputMove, onUp: inputUp, onLeave: inputLeave, onWheel: inputWheel
};

function inputInit(canvas) {
	input.canvas = canvas;
	canvas.addEventListener('pointerenter', inputSyncRect);
	canvas.addEventListener('pointerdown', inputDown);
	canvas.addEventListener('pointermove', inputMove);
	canvas.addEventListener('pointerup', inputUp);
	canvas.addEventListener('pointercancel', inputUp);
	canvas.addEventListener('pointerleave', inputLeave);
	canvas.addEventListener('wheel', inputWheel, {passive: false});
	canvas.addEventListener('contextmenu', event => event.preventDefault());
}

function inputReset() {
	input.hovered = null;
	input.selected = null;
	input.gateUntil = 0;
	input.mode = 'idle';
	input.pointerId = -1;
	input.stamped = false;
	input.pinchGear = null;
	inputTouches[0].id = -1;
	inputTouches[1].id = -1;
}

function inputSyncRect() {
	if (!input.canvas) return;
	const rect = input.canvas.getBoundingClientRect();
	input.rectLeft = rect.left;
	input.rectTop = rect.top;
	input.over = true;
}

function inputLocate(event) {
	input.screenX = event.clientX - input.rectLeft;
	input.screenY = event.clientY - input.rectTop;
	input.worldX = camera.worldX(input.screenX);
	input.worldY = camera.worldY(input.screenY);
}

function inputHitGear(wx, wy) {
	for (let i = gears.items.length - 1; i >= 0; i--) {
		const item = gears.items[i];
		if (Math.hypot(wx - item.x, wy - item.y) <= item.r) return item;
	}
	return null;
}

function inputSelect(gear, now) {
	if (gear === input.selected) return;
	input.selected = gear;
	input.gateUntil = gear ? now + INPUT_DELAY : 0;
	input.stamped = false;
}

function inputScaleGearSpeed(gear, factor) {
	if (!gear || !Number.isFinite(factor) || factor <= 0) return;
	const sign = gear.omega < 0 ? -1 : 1;
	const base = Math.max(INPUT_OMEGA_MIN, Math.abs(gear.omega));
	const next = Math.max(INPUT_OMEGA_MIN, Math.min(INPUT_OMEGA_MAX, base * factor));
	gears.setSpeed(gear, sign * next);
}

function inputStamp(now, interpolate) {
	if (input.mode !== 'draw' || now < input.gateUntil) return;
	const tool = tools.active;

	if (tool === 'living') {
		if (input.stamped) return;
		const source = tools.placeSource(input.worldX, input.worldY);
		if (source) input.stamped = true;
		return;
	}

	if (tool === 'fill') {
		if (input.stamped || !input.selected) return;
		if (Math.hypot(input.worldX - input.selected.x, input.worldY - input.selected.y) > input.selected.r) return;
		tools.fillGear(input.selected);
		input.stamped = true;
		return;
	}

	if (tool !== 'brush' || !input.selected) return;
	if (Math.hypot(input.worldX - input.selected.x, input.worldY - input.selected.y) > input.selected.r) return;
	if (!input.stamped || !interpolate) {
		ink.paint(input.selected, input.worldX, input.worldY);
		input.lastX = input.worldX;
		input.lastY = input.worldY;
		input.stamped = true;
		return;
	}
	ink.paintLine(input.selected, input.lastX, input.lastY, input.worldX, input.worldY);
	input.lastX = input.worldX;
	input.lastY = input.worldY;
}

function inputTouchCount() {
	return (inputTouches[0].id !== -1 ? 1 : 0) + (inputTouches[1].id !== -1 ? 1 : 0);
}

function inputTrackTouch(id, sx, sy) {
	for (let i = 0; i < 2; i++) {
		if (inputTouches[i].id !== id) continue;
		inputTouches[i].x = sx;
		inputTouches[i].y = sy;
		return true;
	}
	for (let i = 0; i < 2; i++) {
		if (inputTouches[i].id !== -1) continue;
		inputTouches[i].id = id;
		inputTouches[i].x = sx;
		inputTouches[i].y = sy;
		return true;
	}
	return false;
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
	const hit = inputHitGear(camera.worldX(mx), camera.worldY(my));
	input.pointerId = -1;
	input.stamped = false;
	input.pinchMidX = mx;
	input.pinchMidY = my;
	input.pinchDist = Math.max(8, Math.hypot(b.x - a.x, b.y - a.y));
	input.pinchGear = hit;
	input.mode = hit ? 'pinch-gear' : 'pinch-view';
	if (hit) inputSelect(hit, now);
}

function inputUpdatePinch() {
	if (inputTouchCount() < 2) return;
	const a = inputTouches[0];
	const b = inputTouches[1];
	const mx = (a.x + b.x) * 0.5;
	const my = (a.y + b.y) * 0.5;
	const dist = Math.max(8, Math.hypot(b.x - a.x, b.y - a.y));
	const ratio = dist / input.pinchDist;
	if (input.mode === 'pinch-gear' && input.pinchGear) inputScaleGearSpeed(input.pinchGear, ratio);
	else {
		camera.pan(mx - input.pinchMidX, my - input.pinchMidY);
		camera.zoomAt(mx, my, ratio);
	}
	input.pinchMidX = mx;
	input.pinchMidY = my;
	input.pinchDist = dist;
}

function inputDown(event) {
	if (event.pointerType === 'mouse' && event.button !== 0) return;
	inputSyncRect();
	inputLocate(event);
	const now = input.now();
	if (input.canvas && input.canvas.setPointerCapture) input.canvas.setPointerCapture(event.pointerId);
	if (event.pointerType !== 'mouse') {
		inputTrackTouch(event.pointerId, input.screenX, input.screenY);
		if (inputTouchCount() === 2) {
			inputStartPinch(now);
			return;
		}
		if (input.mode === 'pinch-gear' || input.mode === 'pinch-view') return;
	}
	input.over = true;
	const hit = inputHitGear(input.worldX, input.worldY);
	input.pointerId = event.pointerId;
	if (event.pointerType === 'mouse') input.hovered = hit;

	// Living markers take priority over gear surfaces for Move and Living.
	if (tools.active === 'move' || tools.active === 'living') {
		const source = tools.hitSource(input.worldX, input.worldY);
		if (source) {
			tools.select(source);
			input.mode = tools.active === 'move' ? 'drag-source' : 'idle';
			return;
		}
	}

	if (tools.active === 'move') {
		tools.select(null);
		input.mode = 'pan';
		input.lastX = input.screenX;
		input.lastY = input.screenY;
		return;
	}

	if (event.pointerType === 'mouse' || hit) inputSelect(hit, now);

	if (tools.active === 'living') {
		// Gated placement works on background too; no gear needed.
		if (!hit) input.gateUntil = now + INPUT_DELAY;
		input.mode = 'draw';
		input.stamped = false;
		inputStamp(now, false);
		return;
	}

	if (!hit) {
		input.mode = 'pan';
		input.lastX = input.screenX;
		input.lastY = input.screenY;
		return;
	}

	input.mode = 'draw';
	input.stamped = false;
	inputStamp(now, false);
}

function inputMove(event) {
	inputLocate(event);
	input.over = true;
	const now = input.now();
	if (event.pointerType !== 'mouse') {
		inputTrackTouch(event.pointerId, input.screenX, input.screenY);
		if (input.mode === 'pinch-gear' || input.mode === 'pinch-view') {
			inputUpdatePinch();
			return;
		}
	}
	if (input.mode === 'pan' && event.pointerId === input.pointerId) {
		camera.pan(input.screenX - input.lastX, input.screenY - input.lastY);
		input.lastX = input.screenX;
		input.lastY = input.screenY;
		return;
	}
	if (input.mode === 'drag-source' && event.pointerId === input.pointerId) {
		tools.moveSource(tools.selected, input.worldX, input.worldY);
		return;
	}
	const hit = inputHitGear(input.worldX, input.worldY);
	if (event.pointerType === 'mouse') input.hovered = hit;
	if (input.mode === 'idle') {
		if (event.pointerType === 'mouse' && tools.active === 'brush') inputSelect(hit, now);
		return;
	}
	if (input.mode === 'draw' && event.pointerId === input.pointerId && tools.active === 'brush') {
		inputSelect(hit, now);
		inputStamp(now, true);
	}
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
	input.mode = 'idle';
	input.pointerId = -1;
	input.stamped = false;
}

function inputLeave(event) {
	input.over = false;
	if (event.pointerType !== 'mouse' || input.mode !== 'idle') return;
	input.hovered = null;
	inputSelect(null, input.now());
}

function inputWheel(event) {
	event.preventDefault();
	inputSyncRect();
	inputLocate(event);
	const hit = inputHitGear(input.worldX, input.worldY);
	input.hovered = hit;
	inputSelect(hit, input.now());
	const raw = event.deltaMode === 1 ? event.deltaY * 32 : event.deltaY;
	const notch = Math.max(-2, Math.min(2, -raw / 100));
	if (notch === 0) return;
	const factor = Math.pow(1.12, notch);
	if (hit) inputScaleGearSpeed(hit, factor);
	else camera.zoomAt(input.screenX, input.screenY, factor);
}

function inputStep(paused = false) {
	if (input.mode !== 'draw') return;
	const tool = tools.active;
	if (tool !== 'living' && !input.selected) return;
	if (paused && input.stamped) return;
	input.worldX = camera.worldX(input.screenX);
	input.worldY = camera.worldY(input.screenY);
	const now = input.now();
	if (tool === 'brush') {
		const hit = inputHitGear(input.worldX, input.worldY);
		inputSelect(hit, now);
	}
	inputStamp(now, false);
}

if (typeof module !== 'undefined') module.exports = {input};
