// owns: gear-local material buffers, brush/fill operations and gear-color recolor settings
// edit for: ink storage, stamps, fade, transfer, swap, recolor and rim trickle
// world px a rim pair may bridge, and the per-step drain fraction through that contact map
const inkRimClearance = 3.75; // +50% over the plan's 2.5 px per user request
const inkRimRate = 0.15;
// texel sum below which recolor treats a texel as empty, so faint leveling halos are not promoted to full color
const inkRecolorFloor = 0.03;
const ink = {
	tex: 160, surfaces: new Map(), epoch: 0,
	redistMode: 'level', transferRate: 0.5, fadeHalfLife: 0, fadeRandomHalfLife: 0, brushMix: 'add', brushCap: true, paintCeiling: 1, rimTrickle: false,
	gearColor: false, recolorRate: 0.25, recolorKeep: false,
	pairs: [], pairsDirty: true, elapsed: 0,
	lx: null, mapFine: null, mapCoarse: null, mapU: null, mapV: null, sharers: null,
	reframeScratch: null, rimFine: null, rimCoarse: null, rimMaskA: null, rimMaskB: null,
	reset: inkReset, paint: inkPaint, fill: inkFill, image: inkImage, step: inkStep, rebuild: inkRebuild,
	clearGear: inkClearGear,
	reframe: inkReframe, summarize: inkSummarize,
	createSurface: inkCreateSurface, paintSurface: inkPaintSurface, surfaceImage: inkSurfaceImage, fadeSurface: inkFadeSurface,
	// exposed so the GPU compute backend can reuse the exact CPU lens/contact maps (parity by construction)
	extent: inkExtent, lensMap: inkLensMap, pairLens: inkPairLens, rimMap: inkRimMap
};

ink.lx = new Float32Array(ink.tex);
ink.mapFine = new Int32Array(ink.tex * ink.tex);
ink.mapCoarse = new Int32Array(ink.tex * ink.tex);
ink.mapU = new Float32Array(ink.tex * ink.tex);
ink.mapV = new Float32Array(ink.tex * ink.tex);
ink.sharers = new Uint16Array(ink.tex * ink.tex);
ink.reframeScratch = new Float32Array(ink.tex * ink.tex * 3);
ink.rimFine = new Int32Array(ink.tex * ink.tex);
ink.rimCoarse = new Int32Array(ink.tex * ink.tex);
ink.rimMaskA = new Float32Array(ink.tex * ink.tex);
ink.rimMaskB = new Float32Array(ink.tex * ink.tex);
for (let i = 0; i < ink.tex; i++) ink.lx[i] = (i + 0.5) * 2 / ink.tex - 1;

function inkReset() {
	ink.epoch++;
	ink.surfaces.clear();
	ink.pairs.length = 0;
	ink.pairsDirty = true;
	ink.elapsed = 0;
}

