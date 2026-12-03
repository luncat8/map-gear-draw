// owns: gear body/contour rendering, connection overlays and hover/selection highlights
// edit for: disc appearance, tone mapping, rotation aids, group colors and highlights
const render = {
	glass: true, notch: true, links: 'rims', context: null, fillFlash: false,
	toneMap: 'hue', exposure: 1.6, toneOut: new Float32Array(3),
	colors: [], init: renderInit, refresh: renderRefresh, draw: renderDraw,
	flash: renderFlash, flashStep: renderFlashStep, flashCount: renderFlashCount
};

// preallocated fill-flash slots (id + age): zero per-frame object or string allocations
const renderFlashMax = 64;
const renderFlashIds = new Int32Array(renderFlashMax);
const renderFlashAges = new Float32Array(renderFlashMax);
const renderFlashDuration = 0.3;

function renderFlash(id) {
	if (!render.fillFlash || !id) return;
	let slot = -1;
	let oldest = 0;
	for (let i = 0; i < renderFlashMax; i++) {
		if (renderFlashIds[i] === id) { slot = i; break; }
		if (renderFlashAges[i] > renderFlashAges[oldest]) oldest = i;
	}
	if (slot < 0) {
		for (let i = 0; i < renderFlashMax; i++) if (!renderFlashIds[i]) { slot = i; break; }
		if (slot < 0) slot = oldest;
	}
	renderFlashIds[slot] = id;
	renderFlashAges[slot] = 0;
}

function renderFlashCount() {
	let count = 0;
	for (let i = 0; i < renderFlashMax; i++) if (renderFlashIds[i]) count++;
	return count;
}

// wall-clock decay so rings clear even while the simulation is paused
function renderFlashStep(dt) {
	if (!(dt > 0)) return;
	for (let i = 0; i < renderFlashMax; i++) {
		if (!renderFlashIds[i]) continue;
		renderFlashAges[i] += dt;
		if (renderFlashAges[i] >= renderFlashDuration) {
			renderFlashIds[i] = 0;
			renderFlashAges[i] = 0;
		}
	}
}

function renderFlashRings(ctx) {
	for (let i = 0; i < renderFlashMax; i++) {
		const id = renderFlashIds[i];
		if (!id) continue;
		const progress = Math.min(1, renderFlashAges[i] / renderFlashDuration);
		for (let itemIndex = 0; itemIndex < gears.items.length; itemIndex++) {
			const item = gears.items[itemIndex];
			if (item.id !== id) continue;
			const extent = item.outerR ?? item.r;
			ctx.beginPath();
			ctx.arc(item.x, item.y, extent * (1 + 0.45 * progress), 0, Math.PI * 2);
			ctx.globalAlpha = (1 - progress) * 0.8;
			ctx.lineWidth = 2.5 / camera.scale;
			ctx.strokeStyle = 'rgba(255,255,255,0.9)';
			ctx.stroke();
			break;
		}
	}
	ctx.globalAlpha = 1;
}

function renderInit(canvas) {
	render.context = canvas.getContext('2d');
}

function renderRefresh() {
	render.colors.length = gears.groups.length;
	for (let i = 0; i < gears.groups.length; i++) {
		const hue = (gears.seed % 360 + i * 137.508) % 360;
		render.colors[i] = `hsla(${hue}, 48%, 70%, 0.64)`;
	}
}

function renderTrace(ctx, item, fillStyle, strokeStyle, lineWidth, plain = false) {
	if (!item.contour || plain) {
		ctx.beginPath();
		ctx.arc(item.x, item.y, item.r, 0, Math.PI * 2);
		if (fillStyle) {
			ctx.fillStyle = fillStyle;
			ctx.fill();
		}
		if (strokeStyle) {
			ctx.strokeStyle = strokeStyle;
			ctx.lineWidth = lineWidth;
			ctx.stroke();
		}
		return;
	}
	ctx.save();
	ctx.translate(item.x, item.y);
	ctx.rotate(item.angle);
	if (item.path) {
		if (fillStyle) {
			ctx.fillStyle = fillStyle;
			ctx.fill(item.path);
		}
		if (strokeStyle) {
			ctx.strokeStyle = strokeStyle;
			ctx.lineWidth = lineWidth;
			ctx.stroke(item.path);
		}
		ctx.restore();
		return;
	}
	ctx.beginPath();
	ctx.moveTo(item.contour[0], item.contour[1]);
	for (let i = 2; i < item.contour.length; i += 2) ctx.lineTo(item.contour[i], item.contour[i + 1]);
	ctx.closePath();
	if (fillStyle) {
		ctx.fillStyle = fillStyle;
		ctx.fill();
	}
	if (strokeStyle) {
		ctx.strokeStyle = strokeStyle;
		ctx.lineWidth = lineWidth;
		ctx.stroke();
	}
	ctx.restore();
}

