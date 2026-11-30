// owns: canvas painting of the gear atlas — background, links, gears, particles
// edit for: gear look, background theme, overlay effects

const INNER_RINGS = [0.7, 0.43, 0.2];
const DASH_MESH = [4, 6];
const DASH_DIM = [3, 9];
const DASH_OVERLAP = [2, 10];
const DASH_SELECT = [4, 8];
const rgbaMemo = new Map();
let bgImage = null;
let cursorHex = '';
let cursorRgb = { r: 0, g: 0, b: 0 };

function rgba(hex, a) {
	let c = rgbaMemo.get(hex);
	if (!c) {
		c = hexToRgb(hex);
		rgbaMemo.set(hex, c);
	}
	return `rgba(${c.r},${c.g},${c.b},${a})`;
}

function rgbaRgb(c, a) {
	return `rgba(${Math.round(c.r)},${Math.round(c.g)},${Math.round(c.b)},${a})`;
}

function background() {
	if (!bgImage) {
		bgImage = new Image();
		bgImage.src = 'map-bg.jpg';
	}
	return bgImage.complete && bgImage.naturalWidth > 0 ? bgImage : null;
}

function gearPath(ctx, g, pad = 0) {
	const outer = g.r + pad;
	const inner = outer * 0.875;
	const step = TAU / g.teeth;
	ctx.beginPath();
	// tooth profile: root, rise, tip flat, fall — points written inline to keep the loop alloc-free
	for (let i = 0; i < g.teeth; i++) {
		const a = g.phase + i * step;
		let x = g.x + Math.cos(a) * inner;
		let y = g.y + Math.sin(a) * inner;
		if (i === 0) ctx.moveTo(x, y);
		else ctx.lineTo(x, y);
		x = g.x + Math.cos(a + step * 0.2) * outer;
		y = g.y + Math.sin(a + step * 0.2) * outer;
		ctx.lineTo(x, y);
		x = g.x + Math.cos(a + step * 0.56) * outer;
		y = g.y + Math.sin(a + step * 0.56) * outer;
		ctx.lineTo(x, y);
		x = g.x + Math.cos(a + step * 0.76) * inner;
		y = g.y + Math.sin(a + step * 0.76) * inner;
		ctx.lineTo(x, y);
	}
	ctx.closePath();
}

function dashedLine(ctx, x1, y1, x2, y2, color, alpha, time, dash) {
	ctx.save();
	ctx.setLineDash(dash);
	ctx.lineDashOffset = -time * 18;
	ctx.strokeStyle = rgba(color, alpha);
	ctx.lineWidth = 1.15;
	ctx.beginPath();
	ctx.moveTo(x1, y1);
	ctx.lineTo(x2, y2);
	ctx.stroke();
	ctx.restore();
}

function drawBackground(ctx, opts) {
	const { view, settings, time } = opts;
	ctx.save();
	ctx.setTransform(1, 0, 0, 1, 0, 0);
	ctx.fillStyle = '#060a13';
	ctx.fillRect(0, 0, view.width * view.dpr, view.height * view.dpr);
	ctx.restore();

	ctx.save();
	ctx.setTransform(view.dpr * view.scale, 0, 0, view.dpr * view.scale, view.dpr * view.ox, view.dpr * view.oy);
	const img = background();
	if (img) {
		ctx.drawImage(img, 0, 0, WORLD.w, WORLD.h);
	} else {
		const grad = ctx.createLinearGradient(0, 0, WORLD.w, WORLD.h);
		grad.addColorStop(0, '#101c2c');
		grad.addColorStop(1, '#0b1220');
		ctx.fillStyle = grad;
		ctx.fillRect(0, 0, WORLD.w, WORLD.h);
	}
	ctx.fillStyle = 'rgba(5,11,21,0.44)';
	ctx.fillRect(0, 0, WORLD.w, WORLD.h);

	ctx.strokeStyle = 'rgba(130,190,215,0.045)';
	ctx.lineWidth = 1;
	ctx.beginPath();
	for (let x = 0; x <= WORLD.w; x += 40) {
		ctx.moveTo(x, 0);
		ctx.lineTo(x, WORLD.h);
	}
	for (let y = 0; y <= WORLD.h; y += 40) {
		ctx.moveTo(0, y);
		ctx.lineTo(WORLD.w, y);
	}
	ctx.stroke();

	if (settings.flux) {
		ctx.globalCompositeOperation = 'lighter';
		for (let i = 0; i < 7; i++) {
			const px = ((i * 0.173 + time * 0.006 * (i % 2 ? 1 : -1) + 1) % 1) * WORLD.w;
			const py = ((i * 0.317 + time * 0.0035 * (i % 3 ? 1 : -1) + 1) % 1) * WORLD.h;
			const rad = 110 + (i % 3) * 45;
			const grad = ctx.createRadialGradient(px, py, 0, px, py, rad);
			const col = i % 2 ? '70,190,220' : '150,110,225';
			grad.addColorStop(0, `rgba(${col},0.055)`);
			grad.addColorStop(1, `rgba(${col},0)`);
			ctx.fillStyle = grad;
			ctx.fillRect(px - rad, py - rad, rad * 2, rad * 2);
		}
		ctx.globalCompositeOperation = 'source-over';
	}

	const vignette = ctx.createRadialGradient(WORLD.w / 2, WORLD.h / 2, 160, WORLD.w / 2, WORLD.h / 2, 760);
	vignette.addColorStop(0, 'rgba(0,0,0,0)');
	vignette.addColorStop(1, 'rgba(0,0,0,0.6)');
	ctx.fillStyle = vignette;
	ctx.fillRect(0, 0, WORLD.w, WORLD.h);
	ctx.restore();
}

