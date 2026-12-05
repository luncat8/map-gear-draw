// owns: WebGPU backend selection, HDR material present (bodies, ink, particles, tone map) and the switch to the CPU fallback
// edit for: GPU pipelines/WGSL, HDR output/headroom and backend status
// Backend is chosen once at boot (WebGPU with CPU Canvas2D fallback). The HDR target keeps
// additive light (ink + particles) in rgb and disc-body coverage in alpha; the tone pass folds
// light into the display headroom and writes premultiplied output to an extended float canvas.
const gpu = {
	available: false, reason: 'starting', forceCPU: false, extended: false, headroom: 1,
	device: null, context: null, format: 'rgba16float', canvas: null, hostCanvas: null,
	hdrTexture: null, sampler: null, quadBuffer: null, gearBuffer: null, particleBuffer: null, globalsBuffer: null,
	gearLayout: null, textureLayout: null, toneLayout: null,
	bodyPipeline: null, inkPipeline: null, particlePipeline: null, tonePipeline: null,
	group0BindGroup: null, toneBindGroup: null, materialPass: null, tonePass: null, submitList: [null],
	gearEntries: new Map(), gearFloat: null, particleFloat: null, globalsFloat: null,
	gearCapacity: 0, frame: 0, materialActive: false, onChange: null,
	init: gpuInit, present: gpuPresent, status: gpuStatus
};

// headroom = how far above SDR white the tone curves may reach; 4x matches common HDR displays
// and the extended-canvas reference demo, 1x keeps SDR displays identical to the CPU look
const gpuHdrHeadroom = 4;
const gpuGearFloats = 8;
const gpuGlobalsFloats = 16;

// float32 -> float16 bit conversion (half) for rgba16float texture upload; ink values are
// non-negative additive energy, so the standard routine without signed-edge tuning is enough.
const gpuF32 = new ArrayBuffer(4);
const gpuF32View = new Float32Array(gpuF32);
const gpuU32View = new Uint32Array(gpuF32);
function gpuToHalf(val) {
	gpuF32View[0] = val;
	const x = gpuU32View[0];
	let bits = (x >> 16) & 0x8000;
	let m = (x >> 12) & 0x07ff;
	const e = (x >> 23) & 0xff;
	if (e < 103) return bits;
	if (e > 142) { bits |= 0x7c00; bits |= ((e === 255) ? 0 : 1) * (x & 0x007fffff); return bits; }
	if (e < 113) { m |= 0x0800; bits |= (m >> (114 - e)) + ((m >> (113 - e)) & 1); return bits; }
	bits |= ((e - 112) << 10) | (m >> 1);
	bits += m & 1;
	return bits;
}

// JS mirror of toneFrag (the WGSL is the shipped code, this is its test reference). At headroom 1
// modes 0-2 equal render.renderTone; above 1 the same curves reach up to `headroom`. Above 1
// reinhard compresses luminance with one scale factor so hot mixed overlaps keep their hue, at 1
// it stays per-channel for CPU parity. Mode 3 (peak) is the particle curve: unchanged up to the
// headroom, then every channel scales by one ratio so dense overlaps keep their hue instead of
// clipping to white.
function gpuTone(r, g, b, mode, exposure, headroom, out) {
	if (mode === 1) {
		const x0 = r * exposure, x1 = g * exposure, x2 = b * exposure;
		if (headroom > 1) {
			const s = 1 / (1 + (x0 + x1 + x2) / headroom);
			out[0] = x0 * s; out[1] = x1 * s; out[2] = x2 * s;
		} else {
			out[0] = x0 / (1 + x0 / headroom);
			out[1] = x1 / (1 + x1 / headroom);
			out[2] = x2 / (1 + x2 / headroom);
		}
	} else if (mode === 2) {
		out[0] = r > headroom ? headroom : r;
		out[1] = g > headroom ? headroom : g;
		out[2] = b > headroom ? headroom : b;
	} else if (mode === 3) {
		const peak = Math.max(r, g, b);
		const scale = peak > headroom ? headroom / peak : 1;
		out[0] = r * scale; out[1] = g * scale; out[2] = b * scale;
	} else {
		const t = 1 / (1 + (r + g + b) / headroom);
		out[0] = r * t; out[1] = g * t; out[2] = b * t;
	}
	return out;
}

