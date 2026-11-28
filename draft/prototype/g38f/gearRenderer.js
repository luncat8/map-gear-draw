// owns: gear canvas drawing — connections, bodies, additive material, rims, particles
// edit for: gear look, connection styling, particle look

const renderComp = { r: 0, g: 0, b: 0, total: 0, dominant: null };

function drawConnections(ctx, relationships, options) {
	ctx.save();
	for (const rel of relationships) {
		const g1 = rel.g1;
		const g2 = rel.g2;
		const linked = options.selectedGearId === g1.id || options.selectedGearId === g2.id;

		if (rel.type === 'mesh') {
			ctx.save();
			ctx.beginPath();
			ctx.setLineDash([5, 5]);
			ctx.strokeStyle = linked ? 'rgba(255, 215, 0, 0.7)' : 'rgba(56, 189, 248, 0.4)';
			ctx.lineWidth = linked ? 2 : 1.2;
			ctx.moveTo(g1.x, g1.y);
			ctx.lineTo(g2.x, g2.y);
			ctx.stroke();
			ctx.restore();

			if (rel.touchPoint) {
				ctx.save();
				ctx.beginPath();
				ctx.arc(rel.touchPoint.x, rel.touchPoint.y, 4, 0, Math.PI * 2);
				ctx.fillStyle = linked ? 'rgba(255, 220, 100, 0.9)' : 'rgba(56, 189, 248, 0.8)';
				ctx.shadowColor = ctx.fillStyle;
				ctx.shadowBlur = 8;
				ctx.fill();
				if (options.showKinematicDetails) {
					ctx.font = '10px ui-monospace, monospace';
					ctx.fillStyle = 'rgba(255, 255, 255, 0.75)';
					ctx.textAlign = 'center';
					ctx.fillText('1 : ' + (g1.radius / g2.radius).toFixed(2), rel.touchPoint.x, rel.touchPoint.y - 10);
				}
				ctx.restore();
			}
		} else if (rel.type === 'concentric') {
			ctx.save();
			ctx.beginPath();
			ctx.setLineDash([3, 3]);
			ctx.arc(g1.x, g1.y, Math.min(g1.radius, g2.radius) * 0.4, 0, Math.PI * 2);
			ctx.strokeStyle = linked ? 'rgba(234, 179, 8, 0.8)' : 'rgba(168, 85, 247, 0.5)';
			ctx.lineWidth = 1.5;
			ctx.stroke();
			if (options.showKinematicDetails) {
				ctx.font = '10px ui-monospace, monospace';
				ctx.fillStyle = 'rgba(216, 180, 254, 0.8)';
				ctx.textAlign = 'center';
				ctx.fillText('⟳ LOCK 1:1', g1.x, g1.y - 20);
			}
			ctx.restore();
		} else if (rel.type === 'overlap') {
			ctx.save();
			ctx.beginPath();
			ctx.setLineDash([2, 4]);
			ctx.strokeStyle = 'rgba(255, 255, 255, 0.15)';
			ctx.lineWidth = 1;
			ctx.moveTo(g1.x, g1.y);
			ctx.lineTo(g2.x, g2.y);
			ctx.stroke();
			ctx.restore();
		}
	}
	ctx.restore();
}

