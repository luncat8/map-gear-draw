// owns: per-gear linear RGB ink buffers, kernel stamping, overlap redistribution and fade
// edit for: material storage, brush kernel math, lens exchange and decay
const INK_TEX = 160;
const INK_KERNEL = 64;
const INK_EPS = 1e-4;

const inkMask = new Uint8Array(INK_TEX * INK_TEX);
const inkKernel = new Float32Array(INK_KERNEL * INK_KERNEL);
const inkSnapA = new Float32Array(INK_TEX * INK_TEX * 3);
const inkSnapB = new Float32Array(INK_TEX * INK_TEX * 3);
const inkRect = new Int32Array(4);
const inkSample = new Float32Array(3);
const inkColorScratch = new Float32Array(3);
const inkRanges = {transferRate: [0.05, 0.95], fadeHalfLife: [0, 30]};
let inkKernelFalloff = null;
let inkKernelShape = null;

const ink = {
	tex: INK_TEX, redistMode: 'empty', transferRate: 0.5, fadeHalfLife: 0,
	phase: 0, ready: false, byId: [], pairs: [], pairCount: 0,
	brush: {
		size: 36, flow: 0.35, falloff: 'cone', shape: 'circle', animate: true,
		color: new Float32Array([0.2392, 1, 0.6039])
	},
	init: inkInit, configure: inkConfigure, reset: inkReset, rebuildPairs: inkRebuildPairs,
	buildKernel: inkBuildKernel, ensureKernel: inkEnsureKernel,
	effectiveColor: inkEffectiveColor,
	slot: inkSlot, hasInk: inkHasInk,
	paint: inkPaint, paintLine: inkPaintLine, fillGear: inkFillGear,
	step: inkStep, mass: inkMass
};

function inkInit() {
	const half = INK_TEX * 0.5;
	for (let v = 0; v < INK_TEX; v++) {
		const dy = v + 0.5 - half;
		for (let u = 0; u < INK_TEX; u++) {
			const dx = u + 0.5 - half;
			inkMask[v * INK_TEX + u] = dx * dx + dy * dy <= half * half ? 1 : 0;
		}
	}
	inkBuildKernel(ink.brush.falloff, ink.brush.shape);
	ink.ready = true;
}

function inkConfigure(key, value) {
	if (key === 'redistMode') {
		if (value === 'empty' || value === 'level') ink.redistMode = value;
		return;
	}
	const range = inkRanges[key];
	if (!range || !Number.isFinite(value)) return;
	ink[key] = Math.max(range[0], Math.min(range[1], value));
}

function inkBuildKernel(falloff, shape) {
	for (let v = 0; v < INK_KERNEL; v++) {
		const ny = (v + 0.5) / INK_KERNEL * 2 - 1;
		for (let u = 0; u < INK_KERNEL; u++) {
			const nx = (u + 0.5) / INK_KERNEL * 2 - 1;
			const d = shape === 'square' ? Math.max(Math.abs(nx), Math.abs(ny)) : Math.hypot(nx, ny);
			let w = 0;
			if (d < 1) w = falloff === 'flat' ? (d <= 0.8 ? 1 : (1 - d) / 0.2) : 1 - d;
			inkKernel[v * INK_KERNEL + u] = w;
		}
	}
	inkKernelFalloff = falloff;
	inkKernelShape = shape;
}

function inkEnsureKernel(falloff, shape) {
	if (inkKernelFalloff !== falloff || inkKernelShape !== shape) inkBuildKernel(falloff, shape);
}

// Animate cycles green→blue from the brush base color without mutating it.
function inkEffectiveColor(brush, out = inkColorScratch) {
	out[0] = brush.color[0];
	out[1] = brush.color[1];
	out[2] = brush.color[2];
	if (!brush.animate) return out;
	const t = 0.5 - 0.5 * Math.cos(ink.phase * Math.PI * 0.5);
	out[1] += (0.6039 - out[1]) * t;
	out[2] += (1 - out[2]) * t;
	return out;
}

function inkSlot(gear) {
	if (!gear) return null;
	let slot = ink.byId[gear.id];
	if (!slot) {
		slot = {data: new Float32Array(INK_TEX * INK_TEX * 3), total: 0};
		ink.byId[gear.id] = slot;
	}
	return slot;
}

function inkHasInk(gear) {
	const slot = gear && ink.byId[gear.id];
	return Boolean(slot && slot.total >= INK_EPS);
}