// ---- shader modules -------------------------------------------------------

const gpuGlobalsWGSL = `
struct Globals {
	camCenter: vec2<f32>,
	camScale: f32,
	pixelRatio: f32,
	canvasCss: vec2<f32>,
	canvasPx: vec2<f32>,
	toneMode: f32,
	exposure: f32,
	particleRadius: f32,
	headroom: f32,
	body: vec4<f32>,
};
@group(0) @binding(0) var<uniform> globals: Globals;
`;

const gpuMaterialWGSL = gpuGlobalsWGSL + `
struct Gear {
	center: vec2<f32>,
	angle: f32,
	extent: f32,
	hasMask: f32,
	bodyAlpha: f32,
	_p0: f32,
	_p1: f32,
};
struct P {
	pos: vec2<f32>,
	color: vec3<f32>,
	_pad: f32,
};
@group(0) @binding(1) var<storage, read> gears: array<Gear>;
@group(0) @binding(2) var samp: sampler;
@group(0) @binding(3) var<storage, read> parts: array<P>;
@group(1) @binding(0) var tex: texture_2d<f32>;

struct VSOut {
	@builtin(position) pos: vec4<f32>,
	@location(0) uv: vec2<f32>,
	@location(1) local: vec2<f32>,
	@location(2) @interpolate(flat) gear: u32,
	@location(3) color: vec3<f32>,
};

fn toScreen(world: vec2<f32>) -> vec4<f32> {
	let css = (world - globals.camCenter) * globals.camScale + globals.canvasCss * 0.5;
	let px = css * globals.pixelRatio;
	return vec4<f32>(px.x / (globals.canvasPx.x * 0.5) - 1.0, 1.0 - px.y / (globals.canvasPx.y * 0.5), 0.0, 1.0);
}

@vertex fn vsGear(@location(0) p: vec2<f32>, @builtin(instance_index) inst: u32) -> VSOut {
	let g = gears[inst];
	let c = cos(g.angle);
	let s = sin(g.angle);
	let local = p * g.extent;
	let world = vec2<f32>(g.center.x + local.x * c - local.y * s, g.center.y + local.x * s + local.y * c);
	var out: VSOut;
	out.pos = toScreen(world);
	out.uv = p * 0.5 + 0.5;
	out.local = p;
	out.gear = inst;
	out.color = vec3<f32>(0.0);
	return out;
}

// body coverage only: its color is uniform per mode, so the tone pass rebuilds it from alpha
@fragment fn bodyFrag(in: VSOut) -> @location(0) vec4<f32> {
	let g = gears[in.gear];
	// sample unconditionally: textureSample must stay in uniform control flow for WGSL validation
	let m = textureSample(tex, samp, in.uv).r;
	let disc = 1.0 - step(1.0, length(in.local));
	return vec4<f32>(0.0, 0.0, 0.0, select(disc, m, g.hasMask > 0.5) * g.bodyAlpha);
}

@fragment fn inkFrag(in: VSOut) -> @location(0) vec4<f32> {
	return vec4<f32>(textureSample(tex, samp, in.uv).rgb, 0.0);
}

@vertex fn vsPart(@location(0) p: vec2<f32>, @builtin(instance_index) inst: u32) -> VSOut {
	let pr = parts[inst];
	var out: VSOut;
	out.pos = toScreen(pr.pos + p * globals.particleRadius);
	out.uv = p * 0.5 + 0.5;
	out.local = p;
	out.gear = 0u;
	out.color = pr.color;
	return out;
}

// one device pixel of edge falloff stands in for the 2D path's anti-aliased arc
@fragment fn partFrag(in: VSOut) -> @location(0) vec4<f32> {
	let radiusPx = globals.particleRadius * globals.camScale * globals.pixelRatio;
	let edge = clamp((1.0 - length(in.local)) * radiusPx + 0.5, 0.0, 1.0);
	return vec4<f32>(in.color * edge, 0.0);
}
`;

