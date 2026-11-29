// owns: glass-circle rendering, connection overlays and hover/selection highlights
// edit for: disc appearance, tone mapping, rotation aids, group colors and highlights
const render = {
	glass: true, notch: true, links: 'rims', context: null,
	toneMap: 'hue', exposure: 1.6, toneOut: new Float32Array(3),
	colors: [], init: renderInit, refresh: renderRefresh, draw: renderDraw
};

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

function renderCircle(ctx, item) {
	ctx.beginPath();
	ctx.arc(item.x, item.y, item.r, 0, Math.PI * 2);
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
	renderCircle(ctx, item);
	ctx.fillStyle = render.glass ? 'rgba(255,255,255,0.05)' : 'rgba(10,12,16,0.92)';
	ctx.fill();
	ctx.strokeStyle = 'rgba(255,255,255,0.30)';
	ctx.lineWidth = 1.5 / camera.scale;
	ctx.stroke();
	if (!render.notch) return;
	const cosine = Math.cos(item.angle);
	const sine = Math.sin(item.angle);
	ctx.beginPath();
	ctx.moveTo(item.x + cosine * item.r * 0.85, item.y + sine * item.r * 0.85);
	ctx.lineTo(item.x + cosine * item.r * 0.97, item.y + sine * item.r * 0.97);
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
	ctx.save();
	ctx.translate(item.x, item.y);
	ctx.rotate(item.angle);
	ctx.globalCompositeOperation = 'lighter';
	ctx.drawImage(image, -item.r, -item.r, item.r * 2, item.r * 2);
	ctx.restore();
}

function renderConnections(ctx) {
	if (render.links === 'off') return;
	ctx.lineWidth = 1 / camera.scale;
	for (let i = 0; i < gears.items.length; i++) {
		const item = gears.items[i];
		if (!item.neighbors.length) continue;
		renderCircle(ctx, item);
		ctx.strokeStyle = render.colors[item.group];
		ctx.stroke();
	}
	if (render.links !== 'rims+axes') return;
	ctx.globalAlpha = 0.4;
	const golden = 2.399963229728653;
	for (let i = 0; i < gears.edges.length; i++) {
		const edge = gears.edges[i];
		let dx;
		let dy;
		if (edge.kind === 'concentric') {
			// centers coincide; a fixed golden-angle radius marks the child without spinning with it
			const angle = edge.b.id * golden;
			dx = Math.cos(angle) * edge.b.r;
			dy = Math.sin(angle) * edge.b.r;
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
		renderCircle(ctx, input.selected);
		ctx.strokeStyle = 'rgba(213,189,139,0.62)';
		ctx.lineWidth = 2 / camera.scale;
		ctx.stroke();
	}
	if (!input.hovered) return;
	renderCircle(ctx, input.hovered);
	ctx.fillStyle = 'rgba(255,255,255,0.04)';
	ctx.fill();
	ctx.strokeStyle = 'rgba(255,255,255,0.78)';
	ctx.lineWidth = 2 / camera.scale;
	ctx.stroke();
}

function renderDraw() {
	const ctx = render.context;
	const ratio = camera.pixelRatio;
	ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
	ctx.clearRect(0, 0, camera.width, camera.height);
	ctx.translate(camera.width / 2, camera.height / 2);
	ctx.scale(camera.scale, camera.scale);
	ctx.translate(-camera.x, -camera.y);
	for (let i = 0; i < gears.items.length; i++) renderDisc(ctx, gears.items[i]);
	for (let i = 0; i < gears.items.length; i++) renderInk(ctx, gears.items[i]);
	renderConnections(ctx);
	renderHighlights(ctx);
	tools.preview(ctx);
}

if (typeof module !== 'undefined') module.exports = {render, renderTone};