function inkReset() {
	if (!ink.ready) inkInit();
	for (let i = 0; i < ink.byId.length; i++) {
		const slot = ink.byId[i];
		if (!slot) continue;
		slot.data.fill(0);
		slot.total = 0;
	}
	for (let i = 0; i < gears.items.length; i++) inkSlot(gears.items[i]);
	inkRebuildPairs();
}

function inkRebuildPairs() {
	if (!ink.ready) inkInit();
	let count = 0;
	const items = gears.items;
	for (let i = 0; i < items.length; i++) {
		const a = items[i];
		for (let j = i + 1; j < items.length; j++) {
			const b = items[j];
			if (a.group !== undefined && a.group === b.group) continue;
			const dist = Math.hypot(a.x - b.x, a.y - b.y);
			if (dist < 1 || dist >= a.r + b.r - 0.5) continue;
			let pair = ink.pairs[count];
			if (!pair) pair = ink.pairs[count] = {a: null, b: null, hold: 0};
			if (pair.a !== a || pair.b !== b) pair.hold = 0;
			pair.a = a;
			pair.b = b;
			count++;
		}
	}
	ink.pairCount = count;
}

function inkSum(data) {
	let sum = 0;
	for (let i = 0; i < data.length; i++) sum += data[i];
	return sum;
}

function inkMass() {
	let total = 0;
	for (let i = 0; i < gears.items.length; i++) {
		const gear = gears.items[i];
		const slot = ink.byId[gear.id];
		if (!slot || slot.total <= 0) continue;
		const d = 2 * gear.r / INK_TEX;
		total += inkSum(slot.data) * d * d;
	}
	return total;
}

function inkPaint(gear, worldX, worldY, brush = ink.brush) {
	if (!gear) return;
	if (!ink.ready) inkInit();
	inkEnsureKernel(brush.falloff, brush.shape);
	const slot = inkSlot(gear);
	const data = slot.data;
	const half = INK_TEX * 0.5;
	const scale = half / gear.r;
	const c = Math.cos(gear.angle);
	const s = Math.sin(gear.angle);
	const dx = worldX - gear.x;
	const dy = worldY - gear.y;
	const cx = (c * dx + s * dy) * scale + half;
	const cy = (-s * dx + c * dy) * scale + half;
	const rt = brush.size * 0.5 * scale;
	if (rt <= 0) return;
	const u0 = Math.max(0, Math.floor(cx - rt));
	const u1 = Math.min(INK_TEX - 1, Math.ceil(cx + rt));
	const v0 = Math.max(0, Math.floor(cy - rt));
	const v1 = Math.min(INK_TEX - 1, Math.ceil(cy + rt));
	const color = inkEffectiveColor(brush);
	const cr = color[0] * brush.flow;
	const cg = color[1] * brush.flow;
	const cb = color[2] * brush.flow;
	const invR = 1 / rt;
	let added = 0;
	for (let v = v0; v <= v1; v++) {
		const ny = (v + 0.5 - cy) * invR;
		if (ny <= -1 || ny >= 1) continue;
		const ky = ((ny * 0.5 + 0.5) * INK_KERNEL | 0) * INK_KERNEL;
		const row = v * INK_TEX;
		for (let u = u0; u <= u1; u++) {
			if (!inkMask[row + u]) continue;
			const nx = (u + 0.5 - cx) * invR;
			if (nx <= -1 || nx >= 1) continue;
			const w = inkKernel[ky + ((nx * 0.5 + 0.5) * INK_KERNEL | 0)];
			if (w <= 0) continue;
			const i = (row + u) * 3;
			const r0 = data[i];
			const g0 = data[i + 1];
			const b0 = data[i + 2];
			const r1 = Math.min(1, r0 + cr * w);
			const g1 = Math.min(1, g0 + cg * w);
			const b1 = Math.min(1, b0 + cb * w);
			data[i] = r1;
			data[i + 1] = g1;
			data[i + 2] = b1;
			added += r1 - r0 + g1 - g0 + b1 - b0;
		}
	}
	slot.total += added;
}

function inkPaintLine(gear, x0, y0, x1, y1, brush = ink.brush) {
	const dist = Math.hypot(x1 - x0, y1 - y0);
	const steps = Math.max(1, Math.ceil(dist / Math.max(1, brush.size * 0.25)));
	for (let i = 1; i <= steps; i++) {
		const t = i / steps;
		inkPaint(gear, x0 + (x1 - x0) * t, y0 + (y1 - y0) * t, brush);
	}
}

