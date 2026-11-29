// owns: glass-circle rendering, additive tone-mapped ink pass, connection and selection overlays
// edit for: disc appearance, tone mapping, rotation aids, group links and hover/selection highlights
const render = {
	glass: true, notch: true, links: 'rims', toneMap: 'hue', exposure: 1.6,
	context: null, inkCanvas: null, inkContext: null, inkImage: null, colors: [],
	init: renderInit, configure: renderConfigure, refresh: renderRefresh,
	toneMapBuffer: renderToneMap, draw: renderDraw
};

function renderInit(canvas) {
	render.context = canvas.getContext('2d');
	render.inkCanvas = document.createElement('canvas');
	render.inkCanvas.width = ink.tex;
	render.inkCanvas.height = ink.tex;
	render.inkContext = render.inkCanvas.getContext('2d');
	render.inkImage = render.inkContext.createImageData(ink.tex, ink.tex);
}

function renderConfigure(key, value) {
	if (key === 'toneMap') {
		if (value === 'hue' || value === 'reinhard' || value === 'clamp') render.toneMap = value;
		return;
	}
	if (key === 'exposure' && Number.isFinite(value)) {
		render.exposure = Math.max(0.5, Math.min(3, value));
	}
}

function renderRefresh() {
	render.colors.length = gears.groups.length;
	for (let i = 0; i < gears.groups.length; i++) {
		const hue = (gears.seed % 360 + i * 137.508) % 360;
		render.colors[i] = `hsla(${hue}, 48%, 70%, 0.64)`;
	}
}

// Store alpha = max(R, G, B) and unpremultiply RGB so ImageData keeps unpainted glass pixels transparent.
function renderToneMap(data, out, mode, exposure) {
	const count = data.length / 3;
	for (let p = 0; p < count; p++) {
		const si = p * 3;
		const di = p * 4;
		const r = data[si];
		const g = data[si + 1];
		const b = data[si + 2];
		const m = r > g ? (r > b ? r : b) : (g > b ? g : b);
		if (m <= 0) {
			out[di] = out[di + 1] = out[di + 2] = out[di + 3] = 0;
			continue;
		}
		let or;
		let og;
		let ob;
		if (mode === 'clamp') {
			or = r > 1 ? 1 : r;
			og = g > 1 ? 1 : g;
			ob = b > 1 ? 1 : b;
		} else if (mode === 'reinhard') {
			const re = r * exposure;
			const ge = g * exposure;
			const be = b * exposure;
			or = re / (1 + re);
			og = ge / (1 + ge);
			ob = be / (1 + be);
		} else {
			const t = exposure / (1 + m * exposure);
			or = r * t;
			og = g * t;
			ob = b * t;
		}
		const a = or > og ? (or > ob ? or : ob) : (og > ob ? og : ob);
		const invA = 255 / a;
		out[di] = or * invA + 0.5;
		out[di + 1] = og * invA + 0.5;
		out[di + 2] = ob * invA + 0.5;
		out[di + 3] = a * 255 + 0.5;
	}
}

function renderCircle(ctx, item) {
	ctx.beginPath();
	ctx.arc(item.x, item.y, item.r, 0, Math.PI * 2);
}

function renderBase(ctx, item) {
	renderCircle(ctx, item);
	ctx.fillStyle = render.glass ? 'rgba(255,255,255,0.05)' : 'rgba(10,12,16,0.92)';
	ctx.fill();
}

function renderInk(ctx, item) {
	if (!ink.hasInk(item)) return;
	const slot = ink.slot(item);
	renderToneMap(slot.data, render.inkImage.data, render.toneMap, render.exposure);
	render.inkContext.putImageData(render.inkImage, 0, 0);
	ctx.save();
	renderCircle(ctx, item);
	ctx.clip();
	ctx.translate(item.x, item.y);
	ctx.rotate(item.angle);
	ctx.globalCompositeOperation = 'lighter';
	ctx.drawImage(render.inkCanvas, -item.r, -item.r, item.r * 2, item.r * 2);
	ctx.restore();
}

function renderTrim(ctx, item) {
	renderCircle(ctx, item);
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
	for (let i = 0; i < gears.items.length; i++) renderBase(ctx, gears.items[i]);
	for (let i = 0; i < gears.items.length; i++) renderInk(ctx, gears.items[i]);
	for (let i = 0; i < gears.items.length; i++) renderTrim(ctx, gears.items[i]);
	renderConnections(ctx);
	renderHighlights(ctx);
}

if (typeof module !== 'undefined') module.exports = {render};
