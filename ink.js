// owns: gear-local material buffers and brush/fill operations
// edit for: ink storage, stamps, fade and transfer
const ink = {
	tex: 160, surfaces: new Map(),
	redistMode: 'level', transferRate: 0.5, fadeHalfLife: 0, brushMix: 'add', brushCap: true,
	pairs: [], pairsDirty: true, elapsed: 0,
	lx: null, mapFine: null, mapCoarse: null, mapU: null, mapV: null, sharers: null,
	reset: inkReset, paint: inkPaint, fill: inkFill, image: inkImage, step: inkStep, rebuild: inkRebuild,
	createSurface: inkCreateSurface, paintSurface: inkPaintSurface, surfaceImage: inkSurfaceImage, fadeSurface: inkFadeSurface
};

ink.lx = new Float32Array(ink.tex);
ink.mapFine = new Int32Array(ink.tex * ink.tex);
ink.mapCoarse = new Int32Array(ink.tex * ink.tex);
ink.mapU = new Float32Array(ink.tex * ink.tex);
ink.mapV = new Float32Array(ink.tex * ink.tex);
ink.sharers = new Uint16Array(ink.tex * ink.tex);
for (let i = 0; i < ink.tex; i++) ink.lx[i] = (i + 0.5) * 2 / ink.tex - 1;

function inkReset() {
	ink.surfaces.clear();
	ink.pairs.length = 0;
	ink.pairsDirty = true;
	ink.elapsed = 0;
}

function inkCreateSurface() {
	const canvas = document.createElement('canvas');
	canvas.width = canvas.height = ink.tex;
	const context = canvas.getContext('2d');
	return {data: new Float32Array(ink.tex * ink.tex * 3), canvas, context, pixels: context.createImageData(ink.tex, ink.tex), dirty: true, total: 0, toneMap: null, exposure: null};
}

function inkSurface(item) {
	let surface = ink.surfaces.get(item);
	if (surface) return surface;
	surface = inkCreateSurface();
	ink.surfaces.set(item, surface);
	return surface;
}

function inkRadius(item) {
	return item.rootR ?? item.r;
}

function inkPaint(item, x, y, brush) {
	inkPaintSurface(inkSurface(item), item, x, y, brush);
}

function inkPaintSurface(surface, item, x, y, brush) {
	const discR = inkRadius(item);
	const dx = x - item.x;
	const dy = y - item.y;
	const cosine = Math.cos(item.angle);
	const sine = Math.sin(item.angle);
	const cx = (dx * cosine + dy * sine) / discR;
	const cy = (-dx * sine + dy * cosine) / discR;
	const radius = brush.size / 2 / discR;
	const tex = ink.tex;
	const left = Math.max(0, Math.floor((cx - radius + 1) * tex / 2));
	const right = Math.min(tex - 1, Math.ceil((cx + radius + 1) * tex / 2));
	const top = Math.max(0, Math.floor((cy - radius + 1) * tex / 2));
	const bottom = Math.min(tex - 1, Math.ceil((cy + radius + 1) * tex / 2));
	const data = surface.data;
	const cover = ink.brushMix === 'cover';
	const capped = ink.brushCap;
	let added = 0;
	for (let py = top; py <= bottom; py++) {
		const ly = (py + 0.5) * 2 / tex - 1;
		for (let px = left; px <= right; px++) {
			const lx = (px + 0.5) * 2 / tex - 1;
			if (lx * lx + ly * ly > 1) continue;
			const distance = Math.hypot(lx - cx, ly - cy) / radius;
			if (distance >= 1) continue;
			const weight = brush.flow * (brush.falloff === 'flat' ? Math.min(1, (1 - distance) * 5) : 1 - distance);
			const index = (py * tex + px) * 3;
			for (let channel = 0; channel < 3; channel++) {
				const before = data[index + channel];
				const after = inkMix(before, brush.rgb[channel], weight, cover, capped);
				data[index + channel] = after;
				added += after - before;
			}
		}
	}
	surface.total += added;
	surface.dirty = true;
}

// brush mix is separate from overlap transfer: cover blends toward the brush color, add accumulates
// light; the cap stops additive repeats at the brush channel so strokes never wash out toward white,
// yet never darkens ink that was already brighter
function inkMix(before, target, weight, cover, capped) {
	if (cover) return before + (target - before) * weight;
	return Math.min(capped ? Math.max(before, target) : 1, before + target * weight);
}

