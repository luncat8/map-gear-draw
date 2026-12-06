// owns: WebGPU backend selection, HDR material present (bodies, ink, particles, tone map) and the switch to the CPU fallback
// edit for: GPU pipelines/WGSL, HDR output/headroom and backend status
// Backend is chosen once at boot (WebGPU with CPU Canvas2D fallback). The HDR target keeps
// additive light (ink + particles) in rgb and disc-body coverage in alpha; the tone pass folds
// light into the display headroom and writes premultiplied output to an extended float canvas.
const gpu = {
	available: false, reason: 'starting', forceCPU: false, extended: false, headroom: 1,
	device: null, context: null, format: 'rgba16float', canvas: null, hostCanvas: null,
	hdrTexture: null, sampler: null, quadBuffer: null, gearBuffer: null, simBuffer: null, globalsBuffer: null,
	gearLayout: null, textureLayout: null, toneLayout: null, simLayout: null,
	bodyPipeline: null, inkPipeline: null, particlePipeline: null, tonePipeline: null,
	simPipelines: null,
	group0BindGroup: null, toneBindGroup: null, simBindGroup: null, materialPass: null, tonePass: null,
	submitList: [null], simSubmitList: [null],
	gearEntries: new Map(), gearFloat: null, particleFloat: null, globalsFloat: null,
	gearCapacity: 0, frame: 0, materialActive: false, onChange: null,
	simParamsBuffer: null, simParamU32: null, simParamF32: null,
	simGearsBuffer: null, simGearFloat: null, simGearCapacity: 0,
	simContourBuffer: null, simContourF32: null, simContourCapacity: 0, simContourRefs: null,
	simHeadsBuffer: null, simNextBuffer: null, simDeltaBuffer: null, simReadBuffer: null,
	simUp: null, simSeed: 0,
	init: gpuInit, present: gpuPresent, status: gpuStatus, stepMaterial: gpuStepMaterial, stepInk: gpuStepInk,
	inkEpoch: 0, inkPipelines: null, inkLayout: null, inkParamsBuffer: null,
	inkBuffer: null, inkDeltaBuffer: null, inkReadBuffer: null,
	inkMapFineBuffer: null, inkMapCoarseBuffer: null, inkPairBuffer: null, inkBindGroup: null,
	inkParamU32: null, inkParamF32: null,
	inkCapacity: 0, inkMapCap: 0, inkPairCap: 0, inkGpuSteps: 0, inkCpuSteps: 0, inkReadAdhoc: null,
	inkUp: null, inkMapFineUp: null, inkMapCoarseUp: null, inkPairU32: null, inkPairF32: null
};

// headroom = how far above SDR white the tone curves may reach; 4x matches common HDR displays
// and the extended-canvas reference demo, 1x keeps SDR displays identical to the CPU look
const gpuHdrHeadroom = 4;
const gpuGearFloats = 8;
const gpuGlobalsFloats = 16;
const gpuSimFloats = 12;
const gpuSimGearFloats = 12;
const gpuSimHashSize = 65536;
const gpuSimWorkgroup = 256;
// contact deltas ride i32 atomics (f32 atomics are not core WebGPU); sub-pixel fixed point
const gpuSimDeltaScale = 1024;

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

// one 48-byte particle record shared by the render and compute modules: pos/color for the
// instanced quads, vel/meta for the sim — the stride must match gpuSimFloats on both sides
const gpuParticleWGSL = `
struct P {
	pos: vec2<f32>,
	vel: vec2<f32>,
	color: vec3<f32>,
	data: vec4<f32>,
};
`;

const gpuMaterialWGSL = gpuGlobalsWGSL + gpuParticleWGSL + `
struct Gear {
	center: vec2<f32>,
	angle: f32,
	extent: f32,
	hasMask: f32,
	bodyAlpha: f32,
	_p0: f32,
	_p1: f32,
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

// particle material compute: the CPU particle step ported to WGSL. The CPU arrays stay the
// source of truth — this module mutates a GPU copy that is read back every frame, and every
// index-changing rule (spawn, retire, combine, the FIFO queue) stays on the CPU.
// Storage layout: particles, per-gear transform/contour, the 65536-bucket spatial hash
// (heads as atomics, nexts as i32) and four fixed-point delta slots per particle.
const gpuSimWGSL = gpuParticleWGSL + `
struct SimGear {
	center: vec2<f32>,
	angle: f32,
	omega: f32,
	r: f32,
	rootR: f32,
	outerR: f32,
	contourOff: f32,
	contourCount: f32,
	_pad0: f32,
	_pad1: f32,
	_pad2: f32,
};
struct SimParams {
	mode: u32,
	layers: u32,
	mass: u32,
	friction: u32,
	gearCount: u32,
	count: u32,
	seed: u32,
	_pad0: u32,
	h: f32,
	invH: f32,
	rollOdds: f32,
	_pad1: f32,
};
@group(0) @binding(0) var<uniform> params: SimParams;
@group(0) @binding(1) var<storage, read_write> sim: array<P>;
@group(0) @binding(2) var<storage, read> simGears: array<SimGear>;
@group(0) @binding(3) var<storage, read> simContours: array<f32>;
@group(0) @binding(4) var<storage, read_write> simHeads: array<atomic<i32>>;
@group(0) @binding(5) var<storage, read_write> simNexts: array<i32>;
@group(0) @binding(6) var<storage, read_write> simDeltas: array<atomic<i32>>;

const particleDiameter = 4.0;
const particleRadius = 2.0;
const deltaScaleInv = 0.0009765625;

fn simHash(cx: i32, cy: i32) -> u32 {
	return u32((cx * 73856093) ^ (cy * 19349663)) & 65535u;
}

fn simCell(x: f32, y: f32) -> vec2<i32> {
	return vec2<i32>(i32(floor(x * 0.25)), i32(floor(y * 0.25)));
}

fn simFixed(v: f32) -> i32 {
	return i32(floor(v * 1024.0 + 0.5));
}

// xorshift stream seeded from the slot index: deterministic per particle, no state to upload
fn simRand(state: ptr<function, u32>) -> f32 {
	var s = *state;
	s ^= s << 13u;
	s ^= s >> 17u;
	s ^= s << 5u;
	*state = s;
	return f32(s >> 8u) * (1.0 / 16777216.0);
}

