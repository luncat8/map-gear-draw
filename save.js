// owns: canvas image export (Ultra HDR JPEG via hdr-gainmap-plugin, transparent PNG) and the canvas right-click menu
// edit for: save menu items, HDR availability gating, export composition
const SAVE_BASE_QUALITY = 0.92;
const SAVE_GAIN_QUALITY = 0.85;
const SAVE_GAIN_SCALE = 4;
const save = {menu: null, ready: saveReady, sync: saveSync, init: saveInit};

// encoded sRGB (extended past 1.0) -> linear light, over the whole headroom range
const SAVE_LINEAR_LUT = saveLinearLUT();

function saveLinearLUT() {
	const lut = new Float32Array(4096);
	for (let i = 0; i < 4096; i++) {
		const v = i / 1024;
		lut[i] = v <= 0.04045 ? v / 12.92 : 1.055 * Math.pow(v, 2.4) - 0.055;
	}
	return lut;
}

function saveLinear(v) {
	return SAVE_LINEAR_LUT[v >= 4 ? 4095 : v > 0 ? v * 1024 | 0 : 0];
}

// HDR needs the extended float canvas AND display headroom to pop into; below that the SDR PNG covers it
function saveReady() {
	return gpu.available && gpu.extended && gpu.headroom > 1;
}

function saveInit() {
	HDRGainmapPlugin.init({autoUI: false, autoScan: false});
	const menu = document.createElement('div');
	menu.id = 'save-menu';
	menu.hidden = true;
	menu.innerHTML = '<button type="button" id="save-menu-hdr">Save HDR image</button><button type="button" id="save-menu-png">Save image (PNG)</button><button type="button" id="save-menu-view">Preview saved HDR file…</button><button type="button" id="save-menu-plugin" title="The vendored HDR-gainmap-toys menu: per-canvas capture, editor, HDR preview, save">HDR plugin menu</button>';
	document.body.appendChild(menu);
	menu.addEventListener('contextmenu', event => event.preventDefault());
	save.menu = menu;
	$('save-menu-hdr').addEventListener('click', () => {
		saveMenuHide();
		saveSaveHDR();
	});
	$('save-menu-png').addEventListener('click', () => {
		saveMenuHide();
		saveSavePng();
	});
	$('save-menu-view').addEventListener('click', () => {
		saveMenuHide();
		hdrView.pick();
	});
	$('save-menu-plugin').addEventListener('click', () => {
		saveMenuHide();
		HDRGainmapPlugin.showUI();
	});
	$('gear-canvas').addEventListener('contextmenu', saveMenuOpen);
	$('save-hdr').addEventListener('click', saveSaveHDR);
	$('save-png').addEventListener('click', saveSavePng);
	document.addEventListener('pointerdown', saveMenuDismiss);
	document.addEventListener('keydown', saveMenuEscape);
	saveSync();
}

function saveSync() {
	const ready = saveReady();
	$('save-hdr').hidden = !ready;
	if (save.menu) $('save-menu-hdr').hidden = !ready;
}

function saveMenuOpen(event) {
	event.preventDefault();
	const menu = save.menu;
	menu.style.left = '0px';
	menu.style.top = '0px';
	menu.hidden = false;
	const rect = menu.getBoundingClientRect();
	menu.style.left = Math.max(8, Math.min(event.clientX, window.innerWidth - rect.width - 8)) + 'px';
	menu.style.top = Math.max(8, Math.min(event.clientY, window.innerHeight - rect.height - 8)) + 'px';
}

function saveMenuHide() {
	save.menu.hidden = true;
}

function saveMenuDismiss(event) {
	if (!save.menu.hidden && !save.menu.contains(event.target)) saveMenuHide();
}

function saveMenuEscape(event) {
	if (event.key === 'Escape') saveMenuHide();
}

function saveStatus(text) {
	$('share-status').textContent = text;
}