function inkFill(item, brush, replace = false) {
	const surface = inkSurface(item);
	const tex = ink.tex;
	let total = 0;
	const cover = ink.brushMix === 'cover';
	const capped = ink.brushCap;
	if (replace) surface.data.fill(0);
	for (let y = 0; y < tex; y++) {
		const ly = (y + 0.5) * 2 / tex - 1;
		for (let x = 0; x < tex; x++) {
			const lx = (x + 0.5) * 2 / tex - 1;
			const index = (y * tex + x) * 3;
			if (lx * lx + ly * ly > 1) continue;
			for (let channel = 0; channel < 3; channel++) {
				const after = replace ? brush.rgb[channel] * 0.5 : inkMix(surface.data[index + channel], brush.rgb[channel], 0.5, cover, capped);
				surface.data[index + channel] = after;
				total += after;
			}
		}
	}
	surface.total = total;
	surface.dirty = true;
}

function inkImage(item) {
	const surface = ink.surfaces.get(item);
	if (!surface) return null;
	return inkSurfaceImage(surface);
}

function inkSurfaceImage(surface) {
	if (!surface.dirty && surface.toneMap === render.toneMap && surface.exposure === render.exposure) return surface.canvas;
	surface.toneMap = render.toneMap;
	surface.exposure = render.exposure;
	const data = surface.data;
	const pixels = surface.pixels.data;
	const toneOut = render.toneOut;
	for (let i = 0, p = 0; i < data.length; i += 3, p += 4) {
		if (data[i] || data[i + 1] || data[i + 2]) {
			renderTone(data[i], data[i + 1], data[i + 2], render.toneMap, render.exposure, toneOut);
			const alpha = Math.max(toneOut[0], toneOut[1], toneOut[2]);
			pixels[p] = alpha ? toneOut[0] / alpha * 255 : 0;
			pixels[p + 1] = alpha ? toneOut[1] / alpha * 255 : 0;
			pixels[p + 2] = alpha ? toneOut[2] / alpha * 255 : 0;
			pixels[p + 3] = alpha * 255;
		} else {
			pixels[p + 3] = 0;
		}
	}
	surface.context.putImageData(surface.pixels, 0, 0);
	surface.dirty = false;
	return surface.canvas;
}

function inkRebuild() {
	ink.pairs.length = 0;
	const items = gears.items;
	for (let i = 0; i < items.length; i++) {
		const a = items[i];
		const ra = inkRadius(a);
		for (let j = i + 1; j < items.length; j++) {
			const b = items[j];
			const rb = inkRadius(b);
			const distance = Math.hypot(a.x - b.x, a.y - b.y);
			if (distance < 1 || distance >= ra + rb - 1) continue;
			ink.pairs.push(ra <= rb ? {source: null, receiver: null, fine: a, coarse: b} : {source: null, receiver: null, fine: b, coarse: a});
		}
	}
	ink.pairsDirty = false;
}

function inkStep(dt) {
	if (!(dt > 0)) return;
	ink.elapsed = Math.min(ink.elapsed + dt, 4 / 30);
	while (ink.elapsed >= 1 / 30) {
		ink.elapsed -= 1 / 30;
		if (ink.pairsDirty) inkRebuild();
		inkFade();
		for (let i = 0; i < ink.pairs.length; i++) {
			const pair = ink.pairs[i];
			if (ink.redistMode === 'level') inkLevel(pair.fine, pair.coarse);
			else inkEmpty(pair.fine, pair.coarse, pair);
		}
	}
}

function inkFade() {
	if (!(ink.fadeHalfLife > 0)) return;
	const factor = Math.exp(-Math.LN2 / (30 * ink.fadeHalfLife));
	const items = gears.items;
	for (let i = 0; i < items.length; i++) {
		const surface = ink.surfaces.get(items[i]);
		if (surface) inkFadeSurface(surface, factor);
	}
}

function inkFadeSurface(surface, factor = ink.fadeHalfLife > 0 ? Math.exp(-Math.LN2 / (30 * ink.fadeHalfLife)) : 1) {
	if (factor === 1 || surface.total === 0) return;
	surface.total *= factor;
	// Flush to exact zero so the empty-gear rule re-arms instead of chasing denormals.
	if (surface.total < 1e-4) {
		surface.data.fill(0);
		surface.total = 0;
	} else for (let j = 0; j < surface.data.length; j++) surface.data[j] *= factor;
	surface.dirty = true;
}