function drawGearBody(ctx, gear, isGlass) {
	const { x, y, radius, angle } = gear;
	const toothDepth = Math.max(5, Math.min(14, radius * 0.1));
	const innerR = radius - toothDepth;

	ctx.save();
	ctx.translate(x, y);

	ctx.beginPath();
	const numTeeth = Math.max(6, gear.teeth || Math.round(radius / 6));
	const step = (Math.PI * 2) / numTeeth;
	for (let i = 0; i < numTeeth; i++) {
		const a0 = angle + i * step;
		let px = Math.cos(a0) * innerR;
		let py = Math.sin(a0) * innerR;
		if (i === 0) ctx.moveTo(px, py);
		else ctx.lineTo(px, py);
		px = Math.cos(a0 + step * 0.25) * radius;
		py = Math.sin(a0 + step * 0.25) * radius;
		ctx.lineTo(px, py);
		px = Math.cos(a0 + step * 0.55) * radius;
		py = Math.sin(a0 + step * 0.55) * radius;
		ctx.lineTo(px, py);
		px = Math.cos(a0 + step * 0.8) * innerR;
		py = Math.sin(a0 + step * 0.8) * innerR;
		ctx.lineTo(px, py);
		px = Math.cos(a0 + step) * innerR;
		py = Math.sin(a0 + step) * innerR;
		ctx.lineTo(px, py);
	}
	ctx.closePath();

	if (isGlass) {
		// frosted crystal: background stays visible through the body
		const glassGrad = ctx.createRadialGradient(0, 0, 5, 0, 0, radius);
		glassGrad.addColorStop(0, 'rgba(255, 255, 255, 0.08)');
		glassGrad.addColorStop(0.7, 'rgba(240, 248, 255, 0.04)');
		glassGrad.addColorStop(1, 'rgba(200, 230, 255, 0.12)');
		ctx.fillStyle = glassGrad;
		ctx.fill();

		ctx.strokeStyle = 'rgba(255, 255, 255, 0.25)';
		ctx.lineWidth = 1.2;
		ctx.stroke();

		ctx.beginPath();
		ctx.arc(0, 0, innerR * 0.85, angle - Math.PI * 0.4, angle + Math.PI * 0.1);
		ctx.strokeStyle = 'rgba(255, 255, 255, 0.22)';
		ctx.lineWidth = 2.5;
		ctx.stroke();

		// etched graduation marks
		ctx.strokeStyle = 'rgba(255, 255, 255, 0.12)';
		ctx.lineWidth = 1;
		for (let k = 0; k < 24; k++) {
			const gAngle = angle + (k * Math.PI * 2) / 24;
			const rA = innerR * 0.72;
			const rB = innerR * (k % 6 === 0 ? 0.84 : 0.78);
			ctx.beginPath();
			ctx.moveTo(Math.cos(gAngle) * rA, Math.sin(gAngle) * rA);
			ctx.lineTo(Math.cos(gAngle) * rB, Math.sin(gAngle) * rB);
			ctx.stroke();
		}
	} else {
		// polished antique brass
		const metalGrad = ctx.createRadialGradient(0, 0, 10, 0, 0, radius);
		metalGrad.addColorStop(0, '#382c1e');
		metalGrad.addColorStop(0.5, '#281f14');
		metalGrad.addColorStop(0.9, '#1c150c');
		metalGrad.addColorStop(1, '#4a3822');
		ctx.fillStyle = metalGrad;
		ctx.fill();

		ctx.strokeStyle = '#c49746';
		ctx.lineWidth = 1.5;
		ctx.stroke();
	}

	const spokeCount = radius > 80 ? 6 : radius > 45 ? 4 : 3;
	ctx.strokeStyle = isGlass ? 'rgba(255, 255, 255, 0.18)' : 'rgba(212, 175, 55, 0.4)';
	ctx.lineWidth = isGlass ? 1.5 : 2.5;
	for (let s = 0; s < spokeCount; s++) {
		const spokeAngle = angle + (s * Math.PI * 2) / spokeCount;
		ctx.beginPath();
		ctx.moveTo(Math.cos(spokeAngle) * 12, Math.sin(spokeAngle) * 12);
		ctx.lineTo(Math.cos(spokeAngle) * (innerR * 0.7), Math.sin(spokeAngle) * (innerR * 0.7));
		ctx.stroke();
	}

	const hubR = Math.max(8, Math.min(22, radius * 0.22));
	const hubGrad = ctx.createRadialGradient(0, 0, 2, 0, 0, hubR);
	hubGrad.addColorStop(0, '#fef08a');
	hubGrad.addColorStop(0.6, '#ca8a04');
	hubGrad.addColorStop(1, '#713f12');
	ctx.fillStyle = hubGrad;
	ctx.beginPath();
	ctx.arc(0, 0, hubR, 0, Math.PI * 2);
	ctx.fill();
	ctx.strokeStyle = 'rgba(255, 255, 255, 0.4)';
	ctx.lineWidth = 1;
	ctx.stroke();

	ctx.fillStyle = gear.isDriver ? '#f43f5e' : '#38bdf8';
	ctx.beginPath();
	ctx.arc(0, 0, Math.max(3, hubR * 0.35), 0, Math.PI * 2);
	ctx.fill();

	ctx.restore();
}

