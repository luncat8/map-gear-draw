// owns: gear-local material buffers and brush/fill operations
// edit for: ink storage, stamps and display texture updates
const ink = {tex: 160, surfaces: new Map(), reset: inkReset, paint: inkPaint, fill: inkFill, image: inkImage};

function inkReset() {
	ink.surfaces.clear();
}

function inkSurface(item) {
	let surface = ink.surfaces.get(item);
	if (surface) return surface;
	const canvas = document.createElement('canvas');
	canvas.width = canvas.height = ink.tex;
	const context = canvas.getContext('2d');
	surface = {data: new Float32Array(ink.tex * ink.tex * 3), canvas, context, pixels: context.createImageData(ink.tex, ink.tex), dirty: true};
	ink.surfaces.set(item, surface);
	return surface;
}

function inkPaint(item, x, y, brush) {
	const dx = x - item.x;
	const dy = y - item.y;
	const cosine = Math.cos(item.angle);
	const sine = Math.sin(item.angle);
	const cx = (dx * cosine + dy * sine) / item.r;
	const cy = (-dx * sine + dy * cosine) / item.r;
	const radius = brush.size / 2 / item.r;
	const tex = ink.tex;
	const left = Math.max(0, Math.floor((cx - radius + 1) * tex / 2));
	const right = Math.min(tex - 1, Math.ceil((cx + radius + 1) * tex / 2));
	const top = Math.max(0, Math.floor((cy - radius + 1) * tex / 2));
	const bottom = Math.min(tex - 1, Math.ceil((cy + radius + 1) * tex / 2));
	const surface = inkSurface(item);
	const data = surface.data;
	for (let py = top; py <= bottom; py++) {
		const ly = (py + 0.5) * 2 / tex - 1;
		for (let px = left; px <= right; px++) {
			const lx = (px + 0.5) * 2 / tex - 1;
			if (lx * lx + ly * ly > 1) continue;
			const distance = Math.hypot(lx - cx, ly - cy) / radius;
			if (distance >= 1) continue;
			const weight = brush.flow * (brush.falloff === 'flat' ? Math.min(1, (1 - distance) * 5) : 1 - distance);
			const index = (py * tex + px) * 3;
			for (let channel = 0; channel < 3; channel++) data[index + channel] = Math.min(1, data[index + channel] + brush.rgb[channel] * weight);
		}
	}
	surface.dirty = true;
}

function inkFill(item, brush) {
	const surface = inkSurface(item);
	const tex = ink.tex;
	for (let y = 0; y < tex; y++) {
		const ly = (y + 0.5) * 2 / tex - 1;
		for (let x = 0; x < tex; x++) {
			const lx = (x + 0.5) * 2 / tex - 1;
			const index = (y * tex + x) * 3;
			const level = lx * lx + ly * ly <= 1 ? 0.5 : 0;
			for (let channel = 0; channel < 3; channel++) surface.data[index + channel] = brush.rgb[channel] * level;
		}
	}
	surface.dirty = true;
}

function inkImage(item) {
	const surface = ink.surfaces.get(item);
	if (!surface) return null;
	if (!surface.dirty) return surface.canvas;
	const data = surface.data;
	const pixels = surface.pixels.data;
	for (let i = 0, p = 0; i < data.length; i += 3, p += 4) {
		const alpha = Math.max(data[i], data[i + 1], data[i + 2]);
		pixels[p] = alpha ? data[i] / alpha * 255 : 0;
		pixels[p + 1] = alpha ? data[i + 1] / alpha * 255 : 0;
		pixels[p + 2] = alpha ? data[i + 2] / alpha * 255 : 0;
		pixels[p + 3] = alpha * 255;
	}
	surface.context.putImageData(surface.pixels, 0, 0);
	surface.dirty = false;
	return surface.canvas;
}

if (typeof module !== 'undefined') module.exports = {ink};
