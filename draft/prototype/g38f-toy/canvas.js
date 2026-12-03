// owns: map canvas sizing, frame loop, pointer/touch/wheel input, particle pool
// edit for: input gestures, frame phases, spark behaviour

const PARTICLE_POOL = 180;
const ANALYSIS_INTERVAL = 100;

const particles = [];
let spawnCursor = 0;
let fluxCurrents = [];
let hoveredGearId = null;
let isPointerDown = false;
let draggedGearId = null;
const dragOffset = { x: 0, y: 0 };
let selectionChangeTime = 0;
let wasAlreadySelected = false;
const touchState = { dist: 0, angle: 0, targetGearId: null, active: false };
let lastFrame = 0;
let lastAnalysis = 0;
let centered = false;
let mapCanvas = null;
let mapCtx = null;
let mapWidth = 800;
let mapHeight = 600;
const drawOrder = [];
const sparkOpts = { hoveredGearId: null, selectedGearId: null, showKinematicDetails: true, time: 0 };

function initCanvas(canvas) {
	mapCanvas = canvas;
	mapCtx = canvas.getContext('2d');
	for (let i = 0; i < PARTICLE_POOL; i++) {
		particles.push({ x: 0, y: 0, vx: 0, vy: 0, color: '#fff', alpha: 1, size: 2, life: 0, maxLife: 0 });
	}
	updateSize();
	window.addEventListener('resize', updateSize);

	canvas.addEventListener('mousemove', onMouseMove);
	canvas.addEventListener('mousedown', onMouseDown);
	canvas.addEventListener('mouseup', onMouseUp);
	canvas.addEventListener('mouseleave', onMouseUp);
	canvas.addEventListener('wheel', onWheel, { passive: false });
	canvas.addEventListener('touchstart', onTouchStart, { passive: false });
	canvas.addEventListener('touchmove', onTouchMove, { passive: false });
	canvas.addEventListener('touchend', onTouchEnd);
	canvas.addEventListener('touchcancel', onTouchEnd);
}

function updateSize() {
	const container = mapCanvas.parentElement;
	const dpr = window.devicePixelRatio || 1;
	mapWidth = container.clientWidth;
	mapHeight = container.clientHeight;
	mapCanvas.width = Math.max(1, Math.round(mapWidth * dpr));
	mapCanvas.height = Math.max(1, Math.round(mapHeight * dpr));
	mapCanvas._dpr = dpr;

	if (fluxCurrents.length === 0) fluxCurrents = createInitialFluxCurrents(mapWidth, mapHeight, 28);
	if (!centered && mapWidth > 400 && mapHeight > 300) {
		centered = true;
		centerGearsOnView();
	}
}

// presets use fixed coordinates; shift the cluster to the real container centre once
function centerGearsOnView() {
	const gears = state.gears;
	if (!gears.length) return;
	let minX = Infinity;
	let maxX = -Infinity;
	let minY = Infinity;
	let maxY = -Infinity;
	for (const g of gears) {
		if (g.x < minX) minX = g.x;
		if (g.x > maxX) maxX = g.x;
		if (g.y < minY) minY = g.y;
		if (g.y > maxY) maxY = g.y;
	}
	const dx = mapWidth / 2 - (minX + maxX) / 2;
	const dy = mapHeight / 2 - (minY + maxY) / 2;
	if (Math.abs(dx) <= 20 && Math.abs(dy) <= 20) return;
	for (const g of gears) {
		g.x = Math.round(g.x + dx);
		g.y = Math.round(g.y + dy);
	}
	state.dirty = true;
}

function spawnParticle(x, y, color, size, life) {
	const p = particles[spawnCursor];
	spawnCursor = (spawnCursor + 1) % particles.length;
	p.x = x;
	p.y = y;
	p.vx = (Math.random() - 0.5) * 1.5;
	p.vy = (Math.random() - 0.5) * 1.5;
	p.color = color;
	p.alpha = 1;
	p.size = size;
	p.life = 0;
	p.maxLife = life;
}