function inkFillGear(gear, color, level = 0.5, additive = false) {
	if (!gear) return;
	if (!ink.ready) inkInit();
	const slot = inkSlot(gear);
	const data = slot.data;
	const r = Math.min(1, color[0] * level);
	const g = Math.min(1, color[1] * level);
	const b = Math.min(1, color[2] * level);
	let total = 0;
	for (let p = 0; p < inkMask.length; p++) {
		const i = p * 3;
		if (!inkMask[p]) {
			data[i] = data[i + 1] = data[i + 2] = 0;
			continue;
		}
		if (additive) {
			data[i] = Math.min(1, data[i] + r);
			data[i + 1] = Math.min(1, data[i + 1] + g);
			data[i + 2] = Math.min(1, data[i + 2] + b);
		} else {
			data[i] = r;
			data[i + 1] = g;
			data[i + 2] = b;
		}
		total += data[i] + data[i + 1] + data[i + 2];
	}
	slot.total = total;
}

function inkProjectRect(gear, minX, minY, maxX, maxY) {
	const half = INK_TEX * 0.5;
	const scale = half / gear.r;
	const c = Math.cos(gear.angle);
	const s = Math.sin(gear.angle);
	const x0 = minX - gear.x;
	const x1 = maxX - gear.x;
	const y0 = minY - gear.y;
	const y1 = maxY - gear.y;
	const cx0 = Math.min(c * x0, c * x1) + Math.min(s * y0, s * y1);
	const cx1 = Math.max(c * x0, c * x1) + Math.max(s * y0, s * y1);
	const cy0 = Math.min(-s * x0, -s * x1) + Math.min(c * y0, c * y1);
	const cy1 = Math.max(-s * x0, -s * x1) + Math.max(c * y0, c * y1);
	inkRect[0] = Math.max(0, Math.floor(cx0 * scale + half) - 1);
	inkRect[1] = Math.min(INK_TEX - 1, Math.ceil(cx1 * scale + half));
	inkRect[2] = Math.max(0, Math.floor(cy0 * scale + half) - 1);
	inkRect[3] = Math.min(INK_TEX - 1, Math.ceil(cy1 * scale + half));
}

// Normalize over valid disc neighbors so outer-rim bilinear lookups never blend with masked-out zeros.
function inkBilinear(data, fx, fy) {
	const gx = fx - 0.5;
	const gy = fy - 0.5;
	const u0 = Math.floor(gx);
	const v0 = Math.floor(gy);
	const tx = gx - u0;
	const ty = gy - v0;
	let r = 0;
	let g = 0;
	let b = 0;
	let wSum = 0;
	for (let dv = 0; dv < 2; dv++) {
		const v = v0 + dv;
		if (v < 0 || v >= INK_TEX) continue;
		const wy = dv ? ty : 1 - ty;
		for (let du = 0; du < 2; du++) {
			const u = u0 + du;
			if (u < 0 || u >= INK_TEX || !inkMask[v * INK_TEX + u]) continue;
			const w = (du ? tx : 1 - tx) * wy;
			const i = (v * INK_TEX + u) * 3;
			r += data[i] * w;
			g += data[i + 1] * w;
			b += data[i + 2] * w;
			wSum += w;
		}
	}
	if (wSum > 0) {
		const inv = 1 / wSum;
		inkSample[0] = r * inv;
		inkSample[1] = g * inv;
		inkSample[2] = b * inv;
		return;
	}
	const cu = Math.max(0, Math.min(INK_TEX - 1, fx | 0));
	const cv = Math.max(0, Math.min(INK_TEX - 1, fy | 0));
	if (inkMask[cv * INK_TEX + cu]) {
		const i = (cv * INK_TEX + cu) * 3;
		inkSample[0] = data[i];
		inkSample[1] = data[i + 1];
		inkSample[2] = data[i + 2];
		return;
	}
	inkSample[0] = inkSample[1] = inkSample[2] = 0;
}