function drawLinks(ctx, world, opts) {
	if (!opts.settings.showLinks) return;
	const activeComp = opts.selectedId !== null ? world.compOf[opts.selectedId] : -1;
	for (const link of world.links) {
		const a = link.ga;
		const b = link.gb;
		const active = a.component === activeComp && link.type !== 'overlap';
		const color = COMPONENT_COLORS[a.component % COMPONENT_COLORS.length];
		if (link.type === 'mesh') {
			const d = Math.hypot(b.x - a.x, b.y - a.y) || 1;
			const ux = (b.x - a.x) / d;
			const uy = (b.y - a.y) / d;
			const p1x = a.x + ux * a.r;
			const p1y = a.y + uy * a.r;
			const p2x = b.x - ux * b.r;
			const p2y = b.y - uy * b.r;
			dashedLine(ctx, p1x, p1y, p2x, p2y, color, active ? 0.85 : 0.2, opts.time, active ? DASH_MESH : DASH_DIM);
			if (active) {
				ctx.fillStyle = rgba(color, 0.9);
				ctx.beginPath();
				ctx.arc((p1x + p2x) / 2, (p1y + p2y) / 2, 2.2, 0, TAU);
				ctx.fill();
			}
		} else if (link.type === 'concentric') {
			const mid = Math.min(a.r, b.r);
			ctx.save();
			ctx.setLineDash([3, 8]);
			ctx.lineDashOffset = opts.time * (a.omega >= 0 ? 10 : -10);
			ctx.strokeStyle = rgba(color, active ? 0.6 : 0.16);
			ctx.lineWidth = 1;
			ctx.beginPath();
			ctx.arc(a.x, a.y, mid * 0.96, 0, TAU);
			ctx.stroke();
			ctx.restore();
		} else {
			dashedLine(ctx, a.x, a.y, b.x, b.y, '#b68cff', 0.11 + link.strength * 0.1, opts.time * 0.5, DASH_OVERLAP);
		}
	}
}