async function saveSaveHDR() {
	if (!saveReady()) return;
	saveStatus('Saving HDR image…');
	try {
		const shot = await HDRGainmapPlugin.requestHDRReadback(gpu.canvas);
		const file = await saveEncodeHDR(shot);
		saveDownload(new Blob([file.bytes], {type: 'image/jpeg'}), 'map-gears-hdr.jpg');
		saveStatus(`Saved map-gears-hdr.jpg · ${Math.round(file.bytes.length / 1024)} KB · gain ${file.minLog.toFixed(2)}…${file.maxLog.toFixed(2)} stops`);
	} catch (err) {
		saveStatus('HDR save failed: ' + err.message);
	}
}

async function saveSavePng() {
	saveStatus('Saving image…');
	try {
		const canvas = gpu.available ? await savePngCanvas() : $('gear-canvas');
		const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/png'));
		if (!blob) throw new Error('PNG encoding produced nothing');
		saveDownload(blob, 'map-gears.png');
		saveStatus(`Saved map-gears.png · ${Math.round(blob.size / 1024)} KB`);
	} catch (err) {
		saveStatus('PNG save failed: ' + err.message);
	}
}

// the material layer as straight-alpha 8-bit; drawImage's premultiply restores the on-screen composite
function saveMaterialCanvas(shot) {
	const w = shot.width, h = shot.height;
	const canvas = document.createElement('canvas');
	canvas.width = w;
	canvas.height = h;
	const ctx = canvas.getContext('2d');
	const image = ctx.createImageData(w, h);
	const px = image.data, mat = shot.data;
	for (let i = 0; i < w * h * 4; i += 4) {
		const alpha = Math.min(1, Math.max(0, mat[i + 3]));
		const straight = alpha > 0 ? 1 / alpha : 0;
		px[i] = Math.min(1, Math.max(0, mat[i])) * straight * 255;
		px[i + 1] = Math.min(1, Math.max(0, mat[i + 1])) * straight * 255;
		px[i + 2] = Math.min(1, Math.max(0, mat[i + 2])) * straight * 255;
		px[i + 3] = alpha * 255;
	}
	ctx.putImageData(image, 0, 0);
	return canvas;
}

async function savePngCanvas() {
	const shot = await HDRGainmapPlugin.requestHDRReadback(gpu.canvas);
	const canvas = saveMaterialCanvas(shot);
	canvas.getContext('2d').drawImage($('gear-canvas'), 0, 0);
	return canvas;
}

function saveBackdropLayer(w, h) {
	const canvas = document.createElement('canvas');
	canvas.width = w;
	canvas.height = h;
	const ctx = canvas.getContext('2d');
	// mirror of the .stage background (style.css): the saved frame must match the screen
	ctx.fillStyle = '#0c1519';
	ctx.fillRect(0, 0, w, h);
	const fx = Math.max(0.45, 1 - 0.45), fy = Math.max(0.4, 1 - 0.4);
	ctx.save();
	ctx.translate(w * 0.45, h * 0.4);
	ctx.scale(w, h);
	const grad = ctx.createRadialGradient(0, 0, 0, 0, 0, 0.72 * Math.hypot(fx, fy));
	grad.addColorStop(0, '#18262a');
	grad.addColorStop(1, '#0c1519');
	ctx.fillStyle = grad;
	ctx.fillRect(-0.45, -0.4, 1, 1);
	ctx.restore();
	const dpr = camera.pixelRatio;
	const tile = document.createElement('canvas');
	tile.width = Math.round(24 * dpr);
	tile.height = Math.round(24 * dpr);
	const tctx = tile.getContext('2d');
	tctx.fillStyle = '#293438';
	tctx.beginPath();
	tctx.arc(12 * dpr, 12 * dpr, 0.7 * dpr, 0, Math.PI * 2);
	tctx.fill();
	ctx.fillStyle = ctx.createPattern(tile, 'repeat');
	ctx.fillRect(0, 0, w, h);
	return canvas;
}

