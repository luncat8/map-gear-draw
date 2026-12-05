// owns: gear body/contour rendering, connection overlays and hover/selection highlights
// edit for: disc appearance, tone mapping, rotation aids, group colors and highlights
const render = {
	glass: true, notch: true, links: 'rims', context: null, fillFlash: false,
	toneMap: 'hue', exposure: 1.6, toneOut: new Float32Array(3),
	colors: [], init: renderInit, refresh: renderRefresh, draw: renderDraw,
	flash: renderFlash, flashStep: renderFlashStep, flashCount: renderFlashCount,
	fullMarker: renderFullMarker
};

// preallocated fill-flash slots (id + age): zero per-frame object or string allocations
const renderFlashMax = 64;
const renderFlashIds = new Int32Array(renderFlashMax);
const renderFlashAges = new Float32Array(renderFlashMax);
const renderFlashDuration = 0.3;

// screen-space "full" badge cache: label and width depend only on the count, so they are rebuilt
// only when the count changes, keeping the per-frame draw allocation-free
const renderFullMargin = 16;
const renderFullFont = '600 12px ui-sans-serif, system-ui, -apple-system, sans-serif';
let renderFullCount = -1;
let renderFullLabel = '';
let renderFullWidth = 0;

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

// small screen-space badge shown only when particle spawning is blocked at the cap, so a brush
// that suddenly paints nothing explains itself; a gentle pulse draws the eye while it is full
function renderFullMarker(ctx) {
	if (!particlesFull()) return;
	const count = particles.count;
	if (count !== renderFullCount) {
		renderFullCount = count;
		renderFullLabel = 'FULL ' + count;
		ctx.font = renderFullFont;
		renderFullWidth = ctx.measureText(renderFullLabel).width;
	}
	const padX = 9;
	const padY = 6;
	const width = renderFullWidth + padX * 2;
	const height = 12 + padY * 2;
	const x = renderFullMargin;
	const y = renderFullMargin;
	ctx.font = renderFullFont;
	ctx.globalAlpha = 0.82 + 0.18 * Math.sin(performance.now() * 0.004);
	ctx.fillStyle = 'rgba(24,26,32,0.82)';
	ctx.strokeStyle = 'rgba(255,110,80,0.95)';
	ctx.lineWidth = 1;
	ctx.beginPath();
	ctx.moveTo(x + 5, y);
	ctx.arcTo(x + width, y, x + width, y + height, 5);
	ctx.arcTo(x + width, y + height, x, y + height, 5);
	ctx.arcTo(x, y + height, x, y, 5);
	ctx.arcTo(x, y, x + width, y, 5);
	ctx.closePath();
	ctx.fill();
	ctx.stroke();
	ctx.fillStyle = '#ffd9d0';
	ctx.fillText(renderFullLabel, x + padX, y + padY + 9);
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

function renderTrace(ctx, item, fillStyle, strokeStyle, lineWidth) {
	if (particles.mode === 'gravity') fillStyle = null;
	if (!item.contour || particles.mode === 'gravity') {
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
	const tinted = ink.gearColor && item.tint;
	const rim = tinted ? item.tintStyle : particles.mode === 'gravity' ? 'rgba(255,255,255,0.60)' : 'rgba(255,255,255,0.30)';
	const width = (tinted ? 2.5 : 1.5) / camera.scale;
	if (!gpu.materialActive) renderTrace(ctx, item, particles.mode === 'gravity' ? null : render.glass ? 'rgba(255,255,255,0.05)' : 'rgb(10,12,16)', rim, width);
	else renderGpuDisc(ctx, item, rim, width);
	renderNotch(ctx, item);
}

// the GPU path composites disc bodies into the HDR material; an opaque disc still punches out the
// 2D rims drawn before it, so covered gears stay hidden exactly as with the CPU fill
function renderGpuDisc(ctx, item, rim, width) {
	if (!render.glass) {
		ctx.globalCompositeOperation = 'destination-out';
		renderTrace(ctx, item, '#000', null, 0);
		ctx.globalCompositeOperation = 'source-over';
	}
	renderTrace(ctx, item, null, rim, width);
}

function renderNotch(ctx, item) {
	if (!render.notch) return;
	const cosine = Math.cos(item.angle);
	const sine = Math.sin(item.angle);
	const notchR = particles.mode === 'gravity' ? item.r : (item.rootR ?? item.r);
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

function renderConnections(ctx) {
	if (render.links === 'off') return;
	const width = 1 / camera.scale;
	for (let i = 0; i < gears.items.length; i++) {
		const item = gears.items[i];
		if (!item.neighbors.length) continue;
		renderTrace(ctx, item, null, render.colors[item.group], width);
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
function renderHighlights(ctx) {
	if (input.selected && input.selected !== input.hovered) {
		renderTrace(ctx, input.selected, null, 'rgba(213,189,139,0.62)', 2 / camera.scale);
	}
	if (!input.hovered) return;
	renderTrace(ctx, input.hovered, 'rgba(255,255,255,0.04)', 'rgba(255,255,255,0.78)', 2 / camera.scale);
}

function renderDraw() {
	const ctx = render.context;
	const ratio = camera.pixelRatio;
	ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
	ctx.clearRect(0, 0, camera.width, camera.height);
	ctx.translate(camera.width / 2, camera.height / 2);
	ctx.scale(camera.scale, camera.scale);
	ctx.translate(-camera.x, -camera.y);
	// when the GPU backend is live it composites ink + particles into the HDR present; here we only
	// draw the thin 2D overlays (rims/notch, connections, highlights, flash, brush, full badge)
	const gpuMaterial = gpu.available && gpu.present();
	if (gpuMaterial) {
		for (let i = 0; i < gears.items.length; i++) renderDisc(ctx, gears.items[i]);
	} else if (particles.mode !== 'off') {
		for (let i = 0; i < gears.items.length; i++) renderDisc(ctx, gears.items[i]);
		particles.draw(ctx);
	} else if (render.glass) {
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
	renderFlashRings(ctx);
	tools.preview(ctx);
	ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
	renderFullMarker(ctx);
}

if (typeof module !== 'undefined') module.exports = {render, renderTone};
