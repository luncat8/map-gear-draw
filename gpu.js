// owns: GPU backend selection, HDR present and CPU-fallback composite
// edit for: GPU backend, HDR pipelines, compute dispatch and fallback
// Backend is chosen once at boot (WebGPU with CPU Canvas2D fallback). The GPU path
// composites the heavy per-pixel material (ink + particles) into a float HDR target and
// tone-maps once to the canvas; the 2D layer draws the thin gear/UI overlays over it.
const gpu = {
	available: false, reason: 'starting', forceCPU: false,
	device: null, context: null, format: '', hdrTexture: null, hdrView: null,
	sampler: null, toneSampler: null,
	quadBuffer: null, gearBuffer: null, particleBuffer: null, globalsBuffer: null,
	gearLayout: null, group1Layout: null, toneLayout: null,
	materialPipeline: null, inkPipeline: null, particlePipeline: null, tonePipeline: null,
	group0BindGroup: null, toneBindGroup: null,
	gearEntries: new Map(), gearFloat: null, particleFloat: null, globalsFloat: null,
	gearCapacity: 0, materialActive: false, onChange: null,
	init: gpuInit, present: gpuPresent, resize: gpuResize, reset: gpuReset, status: gpuStatus
};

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

// tone map replicated from render.renderTone so GPU and CPU share the math; exposure applies
// only to reinhard, matching the CPU path (hue/clamp ignore it). Returns Straight rgb + coverage.
function gpuTone(r, g, b, mode, exposure, out) {
	if (mode === 1) {
		const e = exposure;
		out[0] = r * e / (1 + r * e);
		out[1] = g * e / (1 + g * e);
		out[2] = b * e / (1 + b * e);
	} else if (mode === 2) {
		out[0] = r > 1 ? 1 : r;
		out[1] = g > 1 ? 1 : g;
		out[2] = b > 1 ? 1 : b;
	} else {
		const lum = r + g + b;
		if (lum > 0) { const t = 1 / (1 + lum); out[0] = r * t; out[1] = g * t; out[2] = b * t; }
		else { out[0] = out[1] = out[2] = 0; }
	}
}

// ---- shader modules -------------------------------------------------------

const gpuMaterialWGSL = `
struct Globals {
	camCenter: vec2<f32>,
	camScale: f32,
	pixelRatio: f32,
	canvasCss: vec2<f32>,
	canvasPx: vec2<f32>,
	toneMode: f32,
	exposure: f32,
	particleRadius: f32,
	_pad: f32,
};
struct Gear {
	center: vec2<f32>,
	angle: f32,
	extent: f32,
	fill: vec4<f32>,
	hasMask: f32,
	// scalar pads keep the struct at 48 bytes (a vec3 pad would align to 16 and grow it to 64)
	_p0: f32,
	_p1: f32,
	_p2: f32,
};
struct P {
	pos: vec2<f32>,
	color: vec3<f32>,
	_pad: f32,
};
@group(0) @binding(0) var<uniform> globals: Globals;
@group(0) @binding(1) var<storage, read> gears: array<Gear>;
@group(0) @binding(2) var samp: sampler;
@group(0) @binding(3) var<storage, read> parts: array<P>;
@group(1) @binding(0) var tex: texture_2d<f32>;

struct VSOut {
	@builtin(position) pos: vec4<f32>,
	@location(0) uv: vec2<f32>,
	@location(1) local: vec2<f32>,
	@location(2) @interpolate(flat) gear: f32,
	@location(3) color: vec3<f32>,
};

fn toScreen(world: vec2<f32>) -> vec4<f32> {
	let sx = (world.x - globals.camCenter.x) * globals.camScale + globals.canvasCss.x * 0.5;
	let sy = (world.y - globals.camCenter.y) * globals.camScale + globals.canvasCss.y * 0.5;
	let px = sx * globals.pixelRatio;
	let py = sy * globals.pixelRatio;
	return vec4<f32>(px / (globals.canvasPx.x * 0.5) - 1.0, 1.0 - py / (globals.canvasPx.y * 0.5), 0.0, 1.0);
}

@vertex fn vsMain(@location(0) p: vec2<f32>, @builtin(instance_index) inst: u32) -> VSOut {
	let g = gears[inst];
	let c = cos(g.angle);
	let s = sin(g.angle);
	let local = vec2<f32>(p.x * g.extent, p.y * g.extent);
	let world = vec2<f32>(g.center.x + local.x * c - local.y * s, g.center.y + local.x * s + local.y * c);
	var out: VSOut;
	out.pos = toScreen(world);
	out.uv = p * 0.5 + 0.5;
	out.local = p;
	out.gear = f32(inst);
	out.color = vec3<f32>(0.0);
	return out;
}

@fragment fn bodyFrag(in: VSOut) -> @location(0) vec4<f32> {
	let g = gears[u32(in.gear)];
	// sample unconditionally: textureSample must stay in uniform control flow for WGSL validation
	let m = textureSample(tex, samp, in.uv).r;
	let disc = 1.0 - step(1.0, length(in.local));
	let a = select(disc, m, g.hasMask > 0.5) * g.fill.a;
	return vec4<f32>(g.fill.rgb, a);
}

@fragment fn inkFrag(in: VSOut) -> @location(0) vec4<f32> {
	let c = textureSample(tex, samp, in.uv).rgb;
	let present = step(0.0001, max(max(c.r, c.g), c.b));
	return vec4<f32>(c, present);
}

@vertex fn vsPart(@location(0) p: vec2<f32>, @builtin(instance_index) inst: u32) -> VSOut {
	let pr = parts[inst];
	let world = vec2<f32>(pr.pos.x + p.x * globals.particleRadius, pr.pos.y + p.y * globals.particleRadius);
	var out: VSOut;
	out.pos = toScreen(world);
	out.uv = p * 0.5 + 0.5;
	out.local = p;
	out.gear = 0.0;
	out.color = pr.color;
	return out;
}

@fragment fn partFrag(in: VSOut) -> @location(0) vec4<f32> {
	if (length(in.local) > 1.0) { return vec4<f32>(0.0); }
	return vec4<f32>(in.color, 1.0);
}
`;

