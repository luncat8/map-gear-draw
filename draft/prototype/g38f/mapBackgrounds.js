// owns: map background themes and hidden flux currents
// edit for: theme palettes, flux density

function createInitialFluxCurrents(width, height, count = 24) {
	const currents = [];
	for (let i = 0; i < count; i++) {
		currents.push({
			x: Math.random() * width,
			y: Math.random() * height,
			length: 80 + Math.random() * 160,
			angle: Math.random() * Math.PI * 2,
			speed: 0.2 + Math.random() * 0.5,
			width: 1.5 + Math.random() * 2.5,
			hue: 180 + Math.random() * 60,
		});
	}
	return currents;
}

function drawBackground(ctx, width, height, theme, time, showFlux, fluxCurrents) {
	ctx.save();

	if (theme === 'arcane-cartography') {
		const grad = ctx.createRadialGradient(width / 2, height / 2, 50, width / 2, height / 2, Math.max(width, height) * 0.8);
		grad.addColorStop(0, '#1c1813');
		grad.addColorStop(0.5, '#13100c');
		grad.addColorStop(1, '#090705');
		ctx.fillStyle = grad;
		ctx.fillRect(0, 0, width, height);

		ctx.strokeStyle = 'rgba(212, 175, 55, 0.05)';
		ctx.lineWidth = 1;
		for (let x = 0; x < width; x += 60) {
			ctx.beginPath();
			ctx.moveTo(x, 0);
			ctx.lineTo(x, height);
			ctx.stroke();
		}
		for (let y = 0; y < height; y += 60) {
			ctx.beginPath();
			ctx.moveTo(0, y);
			ctx.lineTo(width, y);
			ctx.stroke();
		}

		// rhumb lines from centre
		ctx.strokeStyle = 'rgba(212, 175, 55, 0.07)';
		ctx.setLineDash([4, 8]);
		const cx = width / 2;
		const cy = height / 2;
		for (let i = 0; i < 16; i++) {
			const angle = (i * Math.PI * 2) / 16;
			ctx.beginPath();
			ctx.moveTo(cx, cy);
			ctx.lineTo(cx + Math.cos(angle) * 1200, cy + Math.sin(angle) * 1200);
			ctx.stroke();
		}
		ctx.setLineDash([]);

		drawCompassRose(ctx, width * 0.18, height * 0.25, 48, time);
	} else if (theme === 'celestial-astrolabe') {
		const grad = ctx.createRadialGradient(width / 2, height / 2, 100, width / 2, height / 2, Math.max(width, height));
		grad.addColorStop(0, '#0c1226');
		grad.addColorStop(0.6, '#070a16');
		grad.addColorStop(1, '#03040a');
		ctx.fillStyle = grad;
		ctx.fillRect(0, 0, width, height);

		ctx.fillStyle = 'rgba(255, 255, 255, 0.6)';
		for (let i = 0; i < 60; i++) {
			const sx = (i * 137.5) % width;
			const sy = (i * 243.1 + time * 2) % height;
			const twinkle = Math.sin(time * 2 + i) * 0.3 + 0.7;
			ctx.globalAlpha = twinkle * 0.6;
			ctx.fillRect(sx, sy, i % 3 === 0 ? 2 : 1, i % 3 === 0 ? 2 : 1);
		}
		ctx.globalAlpha = 1;

		ctx.strokeStyle = 'rgba(96, 165, 250, 0.08)';
		ctx.lineWidth = 1;
		for (let r = 100; r < Math.max(width, height); r += 140) {
			ctx.beginPath();
			ctx.arc(width / 2, height / 2, r, 0, Math.PI * 2);
			ctx.stroke();
		}
	} else if (theme === 'clockwork-blueprint') {
		ctx.fillStyle = '#0a1526';
		ctx.fillRect(0, 0, width, height);

		ctx.strokeStyle = 'rgba(56, 189, 248, 0.08)';
		ctx.lineWidth = 1;
		for (let x = 0; x < width; x += 20) {
			ctx.beginPath();
			ctx.moveTo(x, 0);
			ctx.lineTo(x, height);
			ctx.stroke();
		}
		for (let y = 0; y < height; y += 20) {
			ctx.beginPath();
			ctx.moveTo(0, y);
			ctx.lineTo(width, y);
			ctx.stroke();
		}

		ctx.strokeStyle = 'rgba(56, 189, 248, 0.2)';
		for (let x = 0; x < width; x += 100) {
			ctx.beginPath();
			ctx.moveTo(x, 0);
			ctx.lineTo(x, height);
			ctx.stroke();
		}
		for (let y = 0; y < height; y += 100) {
			ctx.beginPath();
			ctx.moveTo(0, y);
			ctx.lineTo(width, y);
			ctx.stroke();
		}
	} else {
		// dungeon forge
		const grad = ctx.createRadialGradient(width / 2, height / 2, 80, width / 2, height / 2, Math.max(width, height) * 0.9);
		grad.addColorStop(0, '#1f1310');
		grad.addColorStop(0.5, '#140c0b');
		grad.addColorStop(1, '#070404');
		ctx.fillStyle = grad;
		ctx.fillRect(0, 0, width, height);

		ctx.strokeStyle = 'rgba(239, 68, 68, 0.06)';
		ctx.lineWidth = 1;
		for (let x = 0; x < width; x += 80) {
			for (let y = 0; y < height; y += 80) {
				ctx.strokeRect(x, y, 76, 76);
			}
		}
	}

	if (showFlux) drawHiddenFlux(ctx, width, height, time, fluxCurrents);
	ctx.restore();
}