function depositMaterial(gearId, materialId, amount) {
	const gear = state.gears.find(g => g.id === gearId);
	if (!gear) return;
	const current = gear.materials[materialId] || 0;
	gear.materials[materialId] = Number((current + amount).toFixed(3));
}

function getCanvasCoords(e) {
	const rect = mapCanvas.getBoundingClientRect();
	let clientX = 0;
	let clientY = 0;
	if ('touches' in e && e.touches.length > 0) {
		clientX = e.touches[0].clientX;
		clientY = e.touches[0].clientY;
	} else if ('changedTouches' in e && e.changedTouches.length > 0) {
		clientX = e.changedTouches[0].clientX;
		clientY = e.changedTouches[0].clientY;
	} else {
		clientX = e.clientX;
		clientY = e.clientY;
	}
	return { x: clientX - rect.left, y: clientY - rect.top };
}

function getTopGearAt(x, y) {
	let topGear = null;
	let highestZ = -Infinity;
	for (const g of state.gears) {
		const dx = x - g.x;
		const dy = y - g.y;
		if (dx * dx + dy * dy > (g.radius + 6) * (g.radius + 6)) continue;
		const z = g.zIndex || 0;
		if (z >= highestZ) {
			highestZ = z;
			topGear = g;
		}
	}
	return topGear;
}

function onMouseMove(e) {
	const { x, y } = getCanvasCoords(e);
	const topGear = getTopGearAt(x, y);
	hoveredGearId = topGear ? topGear.id : null;

	if (isPointerDown && draggedGearId) {
		moveDraggedGear(x, y, e.shiftKey);
		return;
	}

	// draw tool only: select mode must never deposit while dragging the map around
	if (isPointerDown && state.toolMode === 'draw') {
		// grace delay keeps a fresh selection from splashing paint
		const elapsed = performance.now() - selectionChangeTime;
		if ((wasAlreadySelected || elapsed > 180) && topGear) {
			depositMaterial(topGear.id, state.selectedMaterial.id, 0.05);
			spawnParticle(x, y, state.selectedMaterial.color, 3 + Math.random() * 2, 20);
		}
	}
}

function moveDraggedGear(x, y, shiftKey) {
	let newX = x - dragOffset.x;
	let newY = y - dragOffset.y;
	if (shiftKey) {
		for (const other of state.gears) {
			if (other.id === draggedGearId) continue;
			const dragged = state.gears.find(g => g.id === draggedGearId);
			const snappedMesh = snapToMesh({ ...dragged, x: newX, y: newY }, other);
			if (Math.hypot(newX - snappedMesh.x, newY - snappedMesh.y) < 16) {
				newX = snappedMesh.x;
				newY = snappedMesh.y;
				break;
			}
			const snappedConcentric = snapToConcentric({ ...dragged, x: newX, y: newY }, other);
			if (snappedConcentric && Math.hypot(newX - snappedConcentric.x, newY - snappedConcentric.y) < 16) {
				newX = snappedConcentric.x;
				newY = snappedConcentric.y;
				break;
			}
		}
	}
	for (const g of state.gears) {
		if (g.id === draggedGearId) {
			g.x = newX;
			g.y = newY;
		}
	}
	state.dirty = true;
}

function onMouseDown(e) {
	const { x, y } = getCanvasCoords(e);
	const topGear = getTopGearAt(x, y);
	isPointerDown = true;

	if (!topGear) {
		if (state.toolMode === 'select') selectGear(null);
		else if (state.toolMode === 'draw') {
			for (let i = 0; i < 6; i++) spawnParticle(x, y, state.selectedMaterial.glow, 2.5, 25);
		}
		return;
	}

	const wasSelected = state.selectedGearId === topGear.id;
	wasAlreadySelected = wasSelected;

	// bring the pressed gear visually to front
	let maxZ = 0;
	for (const g of state.gears) if ((g.zIndex || 0) > maxZ) maxZ = g.zIndex;
	topGear.zIndex = maxZ + 1;

	if (!wasSelected) {
		selectGear(topGear.id);
		selectionChangeTime = performance.now();
		sound.playSelect();
	}

	if (state.toolMode === 'draw' && wasSelected) {
		depositMaterial(topGear.id, state.selectedMaterial.id, 0.15);
		sound.playMaterialSplash();
	}

	// only the interact tool repositions gears; draw mode keeps the map stable
	if (state.toolMode === 'select') {
		draggedGearId = topGear.id;
		dragOffset.x = x - topGear.x;
		dragOffset.y = y - topGear.y;
	}
}