// fills ink.mapFine/mapCoarse with texel index pairs for the lens, walking the finer (smaller) gear
// so every coarse texel inside the lens is reached; returns the pair count.
function inkLensMap(fine, coarse) {
	const rf = inkRadius(fine);
	const rc = inkRadius(coarse);
	const left = Math.max(fine.x - rf, coarse.x - rc);
	const right = Math.min(fine.x + rf, coarse.x + rc);
	const top = Math.max(fine.y - rf, coarse.y - rc);
	const bottom = Math.min(fine.y + rf, coarse.y + rc);
	if (left >= right || top >= bottom) return 0;
	const tex = ink.tex;
	const half = tex / 2;
	const cosFine = Math.cos(fine.angle);
	const sinFine = Math.sin(fine.angle);
	const cosCoarse = Math.cos(coarse.angle);
	const sinCoarse = Math.sin(coarse.angle);
	let minX = 1, maxX = -1, minY = 1, maxY = -1;
	for (let corner = 0; corner < 4; corner++) {
		const dx = (corner & 1 ? right : left) - fine.x;
		const dy = (corner & 2 ? bottom : top) - fine.y;
		const lx = (dx * cosFine + dy * sinFine) / rf;
		const ly = (-dx * sinFine + dy * cosFine) / rf;
		if (lx < minX) minX = lx;
		if (lx > maxX) maxX = lx;
		if (ly < minY) minY = ly;
		if (ly > maxY) maxY = ly;
	}
	const x0 = Math.max(0, Math.floor((minX + 1) * half));
	const x1 = Math.min(tex - 1, Math.floor((maxX + 1) * half));
	const y0 = Math.max(0, Math.floor((minY + 1) * half));
	const y1 = Math.min(tex - 1, Math.floor((maxY + 1) * half));
	let count = 0;
	for (let py = y0; py <= y1; py++) {
		const ly = ink.lx[py];
		for (let px = x0; px <= x1; px++) {
			const lx = ink.lx[px];
			if (lx * lx + ly * ly > 1) continue;
			const dx = fine.x + (lx * cosFine - ly * sinFine) * rf - coarse.x;
			const dy = fine.y + (lx * sinFine + ly * cosFine) * rf - coarse.y;
			const cx = (dx * cosCoarse + dy * sinCoarse) / rc;
			const cy = (-dx * sinCoarse + dy * cosCoarse) / rc;
			if (cx * cx + cy * cy > 1) continue;
			const ox = Math.min(tex - 1, Math.max(0, Math.floor((cx + 1) * half)));
			const oy = Math.min(tex - 1, Math.max(0, Math.floor((cy + 1) * half)));
			ink.mapFine[count] = (py * tex + px) * 3;
			ink.mapCoarse[count] = (oy * tex + ox) * 3;
			ink.mapU[count] = (cx + 1) * half - 0.5;
			ink.mapV[count] = (cy + 1) * half - 0.5;
			count++;
		}
	}
	return count;
}

// the full side latches as source and drains each step until empty — one-shot swaps strand ink that
// only later rotates into the lens; the fed receiver latches too (no echo refill) and releases when emptied.
function inkEmpty(fine, coarse, pair) {
	const fineSurface = ink.surfaces.get(fine);
	const coarseSurface = ink.surfaces.get(coarse);
	const fineFull = fineSurface !== undefined && fineSurface.total >= 1e-4;
	const coarseFull = coarseSurface !== undefined && coarseSurface.total >= 1e-4;
	if (!pair.source && pair.receiver) {
		const receiverSurface = ink.surfaces.get(pair.receiver);
		if (receiverSurface && receiverSurface.total >= 1e-4) return;
		pair.receiver = null;
	}
	if (!pair.source) {
		if (fineFull === coarseFull) return;
		pair.source = fineFull ? fine : coarse;
	}
	const sourceSurface = ink.surfaces.get(pair.source);
	if (!sourceSurface || sourceSurface.total < 1e-4) {
		const receiver = pair.source === fine ? coarse : fine;
		const receiverSurface = ink.surfaces.get(receiver);
		pair.receiver = receiverSurface && receiverSurface.total >= 1e-4 ? receiver : null;
		pair.source = null;
		return;
	}
	const count = inkLensMap(fine, coarse);
	if (!count) return;
	const ratio = inkRadius(fine) / inkRadius(coarse);
	const k = ratio * ratio;
	if (pair.source === fine) inkMoveOut(sourceSurface, inkSurface(coarse), count, k);
	else inkMoveIn(sourceSurface, inkSurface(fine), count, k);
}