// drifting ley-line veins under the map
function drawHiddenFlux(ctx, width, height, time, fluxCurrents) {
	ctx.save();
	ctx.globalCompositeOperation = 'screen';

	for (let i = 0; i < fluxCurrents.length; i++) {
		const cur = fluxCurrents[i];
		cur.x += Math.cos(cur.angle) * cur.speed;
		cur.y += Math.sin(cur.angle) * cur.speed;
		if (cur.x < -100) cur.x = width + 50;
		if (cur.x > width + 100) cur.x = -50;
		if (cur.y < -100) cur.y = height + 50;
		if (cur.y > height + 100) cur.y = -50;
		cur.angle += Math.sin(time * 0.5 + i) * 0.005;

		const grad = ctx.createLinearGradient(
			cur.x,
			cur.y,
			cur.x + Math.cos(cur.angle) * cur.length,
			cur.y + Math.sin(cur.angle) * cur.length
		);
		const alpha = 0.2 + 0.15 * Math.sin(time * 1.5 + i * 0.8);
		grad.addColorStop(0, `hsla(${cur.hue}, 90%, 65%, 0)`);
		grad.addColorStop(0.5, `hsla(${cur.hue}, 95%, 70%, ${alpha})`);
		grad.addColorStop(1, `hsla(${cur.hue}, 90%, 65%, 0)`);

		ctx.strokeStyle = grad;
		ctx.lineWidth = cur.width;
		ctx.beginPath();
		ctx.moveTo(cur.x, cur.y);
		const cpX = cur.x + Math.cos(cur.angle + 0.3) * (cur.length * 0.5);
		const cpY = cur.y + Math.sin(cur.angle + 0.3) * (cur.length * 0.5);
		const endX = cur.x + Math.cos(cur.angle) * cur.length;
		const endY = cur.y + Math.sin(cur.angle) * cur.length;
		ctx.quadraticCurveTo(cpX, cpY, endX, endY);
		ctx.stroke();
	}

	ctx.restore();
}

function drawCompassRose(ctx, cx, cy, r, time) {
	ctx.save();
	ctx.translate(cx, cy);
	ctx.rotate(time * 0.02);

	ctx.strokeStyle = 'rgba(212, 175, 55, 0.25)';
	ctx.lineWidth = 1;
	ctx.beginPath();
	ctx.arc(0, 0, r, 0, Math.PI * 2);
	ctx.stroke();
	ctx.beginPath();
	ctx.arc(0, 0, r * 0.7, 0, Math.PI * 2);
	ctx.stroke();

	for (let i = 0; i < 4; i++) {
		ctx.rotate(Math.PI / 2);
		ctx.beginPath();
		ctx.moveTo(0, 0);
		ctx.lineTo(r * 0.2, -r * 0.3);
		ctx.lineTo(0, -r);
		ctx.fillStyle = 'rgba(212, 175, 55, 0.35)';
		ctx.fill();

		ctx.beginPath();
		ctx.moveTo(0, 0);
		ctx.lineTo(-r * 0.2, -r * 0.3);
		ctx.lineTo(0, -r);
		ctx.fillStyle = 'rgba(212, 175, 55, 0.15)';
		ctx.fill();
	}

	ctx.restore();
}