function onMouseUp() {
	isPointerDown = false;
	draggedGearId = null;
}

function onWheel(e) {
	e.preventDefault();
	const targetGearId = hoveredGearId || state.selectedGearId;
	if (!targetGearId) return;
	const delta = -Math.sign(e.deltaY) * 0.15;
	for (const g of state.gears) {
		if (g.id !== targetGearId) continue;
		g.freq = Number((g.freq + delta).toFixed(2));
		g.isDriver = true;
		propagateKinematics(state.gears, state.rels, targetGearId);
		state.dirty = true;
		sound.playGearTick(delta);
		return;
	}
}

function onTouchStart(e) {
	if (e.touches.length === 2) {
		e.preventDefault();
		const p1 = { x: e.touches[0].clientX, y: e.touches[0].clientY };
		const p2 = { x: e.touches[1].clientX, y: e.touches[1].clientY };
		const coords = getCanvasCoords({ clientX: (p1.x + p2.x) / 2, clientY: (p1.y + p2.y) / 2 });
		const topGear = getTopGearAt(coords.x, coords.y);
		touchState.active = true;
		touchState.dist = Math.hypot(p2.x - p1.x, p2.y - p1.y);
		touchState.angle = Math.atan2(p2.y - p1.y, p2.x - p1.x);
		touchState.targetGearId = topGear ? topGear.id : state.selectedGearId;
		return;
	}
	if (e.touches.length !== 1) return;

	const coords = getCanvasCoords(e);
	const topGear = getTopGearAt(coords.x, coords.y);
	isPointerDown = true;
	if (!topGear) return;

	const wasSelected = state.selectedGearId === topGear.id;
	wasAlreadySelected = wasSelected;
	if (!wasSelected) {
		selectGear(topGear.id);
		selectionChangeTime = performance.now();
	}
	draggedGearId = topGear.id;
	dragOffset.x = coords.x - topGear.x;
	dragOffset.y = coords.y - topGear.y;
}

function onTouchMove(e) {
	if (e.touches.length === 2 && touchState.active) {
		e.preventDefault();
		const p1 = { x: e.touches[0].clientX, y: e.touches[0].clientY };
		const p2 = { x: e.touches[1].clientX, y: e.touches[1].clientY };
		const dist = Math.hypot(p2.x - p1.x, p2.y - p1.y);
		const angle = Math.atan2(p2.y - p1.y, p2.x - p1.x);
		const dDist = dist - touchState.dist;
		const dAngle = angle - touchState.angle;

		if (touchState.targetGearId != null) {
			const delta = dDist * 0.005 + dAngle * 0.3;
			if (Math.abs(delta) > 0.02) {
				for (const g of state.gears) {
					if (g.id !== touchState.targetGearId) continue;
					g.freq = Number((g.freq + delta).toFixed(2));
					g.isDriver = true;
					propagateKinematics(state.gears, state.rels, g.id);
					state.dirty = true;
					break;
				}
				touchState.dist = dist;
				touchState.angle = angle;
			}
		}
		return;
	}
	if (e.touches.length === 1 && draggedGearId) {
		const coords = getCanvasCoords(e);
		for (const g of state.gears) {
			if (g.id === draggedGearId) {
				g.x = coords.x - dragOffset.x;
				g.y = coords.y - dragOffset.y;
			}
		}
		state.dirty = true;
	}
}

function onTouchEnd() {
	touchState.active = false;
	isPointerDown = false;
	draggedGearId = null;
}