const gpuToneWGSL = `
struct Globals {
	camCenter: vec2<f32>,
	camScale: f32,
	pixelRatio: f32,
	canvasCss: vec2<f32>,
	canvasPx: vec2<f32>,
	toneMode: f32,
	exposure: f32,
	particleRadius: f32,
	_pad: f32,
};
@group(0) @binding(0) var<uniform> globals: Globals;
@group(0) @binding(1) var hdrTex: texture_2d<f32>;
@group(0) @binding(2) var hdrSamp: sampler;
@vertex fn vsFull(@location(0) p: vec2<f32>) -> @builtin(position) vec4<f32> {
	return vec4<f32>(p, 0.0, 1.0);
}
@fragment fn toneFrag(@builtin(position) fragPos: vec4<f32>) -> @location(0) vec4<f32> {
	let dim = vec2<f32>(textureDimensions(hdrTex));
	let uv = fragPos.xy / dim;
	let hdr = textureSample(hdrTex, hdrSamp, uv);
	let e = hdr.rgb;
	var t: vec3<f32>;
	let mode = i32(globals.toneMode);
	if (mode == 1) { t = e * globals.exposure / (1.0 + e * globals.exposure); }
	else if (mode == 2) { t = min(e, vec3<f32>(1.0)); }
	else { let lum = e.r + e.g + e.b; if (lum > 0.0) { t = e / (1.0 + lum); } else { t = vec3<f32>(0.0); } }
	// coverage comes from the accumulated HDR alpha (body fill + ink presence), so solid discs stay
	// opaque and empty regions stay transparent regardless of how dark the tone-mapped energy is
	// (never below the brightest channel, keeping the premultiplied swapchain output valid)
	let cover = clamp(max(hdr.a, max(max(t.r, t.g), t.b)), 0.0, 1.0);
	return vec4<f32>(t, cover);
}
`;

// ---- setup ----------------------------------------------------------------

