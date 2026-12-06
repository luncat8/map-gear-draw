// owns: opening a saved Ultra HDR JPEG and previewing its decode (HDR / SDR base / gain map / SDR proof)
// edit for: viewer panel, container parsing, decode presentation
const hdrView = {init: hdrViewInit, pick: hdrViewPick, open: hdrViewOpen};

const HV_MODES = {hdr: 0, base: 1, gain: 2, proof: 3};
const hv = {
	panel: null, canvas: null, file: null, statusEl: null, metaEl: null, viewEl: null, headEl: null,
	view: 'hdr', headroom: 4, used2d: false,
	baseBitmap: null, gainBitmap: null, meta: null, name: '',
	device: null, pipeline: null, sampler: null, ubo: null, params: null,
	baseTex: null, gainTex: null, group: null, ctx: null,
};

// ── container parsing ──
// MPF (multi-picture) locates the gain map image; the base APP1 XMP carries hdrgm decode metadata
function hdrViewParse(bytes) {
	if (bytes[0] !== 0xff || bytes[1] !== 0xd8) throw new Error('Not a JPEG file');
	const xmp = hvXmp(bytes);
	if (!xmp) throw new Error('No hdrgm XMP — this JPEG has no Ultra HDR metadata');
	const mp = hvMpf(bytes);
	if (!mp || mp.items.length < 2) throw new Error('No MPF gain map image — not an Ultra HDR JPEG');
	const gain = bytes.subarray(mp.items[1].offset, mp.items[1].offset + mp.items[1].size);
	if (gain[0] !== 0xff || gain[1] !== 0xd8) throw new Error('MPF gain map item is not a JPEG');
	const meta = {
		gainMapMin: hvAttr(xmp, 'GainMapMin', 0),
		gainMapMax: hvAttr(xmp, 'GainMapMax', 1),
		hdrCapacityMin: hvAttr(xmp, 'HDRCapacityMin', 0),
		hdrCapacityMax: hvAttr(xmp, 'HDRCapacityMax', 1),
		offsetSDR: hvAttr(xmp, 'OffsetSDR', 0),
		offsetHDR: hvAttr(xmp, 'OffsetHDR', 0),
		gamma: hvAttr(xmp, 'Gamma', 1),
	};
	return {meta, base: bytes.subarray(0, mp.items[1].offset), gain, images: mp.count, gainAttrs: mp.items[1].attrs};
}

function hvSegments(bytes) {
	const out = [];
	let at = 2;
	while (at < bytes.length - 3 && bytes[at] === 0xff) {
		const marker = bytes[at + 1];
		if (marker === 0xd8 || marker === 0xd9) { at += 2; continue; }
		if (marker === 0xda) break;
		const len = (bytes[at + 2] << 8) | bytes[at + 3];
		out.push({marker, payload: bytes.subarray(at + 4, at + 2 + len)});
		at += 2 + len;
	}
	return out;
}

function hvXmp(bytes) {
	const decoder = new TextDecoder('latin1');
	for (const seg of hvSegments(bytes)) {
		if (seg.marker !== 0xe1) continue;
		const head = 'http://ns.adobe.com/xap/1.0/\u0000';
		if (seg.payload.length < head.length) continue;
		const text = decoder.decode(seg.payload.subarray(head.length));
		if (text.indexOf('hdrgm:') >= 0) return text;
	}
	return null;
}

function hvAttr(xmp, name, fallback) {
	const at = xmp.indexOf(`hdrgm:${name}="`);
	if (at < 0) return fallback;
	const start = at + name.length + 8;
	const value = parseFloat(xmp.slice(start, xmp.indexOf('"', start)));
	return Number.isFinite(value) ? value : fallback;
}

function hvFindMpf(bytes) {
	for (let i = 0; i < bytes.length - 4; i++) {
		if (bytes[i] === 0x4d && bytes[i + 1] === 0x50 && bytes[i + 2] === 0x46 && bytes[i + 3] === 0) return i;
	}
	return -1;
}