function drawGear(ctx, g, world, opts) {
	const { settings, selectedId, hoverId, time } = opts;
	const activeComp = selectedId !== null ? world.compOf[selectedId] : -1;
	const isActive = g.component === activeComp;
	const color = COMPONENT_COLORS[g.component % COMPONENT_COLORS.length];
	const isSelected = g.id === selectedId;
	const isHovered = g.id === hoverId;
	const matSum = g.material.r + g.material.g + g.material.b;

	ctx.save();
	gearPath(ctx, g);
	ctx.shadowColor = settings.glass ? rgba(color, 0.16) : 'rgba(0,0,0,0.65)';
	ctx.shadowBlur = settings.glass ? 16 : 22;
	ctx.shadowOffsetY = settings.glass ? 0 : 7;

	if (settings.glass) {
		const grad = ctx.createLinearGradient(g.x - g.r, g.y - g.r, g.x + g.r, g.y + g.r);
		grad.addColorStop(0, 'rgba(176,222,246,0.085)');
		grad.addColorStop(0.5, 'rgba(75,130,165,0.035)');
		grad.addColorStop(1, 'rgba(160,205,235,0.075)');
		ctx.fillStyle = grad;
	} else {
		const grad = ctx.createRadialGradient(g.x - g.r * 0.3, g.y - g.r * 0.35, g.r * 0.1, g.x, g.y, g.r * 1.1);
		grad.addColorStop(0, 'rgba(63,79,97,0.97)');
		grad.addColorStop(0.7, 'rgba(30,41,57,0.98)');
		grad.addColorStop(1, 'rgba(13,20,32,0.99)');
		ctx.fillStyle = grad;
	}
	ctx.fill();
	ctx.shadowColor = 'transparent';
	ctx.shadowBlur = 0;
	ctx.shadowOffsetY = 0;

	// inner mechanics, clipped to the gear body
	ctx.save();
	ctx.clip();
	ctx.strokeStyle = settings.glass ? 'rgba(178,224,244,0.13)' : 'rgba(180,205,225,0.11)';
	ctx.lineWidth = 1;
	for (const f of INNER_RINGS) {
		ctx.beginPath();
		ctx.arc(g.x, g.y, g.r * f, 0, TAU);
		ctx.stroke();
	}
	const spokes = g.r > 50 ? 6 : 4;
	for (let i = 0; i < spokes; i++) {
		const a = g.phase + (i / spokes) * TAU;
		ctx.beginPath();
		ctx.moveTo(g.x + Math.cos(a) * g.r * 0.19, g.y + Math.sin(a) * g.r * 0.19);
		ctx.lineTo(g.x + Math.cos(a) * g.r * 0.87, g.y + Math.sin(a) * g.r * 0.87);
		ctx.stroke();
	}

	// stored material: additive so overlap preserves the total colour amount
	if (matSum > 0.5) {
		ctx.globalCompositeOperation = 'lighter';
		ctx.fillStyle = rgbaRgb(g.material, 0.7);
		ctx.fillRect(g.x - g.r, g.y - g.r, g.r * 2, g.r * 2);
		const glow = ctx.createRadialGradient(g.x, g.y, 0, g.x, g.y, g.r);
		glow.addColorStop(0, rgbaRgb(g.material, 0.26 + Math.min(0.2, g.flash * 0.2)));
		glow.addColorStop(0.65, rgbaRgb(g.material, 0.09));
		glow.addColorStop(1, rgbaRgb(g.material, 0));
		ctx.fillStyle = glow;
		ctx.fillRect(g.x - g.r, g.y - g.r, g.r * 2, g.r * 2);
		ctx.globalCompositeOperation = 'source-over';
	}

	// faint moving scan makes rotation direction legible through the glass
	if (settings.glass) {
		const sweep = ctx.createLinearGradient(g.x - g.r, g.y - g.r, g.x + g.r, g.y + g.r);
		sweep.addColorStop(0, 'rgba(255,255,255,0)');
		sweep.addColorStop(0.46, 'rgba(220,248,255,0.035)');
		sweep.addColorStop(0.54, 'rgba(220,248,255,0.035)');
		sweep.addColorStop(1, 'rgba(255,255,255,0)');
		ctx.fillStyle = sweep;
		ctx.fillRect(g.x - g.r, g.y - g.r, g.r * 2, g.r * 2);
	}
	ctx.restore();

	// rim
	gearPath(ctx, g);
	ctx.strokeStyle = rgba(color, isActive ? 0.82 : settings.glass ? 0.34 : 0.27);
	ctx.lineWidth = isActive ? 1.5 : 1;
	ctx.stroke();

	ctx.beginPath();
	ctx.arc(g.x, g.y, g.r * 0.9, 0, TAU);
	ctx.strokeStyle = rgba(color, isActive ? 0.28 : 0.12);
	ctx.lineWidth = 1;
	ctx.stroke();

	// hub
	ctx.beginPath();
	ctx.arc(g.x, g.y, Math.max(5, g.r * 0.115), 0, TAU);
	ctx.fillStyle = settings.glass ? 'rgba(8,20,32,0.45)' : 'rgba(9,15,25,0.9)';
	ctx.fill();
	ctx.strokeStyle = rgba(color, isActive ? 0.75 : 0.35);
	ctx.lineWidth = 1;
	ctx.stroke();
	ctx.beginPath();
	ctx.arc(g.x, g.y, 2, 0, TAU);
	ctx.fillStyle = rgba(color, 0.8);
	ctx.fill();

	// rotation arrow
	if (g.r > 30) {
		const dir = g.omega >= 0 ? 1 : -1;
		const a0 = g.phase * 0.3 + (dir > 0 ? -0.7 : 0.7);
		ctx.beginPath();
		ctx.arc(g.x, g.y, g.r * 0.55, a0, a0 + dir * 0.7, dir < 0);
		ctx.strokeStyle = rgba(color, isActive ? 0.55 : 0.2);
		ctx.lineWidth = 1.1;
		ctx.stroke();
	}

	if (isHovered || isSelected) {
		ctx.save();
		gearPath(ctx, g, 4);
		ctx.shadowColor = isSelected ? rgba(color, 0.9) : 'rgba(255,240,190,0.8)';
		ctx.shadowBlur = 16;
		ctx.strokeStyle = isSelected ? rgba(color, 0.95) : 'rgba(255,238,190,0.75)';
		ctx.lineWidth = isSelected ? 2 : 1.6;
		ctx.stroke();
		ctx.restore();
	}

	if (isSelected) {
		ctx.save();
		ctx.setLineDash(DASH_SELECT);
		ctx.lineDashOffset = -time * 22;
		ctx.beginPath();
		ctx.arc(g.x, g.y, g.r + 13, 0, TAU);
		ctx.strokeStyle = rgba(color, 0.5);
		ctx.lineWidth = 1;
		ctx.stroke();
		ctx.restore();
		if (opts.charging > 0) {
			ctx.beginPath();
			ctx.arc(g.x, g.y, g.r + 19, -Math.PI / 2, -Math.PI / 2 + TAU * opts.charging);
			ctx.strokeStyle = rgba('#ffffff', 0.75);
			ctx.lineWidth = 2;
			ctx.stroke();
		}
	}

	if (settings.showIds) {
		ctx.font = '9px ui-monospace, SFMono-Regular, Menlo, monospace';
		ctx.textAlign = 'center';
		ctx.fillStyle = 'rgba(202,225,240,0.42)';
		ctx.fillText('G' + String(g.id).padStart(2, '0'), g.x, g.y + g.r * 0.35);
	}
	ctx.restore();
}