// bilinear splat: nearest deposits leave hole/double speckle when the two grids are similar in scale.
function inkMoveOut(source, receiver, count, k) {
	const from = source.data;
	const to = receiver.data;
	const last = ink.tex - 1;
	let moved = 0;
	for (let i = 0; i < count; i++) {
		const f = ink.mapFine[i];
		const r = from[f], g = from[f + 1], b = from[f + 2];
		if (r === 0 && g === 0 && b === 0) continue;
		from[f] = from[f + 1] = from[f + 2] = 0;
		moved += r + g + b;
		const u = Math.min(last, Math.max(0, ink.mapU[i]));
		const v = Math.min(last, Math.max(0, ink.mapV[i]));
		const x0 = Math.min(last - 1, Math.floor(u));
		const y0 = Math.min(last - 1, Math.floor(v));
		const fx = u - x0;
		const fy = v - y0;
		const c = (y0 * ink.tex + x0) * 3;
		const below = ink.tex * 3;
		inkSplat(to, c, (1 - fx) * (1 - fy) * k, r, g, b);
		inkSplat(to, c + 3, fx * (1 - fy) * k, r, g, b);
		inkSplat(to, c + below, (1 - fx) * fy * k, r, g, b);
		inkSplat(to, c + below + 3, fx * fy * k, r, g, b);
	}
	if (moved === 0) return;
	source.total -= moved;
	receiver.total += moved * k;
	source.dirty = receiver.dirty = true;
}

function inkSplat(data, index, weight, r, g, b) {
	data[index] += r * weight;
	data[index + 1] += g * weight;
	data[index + 2] += b * weight;
}

// coarse texels are shared by several fine texels: count the sharers first so each coarse value
// splits exactly (area-weighted) and the total stays conserved.
function inkMoveIn(source, receiver, count, k) {
	const from = source.data;
	const to = receiver.data;
	const sharers = ink.sharers;
	for (let i = 0; i < count; i++) sharers[ink.mapCoarse[i] / 3]++;
	let moved = 0;
	for (let i = 0; i < count; i++) {
		const f = ink.mapFine[i];
		const c = ink.mapCoarse[i];
		const share = 1 / (k * sharers[c / 3]);
		for (let channel = 0; channel < 3; channel++) to[f + channel] += from[c + channel] * share;
	}
	for (let i = 0; i < count; i++) {
		const c = ink.mapCoarse[i];
		if (sharers[c / 3] === 0) continue;
		sharers[c / 3] = 0;
		moved += from[c] + from[c + 1] + from[c + 2];
		from[c] = from[c + 1] = from[c + 2] = 0;
	}
	if (moved === 0) return;
	source.total -= moved;
	receiver.total += moved / k;
	source.dirty = receiver.dirty = true;
}

function inkLevel(fine, coarse) {
	const rate = ink.transferRate;
	if (!(rate > 0)) return;
	const fineSurface = ink.surfaces.get(fine);
	const coarseSurface = ink.surfaces.get(coarse);
	if ((!fineSurface || fineSurface.total === 0) && (!coarseSurface || coarseSurface.total === 0)) return;
	const count = inkLensMap(fine, coarse);
	if (!count) return;
	const ratio = inkRadius(fine) / inkRadius(coarse);
	const k = ratio * ratio;
	const fineBuffer = inkSurface(fine);
	const coarseBuffer = inkSurface(coarse);
	const a = fineBuffer.data;
	const b = coarseBuffer.data;
	let flux = 0;
	for (let i = 0; i < count; i++) {
		const f = ink.mapFine[i];
		const c = ink.mapCoarse[i];
		for (let channel = 0; channel < 3; channel++) {
			const m = rate * (a[f + channel] - b[c + channel]);
			a[f + channel] -= m;
			b[c + channel] += m * k;
			flux += m;
		}
	}
	if (flux === 0) return;
	fineBuffer.total -= flux;
	coarseBuffer.total += flux * k;
	fineBuffer.dirty = coarseBuffer.dirty = true;
}

if (typeof module !== 'undefined') module.exports = {ink};