function hvMpf(bytes) {
	const at = hvFindMpf(bytes);
	if (at < 0) return null;
	const u32 = p => (bytes[p] | bytes[p + 1] << 8 | bytes[p + 2] << 16 | bytes[p + 3] << 24) >>> 0;
	const tiff = at + 4;
	if (bytes[tiff] !== 0x49) return null;
	const ifd = tiff + u32(tiff + 4);
	const count = bytes[ifd] | bytes[ifd + 1] << 8;
	const items = [];
	for (let i = 0; i < count; i++) {
		const e = ifd + 2 + i * 12;
		const tag = bytes[e] | bytes[e + 1] << 8;
		if (tag !== 0xb002) { if (tag === 0xb001) items.numImages = u32(e + 8); continue; }
		const table = tiff + u32(e + 8);
		const n = u32(e + 4) / 16;
		for (let k = 0; k < n; k++) {
			const m = table + k * 16;
			// secondary offsets are relative to the MP Endian (TIFF) start, not the file start
			items.push({at: m, attrs: u32(m), size: u32(m + 4), offset: u32(m + 8) ? u32(m + 8) + tiff : 0});
		}
	}
	return {count: items.numImages || items.length, items};
}

// ── panel ──
function hdrViewInit() {
	const panel = document.createElement('div');
	panel.id = 'hdr-view-panel';
	panel.hidden = true;
	panel.innerHTML = `
<div class="hv-head"><h3>HDR file preview</h3><button type="button" id="hv-close" title="Close the preview" aria-label="Close the preview">×</button></div>
<canvas id="hv-canvas" aria-label="Decoded preview of the opened Ultra HDR file"></canvas>
<div id="hv-views" role="group" aria-label="Preview rendition">
	<button type="button" data-view="hdr">HDR decode</button>
	<button type="button" data-view="base">SDR base</button>
	<button type="button" data-view="gain">Gain map</button>
	<button type="button" data-view="proof">SDR proof</button>
</div>
<label class="hv-row"><span>Headroom</span><input type="range" id="hv-headroom" min="1" max="16" step="0.25" value="4"><span id="hv-headroom-val">4.00×</span></label>
<div id="hv-meta">—</div>
<div id="hv-status"></div>`;
	document.body.appendChild(panel);
	hv.panel = panel;
	hv.canvas = $('hv-canvas');
	hv.statusEl = $('hv-status');
	hv.metaEl = $('hv-meta');
	hv.viewEl = $('hv-views');
	hv.headEl = $('hv-headroom');
	hv.file = document.createElement('input');
	hv.file.type = 'file';
	hv.file.accept = 'image/jpeg';
	hv.file.hidden = true;
	document.body.appendChild(hv.file);
	$('hv-close').addEventListener('click', () => { panel.hidden = true; });
	hv.file.addEventListener('change', () => {
		const file = hv.file.files[0];
		if (file) hdrViewOpen(file);
		hv.file.value = '';
	});
	hv.viewEl.addEventListener('click', event => {
		const view = event.target.getAttribute && event.target.getAttribute('data-view');
		if (view) hvSetView(view);
	});
	hv.headEl.addEventListener('input', () => {
		hv.headroom = parseFloat(hv.headEl.value);
		$('hv-headroom-val').textContent = hv.headroom.toFixed(2) + '×';
		hvRender();
	});
	if ($('open-hdr')) $('open-hdr').addEventListener('click', hdrViewPick);
}

function hdrViewPick() {
	hv.file.click();
}

async function hdrViewOpen(source) {
	const name = source.name || 'file';
	const bytes = new Uint8Array(await source.arrayBuffer());
	try {
		const parsed = hdrViewParse(bytes);
		await hvShow(parsed, name);
	} catch (err) {
		hv.panel.hidden = false;
		hv.metaEl.textContent = '—';
		hvStatus(name + ': ' + err.message);
	}
}

async function hvShow(parsed, name) {
	hv.name = name;
	hv.meta = parsed.meta;
	const [base, gain] = await Promise.all([
		createImageBitmap(new Blob([parsed.base], {type: 'image/jpeg'})),
		createImageBitmap(new Blob([parsed.gain], {type: 'image/jpeg'})),
	]);
	hv.baseBitmap = base;
	hv.gainBitmap = gain;
	hvSizePanel(base.width, base.height);
	hv.metaEl.textContent = hvMetaText(parsed);
	hvStatus('Opened ' + name);
	hv.panel.hidden = false;
	if (hv.used2d) { hvDraw2d(); return; }
	try {
		await hvSetupGpu(base, gain);
		hvRender();
	} catch (err) {
		hv.used2d = true;
		hvDraw2d();
		hvStatus(name + ' — HDR decode needs WebGPU: ' + err.message);
	}
}