// carrier test over one gear: circle (gravity or flat) or the even-odd ray cast over the contour
fn simContains(g: SimGear, x: f32, y: f32, inset: f32) -> bool {
	let dx = x - g.center.x;
	let dy = y - g.center.y;
	if (params.mode == 2u || g.contourCount <= 0.0) {
		let radius = g.r - inset;
		return radius > 0.0 && dx * dx + dy * dy <= radius * radius;
	}
	let c = cos(g.angle);
	let s = sin(g.angle);
	let lx = dx * c + dy * s;
	let ly = -dx * s + dy * c;
	let r2 = lx * lx + ly * ly;
	if (r2 > g.outerR * g.outerR) {
		return false;
	}
	if (r2 <= g.rootR * g.rootR) {
		return true;
	}
	let count = u32(g.contourCount);
	let base = u32(g.contourOff) * 2u;
	var inside = false;
	var prev = count - 1u;
	for (var i = 0u; i < count; i++) {
		let xi = simContours[base + i * 2u];
		let yi = simContours[base + i * 2u + 1u];
		let xj = simContours[base + prev * 2u];
		let yj = simContours[base + prev * 2u + 1u];
		if ((yi > ly) != (yj > ly) && lx < (xj - xi) * (ly - yi) / (yj - yi) + xi) {
			inside = !inside;
		}
		prev = i;
	}
	return inside;
}

// any particle within one diameter, verified in its own cell so a stale chain link cannot count
fn simOccupied(x: f32, y: f32, layer: i32, skip: i32) -> bool {
	let cell = simCell(x, y);
	for (var ox = -1; ox <= 1; ox++) {
		for (var oy = -1; oy <= 1; oy++) {
			let bucket = simHash(cell.x + ox, cell.y + oy);
			for (var j = atomicLoad(&simHeads[bucket]); j >= 0; j = simNexts[j]) {
				if (j == skip) {
					continue;
				}
				let p = sim[u32(j)];
				if (i32(p.data.z) != layer) {
					continue;
				}
				let pc = simCell(p.pos.x, p.pos.y);
				if (pc.x != cell.x + ox || pc.y != cell.y + oy) {
					continue;
				}
				let dx = x - p.pos.x;
				let dy = y - p.pos.y;
				if (dx * dx + dy * dy < particleDiameter * particleDiameter * 0.98) {
					return true;
				}
			}
		}
	}
	return false;
}

// deepest layer under the slot; the top policy short-circuits, the random policy rolls a reservoir
fn simCarrier(x: f32, y: f32, preferred: i32, random: bool, rng: ptr<function, u32>) -> i32 {
	var chosen = -1;
	var covered = 0;
	for (var layer = i32(params.gearCount) - 1; layer >= 0; layer--) {
		if (!simContains(simGears[layer], x, y, 0.0)) {
			continue;
		}
		if (params.layers == 0u && params.mode == 1u) {
			return layer;
		}
		if (!random && layer == preferred) {
			return layer;
		}
		covered = covered + 1;
		if (chosen < 0 || (random && simRand(rng) < 1.0 / f32(covered))) {
			chosen = layer;
		}
	}
	return chosen;
}

@compute @workgroup_size(256)
fn clearHeads(@builtin(global_invocation_id) gid: vec3<u32>) {
	if (gid.x < 65536u) {
		atomicStore(&simHeads[gid.x], -1);
	}
}

@compute @workgroup_size(256)
fn buildList(@builtin(global_invocation_id) gid: vec3<u32>) {
	let i = gid.x;
	if (i >= params.count) {
		return;
	}
	let cell = simCell(sim[i].pos.x, sim[i].pos.y);
	let bucket = simHash(cell.x, cell.y);
	simNexts[i] = atomicExchange(&simHeads[bucket], i32(i));
}

@compute @workgroup_size(256)
fn integrate(@builtin(global_invocation_id) gid: vec3<u32>) {
	let i = gid.x;
	if (i >= params.count) {
		return;
	}
	var p = sim[i];
	if (params.mode == 1u) {
		var rng = (i * 2654435761u) ^ params.seed ^ 374761393u;
		let random = params.layers == 1u && simRand(&rng) < params.rollOdds;
		var layer = simCarrier(p.pos.x, p.pos.y, i32(p.data.z), random, &rng);
		p.data.z = f32(layer);
		if (layer >= 0 && params.friction == 1u) {
			let g = simGears[u32(layer)];
			let dx = p.pos.x - g.center.x;
			let dy = p.pos.y - g.center.y;
			if (params.mass == 0u) {
				let a = g.omega * params.h;
				let c = cos(a);
				let s = sin(a);
				p.pos = g.center + vec2<f32>(dx * c - dy * s, dx * s + dy * c);
				p.vel = vec2<f32>(-g.omega * (p.pos.y - g.center.y), g.omega * (p.pos.x - g.center.x));
				sim[i] = p;
				return;
			}
			let drag = 1.0 - exp(-5.0 * params.h);
			p.vel.x += (-g.omega * dy - p.vel.x) * drag;
			p.vel.y += (g.omega * dx - p.vel.y) * drag;
		}
		p.pos.x += p.vel.x * params.h;
		p.pos.y += p.vel.y * params.h;
		layer = simCarrier(p.pos.x, p.pos.y, layer, false, &rng);
		p.data.z = f32(layer);
	} else {
		p.vel.y += 220.0 * params.h;
		p.pos.x += p.vel.x * params.h;
		p.pos.y += p.vel.y * params.h;
	}
	sim[i] = p;
}