const gpuToneWGSL = gpuGlobalsWGSL + `
@group(0) @binding(1) var hdrTex: texture_2d<f32>;
@vertex fn vsFull(@location(0) p: vec2<f32>) -> @builtin(position) vec4<f32> {
	return vec4<f32>(p, 0.0, 1.0);
}
@fragment fn toneFrag(@builtin(position) fragPos: vec4<f32>) -> @location(0) vec4<f32> {
	let hdr = textureLoad(hdrTex, vec2<i32>(fragPos.xy), 0);
	let e = max(hdr.rgb, vec3<f32>(0.0));
	let h = globals.headroom;
	let mode = i32(globals.toneMode);
	var t: vec3<f32>;
	if (mode == 1) { let x = e * globals.exposure; t = select(x / (1.0 + x / h), x / (1.0 + (x.r + x.g + x.b) / h), h > 1.0); }
	else if (mode == 2) { t = min(e, vec3<f32>(h)); }
	else if (mode == 3) { let peak = max(e.r, max(e.g, e.b)); t = e * min(1.0, h / max(peak, 1e-6)); }
	else { t = e / (1.0 + (e.r + e.g + e.b) / h); }
	// light adds over the body like the 2D 'lighter' composite: alpha grows with brightness, so faint
	// ink stays translucent over the stage instead of turning into an opaque dark film
	let cover = hdr.a;
	return vec4<f32>(globals.body.rgb * cover + t, min(1.0, cover + max(t.r, max(t.g, t.b))));
}
`;

// ---- setup ----------------------------------------------------------------

async function gpuInit(gpuCanvas, hostCanvas) {
	gpu.canvas = gpuCanvas;
	gpu.hostCanvas = hostCanvas;
	if (gpu.forceCPU) { gpu.reason = 'forced CPU (dev toggle)'; return; }
	if (typeof navigator === 'undefined' || !navigator.gpu) { gpu.reason = 'no navigator.gpu'; return; }
	let adapter;
	try { adapter = await navigator.gpu.requestAdapter(); }
	catch (err) { gpu.reason = 'requestAdapter threw'; return; }
	if (!adapter) { gpu.reason = 'null adapter'; return; }
	let device;
	try { device = await adapter.requestDevice(); }
	catch (err) { gpu.reason = 'device rejected'; return; }
	try {
		gpu.context = gpuCanvas.getContext('webgpu');
		// a float canvas with extended tone mapping lets values above 1.0 reach HDR displays;
		// browsers without it keep the configuration and clip at SDR white (gpu.extended false)
		gpu.context.configure({device, format: gpu.format, alphaMode: 'premultiplied', toneMapping: {mode: 'extended'}, usage: GPUTextureUsage.RENDER_ATTACHMENT});
	} catch (err) { gpu.reason = 'context configure failed'; return; }
	const config = gpu.context.getConfiguration ? gpu.context.getConfiguration() : null;
	gpu.extended = !!(config && config.toneMapping && config.toneMapping.mode === 'extended');
	gpu.device = device;
	device.lost.then(info => gpuFallback('device lost: ' + (info && info.message || 'unknown')));
	device.addEventListener('uncapturederror', event => gpuFallback('gpu error: ' + event.error.message));
	// WGSL/pipeline validation errors are reported asynchronously, so catch them with an error scope
	device.pushErrorScope('validation');
	try { gpuBuildPipelines(device); }
	catch (err) { await device.popErrorScope(); gpu.device = null; gpu.reason = 'pipeline build failed: ' + (err && err.message || err); return; }
	const invalid = await device.popErrorScope();
	if (invalid) { gpuFallback('pipeline invalid: ' + invalid.message); return; }
	// the device can be lost while the awaits above were pending; only go live if it survived
	if (gpu.device !== device) return;
	gpuWatchHeadroom();
	gpu.available = true;
	gpu.reason = 'WebGPU';
}