// hue keeps channel ratios so hot overlaps brighten without drifting to white;
// reinhard soft-clips per channel; clamp is the raw additive look. writes into out.
function renderTone(r, g, b, mode, exposure, out) {
	if (mode === 'reinhard') {
		const e = exposure;
		out[0] = r * e / (1 + r * e);
		out[1] = g * e / (1 + g * e);
		out[2] = b * e / (1 + b * e);
	} else if (mode === 'clamp') {
		out[0] = r > 1 ? 1 : r;
		out[1] = g > 1 ? 1 : g;
		out[2] = b > 1 ? 1 : b;
	} else {
		const lum = r + g + b;
		if (lum > 0) {
			const t = 1 / (1 + lum);
			out[0] = r * t; out[1] = g * t; out[2] = b * t;
		} else {
			out[0] = out[1] = out[2] = 0;
		}
	}
	return out;
}

function renderDisc(ctx, item) {
	const fill = render.glass ? 'rgba(255,255,255,0.05)' : 'rgb(10,12,16)';
	renderTrace(ctx, item, fill, 'rgba(255,255,255,0.30)', 1.5 / camera.scale);
	if (!render.notch) return;
	const cosine = Math.cos(item.angle);
	const sine = Math.sin(item.angle);
	const notchR = item.rootR ?? item.r;
	ctx.beginPath();
	ctx.moveTo(item.x + cosine * notchR * 0.85, item.y + sine * notchR * 0.85);
	ctx.lineTo(item.x + cosine * notchR * 0.97, item.y + sine * notchR * 0.97);
	ctx.strokeStyle = 'rgba(255,255,255,0.65)';
	ctx.lineWidth = 2 / camera.scale;
	ctx.stroke();
	ctx.beginPath();
	ctx.arc(item.x, item.y, 1.5 / camera.scale, 0, Math.PI * 2);
	ctx.fillStyle = 'rgba(255,255,255,0.24)';
	ctx.fill();
}

function renderInk(ctx, item) {
	const image = ink.image(item);
	if (!image) return;
	// the mask is hard zero past the rim, so drawing the full extent needs no clip and leaves no halo
	const extent = item.outerR ?? item.r;
	ctx.save();
	ctx.translate(item.x, item.y);
	ctx.rotate(item.angle);
	ctx.globalCompositeOperation = 'lighter';
	ctx.drawImage(image, -extent, -extent, extent * 2, extent * 2);
	ctx.restore();
}

function renderConnections(ctx, plain = false) {
	if (render.links === 'off') return;
	const width = 1 / camera.scale;
	for (let i = 0; i < gears.items.length; i++) {
		const item = gears.items[i];
		if (!item.neighbors.length) continue;
		renderTrace(ctx, item, null, render.colors[item.group], width, plain);
	}
	if (render.links !== 'rims+axes') return;
	ctx.lineWidth = width;
	ctx.globalAlpha = 0.4;
	const golden = 2.399963229728653;
	for (let i = 0; i < gears.edges.length; i++) {
		const edge = gears.edges[i];
		let dx;
		let dy;
		if (edge.kind === 'concentric') {
			// centers coincide; a fixed golden-angle radius marks the child without spinning with it
			const angle = edge.b.id * golden;
			const radius = edge.b.rootR ?? edge.b.r;
			dx = Math.cos(angle) * radius;
			dy = Math.sin(angle) * radius;
		} else {
			dx = edge.b.x - edge.a.x;
			dy = edge.b.y - edge.a.y;
		}
		const distance = Math.hypot(dx, dy);
		ctx.strokeStyle = render.colors[edge.a.group];
		ctx.beginPath();
		// Explicit segments keep screen-space dashes stable without allocating a dash array per frame.
		for (let offset = 0; offset < distance; offset += 8 / camera.scale) {
			const end = Math.min(distance, offset + 4 / camera.scale);
			ctx.moveTo(edge.a.x + dx * offset / distance, edge.a.y + dy * offset / distance);
			ctx.lineTo(edge.a.x + dx * end / distance, edge.a.y + dy * end / distance);
		}
		ctx.stroke();
	}
	ctx.globalAlpha = 1;
}