function startLoop() {
	lastFrame = performance.now();
	lastAnalysis = 0;
	requestAnimationFrame(frame);
}

function frame(now) {
	const dt = Math.min(0.08, (now - lastFrame) / 1000);
	lastFrame = now;

	if (state.dirty || now - lastAnalysis > ANALYSIS_INTERVAL) {
		refreshSystem();
		lastAnalysis = now;
		state.dirty = false;
	}

	if (state.isPlaying) stepSimulation(dt);

	drawFrame(now);
	requestAnimationFrame(frame);
}

function stepSimulation(dt) {
	for (const g of state.gears) g.angle += g.freq * dt;
	redistributeMaterials(state.gears, state.rels, dt, state.fluxSpeedMultiplier);

	// occasional flux spark across overlapping gears that hold material
	if (Math.random() >= 0.25) return;
	for (const rel of state.rels) {
		if (rel.type !== 'overlap') continue;
		if (!hasStoredMaterial(rel.g1) && !hasStoredMaterial(rel.g2)) continue;
		const midX = (rel.g1.x + rel.g2.x) / 2 + (Math.random() - 0.5) * 30;
		const midY = (rel.g1.y + rel.g2.y) / 2 + (Math.random() - 0.5) * 30;
		spawnParticle(midX, midY, state.selectedMaterial.glow, 2 + Math.random() * 2.5, 20 + Math.random() * 25);
	}
}

function drawFrame(now) {
	const dpr = mapCanvas._dpr || 1;
	const time = now * 0.001;
	const ctx = mapCtx;

	ctx.setTransform(1, 0, 0, 1, 0, 0);
	ctx.clearRect(0, 0, mapCanvas.width, mapCanvas.height);
	ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

	drawBackground(ctx, mapWidth, mapHeight, state.mapTheme, time, state.showHiddenFlux, fluxCurrents);

	sparkOpts.hoveredGearId = hoveredGearId;
	sparkOpts.selectedGearId = state.selectedGearId;
	sparkOpts.time = time;
	drawConnections(ctx, state.rels, sparkOpts);

	drawOrder.length = 0;
	for (const g of state.gears) drawOrder.push(g);
	drawOrder.sort(byZIndex);

	for (const gear of drawOrder) drawGearBody(ctx, gear, state.globalGlassMode && gear.glass);
	for (const gear of drawOrder) drawGearMaterialsAdditive(ctx, gear, time);
	for (const gear of drawOrder) {
		drawGearRimAndHighlights(ctx, gear, state.activeIds.has(gear.id), sparkOpts);
	}

	drawSelectionGrace(ctx, now);
	drawParticles(ctx, particles);
}

function byZIndex(a, b) {
	return (a.zIndex || 0) - (b.zIndex || 0);
}

// brief ring while a fresh selection is still inside the draw grace window
function drawSelectionGrace(ctx, now) {
	if (!isPointerDown || !state.selectedGearId) return;
	const elapsed = now - selectionChangeTime;
	if (elapsed >= 200 || wasAlreadySelected) return;
	const gear = state.gears.find(g => g.id === state.selectedGearId);
	if (!gear) return;

	const progress = elapsed / 200;
	ctx.save();
	ctx.translate(gear.x, gear.y);
	ctx.beginPath();
	ctx.arc(0, 0, gear.radius * (0.8 + progress * 0.35), 0, Math.PI * 2);
	ctx.strokeStyle = `rgba(56, 189, 248, ${0.9 - progress * 0.7})`;
	ctx.lineWidth = 2.5;
	ctx.stroke();
	ctx.font = '10px system-ui, sans-serif';
	ctx.fillStyle = '#38bdf8';
	ctx.textAlign = 'center';
	ctx.fillText('Selected • Ready to Draw', 0, -gear.radius - 22);
	ctx.restore();
}

// canvas coordinate of the view centre, for placing new gears
function canvasCenter() {
	return { x: mapWidth / 2, y: mapHeight / 2 };
}