function drawParticles(ctx, particles) {
	ctx.save();
	ctx.globalCompositeOperation = 'lighter';
	for (const p of particles) {
		if (p.t > 1) continue;
		const t = Math.min(1, p.t);
		const x = p.x1 + (p.x2 - p.x1) * t;
		const y = p.y1 + (p.y2 - p.y1) * t;
		const a = Math.sin(t * Math.PI) * 0.75;
		const grad = ctx.createRadialGradient(x, y, 0, x, y, 13);
		grad.addColorStop(0, `rgba(${Math.round(p.cr)},${Math.round(p.cg)},${Math.round(p.cb)},${a})`);
		grad.addColorStop(1, `rgba(${Math.round(p.cr)},${Math.round(p.cg)},${Math.round(p.cb)},0)`);
		ctx.fillStyle = grad;
		ctx.fillRect(x - 13, y - 13, 26, 26);
	}
	ctx.restore();
}

function drawCursor(ctx, opts) {
	if (!opts.pointer || !opts.pointer.active || !opts.settings.drawMode) return;
	if (cursorHex !== opts.settings.color) {
		cursorHex = opts.settings.color;
		cursorRgb = hexToRgb(cursorHex);
	}
	const { x, y } = opts.pointer;
	ctx.save();
	ctx.setLineDash([3, 5]);
	ctx.strokeStyle = rgbaRgb(cursorRgb, 0.65);
	ctx.lineWidth = 1;
	ctx.beginPath();
	ctx.arc(x, y, opts.settings.brushSize, 0, TAU);
	ctx.stroke();
	ctx.setLineDash([]);
	ctx.beginPath();
	ctx.arc(x, y, 1.5, 0, TAU);
	ctx.fillStyle = rgbaRgb(cursorRgb, 0.9);
	ctx.fill();
	ctx.restore();
}

function renderScene(ctx, world, opts) {
	const v = opts.view;
	ctx.setTransform(1, 0, 0, 1, 0, 0);
	ctx.clearRect(0, 0, v.width * v.dpr, v.height * v.dpr);
	drawBackground(ctx, opts);
	ctx.save();
	ctx.setTransform(v.dpr * v.scale, 0, 0, v.dpr * v.scale, v.dpr * v.ox, v.dpr * v.oy);
	drawLinks(ctx, world, opts);
	for (const g of world.gears) drawGear(ctx, g, world, opts);
	drawParticles(ctx, world.particles);
	drawCursor(ctx, opts);
	ctx.restore();
}