function inkEmptyPair(pair, minX, minY, maxX, maxY) {
	const slotA = inkSlot(pair.a);
	const slotB = inkSlot(pair.b);
	const aHas = slotA.total >= INK_EPS;
	const bHas = slotB.total >= INK_EPS;
	if (aHas === bHas) {
		pair.hold = 0;
		return;
	}
	const src = aHas ? pair.a : pair.b;
	const dst = aHas ? pair.b : pair.a;
	if (pair.hold === src.id) return;
	const srcSlot = aHas ? slotA : slotB;
	const dstSlot = aHas ? slotB : slotA;
	const srcData = srcSlot.data;
	const dstData = dstSlot.data;
	const half = INK_TEX * 0.5;
	const stepD = 2 * dst.r / INK_TEX;
	const scaleS = half / src.r;
	const cd = Math.cos(dst.angle);
	const sd = Math.sin(dst.angle);
	const cs = Math.cos(src.angle);
	const ss = Math.sin(src.angle);
	const srcR2 = src.r * src.r;
	const dstR2 = dst.r * dst.r;
	const n = Math.min(4, Math.max(1, Math.ceil(dst.r / src.r)));
	const invN2 = 1 / (n * n);
	const reach2 = (src.r + stepD) * (src.r + stepD);
	inkProjectRect(dst, minX, minY, maxX, maxY);
	const du0 = inkRect[0];
	const du1 = inkRect[1];
	const dv0 = inkRect[2];
	const dv1 = inkRect[3];
	let added = 0;
	for (let dv = dv0; dv <= dv1; dv++) {
		const ly = (dv + 0.5 - half) * stepD;
		const row = dv * INK_TEX;
		for (let du = du0; du <= du1; du++) {
			if (!inkMask[row + du]) continue;
			const lx = (du + 0.5 - half) * stepD;
			const wx = dst.x + cd * lx - sd * ly;
			const wy = dst.y + sd * lx + cd * ly;
			const dxC = wx - src.x;
			const dyC = wy - src.y;
			if (dxC * dxC + dyC * dyC > (n === 1 ? srcR2 : reach2)) continue;
			let r = 0;
			let g = 0;
			let b = 0;
			if (n === 1) {
				inkBilinear(srcData, (cs * dxC + ss * dyC) * scaleS + half, (-ss * dxC + cs * dyC) * scaleS + half);
				r = inkSample[0];
				g = inkSample[1];
				b = inkSample[2];
			} else {
				for (let sy = 0; sy < n; sy++) {
					const sly = ly + ((sy + 0.5) / n - 0.5) * stepD;
					for (let sx = 0; sx < n; sx++) {
						const slx = lx + ((sx + 0.5) / n - 0.5) * stepD;
						const swx = dst.x + cd * slx - sd * sly - src.x;
						const swy = dst.y + sd * slx + cd * sly - src.y;
						if (swx * swx + swy * swy > srcR2) continue;
						inkBilinear(srcData, (cs * swx + ss * swy) * scaleS + half, (-ss * swx + cs * swy) * scaleS + half);
						r += inkSample[0];
						g += inkSample[1];
						b += inkSample[2];
					}
				}
				r *= invN2;
				g *= invN2;
				b *= invN2;
			}
			const sum = r + g + b;
			if (sum <= 0) continue;
			const di = (row + du) * 3;
			dstData[di] = r;
			dstData[di + 1] = g;
			dstData[di + 2] = b;
			added += sum;
		}
	}
	if (added < INK_EPS) return;
	dstSlot.total += added;
	const stepS = 2 * src.r / INK_TEX;
	inkProjectRect(src, minX, minY, maxX, maxY);
	const su0 = inkRect[0];
	const su1 = inkRect[1];
	const sv0 = inkRect[2];
	const sv1 = inkRect[3];
	let removed = 0;
	for (let sv = sv0; sv <= sv1; sv++) {
		const ly = (sv + 0.5 - half) * stepS;
		const row = sv * INK_TEX;
		for (let su = su0; su <= su1; su++) {
			if (!inkMask[row + su]) continue;
			const lx = (su + 0.5 - half) * stepS;
			const dx = src.x + cs * lx - ss * ly - dst.x;
			const dy = src.y + ss * lx + cs * ly - dst.y;
			if (dx * dx + dy * dy > dstR2) continue;
			const si = (row + su) * 3;
			removed += srcData[si] + srcData[si + 1] + srcData[si + 2];
			srcData[si] = srcData[si + 1] = srcData[si + 2] = 0;
		}
	}
	srcSlot.total = Math.max(0, srcSlot.total - removed);
	if (srcSlot.total < INK_EPS * 4) srcSlot.total = inkSum(srcData);
	// Hold when the swap emptied src completely so the pair does not ping-pong and blur at 30 Hz.
	pair.hold = srcSlot.total < INK_EPS ? dst.id : 0;
}