// the default headroom follows the display (window moved between SDR and HDR screens)
function gpuWatchHeadroom() {
	if (typeof matchMedia !== 'function') return;
	const query = matchMedia('(dynamic-range: high)');
	gpu.headroom = query.matches ? gpuHdrHeadroom : 1;
	query.addEventListener('change', () => {
		gpu.headroom = query.matches ? gpuHdrHeadroom : 1;
		if (gpu.onChange) gpu.onChange();
	});
}

function gpuBuildPipelines(device) {
	const material = device.createShaderModule({code: gpuMaterialWGSL});
	const tone = device.createShaderModule({code: gpuToneWGSL});
	const both = GPUShaderStage.VERTEX | GPUShaderStage.FRAGMENT;
	gpu.gearLayout = device.createBindGroupLayout({entries: [
		{binding: 0, visibility: both, buffer: {type: 'uniform'}},
		{binding: 1, visibility: both, buffer: {type: 'read-only-storage'}},
		{binding: 2, visibility: GPUShaderStage.FRAGMENT, sampler: {type: 'filtering'}},
		{binding: 3, visibility: GPUShaderStage.VERTEX, buffer: {type: 'read-only-storage'}}
	]});
	gpu.textureLayout = device.createBindGroupLayout({entries: [
		{binding: 0, visibility: GPUShaderStage.FRAGMENT, texture: {sampleType: 'float'}}
	]});
	gpu.toneLayout = device.createBindGroupLayout({entries: [
		{binding: 0, visibility: GPUShaderStage.FRAGMENT, buffer: {type: 'uniform'}},
		{binding: 1, visibility: GPUShaderStage.FRAGMENT, texture: {sampleType: 'unfilterable-float'}}
	]});
	const gearPipelineLayout = device.createPipelineLayout({bindGroupLayouts: [gpu.gearLayout, gpu.textureLayout]});
	const particlePipelineLayout = device.createPipelineLayout({bindGroupLayouts: [gpu.gearLayout]});
	const tonePipelineLayout = device.createPipelineLayout({bindGroupLayouts: [gpu.toneLayout]});

	// body: source-over coverage in alpha, and it occludes light already beneath it (opaque discs);
	// light: rgb adds, alpha (body coverage) is left untouched
	const bodyBlend = {
		color: {srcFactor: 'zero', dstFactor: 'one-minus-src-alpha', operation: 'add'},
		alpha: {srcFactor: 'one', dstFactor: 'one-minus-src-alpha', operation: 'add'}
	};
	const lightBlend = {
		color: {srcFactor: 'one', dstFactor: 'one', operation: 'add'},
		alpha: {srcFactor: 'zero', dstFactor: 'one', operation: 'add'}
	};
	const quadLayout = [{arrayStride: 8, attributes: [{shaderLocation: 0, offset: 0, format: 'float32x2'}]}];
	const pipeline = (layout, module, vertex, fragment, target) => device.createRenderPipeline({
		layout, vertex: {module, entryPoint: vertex, buffers: quadLayout},
		fragment: {module, entryPoint: fragment, targets: [target]}, primitive: {topology: 'triangle-list'}
	});
	gpu.bodyPipeline = pipeline(gearPipelineLayout, material, 'vsGear', 'bodyFrag', {format: 'rgba16float', blend: bodyBlend});
	gpu.inkPipeline = pipeline(gearPipelineLayout, material, 'vsGear', 'inkFrag', {format: 'rgba16float', blend: lightBlend});
	gpu.particlePipeline = pipeline(particlePipelineLayout, material, 'vsPart', 'partFrag', {format: 'rgba16float', blend: lightBlend});
	gpu.tonePipeline = pipeline(tonePipelineLayout, tone, 'vsFull', 'toneFrag', {format: gpu.format});

	gpu.quadBuffer = device.createBuffer({size: 6 * 2 * 4, usage: GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_DST});
	device.queue.writeBuffer(gpu.quadBuffer, 0, new Float32Array([-1, -1, 1, -1, 1, 1, -1, -1, 1, 1, -1, 1]));
	gpu.sampler = device.createSampler({magFilter: 'linear', minFilter: 'linear', addressModeU: 'clamp-to-edge', addressModeV: 'clamp-to-edge'});
	gpu.globalsBuffer = device.createBuffer({size: gpuGlobalsFloats * 4, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST});
	gpu.globalsFloat = new Float32Array(gpuGlobalsFloats);
	gpu.particleBuffer = device.createBuffer({size: particleCap * 32, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST});
	gpu.particleFloat = new Float32Array(particleCap * 8);
	gpuGrowGears(64);
	gpu.materialPass = {colorAttachments: [{view: null, clearValue: {r: 0, g: 0, b: 0, a: 0}, loadOp: 'clear', storeOp: 'store'}]};
	gpu.tonePass = {colorAttachments: [{view: null, clearValue: {r: 0, g: 0, b: 0, a: 0}, loadOp: 'clear', storeOp: 'store'}]};
}