async function gpuInit(gpuCanvas, hostCanvas) {
	gpu.canvas = gpuCanvas;
	gpu.hostCanvas = hostCanvas;
	if (gpu.forceCPU) { gpu.available = false; gpu.reason = 'forced CPU (dev toggle)'; return; }
	if (typeof navigator === 'undefined' || !navigator.gpu) { gpu.available = false; gpu.reason = 'no navigator.gpu'; return; }
	let adapter;
	try { adapter = await navigator.gpu.requestAdapter(); }
	catch (err) { gpu.available = false; gpu.reason = 'requestAdapter threw'; return; }
	if (!adapter) { gpu.available = false; gpu.reason = 'null adapter'; return; }
	let device;
	try { device = await adapter.requestDevice(); }
	catch (err) { gpu.available = false; gpu.reason = 'device rejected'; return; }
	const format = navigator.gpu.getPreferredCanvasFormat();
	try {
		gpu.context = gpuCanvas.getContext('webgpu');
		gpu.context.configure({device, format, alphaMode: 'premultiplied', usage: GPUTextureUsage.RENDER_ATTACHMENT});
	} catch (err) { gpu.available = false; gpu.reason = 'context configure failed'; return; }
	gpu.device = device;
	gpu.format = format;
	device.lost.then(info => gpuFallback('device lost: ' + (info && info.message || 'unknown')));
	// WGSL/pipeline validation errors are reported asynchronously, so catch them with an error scope
	device.pushErrorScope('validation');
	try { gpuBuildPipelines(device); }
	catch (err) { await device.popErrorScope(); gpu.available = false; gpu.reason = 'pipeline build failed: ' + (err && err.message || err); return; }
	const invalid = await device.popErrorScope();
	if (invalid) { gpuFallback('pipeline invalid: ' + invalid.message); return; }
	// the device can be lost while the awaits above were pending; only go live if it survived
	if (gpu.device !== device) return;
	gpu.available = true;
	gpu.reason = 'WebGPU';
}

function gpuBuildPipelines(device) {
	const material = device.createShaderModule({code: gpuMaterialWGSL});
	const tone = device.createShaderModule({code: gpuToneWGSL});
	const tex = ink.tex;
	// group0: globals + gear storage + sampler + particle storage (shared by all material pipelines)
	gpu.gearLayout = device.createBindGroupLayout({entries: [
		{binding: 0, visibility: GPUShaderStage.VERTEX | GPUShaderStage.FRAGMENT, buffer: {type: 'uniform'}},
		{binding: 1, visibility: GPUShaderStage.VERTEX | GPUShaderStage.FRAGMENT, buffer: {type: 'read-only-storage'}},
		{binding: 2, visibility: GPUShaderStage.FRAGMENT, sampler: {type: 'filtering'}},
		{binding: 3, visibility: GPUShaderStage.VERTEX, buffer: {type: 'read-only-storage'}}
	]});
	gpu.group1Layout = device.createBindGroupLayout({entries: [
		{binding: 0, visibility: GPUShaderStage.FRAGMENT, texture: {sampleType: 'float'}}
	]});
	gpu.toneLayout = device.createBindGroupLayout({entries: [
		{binding: 0, visibility: GPUShaderStage.FRAGMENT, buffer: {type: 'uniform'}},
		{binding: 1, visibility: GPUShaderStage.FRAGMENT, texture: {sampleType: 'float'}},
		{binding: 2, visibility: GPUShaderStage.FRAGMENT, sampler: {type: 'filtering'}}
	]});
	const materialPipelineLayout = device.createPipelineLayout({bindGroupLayouts: [gpu.gearLayout, gpu.group1Layout]});
	const particlePipelineLayout = device.createPipelineLayout({bindGroupLayouts: [gpu.gearLayout]});
	const tonePipelineLayout = device.createPipelineLayout({bindGroupLayouts: [gpu.toneLayout]});

	// additive material: HDR stores premultiplied energy in rgb, coverage in alpha (max).
	const bodyBlend = {
		color: {srcFactor: 'src-alpha', dstFactor: 'one-minus-src-alpha', operation: 'add'},
		alpha: {srcFactor: 'one', dstFactor: 'one-minus-src-alpha', operation: 'add'}
	};
	const addBlend = {
		color: {srcFactor: 'one', dstFactor: 'one', operation: 'add'},
		alpha: {srcFactor: 'one', dstFactor: 'one', operation: 'max'}
	};
	const target = {format: 'rgba16float'};
	// every pipeline draws the shared unit quad: one float32x2 corner per vertex
	const quadLayout = [{arrayStride: 8, attributes: [{shaderLocation: 0, offset: 0, format: 'float32x2'}]}];
	gpu.materialPipeline = device.createRenderPipeline({
		layout: materialPipelineLayout, vertex: {module: material, entryPoint: 'vsMain', buffers: quadLayout},
		fragment: {module: material, entryPoint: 'bodyFrag', targets: [Object.assign({blend: bodyBlend}, target)]},
		primitive: {topology: 'triangle-list'}
	});
	gpu.inkPipeline = device.createRenderPipeline({
		layout: materialPipelineLayout, vertex: {module: material, entryPoint: 'vsMain', buffers: quadLayout},
		fragment: {module: material, entryPoint: 'inkFrag', targets: [Object.assign({blend: addBlend}, target)]},
		primitive: {topology: 'triangle-list'}
	});
	gpu.particlePipeline = device.createRenderPipeline({
		layout: particlePipelineLayout, vertex: {module: material, entryPoint: 'vsPart', buffers: quadLayout},
		fragment: {module: material, entryPoint: 'partFrag', targets: [Object.assign({blend: addBlend}, target)]},
		primitive: {topology: 'triangle-list'}
	});
	gpu.tonePipeline = device.createRenderPipeline({
		layout: tonePipelineLayout, vertex: {module: tone, entryPoint: 'vsFull', buffers: quadLayout},
		fragment: {module: tone, entryPoint: 'toneFrag', targets: [{format: gpu.format}]},
		primitive: {topology: 'triangle-list'}
	});

	// shared unit-quad (two triangles) reused by every material/tone draw
	gpu.quadBuffer = device.createBuffer({size: 6 * 2 * 4, usage: GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_DST});
	device.queue.writeBuffer(gpu.quadBuffer, 0, new Float32Array([-1, -1, 1, -1, 1, 1, -1, -1, 1, 1, -1, 1]));

	gpu.sampler = device.createSampler({magFilter: 'linear', minFilter: 'linear', addressModeU: 'clamp-to-edge', addressModeV: 'clamp-to-edge'});
	gpu.toneSampler = device.createSampler({magFilter: 'linear', minFilter: 'linear', addressModeU: 'clamp-to-edge', addressModeV: 'clamp-to-edge'});

	gpu.globalsBuffer = device.createBuffer({size: 48, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST});
	gpu.globalsFloat = new Float32Array(12);
	gpu.gearCapacity = 64;
	gpu.gearBuffer = device.createBuffer({size: gpu.gearCapacity * 48, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST});
	gpu.gearFloat = new Float32Array(gpu.gearCapacity * 12);
	gpu.particleBuffer = device.createBuffer({size: particleCap * 32, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST});
	gpu.particleFloat = new Float32Array(particleCap * 8);

	gpu.group0BindGroup = device.createBindGroup({layout: gpu.gearLayout, entries: [
		{binding: 0, resource: {buffer: gpu.globalsBuffer}},
		{binding: 1, resource: {buffer: gpu.gearBuffer}},
		{binding: 2, resource: gpu.sampler},
		{binding: 3, resource: {buffer: gpu.particleBuffer}}
	]});
}