// empties one gear's material in place so rim pairs and the surface map stay valid
function inkClearGear(item) {
	ink.epoch++;
	const surface = ink.surfaces.get(item);
	if (!surface) return;
	surface.data.fill(0);
	surface.total = 0;
	surface.dirty = true;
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

// material maps over the full tooth silhouette: [-extent, +extent] where extent is outerR
// (item.r for flat), so stamps and fills reach the glass rim instead of stopping at the root
function inkExtent(item) {
	return item.outerR ?? item.r;
}

function inkPaint(item, x, y, brush) {
	ink.epoch++;
	inkPaintSurface(inkSurface(item), item, x, y, brush);
}

function inkPaintSurface(surface, item, x, y, brush) {
	const extent = inkExtent(item);
	const dx = x - item.x;
	const dy = y - item.y;
	const cosine = Math.cos(item.angle);
	const sine = Math.sin(item.angle);
	const cx = (dx * cosine + dy * sine) / extent;
	const cy = (-dx * sine + dy * cosine) / extent;
	const radius = brush.size / 2 / extent;
	const tex = ink.tex;
	const left = Math.max(0, Math.floor((cx - radius + 1) * tex / 2));
	const right = Math.min(tex - 1, Math.ceil((cx + radius + 1) * tex / 2));
	const top = Math.max(0, Math.floor((cy - radius + 1) * tex / 2));
	const bottom = Math.min(tex - 1, Math.ceil((cy + radius + 1) * tex / 2));
	const mask = item.mask;
	const data = surface.data;
	const cover = ink.brushMix === 'cover';
	const capped = ink.brushCap;
	let added = 0;
	for (let py = top; py <= bottom; py++) {
		const ly = (py + 0.5) * 2 / tex - 1;
		for (let px = left; px <= right; px++) {
			const lx = (px + 0.5) * 2 / tex - 1;
			if (lx * lx + ly * ly > 1) continue;
			let coverage = 1;
			if (mask) {
				coverage = mask[py * tex + px];
				if (coverage <= 0) continue;
			}
			const distance = Math.hypot(lx - cx, ly - cy) / radius;
			if (distance >= 1) continue;
			const weight = brush.flow * (brush.falloff === 'flat' ? Math.min(1, (1 - distance) * 5) : 1 - distance) * coverage;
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
// yet never darkens ink that was already brighter. Uncapped add stores up to paintCeiling, so one
// gear can hold energy above SDR white and HDR pop follows the brush, not only the overlap lenses.
function inkMix(before, target, weight, cover, capped) {
	if (cover) return before + (target - before) * weight;
	return capped ? Math.min(Math.max(before, target), before + target * weight)
		: Math.max(before, Math.min(ink.paintCeiling, before + target * weight));
}

function inkFill(item, brush, replace = false) {
	ink.epoch++;
	const surface = inkSurface(item);
	const tex = ink.tex;
	const extent = inkExtent(item);
	const mask = item.mask;
	let total = 0;
	const cover = ink.brushMix === 'cover';
	const capped = ink.brushCap;
	if (replace) surface.data.fill(0);
	for (let y = 0; y < tex; y++) {
		const ly = (y + 0.5) * 2 / tex - 1;
		for (let x = 0; x < tex; x++) {
			const lx = (x + 0.5) * 2 / tex - 1;
			if (lx * lx + ly * ly > 1) continue;
			let coverage = 1;
			if (mask) {
				coverage = mask[y * tex + x];
				if (coverage <= 0) continue;
			}
			const index = (y * tex + x) * 3;
			for (let channel = 0; channel < 3; channel++) {
				const after = replace ? brush.rgb[channel] * 0.5 * coverage
					: inkMix(surface.data[index + channel], brush.rgb[channel], 0.5 * coverage, cover, capped);
				surface.data[index + channel] = after;
				total += after;
			}
		}
	}
	surface.total = total;
	surface.dirty = true;
}

function inkSummarize(items, out) {
	out.fill(0, 0, items.length * 4);
	for (let i = 0; i < items.length; i++) {
		const surface = ink.surfaces.get(items[i]);
		if (!surface || surface.total <= 0) continue;
		let r = 0, g = 0, b = 0;
		const data = surface.data;
		for (let p = 0; p < data.length; p += 3) {
			r += data[p];
			g += data[p + 1];
			b += data[p + 2];
		}
		const area = ink.tex * ink.tex * Math.PI / 4;
		out[i * 4] = r / area;
		out[i * 4 + 1] = g / area;
		out[i * 4 + 2] = b / area;
		out[i * 4 + 3] = (r + g + b) / area;
	}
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

function inkEdgeKind(a, b) {
	const edges = gears.edges;
	if (!edges) return null;
	for (let i = 0; i < edges.length; i++) {
		const edge = edges[i];
		if (edge.a === a && edge.b === b || edge.a === b && edge.b === a) return edge.kind;
	}
	return null;
}

// pairs: overlapping extent discs that are not meshed (contours stay separated by mesh
// clearance), plus every 'connected' edge as a rim pair when trickle is enabled
function inkRebuild() {
	ink.pairs.length = 0;
	const items = gears.items;
	for (let i = 0; i < items.length; i++) {
		const a = items[i];
		const ea = inkExtent(a);
		for (let j = i + 1; j < items.length; j++) {
			const b = items[j];
			const eb = inkExtent(b);
			const distance = Math.hypot(a.x - b.x, a.y - b.y);
			if (distance < 1) continue;
			const edgeKind = inkEdgeKind(a, b);
			if (edgeKind === 'connected') {
				if (ink.rimTrickle) ink.pairs.push(ea <= eb
					? {source: null, receiver: null, fine: a, coarse: b, kind: 'rim'}
					: {source: null, receiver: null, fine: b, coarse: a, kind: 'rim'});
				continue;
			}
			if (distance >= ea + eb) continue;
			// a disc fully inside another has no overlap lens with its container: nested layers keep their ink
			if (distance + Math.min(ea, eb) <= Math.max(ea, eb)) continue;
			ink.pairs.push(ea <= eb ? {source: null, receiver: null, fine: a, coarse: b} : {source: null, receiver: null, fine: b, coarse: a});
		}
	}
	ink.pairsDirty = false;
}

function inkStep(dt) {
	if (!(dt > 0)) return;
	ink.epoch++;
	ink.elapsed = Math.min(ink.elapsed + dt, 4 / 30);
	while (ink.elapsed >= 1 / 30) {
		ink.elapsed -= 1 / 30;
		if (ink.pairsDirty) inkRebuild();
		inkFade();
		if (ink.gearColor) inkRecolor();
		for (let i = 0; i < ink.pairs.length; i++) {
			const pair = ink.pairs[i];
			if (pair.kind === 'rim') inkRim(pair);
			else if (ink.redistMode === 'level') inkLevel(pair.fine, pair.coarse, pair);
			else if (ink.redistMode === 'swap') inkSwap(pair.fine, pair.coarse, pair);
			else inkEmpty(pair.fine, pair.coarse, pair);
		}
	}
}

function inkFade() {
	if (!(ink.fadeHalfLife > 0) && !(ink.fadeRandomHalfLife > 0)) return;
	const factor = ink.fadeHalfLife > 0 ? Math.exp(-Math.LN2 / (30 * ink.fadeHalfLife)) : 1;
	const items = gears.items;
	for (let i = 0; i < items.length; i++) {
		const surface = ink.surfaces.get(items[i]);
		if (surface) inkFadeSurface(surface, factor);
	}
}

function inkFadeSurface(surface, factor = ink.fadeHalfLife > 0 ? Math.exp(-Math.LN2 / (30 * ink.fadeHalfLife)) : 1) {
	if (surface.total === 0) return;
	let changed = false;
	if (factor !== 1) {
		surface.total *= factor;
		if (surface.total < 1e-4) {
			surface.data.fill(0);
			surface.total = 0;
		} else for (let j = 0; j < surface.data.length; j++) surface.data[j] *= factor;
		changed = true;
	}
	if (ink.fadeRandomHalfLife > 0 && surface.total > 0) {
		const logSurvival = -Math.LN2 / (30 * ink.fadeRandomHalfLife);
		const data = surface.data;
		let texel = -1;
		while (true) {
			texel += 1 + Math.floor(Math.log(1 - Math.random()) / logSurvival);
			const j = texel * 3;
			if (j >= data.length) break;
			const removed = data[j] + data[j + 1] + data[j + 2];
			if (!removed) continue;
			data[j] = data[j + 1] = data[j + 2] = 0;
			surface.total -= removed;
			changed = true;
		}
		// Float32 storage can drift from the running sum after many removals.
		if (surface.total < 0.01) {
			let total = 0;
			for (let j = 0; j < data.length; j++) total += data[j];
			surface.total = total;
		}
	}
	if (changed) surface.dirty = true;
}

// uniform texel samples: each painted texel converts with probability recolorRate per second,
// so the pace looks the same on sparse and fully painted gears
function inkRecolor() {
	const expected = ink.recolorRate * ink.tex * ink.tex / 30;
	const items = gears.items;
	for (let i = 0; i < items.length; i++) {
		const item = items[i];
		if (!item.tint) continue;
		const surface = ink.surfaces.get(item);
		if (!surface || surface.total === 0) continue;
		inkRecolorSurface(surface, item, Math.floor(expected) + (Math.random() < expected % 1 ? 1 : 0));
	}
}

// full mode jumps a painted texel to the gear color at mask coverage; keep mode swaps hue only and
// preserves the channel sum, so total material is unchanged
function inkRecolorSurface(surface, item, samples) {
	const data = surface.data;
	const tint = item.tint;
	const tintSum = tint[0] + tint[1] + tint[2];
	const mask = item.mask;
	const texels = ink.tex * ink.tex;
	let added = 0;
	let changed = false;
	for (let s = 0; s < samples; s++) {
		const texel = Math.floor(Math.random() * texels);
		const index = texel * 3;
		const sum = data[index] + data[index + 1] + data[index + 2];
		if (sum < inkRecolorFloor) continue;
		const scale = ink.recolorKeep ? (tintSum > 0 ? sum / tintSum : 0) : (mask ? mask[texel] : 1);
		for (let channel = 0; channel < 3; channel++) data[index + channel] = tint[channel] * scale;
		added += tintSum * scale - sum;
		changed = true;
	}
	if (!changed) return;
	surface.total += added;
	surface.dirty = true;
}

function inkSwap(fine, coarse, pair) {
	const rate = ink.transferRate;
	if (!(rate > 0)) return;
	const fineSurface = ink.surfaces.get(fine);
	const coarseSurface = ink.surfaces.get(coarse);
	if ((!fineSurface || fineSurface.total === 0) && (!coarseSurface || coarseSurface.total === 0)) return;
	const lens = pair ? inkPairLens(pair, false) : null;
	const count = lens ? lens.count : inkLensMap(fine, coarse);
	if (count) inkSwapPairs(inkSurface(fine), inkSurface(coarse), lens ? lens.mapFine : ink.mapFine, lens ? lens.mapCoarse : ink.mapCoarse, count, rate);
}

// a random subset of mapped texel pairs trade values: a permutation, so colors stay crisp instead of
// blending, and rotation carries swapped texels away for the owner's recolor to win back
function inkSwapPairs(fineBuffer, coarseBuffer, mapFine, mapCoarse, count, chance) {
	const a = fineBuffer.data;
	const b = coarseBuffer.data;
	let moved = 0;
	let changed = false;
	for (let i = 0; i < count; i++) {
		if (Math.random() >= chance) continue;
		const f = mapFine[i];
		const c = mapCoarse[i];
		for (let channel = 0; channel < 3; channel++) {
			const value = a[f + channel];
			if (value !== b[c + channel]) changed = true;
			a[f + channel] = b[c + channel];
			b[c + channel] = value;
			moved += value - a[f + channel];
		}
	}
	if (!changed) return;
	fineBuffer.total -= moved;
	coarseBuffer.total += moved;
	fineBuffer.dirty = coarseBuffer.dirty = true;
}

// caches the pair's lens map across substeps of the same frame (gears step once per frame) and
// across frames whenever neither gear moved or changed silhouette
function inkPairLens(pair, needUV) {
	const fine = pair.fine, coarse = pair.coarse;
	const rf = inkExtent(fine), rc = inkExtent(coarse);
	if (pair.count !== undefined && (!needUV || pair.hasUV)
		&& pair.fx === fine.x && pair.fy === fine.y && pair.fa === fine.angle && pair.rf === rf && pair.fMask === fine.mask
		&& pair.cx === coarse.x && pair.cy === coarse.y && pair.ca === coarse.angle && pair.rc === rc && pair.cMask === coarse.mask) {
		return pair;
	}
	const count = inkLensMap(fine, coarse);
	pair.fx = fine.x; pair.fy = fine.y; pair.fa = fine.angle; pair.rf = rf; pair.fMask = fine.mask;
	pair.cx = coarse.x; pair.cy = coarse.y; pair.ca = coarse.angle; pair.rc = rc; pair.cMask = coarse.mask;
	pair.count = count;
	pair.hasUV = Boolean(needUV);
	if (!count) return pair;
	if (!pair.mapFine || pair.mapFine.length < count) {
		const cap = Math.max(count, (pair.mapFine ? pair.mapFine.length : 0) * 2);
		pair.mapFine = new Int32Array(cap);
		pair.mapCoarse = new Int32Array(cap);
	}
	pair.mapFine.set(ink.mapFine.subarray(0, count));
	pair.mapCoarse.set(ink.mapCoarse.subarray(0, count));
	if (needUV) {
		if (!pair.mapU || pair.mapU.length < count) {
			const cap = Math.max(count, (pair.mapU ? pair.mapU.length : 0) * 2);
			pair.mapU = new Float32Array(cap);
			pair.mapV = new Float32Array(cap);
		}
		pair.mapU.set(ink.mapU.subarray(0, count));
		pair.mapV.set(ink.mapV.subarray(0, count));
	}
	return pair;
}

// fills ink.mapFine/mapCoarse with texel index pairs for the lens, walking the finer (smaller) gear
// so every coarse texel inside the lens is reached; returns the pair count.
function inkLensMap(fine, coarse) {
	const rf = inkExtent(fine);
	const rc = inkExtent(coarse);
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
	const maskFine = fine.mask;
	const maskCoarse = coarse.mask;
	let count = 0;
	for (let py = y0; py <= y1; py++) {
		const ly = ink.lx[py];
		for (let px = x0; px <= x1; px++) {
			const lx = ink.lx[px];
			if (lx * lx + ly * ly > 1) continue;
			if (maskFine && maskFine[py * tex + px] <= 0) continue;
			const dx = fine.x + (lx * cosFine - ly * sinFine) * rf - coarse.x;
			const dy = fine.y + (lx * sinFine + ly * cosFine) * rf - coarse.y;
			const cx = (dx * cosCoarse + dy * sinCoarse) / rc;
			const cy = (-dx * sinCoarse + dy * cosCoarse) / rc;
			if (cx * cx + cy * cy > 1) continue;
			const ox = Math.min(tex - 1, Math.max(0, Math.floor((cx + 1) * half)));
			const oy = Math.min(tex - 1, Math.max(0, Math.floor((cy + 1) * half)));
			if (maskCoarse && maskCoarse[oy * tex + ox] <= 0) continue;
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
	const lens = inkPairLens(pair, true);
	if (!lens.count) return;
	const ratio = inkExtent(fine) / inkExtent(coarse);
	const k = ratio * ratio;
	if (pair.source === fine) inkMoveOut(sourceSurface, inkSurface(coarse), lens.mapFine, lens.mapU, lens.mapV, lens.count, k);
	else inkMoveIn(sourceSurface, inkSurface(fine), lens.mapFine, lens.mapCoarse, lens.count, k);
}

// bilinear splat: nearest deposits leave hole/double speckle when the two grids are similar in scale.
function inkMoveOut(source, receiver, mapFine, mapU, mapV, count, k) {
	const from = source.data;
	const to = receiver.data;
	const last = ink.tex - 1;
	let moved = 0;
	for (let i = 0; i < count; i++) {
		const f = mapFine[i];
		const r = from[f], g = from[f + 1], b = from[f + 2];
		if (r === 0 && g === 0 && b === 0) continue;
		from[f] = from[f + 1] = from[f + 2] = 0;
		moved += r + g + b;
		const u = Math.min(last, Math.max(0, mapU[i]));
		const v = Math.min(last, Math.max(0, mapV[i]));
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
function inkMoveIn(source, receiver, mapFine, mapCoarse, count, k) {
	const from = source.data;
	const to = receiver.data;
	const sharers = ink.sharers;
	for (let i = 0; i < count; i++) sharers[mapCoarse[i] / 3]++;
	let moved = 0;
	for (let i = 0; i < count; i++) {
		const f = mapFine[i];
		const c = mapCoarse[i];
		const share = 1 / (k * sharers[c / 3]);
		for (let channel = 0; channel < 3; channel++) to[f + channel] += from[c + channel] * share;
	}
	for (let i = 0; i < count; i++) {
		const c = mapCoarse[i];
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

function inkLevel(fine, coarse, pair) {
	const rate = ink.transferRate;
	if (!(rate > 0)) return;
	const fineSurface = ink.surfaces.get(fine);
	const coarseSurface = ink.surfaces.get(coarse);
	if ((!fineSurface || fineSurface.total === 0) && (!coarseSurface || coarseSurface.total === 0)) return;
	const lens = pair ? inkPairLens(pair, false) : null;
	const count = lens ? lens.count : inkLensMap(fine, coarse);
	if (!count) return;
	const mapFine = lens ? lens.mapFine : ink.mapFine;
	const mapCoarse = lens ? lens.mapCoarse : ink.mapCoarse;
	const ratio = inkExtent(fine) / inkExtent(coarse);
	const k = ratio * ratio;
	const fineBuffer = inkSurface(fine);
	const coarseBuffer = inkSurface(coarse);
	const a = fineBuffer.data;
	const b = coarseBuffer.data;
	let flux = 0;
	for (let i = 0; i < count; i++) {
		const f = mapFine[i];
		const c = mapCoarse[i];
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

// contact map for a meshed pair: body texels (mask > 0) on the finer gear whose world position
// sits within inkRimClearance of an opposing body texel on the coarser gear. Rebuilt every step
// because rotation moves the teeth through the fixed contact zone.
function inkRimMap(fine, coarse) {
	const maskA = fine.mask;
	const maskB = coarse.mask;
	if (!maskA || !maskB) return 0;
	const tex = ink.tex;
	const eA = inkExtent(fine);
	const eB = inkExtent(coarse);
	const cosF = Math.cos(fine.angle);
	const sinF = Math.sin(fine.angle);
	const cosC = Math.cos(coarse.angle);
	const sinC = Math.sin(coarse.angle);
	const reach = eB + inkRimClearance;
	const reach2 = reach * reach;
	const clearance2 = inkRimClearance * inkRimClearance;
	const half = tex / 2;
	let count = 0;
	for (let py = 0; py < tex; py++) {
		const ly = ink.lx[py];
		for (let px = 0; px < tex; px++) {
			const li = py * tex + px;
			const mA = maskA[li];
			if (mA <= 0) continue;
			const lx = ink.lx[px];
			const wx = fine.x + (lx * cosF - ly * sinF) * eA;
			const wy = fine.y + (lx * sinF + ly * cosF) * eA;
			const ox = wx - coarse.x;
			const oy = wy - coarse.y;
			if (ox * ox + oy * oy > reach2) continue;
			const cx = (ox * cosC + oy * sinC) / eB;
			const cy = (-ox * sinC + oy * cosC) / eB;
			if (cx < -1 || cx > 1 || cy < -1 || cy > 1) continue;
			const baseX = Math.floor((cx + 1) * half);
			const baseY = Math.floor((cy + 1) * half);
			let hit = -1;
			let hitMask = 0;
			for (let ny = Math.max(0, baseY - 1); ny <= Math.min(tex - 1, baseY + 1); ny++) {
				const localY = ink.lx[ny];
				for (let nx = Math.max(0, baseX - 1); nx <= Math.min(tex - 1, baseX + 1); nx++) {
					const mB = maskB[ny * tex + nx];
					if (mB <= 0) continue;
					const localX = ink.lx[nx];
					const bx = coarse.x + (localX * cosC - localY * sinC) * eB;
					const by = coarse.y + (localX * sinC + localY * cosC) * eB;
					const ddx = wx - bx;
					const ddy = wy - by;
					if (ddx * ddx + ddy * ddy > clearance2) continue;
					hit = ny * tex + nx;
					hitMask = mB;
					break;
				}
				if (hit >= 0) break;
			}
			if (hit < 0) continue;
			ink.rimFine[count] = li * 3;
			ink.rimCoarse[count] = hit * 3;
			ink.rimMaskA[count] = mA;
			ink.rimMaskB[count] = hitMask;
			count++;
		}
	}
	return count;
}

function inkRim(pair) {
	if (ink.redistMode === 'level') inkRimLevel(pair);
	else if (ink.redistMode === 'swap') inkRimSwap(pair);
	else inkRimEmpty(pair);
}

function inkRimSwap(pair) {
	const rate = ink.transferRate;
	if (!(rate > 0)) return;
	const fineSurface = ink.surfaces.get(pair.fine);
	const coarseSurface = ink.surfaces.get(pair.coarse);
	if ((!fineSurface || fineSurface.total === 0) && (!coarseSurface || coarseSurface.total === 0)) return;
	const count = inkRimMap(pair.fine, pair.coarse);
	if (count) inkSwapPairs(inkSurface(pair.fine), inkSurface(pair.coarse), ink.rimFine, ink.rimCoarse, count, inkRimRate * rate);
}

// bidirectional flux through the contact map at a conservative fraction of the transfer rate,
// weighted by both coverage masks; area-weighted totals stay conserved through k
function inkRimLevel(pair) {
	const rate = ink.transferRate;
	if (!(rate > 0)) return;
	const fine = pair.fine;
	const coarse = pair.coarse;
	const fineSurface = ink.surfaces.get(fine);
	const coarseSurface = ink.surfaces.get(coarse);
	if ((!fineSurface || fineSurface.total === 0) && (!coarseSurface || coarseSurface.total === 0)) return;
	const count = inkRimMap(fine, coarse);
	if (!count) return;
	const extentF = inkExtent(fine);
	const extentC = inkExtent(coarse);
	const k = extentF * extentF / (extentC * extentC);
	const fineBuffer = inkSurface(fine);
	const coarseBuffer = inkSurface(coarse);
	const a = fineBuffer.data;
	const b = coarseBuffer.data;
	let flux = 0;
	for (let i = 0; i < count; i++) {
		const f = ink.rimFine[i];
		const c = ink.rimCoarse[i];
		const weight = inkRimRate * rate * Math.min(ink.rimMaskA[i], ink.rimMaskB[i]);
		for (let channel = 0; channel < 3; channel++) {
			const move = weight * (a[f + channel] - b[c + channel]);
			a[f + channel] -= move;
			b[c + channel] += move * k;
			flux += move;
		}
	}
	if (flux === 0) return;
	fineBuffer.total -= flux;
	coarseBuffer.total += flux * k;
	fineBuffer.dirty = coarseBuffer.dirty = true;
}

// the latched full side drains through the contact map at a capped per-texel fraction each step,
// so ink seeps across spinning teeth instead of vanishing in one tick
function inkRimEmpty(pair) {
	const fine = pair.fine;
	const coarse = pair.coarse;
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
	const count = inkRimMap(fine, coarse);
	if (!count) return;
	const extentF = inkExtent(fine);
	const extentC = inkExtent(coarse);
	const k = extentF * extentF / (extentC * extentC);
	const fromFine = pair.source === fine;
	const fineBuffer = inkSurface(fine);
	const coarseBuffer = inkSurface(coarse);
	const a = fineBuffer.data;
	const b = coarseBuffer.data;
	let moved = 0;
	for (let i = 0; i < count; i++) {
		const f = ink.rimFine[i];
		const c = ink.rimCoarse[i];
		if (fromFine) {
			for (let channel = 0; channel < 3; channel++) {
				const value = a[f + channel];
				if (value <= 0) continue;
				const out = value * inkRimRate;
				a[f + channel] = value - out;
				b[c + channel] += out * k;
				moved += out;
			}
		} else {
			for (let channel = 0; channel < 3; channel++) {
				const value = b[c + channel];
				if (value <= 0) continue;
				const out = value * inkRimRate;
				b[c + channel] = value - out;
				a[f + channel] += out / k;
				moved += out;
			}
		}
	}
	if (moved === 0) return;
	if (fromFine) {
		fineBuffer.total -= moved;
		coarseBuffer.total += moved * k;
	} else {
		coarseBuffer.total -= moved;
		fineBuffer.total += moved / k;
	}
	fineBuffer.dirty = coarseBuffer.dirty = true;
}

// resample material into a new extent (profile/module switch) so strokes keep their world radii;
// the new mask zeroes anything that fell outside the new contour. Call after gearAttachGeometry
// has attached the new mask.
function inkReframe(item, oldExtent, newExtent) {
	const surface = ink.surfaces.get(item);
	if (!surface || !(oldExtent > 0) || !(newExtent > 0)) return;
	ink.epoch++;
	const tex = ink.tex;
	const scale = newExtent / oldExtent;
	const scratch = ink.reframeScratch;
	scratch.fill(0);
	const from = surface.data;
	const half = tex / 2;
	for (let py = 0; py < tex; py++) {
		const v = ink.lx[py] * scale;
		if (v < -1 || v > 1) continue;
		const fy = Math.min(tex - 1, Math.max(0, (v + 1) * half - 0.5));
		const y0 = Math.floor(fy);
		const y1 = Math.min(tex - 1, y0 + 1);
		const wy = fy - y0;
		for (let px = 0; px < tex; px++) {
			const u = ink.lx[px] * scale;
			if (u < -1 || u > 1) continue;
			const fxx = Math.min(tex - 1, Math.max(0, (u + 1) * half - 0.5));
			const x0 = Math.floor(fxx);
			const x1 = Math.min(tex - 1, x0 + 1);
			const wx = fxx - x0;
			const i00 = (y0 * tex + x0) * 3;
			const i01 = (y0 * tex + x1) * 3;
			const i10 = (y1 * tex + x0) * 3;
			const i11 = (y1 * tex + x1) * 3;
			const d = (py * tex + px) * 3;
			for (let channel = 0; channel < 3; channel++) {
				scratch[d + channel] = (from[i00 + channel] * (1 - wx) + from[i01 + channel] * wx) * (1 - wy)
					+ (from[i10 + channel] * (1 - wx) + from[i11 + channel] * wx) * wy;
			}
		}
	}
	const mask = item.mask;
	const data = surface.data;
	let total = 0;
	for (let i = 0, n = tex * tex; i < n; i++) {
		const coverage = mask ? mask[i] : 1;
		const s = i * 3;
		for (let channel = 0; channel < 3; channel++) {
			const value = scratch[s + channel] * coverage;
			data[s + channel] = value;
			total += value;
		}
	}
	surface.total = total;
	surface.dirty = true;
}

if (typeof module !== 'undefined') module.exports = {ink};