// Sample on h = 0.5 * min(da, db) with symmetric area weights so convex updates stay in [0, 1] and conserve mass.
function inkLevelPair(pair, minX, minY, maxX, maxY) {
	const a = pair.a;
	const b = pair.b;
	const slotA = inkSlot(a);
	const slotB = inkSlot(b);
	if (slotA.total < INK_EPS && slotB.total < INK_EPS) return;
	const dataA = slotA.data;
	const dataB = slotB.data;
	inkSnapA.set(dataA);
	inkSnapB.set(dataB);
	const half = INK_TEX * 0.5;
	const da = 2 * a.r / INK_TEX;
	const db = 2 * b.r / INK_TEX;
	const h = 0.5 * Math.min(da, db);
	const fluxArea = ink.transferRate * 0.65 * h * h;
	const wa = fluxArea / (da * da);
	const wb = fluxArea / (db * db);
	const scaleA = half / a.r;
	const scaleB = half / b.r;
	const ca = Math.cos(a.angle);
	const sa = Math.sin(a.angle);
	const cb = Math.cos(b.angle);
	const sb = Math.sin(b.angle);
	const ar2 = a.r * a.r;
	const br2 = b.r * b.r;
	let deltaA = 0;
	let deltaB = 0;
	for (let wy = minY + h * 0.5; wy < maxY; wy += h) {
		const dya = wy - a.y;
		const dyb = wy - b.y;
		if (Math.abs(dya) > a.r || Math.abs(dyb) > b.r) continue;
		for (let wx = minX + h * 0.5; wx < maxX; wx += h) {
			const dxa = wx - a.x;
			if (dxa * dxa + dya * dya > ar2) continue;
			const dxb = wx - b.x;
			if (dxb * dxb + dyb * dyb > br2) continue;
			const ua = (ca * dxa + sa * dya) * scaleA + half | 0;
			const va = (-sa * dxa + ca * dya) * scaleA + half | 0;
			if (ua < 0 || ua >= INK_TEX || va < 0 || va >= INK_TEX || !inkMask[va * INK_TEX + ua]) continue;
			const ub = (cb * dxb + sb * dyb) * scaleB + half | 0;
			const vb = (-sb * dxb + cb * dyb) * scaleB + half | 0;
			if (ub < 0 || ub >= INK_TEX || vb < 0 || vb >= INK_TEX || !inkMask[vb * INK_TEX + ub]) continue;
			const ia = (va * INK_TEX + ua) * 3;
			const ib = (vb * INK_TEX + ub) * 3;
			const dr = inkSnapB[ib] - inkSnapA[ia];
			const dg = inkSnapB[ib + 1] - inkSnapA[ia + 1];
			const dbCh = inkSnapB[ib + 2] - inkSnapA[ia + 2];
			dataA[ia] += wa * dr;
			dataA[ia + 1] += wa * dg;
			dataA[ia + 2] += wa * dbCh;
			dataB[ib] -= wb * dr;
			dataB[ib + 1] -= wb * dg;
			dataB[ib + 2] -= wb * dbCh;
			const s = dr + dg + dbCh;
			deltaA += wa * s;
			deltaB -= wb * s;
		}
	}
	slotA.total = Math.max(0, slotA.total + deltaA);
	slotB.total = Math.max(0, slotB.total + deltaB);
}

function inkFade(dt) {
	if (ink.fadeHalfLife <= 0) return;
	const decay = Math.exp(-dt * Math.LN2 / ink.fadeHalfLife);
	for (let i = 0; i < gears.items.length; i++) {
		const slot = ink.byId[gears.items[i].id];
		if (!slot || slot.total <= 0) continue;
		const next = slot.total * decay;
		if (next < INK_EPS) {
			slot.data.fill(0);
			slot.total = 0;
			continue;
		}
		const data = slot.data;
		for (let k = 0; k < data.length; k++) data[k] *= decay;
		slot.total = next;
	}
}

function inkStep(dt) {
	if (dt <= 0) return;
	ink.phase += dt;
	for (let i = 0; i < ink.pairCount; i++) {
		const pair = ink.pairs[i];
		const a = pair.a;
		const b = pair.b;
		const minX = Math.max(a.x - a.r, b.x - b.r);
		const maxX = Math.min(a.x + a.r, b.x + b.r);
		const minY = Math.max(a.y - a.r, b.y - b.r);
		const maxY = Math.min(a.y + a.r, b.y + b.r);
		if (minX >= maxX || minY >= maxY) continue;
		if (ink.redistMode === 'level') inkLevelPair(pair, minX, minY, maxX, maxY);
		else inkEmptyPair(pair, minX, minY, maxX, maxY);
	}
	inkFade(dt);
}

if (typeof module !== 'undefined') module.exports = {ink};