// ---- per-frame present ----------------------------------------------------

function gpuResize() {
	const device = gpu.device;
	if (!device) return;
	const w = gpu.hostCanvas.width, h = gpu.hostCanvas.height;
	if (gpu.canvas.width === w && gpu.canvas.height === h && gpu.hdrTexture) return;
	gpu.canvas.width = w;
	gpu.canvas.height = h;
	if (gpu.hdrTexture) gpu.hdrTexture.destroy();
	gpu.hdrTexture = device.createTexture({
		size: [w, h], format: 'rgba16float',
		usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING
	});
	gpu.hdrView = gpu.hdrTexture.createView();
	gpu.toneBindGroup = device.createBindGroup({layout: gpu.toneLayout, entries: [
		{binding: 0, resource: {buffer: gpu.globalsBuffer}},
		{binding: 1, resource: gpu.hdrView},
		{binding: 2, resource: gpu.toneSampler}
	]});
}

function gpuGrowGears(n) {
	const cap = Math.max(gpu.gearCapacity * 2, n);
	gpu.gearBuffer = gpu.device.createBuffer({size: cap * 48, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST});
	gpu.gearFloat = new Float32Array(cap * 12);
	gpu.gearCapacity = cap;
	gpu.group0BindGroup = gpu.device.createBindGroup({layout: gpu.gearLayout, entries: [
		{binding: 0, resource: {buffer: gpu.globalsBuffer}},
		{binding: 1, resource: {buffer: gpu.gearBuffer}},
		{binding: 2, resource: gpu.sampler},
		{binding: 3, resource: {buffer: gpu.particleBuffer}}
	]});
}