// gravity: try to hand the slot to a deeper gear resting under it (cooldown-gated like the CPU)
@compute @workgroup_size(256)
fn transferLayer(@builtin(global_invocation_id) gid: vec3<u32>) {
	let i = gid.x;
	if (i >= params.count) {
		return;
	}
	var p = sim[i];
	if (p.data.y > 0.0) {
		return;
	}
	let current = i32(p.data.z);
	if (current < 0 || u32(current) >= params.gearCount) {
		return;
	}
	let item = simGears[u32(current)];
	if (!simContains(item, p.pos.x, p.pos.y, 0.0)) {
		return;
	}
	let blocked = simOccupied(p.pos.x, p.pos.y + particleDiameter, current, i32(i));
	var chosen = current;
	let dx = p.pos.x - item.center.x;
	var bottom = item.center.y + sqrt(max(0.0, (item.r - particleRadius) * (item.r - particleRadius) - dx * dx));
	for (var layer = 0u; layer < params.gearCount; layer++) {
		if (i32(layer) == current) {
			continue;
		}
		let dest = simGears[layer];
		if (distance(dest.center, item.center) >= dest.r + item.r - particleDiameter) {
			continue;
		}
		let tdx = p.pos.x - dest.center.x;
		if (!simContains(dest, p.pos.x, p.pos.y, particleRadius) || !simContains(dest, p.pos.x, p.pos.y + particleDiameter, particleRadius)) {
			continue;
		}
		let nextBottom = dest.center.y + sqrt(max(0.0, (dest.r - particleRadius) * (dest.r - particleRadius) - tdx * tdx));
		if (nextBottom <= bottom + particleRadius && !(blocked && chosen == current)) {
			continue;
		}
		if (simOccupied(p.pos.x, p.pos.y, i32(layer), i32(i)) || simOccupied(p.pos.x, p.pos.y + particleDiameter, i32(layer), i32(i))) {
			continue;
		}
		chosen = i32(layer);
		bottom = nextBottom;
	}
	if (chosen != current) {
		p.data.z = f32(chosen);
		p.data.y = 0.35;
		sim[i] = p;
	}
}

// Jacobi pair pass: thread i owns pairs (i, j) with j > i, projects overlaps apart and applies
// the contact impulse (velocity slots only) with the post-projection normal; deltas land in
// fixed-point atomics — summed per slot, so a pair's impulse must never touch position.
@compute @workgroup_size(256)
fn contactsAccum(@builtin(global_invocation_id) gid: vec3<u32>) {
	let i = gid.x;
	if (i >= params.count) {
		return;
	}
	let p = sim[i];
	let cell = simCell(p.pos.x, p.pos.y);
	var accX = 0;
	var accY = 0;
	var accVX = 0;
	var accVY = 0;
	for (var ox = -1; ox <= 1; ox++) {
		for (var oy = -1; oy <= 1; oy++) {
			let bucket = simHash(cell.x + ox, cell.y + oy);
			for (var j = atomicLoad(&simHeads[bucket]); j >= 0; j = simNexts[j]) {
				if (j <= i32(i)) {
					continue;
				}
				let q = sim[u32(j)];
				if (i32(q.data.z) != i32(p.data.z)) {
					continue;
				}
				let qc = simCell(q.pos.x, q.pos.y);
				if (qc.x != cell.x + ox || qc.y != cell.y + oy) {
					continue;
				}
				let dx = q.pos.x - p.pos.x;
				let dy = q.pos.y - p.pos.y;
				var dist = sqrt(dx * dx + dy * dy);
				if (dist >= particleDiameter) {
					continue;
				}
				var nx = dx / dist;
				var ny = dy / dist;
				if (dist < 1e-8) {
					nx = select(-1.0, 1.0, (i & 1u) != 0u);
					ny = 0.0;
					dist = 1.0;
				}
				let correction = (particleDiameter - dist) * 0.5;
				let projected = correction * params.invH;
				accX += simFixed(-nx * correction);
				accY += simFixed(-ny * correction);
				accVX += simFixed(-nx * projected);
				accVY += simFixed(-ny * projected);
				let rel = q.vel - p.vel;
				let normal = rel.x * nx + rel.y * ny + 2.0 * projected;
				if (normal < 0.0) {
					let impulse = -normal * 0.54;
					accVX += simFixed(-nx * impulse);
					accVY += simFixed(-ny * impulse);
					atomicAdd(&simDeltas[u32(j) * 4u + 2u], simFixed(nx * impulse));
					atomicAdd(&simDeltas[u32(j) * 4u + 3u], simFixed(ny * impulse));
				}
				atomicAdd(&simDeltas[u32(j) * 4u], simFixed(nx * correction));
				atomicAdd(&simDeltas[u32(j) * 4u + 1u], simFixed(ny * correction));
				atomicAdd(&simDeltas[u32(j) * 4u + 2u], simFixed(nx * projected));
				atomicAdd(&simDeltas[u32(j) * 4u + 3u], simFixed(ny * projected));
			}
		}
	}
	atomicAdd(&simDeltas[i * 4u], accX);
	atomicAdd(&simDeltas[i * 4u + 1u], accY);
	atomicAdd(&simDeltas[i * 4u + 2u], accVX);
	atomicAdd(&simDeltas[i * 4u + 3u], accVY);
}

@compute @workgroup_size(256)
fn contactsApply(@builtin(global_invocation_id) gid: vec3<u32>) {
	let i = gid.x;
	if (i >= params.count) {
		return;
	}
	let o = i * 4u;
	let dx = f32(atomicExchange(&simDeltas[o], 0)) * deltaScaleInv;
	let dy = f32(atomicExchange(&simDeltas[o + 1u], 0)) * deltaScaleInv;
	let dvx = f32(atomicExchange(&simDeltas[o + 2u], 0)) * deltaScaleInv;
	let dvy = f32(atomicExchange(&simDeltas[o + 3u], 0)) * deltaScaleInv;
	var p = sim[i];
	p.pos.x += dx;
	p.pos.y += dy;
	p.vel.x += dvx;
	p.vel.y += dvy;
	sim[i] = p;
}