// the hovered gear gets a brighter rim and faint fill; a selection that differs
// from hover (touch, wheel) keeps a quieter gold rim so the target stays readable
function renderHighlights(ctx, plain = false) {
	if (input.selected && input.selected !== input.hovered) {
		renderTrace(ctx, input.selected, null, 'rgba(213,189,139,0.62)', 2 / camera.scale, plain);
	}
	if (!input.hovered) return;
	renderTrace(ctx, input.hovered, plain ? null : 'rgba(255,255,255,0.04)', 'rgba(255,255,255,0.78)', 2 / camera.scale, plain);
}

// gravity mode projects the scene from the side: hollow rims (no teeth, no glass) with an
// axle tick for rotation, particles drawn as additive dots
function renderRim(ctx, item) {
	ctx.beginPath();
	ctx.arc(item.x, item.y, item.r, 0, Math.PI * 2);
	ctx.strokeStyle = 'rgba(255,255,255,0.55)';
	ctx.lineWidth = 1.5 / camera.scale;
	ctx.stroke();
	const cosine = Math.cos(item.angle);
	const sine = Math.sin(item.angle);
	ctx.beginPath();
	ctx.moveTo(item.x + cosine * item.r * 0.12, item.y + sine * item.r * 0.12);
	ctx.lineTo(item.x + cosine * item.r * 0.32, item.y + sine * item.r * 0.32);
	ctx.strokeStyle = 'rgba(255,255,255,0.4)';
	ctx.lineWidth = 2 / camera.scale;
	ctx.stroke();
}

// dots batch through a counting sort by color key so each color costs one fill call;
// the sort buffers allocate on first use so render.js also loads standalone in node tests
let renderParticleBuckets = null;
let renderParticleCursor = null;
let renderParticleOrder = null;

function renderParticles(ctx) {
	const n = particles.count;
	if (!n) return;
	if (!renderParticleBuckets) {
		renderParticleBuckets = new Int32Array(PARTICLE_COLORS + 1);
		renderParticleCursor = new Int32Array(PARTICLE_COLORS);
		renderParticleOrder = new Int32Array(PARTICLE_CAP);
	}
	renderParticleBuckets.fill(0);
	for (let i = 0; i < n; i++) renderParticleBuckets[particles.key[i] + 1]++;
	for (let b = 0; b < PARTICLE_COLORS; b++) {
		renderParticleBuckets[b + 1] += renderParticleBuckets[b];
		renderParticleCursor[b] = renderParticleBuckets[b];
	}
	for (let i = 0; i < n; i++) renderParticleOrder[renderParticleCursor[particles.key[i]]++] = i;
	const size = 3 / camera.scale;
	const half = size * 0.5;
	ctx.globalCompositeOperation = 'lighter';
	for (let b = 0; b < particles.colors.length; b++) {
		const start = renderParticleBuckets[b];
		if (start === renderParticleBuckets[b + 1]) continue;
		ctx.fillStyle = particles.colors[b];
		ctx.beginPath();
		for (let k = start; k < renderParticleBuckets[b + 1]; k++) {
			const i = renderParticleOrder[k];
			ctx.rect(particles.px[i] - half, particles.py[i] - half, size, size);
		}
		ctx.fill();
	}
	ctx.globalCompositeOperation = 'source-over';
}

function renderDraw() {
	const ctx = render.context;
	const ratio = camera.pixelRatio;
	ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
	ctx.clearRect(0, 0, camera.width, camera.height);
	ctx.translate(camera.width / 2, camera.height / 2);
	ctx.scale(camera.scale, camera.scale);
	ctx.translate(-camera.x, -camera.y);
	if (particles.mode === 'gravity') {
		for (let i = 0; i < gears.items.length; i++) renderRim(ctx, gears.items[i]);
		renderParticles(ctx);
		renderConnections(ctx, true);
		renderHighlights(ctx, true);
	} else if (particles.mode === 'off') {
		if (render.glass) {
			for (let i = 0; i < gears.items.length; i++) renderDisc(ctx, gears.items[i]);
			for (let i = 0; i < gears.items.length; i++) renderInk(ctx, gears.items[i]);
		} else {
			for (let i = 0; i < gears.items.length; i++) {
				renderDisc(ctx, gears.items[i]);
				renderInk(ctx, gears.items[i]);
			}
		}
		renderConnections(ctx);
		renderHighlights(ctx);
	} else {
		for (let i = 0; i < gears.items.length; i++) renderDisc(ctx, gears.items[i]);
		renderParticles(ctx);
		renderConnections(ctx);
		renderHighlights(ctx);
	}
	renderFlashRings(ctx);
	tools.preview(ctx);
}

if (typeof module !== 'undefined') module.exports = {render, renderTone};