function gpuWriteGlobals() {
	const f = gpu.globalsFloat;
	f[0] = camera.x; f[1] = camera.y;
	f[2] = camera.scale; f[3] = camera.pixelRatio;
	f[4] = camera.width; f[5] = camera.height;
	f[6] = gpu.canvas.width; f[7] = gpu.canvas.height;
	f[8] = render.toneMap === 'reinhard' ? 1 : render.toneMap === 'clamp' ? 2 : 0;
	f[9] = render.exposure;
	f[10] = 2; // particle radius, matches particles.particleRadius
	f[11] = 0;
	gpu.device.queue.writeBuffer(gpu.globalsBuffer, 0, f);
}

function gpuWriteGears() {
	const n = gears.items.length;
	if (n > gpu.gearCapacity) gpuGrowGears(n);
	const f = gpu.gearFloat;
	for (let i = 0; i < n; i++) {
		const it = gears.items[i];
		const o = i * 12;
		f[o] = it.x; f[o + 1] = it.y;
		f[o + 2] = it.angle;
		f[o + 3] = it.outerR ?? it.r;
		if (render.glass) { f[o + 4] = 1; f[o + 5] = 1; f[o + 6] = 1; f[o + 7] = 0.05; }
		else { f[o + 4] = 10 / 255; f[o + 5] = 12 / 255; f[o + 6] = 16 / 255; f[o + 7] = 1; }
		// gravity mode draws no disc bodies on the CPU path either
		if (particles.mode === 'gravity') f[o + 7] = 0;
		f[o + 8] = it.mask ? 1 : 0;
		f[o + 9] = 0; f[o + 10] = 0; f[o + 11] = 0;
	}
	gpu.device.queue.writeBuffer(gpu.gearBuffer, 0, f, 0, n * 12);
}

function gpuWriteParticles() {
	const n = particles.count;
	const f = gpu.particleFloat;
	for (let i = 0; i < n; i++) {
		const o = i * 8;
		f[o] = particles.x[i]; f[o + 1] = particles.y[i];
		f[o + 4] = particles.r[i]; f[o + 5] = particles.g[i]; f[o + 6] = particles.b[i];
	}
	gpu.device.queue.writeBuffer(gpu.particleBuffer, 0, f, 0, n * 8);
}

function gpuCreateEntry(item) {
	const device = gpu.device;
	const tex = ink.tex;
	const inkTexture = device.createTexture({size: [tex, tex], format: 'rgba16float', usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST});
	const maskTexture = device.createTexture({size: [tex, tex], format: 'rgba16float', usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST});
	const entry = {
		inkTexture, inkView: inkTexture.createView(), inkHalf: new Uint16Array(tex * tex * 4),
		maskTexture, maskView: maskTexture.createView(), maskHalf: new Uint16Array(tex * tex * 4),
		maskKey: null, inkActive: false,
		bodyBindGroup: null, inkBindGroup: null
	};
	entry.bodyBindGroup = device.createBindGroup({layout: gpu.group1Layout, entries: [{binding: 0, resource: entry.maskView}]});
	entry.inkBindGroup = device.createBindGroup({layout: gpu.group1Layout, entries: [{binding: 0, resource: entry.inkView}]});
	return entry;
}

function gpuUploadMask(entry, mask) {
	const tex = ink.tex;
	const half = entry.maskHalf;
	for (let i = 0, n = tex * tex; i < n; i++) {
		half[i * 4] = gpuToHalf(mask[i]);
		half[i * 4 + 1] = 0; half[i * 4 + 2] = 0; half[i * 4 + 3] = 0;
	}
	gpu.device.queue.writeTexture({texture: entry.maskTexture}, half, {bytesPerRow: tex * 8, rowsPerImage: tex}, {width: tex, height: tex});
}

function gpuUploadInk(entry, data) {
	const tex = ink.tex;
	const half = entry.inkHalf;
	for (let i = 0, n = tex * tex; i < n; i++) {
		half[i * 4] = gpuToHalf(data[i * 3]);
		half[i * 4 + 1] = gpuToHalf(data[i * 3 + 1]);
		half[i * 4 + 2] = gpuToHalf(data[i * 3 + 2]);
		half[i * 4 + 3] = 0;
	}
	gpu.device.queue.writeTexture({texture: entry.inkTexture}, half, {bytesPerRow: tex * 8, rowsPerImage: tex}, {width: tex, height: tex});
}

function gpuClearInk(entry) {
	const tex = ink.tex;
	entry.inkHalf.fill(0);
	gpu.device.queue.writeTexture({texture: entry.inkTexture}, entry.inkHalf, {bytesPerRow: tex * 8, rowsPerImage: tex}, {width: tex, height: tex});
}