// gravity: pin to the gear rim and drag toward the gear's velocity at the contact point
@compute @workgroup_size(256)
fn walls(@builtin(global_invocation_id) gid: vec3<u32>) {
	let i = gid.x;
	if (i >= params.count) {
		return;
	}
	var p = sim[i];
	let gi = i32(p.data.z);
	if (gi < 0 || u32(gi) >= params.gearCount) {
		return;
	}
	let g = simGears[u32(gi)];
	let dx = p.pos.x - g.center.x;
	let dy = p.pos.y - g.center.y;
	let dist = sqrt(dx * dx + dy * dy);
	let radius = max(0.001, g.r - particleRadius);
	if (dist < radius || dist == 0.0) {
		return;
	}
	let nx = dx / dist;
	let ny = dy / dist;
	p.pos = g.center + vec2<f32>(nx * radius, ny * radius);
	let normal = p.vel.x * nx + p.vel.y * ny;
	if (normal > 0.0) {
		p.vel.x -= normal * nx * 1.12;
		p.vel.y -= normal * ny * 1.12;
	}
	if (params.friction == 0u) {
		sim[i] = p;
		return;
	}
	let tangent = -p.vel.x * ny + p.vel.y * nx;
	let coupling = (g.omega * radius - tangent) * (1.0 - exp(-30.0 * (params.h * 0.5)));
	p.vel.x -= ny * coupling;
	p.vel.y += nx * coupling;
	sim[i] = p;
}
`;

// ink material compute: the deterministic per-texel ops ported to WGSL. The CPU arrays stay the
// source of truth — this module mutates a GPU copy that is read back every frame, and every
// index-changing rule (swap, recolor, random fade, the empty-gear latch) stays on the CPU.
// Storage layout: one f32 slot per gear item (slot = index in gears.items), each tex*tex*3; the
// lens maps are built CPU-side (geometry only, so they stay valid for the GPU copy) and uploaded.
const gpuInkWGSL = `
struct InkParams {
\tfadeFactor: f32,
\ttex: u32,
\tstride: u32,
\tpairCount: u32,
\ttotalTexels: u32,
\t_pad0: u32,
\t_pad1: u32,
\t_pad2: u32,
};
struct InkPair {
\tfineSlot: u32,
\tcoarseSlot: u32,
\tk: f32,
\trate: f32,
\tmode: u32,
\tmapOffset: u32,
\tcount: u32,
\t_pad: u32,
};
@group(0) @binding(0) var<uniform> params: InkParams;
@group(0) @binding(1) var<storage, read_write> ink: array<f32>;
@group(0) @binding(2) var<storage, read_write> delta: array<atomic<i32>>;
@group(0) @binding(3) var<storage, read> pairs: array<InkPair>;
@group(0) @binding(4) var<storage, read> mapFine: array<u32>;
@group(0) @binding(5) var<storage, read> mapCoarse: array<u32>;

// the coarse side of a transfer is written by several fine texels at once, so it rides i32 atomics
// (f32 atomics are not core WebGPU); fixed-point keeps the fine/course totals conserved
const FIX = 1024.0;
fn toFixed(v: f32) -> i32 { return i32(floor(v * FIX + 0.5)); }
fn fromFixed(v: i32) -> f32 { return f32(v) / FIX; }

@compute @workgroup_size(256)
fn fadePass(@builtin(global_invocation_id) gid: vec3<u32>) {
\tlet idx = gid.x;
\tif (idx >= params.totalTexels) { return; }
\tink[idx] = ink[idx] * params.fadeFactor;
}

@compute @workgroup_size(256)
fn transferPass(@builtin(global_invocation_id) gid: vec3<u32>) {
\tlet i = gid.x;
\tif (i >= params.pairCount) { return; }
\tlet p = pairs[i];
\tif (p.mode == 0u) {
\t\tlet stride = params.stride;
\t\tlet fineBase = p.fineSlot * stride;
\t\tlet coarseBase = p.coarseSlot * stride;
\t\tlet rate = p.rate;
\t\tlet k = p.k;
\t\tlet base = p.mapOffset;
\t\tfor (var j: u32 = 0u; j < p.count; j = j + 1u) {
\t\t\tlet f = fineBase + mapFine[base + j];
\t\t\tlet c = coarseBase + mapCoarse[base + j];
\t\t\tfor (var ch: u32 = 0u; ch < 3u; ch = ch + 1u) {
\t\t\t\tlet m = rate * (ink[f + ch] - ink[c + ch]);
\t\t\t\tink[f + ch] = ink[f + ch] - m;
\t\t\t\tatomicAdd(&delta[c + ch], toFixed(m * k));
\t\t\t}
\t\t}
\t}
}

@compute @workgroup_size(256)
fn applyDelta(@builtin(global_invocation_id) gid: vec3<u32>) {
\tlet idx = gid.x;
\tif (idx >= params.totalTexels) { return; }
\tlet d = atomicExchange(&delta[idx], 0);
\tink[idx] = ink[idx] + fromFixed(d);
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
	const pipeline = (layout, module, vertex, fragment, dest) => device.createRenderPipeline({
		layout, vertex: {module, entryPoint: vertex, buffers: quadLayout},
		fragment: {module, entryPoint: fragment, targets: [dest]}, primitive: {topology: 'triangle-list'}
	});
	gpu.bodyPipeline = pipeline(gearPipelineLayout, material, 'vsGear', 'bodyFrag', {format: 'rgba16float', blend: bodyBlend});
	gpu.inkPipeline = pipeline(gearPipelineLayout, material, 'vsGear', 'inkFrag', {format: 'rgba16float', blend: lightBlend});
	gpu.particlePipeline = pipeline(particlePipelineLayout, material, 'vsPart', 'partFrag', {format: 'rgba16float', blend: lightBlend});
	gpu.tonePipeline = pipeline(tonePipelineLayout, tone, 'vsFull', 'toneFrag', {format: gpu.format});

	// material compute: one bind group for params, particles, gears, contours and the spatial
	// hash; created inside the error scope so WGSL mistakes fail init instead of the first frame
	const sim = device.createShaderModule({code: gpuSimWGSL});
	gpu.simLayout = device.createBindGroupLayout({entries: [
		{binding: 0, visibility: GPUShaderStage.COMPUTE, buffer: {type: 'uniform'}},
		{binding: 1, visibility: GPUShaderStage.COMPUTE, buffer: {type: 'storage'}},
		{binding: 2, visibility: GPUShaderStage.COMPUTE, buffer: {type: 'read-only-storage'}},
		{binding: 3, visibility: GPUShaderStage.COMPUTE, buffer: {type: 'read-only-storage'}},
		{binding: 4, visibility: GPUShaderStage.COMPUTE, buffer: {type: 'storage'}},
		{binding: 5, visibility: GPUShaderStage.COMPUTE, buffer: {type: 'storage'}},
		{binding: 6, visibility: GPUShaderStage.COMPUTE, buffer: {type: 'storage'}}
	]});
	const simLayout = device.createPipelineLayout({bindGroupLayouts: [gpu.simLayout]});
	gpu.simPipelines = {};
	for (const entry of ['clearHeads', 'buildList', 'integrate', 'transferLayer', 'contactsAccum', 'contactsApply', 'walls']) {
		gpu.simPipelines[entry] = device.createComputePipeline({layout: simLayout, compute: {module: sim, entryPoint: entry}});
	}

	gpu.quadBuffer = device.createBuffer({size: 6 * 2 * 4, usage: GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_DST});
	device.queue.writeBuffer(gpu.quadBuffer, 0, new Float32Array([-1, -1, 1, -1, 1, 1, -1, -1, 1, 1, -1, 1]));
	gpu.sampler = device.createSampler({magFilter: 'linear', minFilter: 'linear', addressModeU: 'clamp-to-edge', addressModeV: 'clamp-to-edge'});
	gpu.globalsBuffer = device.createBuffer({size: gpuGlobalsFloats * 4, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST});
	gpu.globalsFloat = new Float32Array(gpuGlobalsFloats);
	// the sim buffer doubles as the render buffer: 48-byte records written by compute and read by vsPart
	gpu.simBuffer = device.createBuffer({size: particleCap * gpuSimFloats * 4, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST | GPUBufferUsage.COPY_SRC});
	gpu.simUp = new Float32Array(particleCap * gpuSimFloats);
	gpu.simParamsBuffer = device.createBuffer({size: 48, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST});
	gpu.simParamU32 = new Uint32Array(12);
	gpu.simParamF32 = new Float32Array(gpu.simParamU32.buffer);
	gpu.simReadBuffer = device.createBuffer({size: particleCap * gpuSimFloats * 4, usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST});
	gpu.simHeadsBuffer = device.createBuffer({size: gpuSimHashSize * 4, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST});
	gpu.simNextBuffer = device.createBuffer({size: particleCap * 4, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST});
	gpu.simDeltaBuffer = device.createBuffer({size: particleCap * 16, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST});
	gpu.simContourRefs = new Map();
	gpuGrowGears(64);
	gpuGrowSim(64, 4096);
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
		{binding: 3, resource: {buffer: gpu.simBuffer}}
	]});
}