// stored materials drawn with additive blending so overlap keeps the total colour amount
function drawGearMaterialsAdditive(ctx, gear, time) {
	composeMaterials(gear.materials, renderComp);
	if (renderComp.total <= 0.005) return;

	ctx.save();
	ctx.translate(gear.x, gear.y);
	ctx.globalCompositeOperation = 'lighter';

	const r = gear.radius * 0.88;
	for (const matId in gear.materials) {
		const amount = gear.materials[matId];
		if (amount <= 0.005) continue;
		const mat = MATERIAL_MAP.get(matId);
		if (!mat) continue;

		const intensity = Math.min(1, amount * 0.85);
		const [mr, mg, mb] = mat.rgb;
		const swirlGrad = ctx.createRadialGradient(0, 0, 5, 0, 0, r);
		swirlGrad.addColorStop(0, `rgba(${mr}, ${mg}, ${mb}, ${0.5 * intensity})`);
		swirlGrad.addColorStop(0.5, `rgba(${mr}, ${mg}, ${mb}, ${0.3 * intensity})`);
		swirlGrad.addColorStop(0.85, `rgba(${mr}, ${mg}, ${mb}, ${0.18 * intensity})`);
		swirlGrad.addColorStop(1, `rgba(${mr}, ${mg}, ${mb}, 0)`);
		ctx.fillStyle = swirlGrad;
		ctx.beginPath();
		ctx.arc(0, 0, r, 0, Math.PI * 2);
		ctx.fill();

		// rotating fluid filaments
		ctx.save();
		ctx.rotate(gear.angle * 1.5 + time * 0.5);
		ctx.strokeStyle = `rgba(${mr}, ${mg}, ${mb}, ${0.45 * intensity})`;
		ctx.lineWidth = 2.5;
		for (let k = 0; k < 3; k++) {
			const curAngle = (k * Math.PI * 2) / 3;
			ctx.beginPath();
			ctx.arc(0, 0, r * 0.55, curAngle, curAngle + 0.9);
			ctx.stroke();
		}
		ctx.restore();
	}

	ctx.restore();
}

function drawGearRimAndHighlights(ctx, gear, hasActiveConnections, options) {
	const isHovered = options.hoveredGearId === gear.id;
	const isSelected = options.selectedGearId === gear.id;
	composeMaterials(gear.materials, renderComp);

	ctx.save();
	ctx.translate(gear.x, gear.y);

	// connected gears share a thin same-colour rim
	if (hasActiveConnections) {
		ctx.beginPath();
		ctx.arc(0, 0, gear.radius - 2, 0, Math.PI * 2);
		ctx.strokeStyle = renderComp.dominant ? renderComp.dominant.glow : 'rgba(56, 189, 248, 0.75)';
		ctx.lineWidth = 1.6;
		ctx.stroke();
	}

	if (isHovered && !isSelected) {
		ctx.beginPath();
		ctx.arc(0, 0, gear.radius + 3, 0, Math.PI * 2);
		ctx.strokeStyle = 'rgba(255, 215, 0, 0.85)';
		ctx.lineWidth = 2.5;
		ctx.shadowColor = '#eab308';
		ctx.shadowBlur = 10;
		ctx.stroke();

		ctx.font = '11px system-ui, sans-serif';
		ctx.fillStyle = '#fef08a';
		ctx.textAlign = 'center';
		ctx.shadowBlur = 4;
		ctx.fillText('TOP GEAR • CLICK TO SELECT', 0, -gear.radius - 8);
	}

	if (isSelected) {
		ctx.beginPath();
		ctx.arc(0, 0, gear.radius + 4, 0, Math.PI * 2);
		ctx.strokeStyle = '#38bdf8';
		ctx.lineWidth = 3;
		ctx.shadowColor = '#0ea5e9';
		ctx.shadowBlur = 14;
		ctx.stroke();
		drawRotationDirectionBadge(ctx, gear);
	}

	ctx.restore();
}

function drawRotationDirectionBadge(ctx, gear) {
	const r = gear.radius + 18;
	const signStr = gear.freq >= 0 ? '↻' : '↺';
	const speed = Math.abs(gear.freq).toFixed(2);

	ctx.save();
	ctx.font = '11px ui-monospace, monospace';
	ctx.fillStyle = '#ffffff';
	ctx.textAlign = 'center';
	ctx.shadowColor = '#000000';
	ctx.shadowBlur = 6;
	ctx.fillText(`${signStr} ${speed} rad/s`, 0, r + 4);

	ctx.font = '10px system-ui, sans-serif';
	ctx.fillStyle = 'rgba(255, 255, 255, 0.7)';
	ctx.fillText('Scroll / Pinch to tune freq', 0, r + 18);
	ctx.restore();
}

// advances and draws the particle pool; dead slots keep maxLife 0
function drawParticles(ctx, particles) {
	ctx.save();
	ctx.globalCompositeOperation = 'lighter';
	for (const p of particles) {
		if (p.maxLife === 0) continue;
		p.x += p.vx;
		p.y += p.vy;
		p.life += 1;
		p.alpha = Math.max(0, 1 - p.life / p.maxLife);
		if (p.life >= p.maxLife) {
			p.maxLife = 0;
			continue;
		}
		ctx.fillStyle = p.color;
		ctx.globalAlpha = p.alpha;
		ctx.beginPath();
		ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
		ctx.fill();
	}
	ctx.restore();
}
