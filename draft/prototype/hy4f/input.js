// owns: stage pointer, wheel, pinch and keyboard input of the atlas
// edit for: gestures, shortcuts, paint delays

const pointers = new Map();
let stageCanvas = null;
let gesture = null;
let pending = null;
let downPoint = null;
let suppressUntil = 0;
let lastPaint = 0;
const pointerPos = { x: 0, y: 0, active: false };

function initInput(canvas) {
	stageCanvas = canvas;
	canvas.addEventListener('pointerdown', onPointerDown);
	canvas.addEventListener('pointermove', onPointerMove);
	canvas.addEventListener('pointerup', onPointerUp);
	canvas.addEventListener('pointercancel', onPointerUp);
	canvas.addEventListener('pointerleave', onPointerLeave);
	canvas.addEventListener('wheel', onWheel, { passive: false });
	window.addEventListener('keydown', onKey);
}

function toWorld(clientX, clientY) {
	const rect = stageCanvas.getBoundingClientRect();
	const v = state.view;
	return {
		x: (clientX - rect.left - v.ox) / v.scale,
		y: (clientY - rect.top - v.oy) / v.scale,
	};
}

function paint(gearId, point) {
	const s = state.settings;
	if (!s.drawMode) return;
	const strength = 0.11 + s.brushSize / 190;
	const recipients = addMaterial(state.world, gearId, hexToRgb(s.color), strength);
	const g = state.world.gears.find(x => x.id === gearId);
	if (g && Math.hypot(g.x - point.x, g.y - point.y) > g.r) g.flash = 1;
	lastPaint = performance.now();
	if (recipients.length > 1) showToast('Material split across ' + recipients.length + ' overlapping gears');
	publishUi();
}

function cancelPending() {
	if (pending) {
		clearTimeout(pending.timer);
		pending = null;
	}
}

// 0..1 progress of the selection-to-draw charge ring, owned by input
function chargeProgress(now) {
	if (!pending) return 0;
	return Math.max(0, Math.min(1, 1 - (pending.at - now) / 280));
}

function schedulePaint(gearId, point, delay) {
	cancelPending();
	const at = performance.now() + delay;
	const timer = setTimeout(() => {
		pending = null;
		paint(gearId, point);
	}, delay);
	pending = { timer, at };
}

function onPointerDown(e) {
	if (Date.now() < suppressUntil) return;
	e.currentTarget.setPointerCapture(e.pointerId);
	const p = toWorld(e.clientX, e.clientY);
	const w = state.world;
	pointers.set(e.pointerId, p);
	pointerPos.x = p.x;
	pointerPos.y = p.y;
	pointerPos.active = true;
	downPoint = { x: p.x, y: p.y };

	if (pointers.size === 2) {
		cancelPending();
		const pts = [...pointers.values()];
		const id = state.selectedId ?? hitTest(w, pts[0].x, pts[0].y)?.id ?? 1;
		gesture = { gearId: id, lastDist: Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y) };
		showToast('Pinch to tune rotation frequency');
		return;
	}
	if (pointers.size > 2) return;

	const hit = hitTest(w, p.x, p.y);
	state.hoverId = hit ? hit.id : null;
	if (hit) {
		const changed = state.selectedId !== hit.id;
		state.selectedId = hit.id;
		hit.flash = Math.max(hit.flash, 0.45);
		if (state.settings.drawMode) {
			schedulePaint(hit.id, p, changed ? 280 : 50);
		}
	} else if (state.settings.drawMode) {
		const near = nearestGear(w, p.x, p.y);
		if (near) {
			schedulePaint(near.id, p, 160);
			showToast('Droplet routed to nearest gear surface');
		}
	}
	publishUi();
}

function onPointerMove(e) {
	const p = toWorld(e.clientX, e.clientY);
	pointerPos.x = p.x;
	pointerPos.y = p.y;
	pointerPos.active = true;
	if (pointers.has(e.pointerId)) pointers.set(e.pointerId, p);
	const w = state.world;
	state.hoverId = hitTest(w, p.x, p.y)?.id ?? null;

	if (pointers.size === 2 && gesture) {
		const pts = [...pointers.values()];
		const dist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
		if (dist > 12 && gesture.lastDist > 12) {
			const g = w.gears.find(x => x.id === gesture.gearId);
			if (g) {
				const current = g.ratio * (w.freqs[w.compOf[g.id]] || 0);
				const factor = Math.max(0.8, Math.min(1.25, dist / gesture.lastDist));
				setFrequency(w, g.id, current * factor);
				publishUi();
			}
		}
		gesture.lastDist = dist;
		return;
	}

	if (e.buttons & 1 && pointers.size === 1 && downPoint) {
		const moved = Math.hypot(p.x - downPoint.x, p.y - downPoint.y);
		if (moved > 14) {
			cancelPending();
			if (state.settings.drawMode && performance.now() - lastPaint > 105) {
				const target = hitTest(w, p.x, p.y) || nearestGear(w, p.x, p.y, 130);
				if (target) paint(target.id, p);
			}
		}
	}
}

function onPointerUp(e) {
	pointers.delete(e.pointerId);
	if (e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId);
	if (gesture && pointers.size < 2) {
		gesture = null;
		suppressUntil = Date.now() + 350;
		publishUi();
	}
	downPoint = null;
}

function onPointerLeave() {
	pointerPos.active = false;
	state.hoverId = null;
}

function onWheel(e) {
	e.preventDefault();
	const p = toWorld(e.clientX, e.clientY);
	const w = state.world;
	const hit = hitTest(w, p.x, p.y);
	const id = hit ? hit.id : state.selectedId;
	if (id === null) return;
	const g = w.gears.find(x => x.id === id);
	if (!g) return;
	const current = g.ratio * (w.freqs[w.compOf[id]] || 0);
	const step = e.shiftKey ? 0.01 : 0.04;
	setFrequency(w, id, current + (e.deltaY < 0 ? step : -step));
	if (!hit) state.selectedId = id;
	publishUi();
}

function onKey(e) {
	if (e.target && e.target.closest && e.target.closest('input,select,textarea,button')) return;
	const k = e.key.toLowerCase();
	const s = state.settings;
	if (k === 'd') s.drawMode = !s.drawMode;
	else if (k === 'g') s.glass = !s.glass;
	else if (k === 'l') s.showLinks = !s.showLinks;
	else if (k === ' ') {
		e.preventDefault();
		s.paused = !s.paused;
	} else if (k === 'c') clearMaterial(state.world);
	else return;
	publishUi();
}