// the compute-side gear/contour storage grows with the layout (rare, layout-timed) and rebuilds
// the sim bind group; the particle-side buffers are fixed at particleCap
function gpuGrowSim(gears, contourFloats) {
	let rebuild = false;
	if (gears > gpu.simGearCapacity) {
		const cap = Math.max(gpu.simGearCapacity * 2, gears);
		if (gpu.simGearsBuffer) gpu.simGearsBuffer.destroy();
		gpu.simGearsBuffer = gpu.device.createBuffer({size: cap * gpuSimGearFloats * 4, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST});
		gpu.simGearFloat = new Float32Array(cap * gpuSimGearFloats);
		gpu.simGearCapacity = cap;
		rebuild = true;
	}
	if (contourFloats > gpu.simContourCapacity) {
		const cap = Math.max(gpu.simContourCapacity * 2, contourFloats);
		if (gpu.simContourBuffer) gpu.simContourBuffer.destroy();
		gpu.simContourBuffer = gpu.device.createBuffer({size: cap * 4, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST});
		gpu.simContourF32 = new Float32Array(cap);
		gpu.simContourCapacity = cap;
		rebuild = true;
	}
	if (rebuild) {
		gpu.simBindGroup = gpu.device.createBindGroup({layout: gpu.simLayout, entries: [
			{binding: 0, resource: {buffer: gpu.simParamsBuffer}},
			{binding: 1, resource: {buffer: gpu.simBuffer}},
			{binding: 2, resource: {buffer: gpu.simGearsBuffer}},
			{binding: 3, resource: {buffer: gpu.simContourBuffer}},
			{binding: 4, resource: {buffer: gpu.simHeadsBuffer}},
			{binding: 5, resource: {buffer: gpu.simNextBuffer}},
			{binding: 6, resource: {buffer: gpu.simDeltaBuffer}}
		]});
	}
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

// ---- material compute (particle step) --------------------------------------

// full CPU→GPU snapshot: pos/vel drive the sim, color rides along for the render read,
// age/gearId/cooldown feed the CPU-owned rules. data.w stays padding.
function gpuUploadSim(n) {
	const f = gpu.simUp;
	for (let i = 0; i < n; i++) {
		const o = i * gpuSimFloats;
		f[o] = particles.x[i]; f[o + 1] = particles.y[i];
		f[o + 2] = particles.vx[i]; f[o + 3] = particles.vy[i];
		f[o + 4] = particles.r[i]; f[o + 5] = particles.g[i]; f[o + 6] = particles.b[i];
		f[o + 7] = 0;
		f[o + 8] = particles.age[i]; f[o + 9] = particles.cooldown[i];
		f[o + 10] = particles.gearId[i]; f[o + 11] = 0;
	}
	gpu.device.queue.writeBuffer(gpu.simBuffer, 0, f, 0, n * gpuSimFloats);
}

// per-gear transforms move every frame; contour data is rebuilt only when a layout swap
// replaces an item's contour array (rare, layout-timed)
function gpuSimWriteGears() {
	const items = gears.items;
	const n = items.length;
	let contourFloats = 0;
	let contoursChanged = false;
	for (let i = 0; i < n; i++) {
		const contour = items[i].contour;
		if (gpu.simContourRefs.get(items[i]) !== contour) contoursChanged = true;
		if (contour) contourFloats += contour.length;
	}
	gpuGrowSim(n, contourFloats);
	const f = gpu.simGearFloat;
	const data = gpu.simContourF32;
	let off = 0;
	for (let i = 0; i < n; i++) {
		const item = items[i];
		const contour = item.contour;
		const o = i * gpuSimGearFloats;
		f[o] = item.x; f[o + 1] = item.y;
		f[o + 2] = item.angle;
		f[o + 3] = item.omega;
		f[o + 4] = item.r;
		f[o + 5] = item.rootR ?? item.r;
		f[o + 6] = item.outerR ?? item.r;
		f[o + 7] = off / 2;
		f[o + 8] = contour ? contour.length / 2 : 0;
		f[o + 9] = 0; f[o + 10] = 0; f[o + 11] = 0;
		if (contour) { data.set(contour, off); off += contour.length; }
		gpu.simContourRefs.set(item, contour);
	}
	if (gpu.simContourRefs.size > n) gpu.simContourRefs.clear();
	gpu.device.queue.writeBuffer(gpu.simGearsBuffer, 0, f, 0, n * gpuSimGearFloats);
	if (contoursChanged) gpu.device.queue.writeBuffer(gpu.simContourBuffer, 0, data, 0, off);
}

function gpuSimParams(count, steps, h) {
	const u = gpu.simParamU32, f = gpu.simParamF32;
	u[0] = particles.mode === 'gravity' ? 2 : particles.mode === 'free' ? 1 : 0;
	u[1] = particles.layers === 'random' ? 1 : 0;
	u[2] = particles.mass ? 1 : 0;
	u[3] = particles.friction ? 1 : 0;
	u[4] = gears.items.length;
	u[5] = count;
	gpu.simSeed = (gpu.simSeed + 1) >>> 0;
	u[6] = gpu.simSeed;
	u[7] = 0;
	f[8] = h;
	f[9] = 1 / h;
	f[10] = 1 - Math.exp(-h);
	f[11] = 0;
	gpu.device.queue.writeBuffer(gpu.simParamsBuffer, 0, u);
}

// the frame path: CPU bookkeeping and upload, compute substeps, then the readback this frame
// awaits — so tools and sound always see a consistent post-step state. A structural CPU
// mutation during the readback (a DOM event between the awaits) discards the device result.
async function gpuStepMaterial(dt) {
	if (!gpu.available) { particles.step(dt); return; }
	try {
		particles.preStep(dt);
		const count = particles.count;
		if (!count) return;
		gpuUploadSim(count);
		gpuSimWriteGears();
		if (!(dt > 0)) return;
		const steps = Math.ceil(Math.min(dt, 0.4) * 120);
		const h = Math.min(dt, 0.4) / steps;
		gpuSimParams(count, steps, h);
		const encoder = gpu.device.createCommandEncoder();
		const pass = encoder.beginComputePass();
		const workgroups = Math.ceil(count / gpuSimWorkgroup);
		pass.setBindGroup(0, gpu.simBindGroup);
		for (let step = 0; step < steps; step++) {
			pass.setPipeline(gpu.simPipelines.clearHeads);
			pass.dispatchWorkgroups(gpuSimHashSize / gpuSimWorkgroup);
			pass.setPipeline(gpu.simPipelines.buildList);
			pass.dispatchWorkgroups(workgroups);
			pass.setPipeline(gpu.simPipelines.integrate);
			pass.dispatchWorkgroups(workgroups);
			if (particles.mode === 'gravity') {
				pass.setPipeline(gpu.simPipelines.clearHeads);
				pass.dispatchWorkgroups(gpuSimHashSize / gpuSimWorkgroup);
				pass.setPipeline(gpu.simPipelines.buildList);
				pass.dispatchWorkgroups(workgroups);
				pass.setPipeline(gpu.simPipelines.transferLayer);
				pass.dispatchWorkgroups(workgroups);
			}
			for (let iteration = 0; iteration < 2; iteration++) {
				pass.setPipeline(gpu.simPipelines.clearHeads);
				pass.dispatchWorkgroups(gpuSimHashSize / gpuSimWorkgroup);
				pass.setPipeline(gpu.simPipelines.buildList);
				pass.dispatchWorkgroups(workgroups);
				pass.setPipeline(gpu.simPipelines.contactsAccum);
				pass.dispatchWorkgroups(workgroups);
				pass.setPipeline(gpu.simPipelines.contactsApply);
				pass.dispatchWorkgroups(workgroups);
				if (particles.mode === 'gravity') {
					pass.setPipeline(gpu.simPipelines.walls);
					pass.dispatchWorkgroups(workgroups);
				}
			}
		}
		pass.end();
		encoder.copyBufferToBuffer(gpu.simBuffer, 0, gpu.simReadBuffer, 0, count * gpuSimFloats * 4);
		gpu.simSubmitList[0] = encoder.finish();
		gpu.device.queue.submit(gpu.simSubmitList);
		const epoch = particles.epoch;
		await gpu.simReadBuffer.mapAsync(GPUMapMode.READ);
		try {
			if (epoch === particles.epoch) particles.sync(new Float32Array(gpu.simReadBuffer.getMappedRange()), count);
		} finally {
			gpu.simReadBuffer.unmap();
		}
	} catch (err) {
		gpuFallback('sim error: ' + (err && err.message || err));
	}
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
	gpu.inkEpoch = (gpu.inkEpoch || 0) + 1;
	if (gpu.canvas) gpu.canvas.style.visibility = 'hidden';
	for (const surface of ink.surfaces.values()) surface.dirty = true;
	if (gpu.onChange) gpu.onChange();
}

function gpuStatus() {
	if (!gpu.available) return 'CPU · ' + gpu.reason;
	return gpu.extended ? 'GPU · WebGPU HDR ' + gpu.headroom + '×' : 'GPU · WebGPU SDR';
}

// ---- ink material compute (per-texel step) ----------------------------------

// builds the ink compute pipelines inside their own validation error scope so a WGSL mistake disables
// only the GPU ink path (falling back to CPU ink) and never the whole backend; returns false on failure
async function gpuBuildInkPipelines(device) {
	try {
		device.pushErrorScope('validation');
		const module = device.createShaderModule({code: gpuInkWGSL});
		gpu.inkLayout = device.createBindGroupLayout({entries: [
			{binding: 0, visibility: GPUShaderStage.COMPUTE, buffer: {type: 'uniform'}},
			{binding: 1, visibility: GPUShaderStage.COMPUTE, buffer: {type: 'storage'}},
			{binding: 2, visibility: GPUShaderStage.COMPUTE, buffer: {type: 'storage'}},
			{binding: 3, visibility: GPUShaderStage.COMPUTE, buffer: {type: 'read-only-storage'}},
			{binding: 4, visibility: GPUShaderStage.COMPUTE, buffer: {type: 'read-only-storage'}},
			{binding: 5, visibility: GPUShaderStage.COMPUTE, buffer: {type: 'read-only-storage'}}
		]});
		const layout = device.createPipelineLayout({bindGroupLayouts: [gpu.inkLayout]});
		gpu.inkParamsBuffer = device.createBuffer({size: 32, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST});
		gpu.inkPipelines = {
			fade: device.createComputePipeline({layout, compute: {module, entryPoint: 'fadePass'}}),
			transfer: device.createComputePipeline({layout, compute: {module, entryPoint: 'transferPass'}}),
			apply: device.createComputePipeline({layout, compute: {module, entryPoint: 'applyDelta'}})
		};
		gpu.inkParamU32 = new Uint32Array(8);
		gpu.inkParamF32 = new Float32Array(gpu.inkParamU32.buffer);
		gpu.inkCapacity = 64;
		gpu.inkMapCap = 64 * ink.tex * ink.tex;
		gpu.inkPairCap = 64 * 64;
		const error = await device.popErrorScope();
		if (error) { gpu.inkPipelines = null; return false; }
		return true;
	} catch (err) {
		gpu.inkPipelines = null;
		return false;
	}
}

// (re)allocate the ink storage and map buffers when the gear count grows; the bind group is tied to
// the buffers, so it is rebuilt together. Called from the per-step upload the first time and on growth.
function gpuEnsureInkBuffers(n) {
	const device = gpu.device;
	const tex = ink.tex;
	const stride = tex * tex * 3;
	if (gpu.inkBuffer && n <= gpu.inkCapacity) return;
	const cap = Math.max(gpu.inkCapacity * 2, n, 64);
	const bytes = cap * stride * 4;
	if (gpu.inkBuffer) { gpu.inkBuffer.destroy(); gpu.inkDeltaBuffer.destroy(); gpu.inkReadBuffer.destroy(); }
	gpu.inkBuffer = device.createBuffer({size: bytes, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST | GPUBufferUsage.COPY_SRC, label: 'ink-storage'});
	gpu.inkDeltaBuffer = device.createBuffer({size: bytes, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST, label: 'ink-delta'});
	gpu.inkReadBuffer = device.createBuffer({size: bytes, usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST, label: 'ink-read'});
	if (gpu.inkMapFineBuffer) { gpu.inkMapFineBuffer.destroy(); gpu.inkMapCoarseBuffer.destroy(); }
	if (gpu.inkMapCap < cap * tex * tex) gpu.inkMapCap = cap * tex * tex;
	const mapBytes = gpu.inkMapCap * 4;
	gpu.inkMapFineBuffer = device.createBuffer({size: mapBytes, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST, label: 'ink-map-fine'});
	gpu.inkMapCoarseBuffer = device.createBuffer({size: mapBytes, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST, label: 'ink-map-coarse'});
	if (gpu.inkPairBuffer) gpu.inkPairBuffer.destroy();
	if (gpu.inkPairCap < cap * cap) gpu.inkPairCap = cap * cap;
	gpu.inkPairBuffer = device.createBuffer({size: gpu.inkPairCap * 32, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST, label: 'ink-pairs'});
	gpu.inkCapacity = cap;
	gpu.inkUp = new Float32Array(cap * stride);
	gpu.inkMapFineUp = new Uint32Array(gpu.inkMapCap);
	gpu.inkMapCoarseUp = new Uint32Array(gpu.inkMapCap);
	gpu.inkPairU32 = new Uint32Array(gpu.inkPairCap * 8);
	gpu.inkPairF32 = new Float32Array(gpu.inkPairU32.buffer);
	gpu.inkBindGroup = device.createBindGroup({layout: gpu.inkLayout, entries: [
		{binding: 0, resource: {buffer: gpu.inkParamsBuffer}},
		{binding: 1, resource: {buffer: gpu.inkBuffer}},
		{binding: 2, resource: {buffer: gpu.inkDeltaBuffer}},
		{binding: 3, resource: {buffer: gpu.inkPairBuffer}},
		{binding: 4, resource: {buffer: gpu.inkMapFineBuffer}},
		{binding: 5, resource: {buffer: gpu.inkMapCoarseBuffer}}
	]});
}

// one fixed 1/30 substep on the device: snapshot the CPU ink into the GPU buffer (first substep only),
// build every pair's lens map on the CPU, dispatch fade + level transfer + delta apply, then read back
// once after the whole frame so the CPU arrays stay the source of truth.
function gpuInkBuildStep(first) {
	const device = gpu.device;
	const n = gears.items.length;
	const tex = ink.tex;
	const stride = tex * tex * 3;
	gpuEnsureInkBuffers(n);
	let pairCount = 0, mapLen = 0;
	const pairs = gpu.inkPairU32, mF = gpu.inkMapFineUp, mC = gpu.inkMapCoarseUp;
	for (const p of ink.pairs) {
		if (p.kind === 'rim') continue; // contact-map transfers land in a later increment
		const fine = p.fine, coarse = p.coarse;
		const fSlot = gears.items.indexOf(fine);
		const cSlot = gears.items.indexOf(coarse);
		if (fSlot < 0 || cSlot < 0) continue;
		const count = ink.lensMap(fine, coarse);
		if (!count) continue;
		if (mapLen + count > gpu.inkMapCap) return null; // scene too dense for the mapped buffers
		for (let j = 0; j < count; j++) { mF[mapLen + j] = ink.mapFine[j]; mC[mapLen + j] = ink.mapCoarse[j]; }
		const ratio = inkExtent(fine) / inkExtent(coarse);
		const k = ratio * ratio;
		const o = pairCount * 8;
		pairs[o] = fSlot; pairs[o + 1] = cSlot;
		gpu.inkPairF32[o + 2] = k; gpu.inkPairF32[o + 3] = ink.transferRate;
		pairs[o + 4] = 0; pairs[o + 5] = mapLen; pairs[o + 6] = count; pairs[o + 7] = 0;
		mapLen += count; pairCount++;
	}
	if (first) {
		const up = gpu.inkUp;
		up.fill(0);
		for (let s = 0; s < n; s++) {
			const surface = ink.surfaces.get(gears.items[s]);
			if (surface) up.set(surface.data, s * stride);
		}
		device.queue.writeBuffer(gpu.inkBuffer, 0, up, 0, n * stride);
	}
	if (mapLen) {
		device.queue.writeBuffer(gpu.inkMapFineBuffer, 0, mF, 0, mapLen);
		device.queue.writeBuffer(gpu.inkMapCoarseBuffer, 0, mC, 0, mapLen);
	}
	if (pairCount) device.queue.writeBuffer(gpu.inkPairBuffer, 0, pairs, 0, pairCount * 8);
	const fadeFactor = ink.fadeHalfLife > 0 ? Math.exp(-Math.LN2 / (30 * ink.fadeHalfLife)) : 1;
	const pu = gpu.inkParamU32, pf = gpu.inkParamF32;
	pf[0] = fadeFactor; pu[1] = tex; pu[2] = stride; pu[3] = pairCount; pu[4] = n * stride;
	device.queue.writeBuffer(gpu.inkParamsBuffer, 0, pu, 0, 8);
	return {pairCount, totalTexels: n * stride, fadeFactor};
}

function gpuInkDispatch(step) {
	if (step.pairCount === 0 && step.fadeFactor === 1) return false;
	const wg = 256;
	const encoder = gpu.device.createCommandEncoder();
	const pass = encoder.beginComputePass();
	pass.setBindGroup(0, gpu.inkBindGroup);
	if (step.fadeFactor !== 1) {
		pass.setPipeline(gpu.inkPipelines.fade);
		pass.dispatchWorkgroups(Math.ceil(step.totalTexels / wg));
	}
	if (step.pairCount > 0) {
		pass.setPipeline(gpu.inkPipelines.transfer);
		pass.dispatchWorkgroups(Math.ceil(step.pairCount / wg));
	}
	pass.setPipeline(gpu.inkPipelines.apply);
	pass.dispatchWorkgroups(Math.ceil(step.totalTexels / wg));
	pass.end();
	gpu.device.queue.submit([encoder.finish()]);
	return true;
}

async function gpuInkReadback() {
	// clamp to the capacity the buffers were allocated at so a geometry change mid-flight can never
	// issue an out-of-bounds copy (a one-frame stale mapping self-corrects on the next step)
	const n = Math.min(gears.items.length, gpu.inkCapacity);
	const stride = ink.tex * ink.tex * 3;
	const bytes = n * stride * 4;
	const epoch = gpu.inkEpoch;
	// copy on the regular reused staging buffer and map it; a rejection with the buffer still in a
	// map-pending state means the implementation wedged its map bookkeeping after the previous
	// map/unmap cycle (seen on SwiftShader), so degrade to a fresh per-readback staging buffer
	// rather than dropping the whole device to the CPU fallback. Conforming implementations never
	// allocate here.
	const mapped = await gpuInkMapRead(gpu.inkBuffer, bytes, epoch, false);
	if (!mapped) return;
	gpuInkApplyReadback(mapped, n, stride);
	if (gpu.inkReadAdhoc) { gpu.inkReadAdhoc.unmap(); gpu.inkReadAdhoc.destroy(); gpu.inkReadAdhoc = null; }
	else gpu.inkReadBuffer.unmap();
}

let gpuInkMapBusy = false; // a previous staging map is still in flight; its buffer must not be resubmitted

async function gpuInkMapRead(source, bytes, epoch, adhoc) {
	// never submit a copy into a staging buffer whose previous mapAsync has not settled: on some
	// implementations a device error wedges the map state and the resubmit is a validation error
	// that takes the whole backend down. Skipping the readback keeps the last good frame instead.
	if (gpuInkMapBusy) return null;
	const device = gpu.device;
	const target = adhoc ? gpu.inkReadAdhoc : gpu.inkReadBuffer;
	const encoder = device.createCommandEncoder();
	encoder.copyBufferToBuffer(source, 0, target, 0, bytes);
	device.queue.submit([encoder.finish()]);
	gpuInkMapBusy = true;
	try {
		await target.mapAsync(GPUMapMode.READ);
	} catch (err) {
		gpuInkMapBusy = false;
		if (adhoc) {
			gpu.inkReadAdhoc.destroy();
			gpu.inkReadAdhoc = null;
			throw err; // the fresh buffer failed too: the device is unusable for ink, fall back
		}
		try { gpu.inkReadBuffer.unmap(); } catch (_) {} // clear a wedged map state if the impl allows it
		gpu.inkReadAdhoc = device.createBuffer({size: gpu.inkReadBuffer.size, usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST, label: 'ink-read-adhoc'});
		return gpuInkMapRead(source, bytes, gpu.inkEpoch, true);
	}
	gpuInkMapBusy = false;
	if (epoch !== gpu.inkEpoch) {
		// a structural change landed mid-flight; discard the stale frame — and unmap first, a mapped
		// staging buffer must not be referenced by the next submit
		target.unmap();
		if (adhoc) { gpu.inkReadAdhoc.destroy(); gpu.inkReadAdhoc = null; }
		return null;
	}
	return new Float32Array(target.getMappedRange());
}

function gpuInkApplyReadback(mapped, n, stride) {
	for (let s = 0; s < n; s++) {
		const item = gears.items[s];
		const region = mapped.subarray(s * stride, (s + 1) * stride);
		let total = 0;
		for (let i = 0; i < stride; i++) total += region[i];
		if (total === 0 && !ink.surfaces.has(item)) continue;
		let surface = ink.surfaces.get(item);
		if (!surface) surface = ink.createSurface();
		surface.data.set(region);
		surface.total = total;
		surface.dirty = true;
		ink.surfaces.set(item, surface);
	}
}

async function gpuStepInk(dt) {
	if (!gpu.available) { gpu.inkCpuSteps++; ink.step(dt); return; }
	// stochastic or not-yet-ported ops keep the CPU reference for the whole step
	if (ink.redistMode !== 'level' || ink.gearColor || ink.fadeRandomHalfLife > 0) { gpu.inkCpuSteps++; ink.step(dt); return; }
	if (!(dt > 0)) return;
	if (ink.pairsDirty) ink.rebuild();
	for (const p of ink.pairs) if (p.kind === 'rim') { gpu.inkCpuSteps++; ink.step(dt); return; }
	try {
		if (!gpu.inkPipelines) {
			const ok = await gpuBuildInkPipelines(gpu.device);
			if (!ok) { gpu.inkCpuSteps++; ink.step(dt); return; }
		}
		ink.elapsed = Math.min(ink.elapsed + dt, 4 / 30);
		let first = true, ran = false;
		while (ink.elapsed >= 1 / 30) {
			ink.elapsed -= 1 / 30;
			if (ink.pairsDirty) ink.rebuild();
			const step = gpuInkBuildStep(first);
			if (!step) { gpu.inkCpuSteps++; ink.elapsed -= dt; ink.step(dt); return; }
			if (gpuInkDispatch(step)) ran = true;
			first = false;
		}
		if (ran) { await gpuInkReadback(); gpu.inkGpuSteps++; }
	} catch (err) {
		gpuFallback('ink compute error: ' + (err && err.message || err));
	}
}

if (typeof module !== 'undefined') module.exports = {gpu, gpuToHalf, gpuTone, gpuFallback, gpuMaterialWGSL, gpuToneWGSL, gpuSimWGSL, gpuInkWGSL};