function hvSizePanel(baseW, baseH) {
	const k = Math.min(1, 640 / baseW);
	hv.canvas.width = Math.max(1, Math.round(baseW * k));
	hv.canvas.height = Math.max(1, Math.round(baseH * k));
}

function hvMetaText(parsed) {
	const m = parsed.meta;
	const attr = parsed.gainAttrs === 0x30000 ? '' : ' · MPF gain attrs 0x' + parsed.gainAttrs.toString(16) + ' (legacy, strict decoders may skip)';
	return `gain ${m.gainMapMin.toFixed(2)}…${m.gainMapMax.toFixed(2)} stops · capacity ${m.hdrCapacityMin.toFixed(2)}…${m.hdrCapacityMax.toFixed(2)} · gamma ${m.gamma}` +
		`\nSDR base ${hv.baseBitmap.width}×${hv.baseBitmap.height} · gain map ${hv.gainBitmap.width}×${hv.gainBitmap.height} · MPF images ${parsed.images}${attr}`;
}

function hvStatus(text) {
	hv.statusEl.textContent = text;
}

function hvSetView(view) {
	hv.view = view;
	for (const button of hv.viewEl.querySelectorAll('button')) {
		button.style.borderColor = button.getAttribute('data-view') === view ? '#7fd4ff' : '';
	}
	if (hv.used2d) {
		if (view === 'hdr' || view === 'proof') { hvStatus('HDR decode and proof need WebGPU — showing the ' + view + ' view is unavailable'); return; }
		hvDraw2d();
		return;
	}
	hvWriteParams();
	hvRender();
}

function hvDraw2d() {
	const ctx = hv.canvas.getContext('2d');
	const source = hv.view === 'gain' ? hv.gainBitmap : hv.baseBitmap;
	ctx.drawImage(source, 0, 0, hv.canvas.width, hv.canvas.height);
}

// ── gpu decode ──
async function hvSetupGpu(base, gain) {
	if (!hv.device) {
		const adapter = await navigator.gpu.requestAdapter();
		if (!adapter) throw new Error('no adapter');
		hv.device = await adapter.requestDevice();
	}
	const device = hv.device;
	if (hv.baseTex) hv.baseTex.destroy();
	if (hv.gainTex) hv.gainTex.destroy();
	hv.baseTex = hvImageTexture(device, base);
	hv.gainTex = hvImageTexture(device, gain);
	if (!hv.pipeline) {
		const module = device.createShaderModule({code: hvWGSL()});
		hv.pipeline = device.createRenderPipeline({
			layout: 'auto',
			vertex: {module, entryPoint: 'vs'},
			fragment: {module, entryPoint: 'fs', targets: [{format: 'rgba16float'}]},
			primitive: {topology: 'triangle-list'},
		});
		hv.sampler = device.createSampler({magFilter: 'linear', minFilter: 'linear'});
		hv.ubo = device.createBuffer({size: 48, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST});
		hv.params = new Float32Array(12);
	}
	hv.group = device.createBindGroup({layout: hv.pipeline.getBindGroupLayout(0), entries: [
		{binding: 0, resource: {buffer: hv.ubo}},
		{binding: 1, resource: hv.sampler},
		{binding: 2, resource: hv.baseTex.createView()},
		{binding: 3, resource: hv.gainTex.createView()},
	]});
	if (!hv.ctx) {
		hv.ctx = hv.canvas.getContext('webgpu');
		hv.ctx.configure({device, format: 'rgba16float', colorSpace: 'srgb', toneMapping: {mode: 'extended'}, alphaMode: 'opaque'});
	}
	hvSetView(hv.view);
}

// bitmaps decode opaque; copyExternalImageToTexture presents internally, so the target also needs RENDER_ATTACHMENT
function hvImageTexture(device, bitmap) {
	const tex = device.createTexture({size: [bitmap.width, bitmap.height], format: 'rgba8unorm', usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST | GPUTextureUsage.RENDER_ATTACHMENT});
	device.queue.copyExternalImageToTexture({source: bitmap}, {texture: tex}, [bitmap.width, bitmap.height]);
	return tex;
}