function gpuSyncGears() {
	const items = gears.items;
	for (const [item, entry] of gpu.gearEntries) {
		if (!items.includes(item)) { entry.inkTexture.destroy(); entry.maskTexture.destroy(); gpu.gearEntries.delete(item); }
	}
	for (let i = 0; i < items.length; i++) {
		const item = items[i];
		let entry = gpu.gearEntries.get(item);
		if (!entry) { entry = gpuCreateEntry(item); gpu.gearEntries.set(item, entry); }
		if (item.mask && entry.maskKey !== item.mask) { gpuUploadMask(entry, item.mask); entry.maskKey = item.mask; }
		const surface = ink.surfaces.get(item);
		if (surface && surface.dirty && surface.total > 0) {
			gpuUploadInk(entry, surface.data);
			surface.dirty = false;
			entry.inkActive = true;
		} else if (!surface || surface.total === 0) {
			if (entry.inkActive) { gpuClearInk(entry); entry.inkActive = false; }
		}
	}
}

function gpuPresent() {
	gpu.materialActive = false;
	if (!gpu.available || !gpu.device) return false;
	const w = gpu.canvas.width, h = gpu.canvas.height;
	if (w === 0 || h === 0) return false;
	try {
		gpuResize();
		gpuWriteGlobals();
		gpuWriteGears();
		gpuWriteParticles();
		gpuSyncGears();
		const device = gpu.device;
		const encoder = device.createCommandEncoder();
		const materialPass = encoder.beginRenderPass({
			colorAttachments: [{view: gpu.hdrView, clearValue: {r: 0, g: 0, b: 0, a: 0}, loadOp: 'clear', storeOp: 'store'}]
		});
		// bodies (source-over) then ink (additive) then particles (additive) — matches CPU draw order
		materialPass.setVertexBuffer(0, gpu.quadBuffer);
		materialPass.setPipeline(gpu.materialPipeline);
		materialPass.setBindGroup(0, gpu.group0BindGroup);
		for (let i = 0; i < gears.items.length; i++) {
			const entry = gpu.gearEntries.get(gears.items[i]);
			if (!entry || !entry.bodyBindGroup) continue;
			materialPass.setBindGroup(1, entry.bodyBindGroup);
			materialPass.draw(6, 1, 0, i);
		}
		// particle modes replace the painted material on the CPU path, so ink is skipped there too
		if (particles.mode === 'off') materialPass.setPipeline(gpu.inkPipeline);
		for (let i = 0; particles.mode === 'off' && i < gears.items.length; i++) {
			const entry = gpu.gearEntries.get(gears.items[i]);
			if (!entry || !entry.inkBindGroup) continue;
			materialPass.setBindGroup(1, entry.inkBindGroup);
			materialPass.draw(6, 1, 0, i);
		}
		if (particles.mode !== 'off' && particles.count > 0) {
			materialPass.setPipeline(gpu.particlePipeline);
			materialPass.setBindGroup(0, gpu.group0BindGroup);
			materialPass.draw(6, particles.count, 0, 0);
		}
		materialPass.end();
		const tonePass = encoder.beginRenderPass({
			colorAttachments: [{view: gpu.context.getCurrentTexture().createView(), clearValue: {r: 0, g: 0, b: 0, a: 0}, loadOp: 'clear', storeOp: 'store'}]
		});
		tonePass.setPipeline(gpu.tonePipeline);
		tonePass.setBindGroup(0, gpu.toneBindGroup);
		tonePass.setVertexBuffer(0, gpu.quadBuffer);
		tonePass.draw(6);
		tonePass.end();
		device.queue.submit([encoder.finish()]);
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
	gpu.available = false;
	gpu.materialActive = false;
	gpu.reason = reason;
	gpu.device = null;
	if (gpu.canvas) gpu.canvas.style.visibility = 'hidden';
	for (const surface of ink.surfaces.values()) surface.dirty = true;
	if (gpu.onChange) gpu.onChange();
}

function gpuReset() {
	for (const entry of gpu.gearEntries.values()) { entry.inkTexture.destroy(); entry.maskTexture.destroy(); }
	gpu.gearEntries.clear();
}

function gpuStatus() {
	return gpu.available ? 'GPU · WebGPU' : 'CPU · ' + gpu.reason;
}

if (typeof module !== 'undefined') module.exports = {gpu, gpuToHalf, gpuTone, gpuFallback};