// SDR base = the composed screen (backdrop + clamped material + 2D overlays); the gain map is
// log2 of the linear luma each pixel gains above SDR white, so a decoder lifts exactly the pop
async function saveEncodeHDR(shot) {
	const w = shot.width, h = shot.height;
	const mat = shot.data;
	const base = saveBackdropLayer(w, h);
	const bgPix = base.getContext('2d').getImageData(0, 0, w, h).data;
	const ctx = base.getContext('2d');
	ctx.drawImage(saveMaterialCanvas(shot), 0, 0);
	ctx.drawImage($('gear-canvas'), 0, 0);
	const ov = $('gear-canvas').getContext('2d').getImageData(0, 0, w, h).data;
	const gw = Math.max(1, Math.ceil(w / SAVE_GAIN_SCALE));
	const gh = Math.max(1, Math.ceil(h / SAVE_GAIN_SCALE));
	const acc = new Float32Array(gw * gh);
	const cnt = new Float32Array(gw * gh);
	let minLog = Infinity, maxLog = -Infinity;
	for (let y = 0; y < h; y++) {
		for (let x = 0; x < w; x++) {
			const i = (y * w + x) * 4;
			const ma = Math.min(1, mat[i + 3]);
			const ova = ov[i + 3] / 255;
			const keep = 1 - ova;
			const o0 = ov[i] / 255 * ova, o1 = ov[i + 1] / 255 * ova, o2 = ov[i + 2] / 255 * ova;
			// screen stack in encoded space: material (premultiplied) over backdrop, overlays on top;
			// the SDR rendition clamps the material layer and again at the end, the HDR screen does not
			const layer0 = mat[i] + bgPix[i] / 255 * (1 - ma);
			const layer1 = mat[i + 1] + bgPix[i + 1] / 255 * (1 - ma);
			const layer2 = mat[i + 2] + bgPix[i + 2] / 255 * (1 - ma);
			const s0 = Math.min(1, Math.max(0, o0 + Math.min(1, layer0) * keep));
			const s1 = Math.min(1, Math.max(0, o1 + Math.min(1, layer1) * keep));
			const s2 = Math.min(1, Math.max(0, o2 + Math.min(1, layer2) * keep));
			const h0 = o0 + layer0 * keep;
			const h1 = o1 + layer1 * keep;
			const h2 = o2 + layer2 * keep;
			const ls = 0.2126 * saveLinear(s0) + 0.7152 * saveLinear(s1) + 0.0722 * saveLinear(s2);
			const lh = 0.2126 * saveLinear(h0) + 0.7152 * saveLinear(h1) + 0.0722 * saveLinear(h2);
			const boost = Math.log2(Math.max(lh, 1e-6) / Math.max(ls, 1e-6));
			if (boost < minLog) minLog = boost;
			if (boost > maxLog) maxLog = boost;
			const cell = Math.min(gh - 1, y * gh / h | 0) * gw + Math.min(gw - 1, x * gw / w | 0);
			acc[cell] += boost;
			cnt[cell]++;
		}
	}
	if (maxLog - minLog < 0.01) maxLog = minLog + 0.01;
	const gain = document.createElement('canvas');
	gain.width = gw;
	gain.height = gh;
	const gctx = gain.getContext('2d');
	const gimage = gctx.createImageData(gw, gh);
	for (let g = 0; g < gw * gh; g++) {
		const norm = Math.min(1, Math.max(0, ((cnt[g] ? acc[g] / cnt[g] : minLog) - minLog) / (maxLog - minLog)));
		const v = Math.round(norm * 255);
		gimage.data[g * 4] = v;
		gimage.data[g * 4 + 1] = v;
		gimage.data[g * 4 + 2] = v;
		gimage.data[g * 4 + 3] = 255;
	}
	gctx.putImageData(gimage, 0, 0);
	const built = HDRGainmapPlugin.buildUltraHDR(await saveJpegBytes(base, SAVE_BASE_QUALITY), await saveJpegBytes(gain, SAVE_GAIN_QUALITY), {
		gainMapMin: minLog, gainMapMax: maxLog,
		hdrCapacityMin: Math.max(minLog, 0), hdrCapacityMax: maxLog
	});
	return {bytes: built.bytes, minLog, maxLog};
}

async function saveJpegBytes(canvas, quality) {
	const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/jpeg', quality));
	if (!blob) throw new Error('JPEG encoding produced nothing');
	return new Uint8Array(await blob.arrayBuffer());
}

function saveDownload(blob, name) {
	const link = document.createElement('a');
	link.href = URL.createObjectURL(blob);
	link.download = name;
	document.body.append(link);
	link.click();
	link.remove();
	URL.revokeObjectURL(link.href);
}

if (typeof module !== 'undefined') module.exports = {save};