function hvWriteParams() {
	const m = hv.meta;
	hv.params[0] = m.gainMapMin;
	hv.params[1] = m.gainMapMax;
	hv.params[2] = m.gamma;
	hv.params[3] = m.offsetSDR;
	hv.params[4] = Math.log2(hv.headroom);
	hv.params[5] = m.hdrCapacityMin;
	hv.params[6] = m.hdrCapacityMax;
	hv.params[7] = HV_MODES[hv.view];
	hv.params[8] = m.offsetHDR;
	hv.device.queue.writeBuffer(hv.ubo, 0, hv.params);
}

function hvRender() {
	if (!hv.device || hv.used2d || !hv.group) return;
	const enc = hv.device.createCommandEncoder();
	const pass = enc.beginRenderPass({colorAttachments: [{view: hv.ctx.getCurrentTexture().createView(), clearValue: {r: 0, g: 0, b: 0, a: 1}, loadOp: 'clear', storeOp: 'store'}]});
	pass.setPipeline(hv.pipeline);
	pass.setBindGroup(0, hv.group);
	pass.draw(3);
	pass.end();
	hv.device.queue.submit([enc.finish()]);
}

// the preview canvas is extended sRGB encoded: mode 0 may exceed 1.0, the proof view tone maps to SDR
function hvWGSL() {
	return `
struct HV {
	range : vec4f,
	view : vec4f,
	extra : vec4f,
};
@group(0) @binding(0) var<uniform> P : HV;
@group(0) @binding(1) var samp : sampler;
@group(0) @binding(2) var baseTex : texture_2d<f32>;
@group(0) @binding(3) var gainTex : texture_2d<f32>;
struct VSOut { @builtin(position) pos : vec4f, @location(0) uv : vec2f };
@vertex fn vs(@builtin(vertex_index) i : u32) -> VSOut {
	var corners = array<vec2f, 3>(vec2f(-1.0, -1.0), vec2f(3.0, -1.0), vec2f(-1.0, 3.0));
	var out : VSOut; out.pos = vec4f(corners[i], 0.0, 1.0); out.uv = vec2f(corners[i].x * 0.5 + 0.5, 0.5 - corners[i].y * 0.5); return out;
}
fn srgbToLinear(c : vec3f) -> vec3f { let lo = c / 12.92; let hi = pow((c + 0.055) / 1.055, vec3f(2.4)); return select(hi, lo, c <= vec3f(0.04045)); }
fn linearToSrgb(c : vec3f) -> vec3f { let x = max(c, vec3f(0.0)); let lo = x * 12.92; let hi = 1.055 * pow(x, vec3f(1.0 / 2.4)) - 0.055; return select(hi, lo, x <= vec3f(0.0031308)); }
fn weight() -> f32 {
	let span = P.view.z - P.view.y; if (span <= 0.0) { return select(0.0, 1.0, P.view.x >= P.view.z); }
	return clamp((P.view.x - P.view.y) / span, 0.0, 1.0);
}
fn hdrAt(uv : vec2f) -> vec3f {
	let rec = textureSampleLevel(gainTex, samp, uv, 0.0).r;
	let gain = mix(P.range.x, P.range.y, pow(rec, 1.0 / max(P.range.z, 0.01)));
	let sdr = srgbToLinear(textureSampleLevel(baseTex, samp, uv, 0.0).rgb) + vec3f(P.range.w);
	return max(sdr * exp2(gain * weight()) - vec3f(P.extra.x), vec3f(0.0));
}
@fragment fn fs(in : VSOut) -> @location(0) vec4f {
	let mode = i32(P.view.w + 0.5);
	if (mode == 1) { return vec4f(textureSampleLevel(baseTex, samp, in.uv, 0.0).rgb, 1.0); }
	if (mode == 2) { let rec = textureSampleLevel(gainTex, samp, in.uv, 0.0).r; return vec4f(rec, rec, rec, 1.0); }
	let hdr = hdrAt(in.uv);
	if (mode == 3) {
		// SDR rendition: Reinhard shoulder pinned at 1.0 so the output never exceeds SDR white
		let peak = max(hdr.r, max(hdr.g, hdr.b));
		let mapped = peak * inverseSqrt(1.0 + peak * peak);
		let scale = select(1.0, mapped / max(peak, 1e-6), peak > 0.0);
		return vec4f(linearToSrgb(clamp(hdr * scale, vec3f(0.0), vec3f(1.0))), 1.0);
	}
	return vec4f(linearToSrgb(hdr), 1.0);
}
`;
}

if (typeof module !== 'undefined') module.exports = {hdrView, hdrViewParse, hvMpf};