function gpuGrowGears(n) {
	const cap = Math.max(gpu.gearCapacity * 2, n);
	if (gpu.gearBuffer) gpu.gearBuffer.destroy();
	gpu.gearBuffer = gpu.device.createBuffer({size: cap * gpuGearFloats * 4, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST});
	gpu.gearFloat = new Float32Array(cap * gpuGearFloats);
	gpu.gearCapacity = cap;
	gpu.group0BindGroup = gpu.device.createBindGroup({layout: gpu.gearLayout, entries: [
		{binding: 0, resource: {buffer: gpu.globalsBuffer}},
		{binding: 1, resource: {buffer: gpu.gearBuffer}},
		{binding: 2, resource: gpu.sampler},
		{binding: 3, resource: {buffer: gpu.particleBuffer}}
	]});
}

// ---- per-frame present ----------------------------------------------------

function gpuResize() {
	const w = gpu.hostCanvas.width, h = gpu.hostCanvas.height;
	if (gpu.canvas.width === w && gpu.canvas.height === h && gpu.hdrTexture) return;
	gpu.canvas.width = w;
	gpu.canvas.height = h;
	if (gpu.hdrTexture) gpu.hdrTexture.destroy();
	gpu.hdrTexture = gpu.device.createTexture({
		size: [w, h], format: 'rgba16float',
		usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING
	});
	gpu.materialPass.colorAttachments[0].view = gpu.hdrTexture.createView();
	gpu.toneBindGroup = gpu.device.createBindGroup({layout: gpu.toneLayout, entries: [
		{binding: 0, resource: {buffer: gpu.globalsBuffer}},
		{binding: 1, resource: gpu.materialPass.colorAttachments[0].view}
	]});
}

function gpuToneMode() {
	if (particles.mode !== 'off') return 3;
	return render.toneMap === 'reinhard' ? 1 : render.toneMap === 'clamp' ? 2 : 0;
}

function gpuWriteGlobals() {
	const f = gpu.globalsFloat;
	f[0] = camera.x; f[1] = camera.y;
	f[2] = camera.scale; f[3] = camera.pixelRatio;
	f[4] = camera.width; f[5] = camera.height;
	f[6] = gpu.canvas.width; f[7] = gpu.canvas.height;
	f[8] = gpuToneMode();
	f[9] = render.exposure;
	f[10] = particleRadius;
	f[11] = gpu.extended ? gpu.headroom : 1;
	// body colors match the 2D fills: glass rgba(255,255,255,0.05), opaque rgb(10,12,16)
	if (render.glass) { f[12] = 1; f[13] = 1; f[14] = 1; }
	else { f[12] = 10 / 255; f[13] = 12 / 255; f[14] = 16 / 255; }
	f[15] = 0;
	gpu.device.queue.writeBuffer(gpu.globalsBuffer, 0, f);
}

function gpuWriteGears() {
	const n = gears.items.length;
	if (n > gpu.gearCapacity) gpuGrowGears(n);
	// gravity mode draws no disc bodies on the CPU path either
	const bodyAlpha = particles.mode === 'gravity' ? 0 : render.glass ? 0.05 : 1;
	const f = gpu.gearFloat;
	for (let i = 0; i < n; i++) {
		const it = gears.items[i];
		const o = i * gpuGearFloats;
		f[o] = it.x; f[o + 1] = it.y;
		f[o + 2] = it.angle;
		f[o + 3] = it.outerR ?? it.r;
		f[o + 4] = it.mask ? 1 : 0;
		f[o + 5] = bodyAlpha;
		f[o + 6] = 0; f[o + 7] = 0;
	}
	gpu.device.queue.writeBuffer(gpu.gearBuffer, 0, f, 0, n * gpuGearFloats);
}

function gpuWriteParticles() {
	const n = particles.count;
	if (n === 0) return;
	const f = gpu.particleFloat;
	for (let i = 0; i < n; i++) {
		const o = i * 8;
		f[o] = particles.x[i]; f[o + 1] = particles.y[i];
		f[o + 4] = particles.r[i]; f[o + 5] = particles.g[i]; f[o + 6] = particles.b[i];
	}
	gpu.device.queue.writeBuffer(gpu.particleBuffer, 0, f, 0, n * 8);
}

// mask is single-channel r16float; ink keeps rgba16float (no renderable/filterable rgb16 format)
function gpuCreateEntry() {
	const device = gpu.device;
	const tex = ink.tex;
	const usage = GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST;
	const inkTexture = device.createTexture({size: [tex, tex], format: 'rgba16float', usage});
	const maskTexture = device.createTexture({size: [tex, tex], format: 'r16float', usage});
	return {
		inkTexture, inkHalf: new Uint16Array(tex * tex * 4),
		maskTexture, maskHalf: new Uint16Array(tex * tex),
		mask: null, inked: false, frame: 0,
		inkBindGroup: device.createBindGroup({layout: gpu.textureLayout, entries: [{binding: 0, resource: inkTexture.createView()}]}),
		maskBindGroup: device.createBindGroup({layout: gpu.textureLayout, entries: [{binding: 0, resource: maskTexture.createView()}]})
	};
}

function gpuUploadMask(entry, mask) {
	const tex = ink.tex;
	const half = entry.maskHalf;
	for (let i = 0, n = tex * tex; i < n; i++) half[i] = gpuToHalf(mask[i]);
	gpu.device.queue.writeTexture({texture: entry.maskTexture}, half, {bytesPerRow: tex * 2, rowsPerImage: tex}, {width: tex, height: tex});
}

function gpuUploadInk(entry, data) {
	const tex = ink.tex;
	const half = entry.inkHalf;
	if (data) {
		for (let i = 0, p = 0, n = tex * tex * 3; i < n; i += 3, p += 4) {
			half[p] = gpuToHalf(data[i]);
			half[p + 1] = gpuToHalf(data[i + 1]);
			half[p + 2] = gpuToHalf(data[i + 2]);
		}
	} else half.fill(0);
	gpu.device.queue.writeTexture({texture: entry.inkTexture}, half, {bytesPerRow: tex * 8, rowsPerImage: tex}, {width: tex, height: tex});
}

// every dirty surface uploads as-is: the texel data is authoritative, the running total can
// drift slightly negative after drains and must not decide whether the texture is refreshed
function gpuSyncGears() {
	const items = gears.items;
	gpu.frame++;
	for (let i = 0; i < items.length; i++) {
		const item = items[i];
		let entry = gpu.gearEntries.get(item);
		if (!entry) { entry = gpuCreateEntry(); gpu.gearEntries.set(item, entry); }
		entry.frame = gpu.frame;
		if (item.mask && entry.mask !== item.mask) gpuUploadMask(entry, item.mask);
		entry.mask = item.mask;
		const surface = ink.surfaces.get(item);
		if (surface && surface.dirty) { gpuUploadInk(entry, surface.data); surface.dirty = false; entry.inked = true; }
		else if (!surface && entry.inked) { gpuUploadInk(entry, null); entry.inked = false; }
	}
	if (gpu.gearEntries.size > items.length) gpuPruneEntries();
}

function gpuPruneEntries() {
	for (const [item, entry] of gpu.gearEntries) {
		if (entry.frame === gpu.frame) continue;
		entry.inkTexture.destroy();
		entry.maskTexture.destroy();
		gpu.gearEntries.delete(item);
	}
}

function gpuDrawGear(pass, pipeline, body, index) {
	const entry = gpu.gearEntries.get(gears.items[index]);
	pass.setPipeline(pipeline);
	pass.setBindGroup(1, body ? entry.maskBindGroup : entry.inkBindGroup);
	pass.draw(6, 1, 0, index);
}

// draw order mirrors render.draw: opaque ink interleaves body+ink per gear (later discs hide
// earlier ink), glass and particle modes lay all bodies first and add the light on top
function gpuDrawMaterial(pass) {
	const n = gears.items.length;
	const inkMode = particles.mode === 'off';
	pass.setVertexBuffer(0, gpu.quadBuffer);
	pass.setBindGroup(0, gpu.group0BindGroup);
	if (inkMode && !render.glass) {
		for (let i = 0; i < n; i++) {
			gpuDrawGear(pass, gpu.bodyPipeline, true, i);
			gpuDrawGear(pass, gpu.inkPipeline, false, i);
		}
		return;
	}
	for (let i = 0; i < n; i++) gpuDrawGear(pass, gpu.bodyPipeline, true, i);
	for (let i = 0; inkMode && i < n; i++) gpuDrawGear(pass, gpu.inkPipeline, false, i);
	if (inkMode || particles.count === 0) return;
	pass.setPipeline(gpu.particlePipeline);
	pass.draw(6, particles.count, 0, 0);
}

function gpuPresent() {
	gpu.materialActive = false;
	if (!gpu.available || !gpu.hostCanvas.width || !gpu.hostCanvas.height) return false;
	try {
		gpuResize();
		gpuWriteGlobals();
		gpuWriteGears();
		gpuWriteParticles();
		gpuSyncGears();
		const encoder = gpu.device.createCommandEncoder();
		const materialPass = encoder.beginRenderPass(gpu.materialPass);
		gpuDrawMaterial(materialPass);
		materialPass.end();
		gpu.tonePass.colorAttachments[0].view = gpu.context.getCurrentTexture().createView();
		const tonePass = encoder.beginRenderPass(gpu.tonePass);
		tonePass.setPipeline(gpu.tonePipeline);
		tonePass.setBindGroup(0, gpu.toneBindGroup);
		tonePass.setVertexBuffer(0, gpu.quadBuffer);
		tonePass.draw(6);
		tonePass.end();
		gpu.submitList[0] = encoder.finish();
		gpu.device.queue.submit(gpu.submitList);
		gpu.materialActive = true;
		return true;
	} catch (err) {
		gpuFallback('present error: ' + (err && err.message || err));
		return false;
	}
}

// permanent switch to the CPU path for this session: hide the stale GPU frame and, because the
// GPU path consumed surface.dirty, make the CPU cache rebuild every surface image
function gpuFallback(reason) {
	if (!gpu.device && !gpu.available) return;
	gpu.available = false;
	gpu.materialActive = false;
	gpu.reason = reason;
	gpu.device = null;
	if (gpu.canvas) gpu.canvas.style.visibility = 'hidden';
	for (const surface of ink.surfaces.values()) surface.dirty = true;
	if (gpu.onChange) gpu.onChange();
}

function gpuStatus() {
	if (!gpu.available) return 'CPU · ' + gpu.reason;
	return gpu.extended ? 'GPU · WebGPU HDR ' + gpu.headroom + '×' : 'GPU · WebGPU SDR';
}

if (typeof module !== 'undefined') module.exports = {gpu, gpuToHalf, gpuTone, gpuFallback};
