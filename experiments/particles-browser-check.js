// owns: particles.1 browser probe — mode switch, fill pour, settle, share round-trip, ink gating
// run: CHROMIUM_PATH=<binary> LD_LIBRARY_PATH=<nss libs> node experiments/particles-browser-check.js
const {chromium} = require('playwright');
const assert = require('assert');

(async () => {
	const browser = await chromium.launch({executablePath: process.env.CHROMIUM_PATH || undefined, headless: true});
	const page = await browser.newPage({viewport: {width: 1440, height: 900}});
	const errors = [];
	page.on('pageerror', error => errors.push(String(error)));
	await page.goto('file:///home/user/map-gear-draw/index.html');
	await page.waitForTimeout(250);

	// --- structural wiring ---
	assert.ok(await page.$('#particles-controls'), 'Particles details section exists');
	assert.ok(await page.$('#particles-mode'), 'material mode select exists');
	await page.click('button[data-panel="settings"]');

	// --- one big vessel, gravity pour through the real fill tool ---
	await page.evaluate(() => {
		const item = (id, x, y, r, omega) =>
			({id, x, y, r, teeth: 0, angle: 0, omega, parent: 0, group: 0, depth: 0, speedFactor: 0,
				speedSign: 1, kind: null, neighbors: []});
		gears.buildFrom({profile: 'flat', toothModule: 6, toothAngle: 20,
			items: [item(1, 0, 0, 260, 0)], drivers: [1], actual: {connected: 0, concentric: 0, overlapped: 0}});
		camera.x = 0;
		camera.y = 0;
		camera.scale = 1;
		render.refresh();
	});
	await page.selectOption('#particles-mode', 'gravity');
	await page.click('#tool-fill');
	// one-shot tools act on the frame loop after the 180 ms selection gate, so the press holds
	await page.mouse.move(720, 450);
	await page.mouse.down();
	await page.waitForTimeout(300);
	await page.mouse.up();
	await page.waitForTimeout(200);
	const poured = await page.evaluate(() => particles.count);
	assert.ok(poured > 300, `fill-gear in gravity mode seeds particles (${poured})`);
	assert.ok(await page.evaluate(() => !ink.surfaces.get(gears.items[0])), 'ink surface left untouched while particles active');

	// --- pile settles at the vessel bottom ---
	await page.waitForTimeout(1500);
	const settled = await page.evaluate(() => {
		let meanY = 0;
		let speed = 0;
		for (let i = 0; i < particles.count; i++) {
			meanY += particles.py[i];
			speed += Math.hypot(particles.pvx[i], particles.pvy[i]);
		}
		return {meanY: meanY / Math.max(1, particles.count), speed: speed / Math.max(1, particles.count), gearY: gears.items[0].y, r: gears.items[0].r};
	});
	assert.ok(settled.meanY > settled.gearY + settled.r * 0.3, `pile rests at the bottom (meanY ${settled.meanY.toFixed(0)})`);
	assert.ok(settled.speed < 60, `pile comes to rest (mean speed ${settled.speed.toFixed(1)})`);

	// --- mode switch despawns and re-enables the ink path ---
	await page.selectOption('#particles-mode', 'off');
	assert.equal(await page.evaluate(() => particles.count), 0, 'mode switch despawns particles');
	await page.evaluate(() => render.refresh());

	// --- share round-trip: settings ride, arrays stay out ---
	const snap = await page.evaluate(() => {
		particles.configure({mode: 'free'});
		particles.mass = true;
		particles.countPerStamp = 40;
		return {snap: share.snapshot(), url: share.url()};
	});
	assert.equal(snap.snap.settings.particles.mode, 'free', 'share snapshot carries particle mode');
	assert.equal(snap.snap.settings.particles.countPerStamp, 40, 'share snapshot carries countPerStamp');
	assert.ok(!('px' in snap.snap.settings.particles), 'share snapshot carries no particle arrays');
	await page.evaluate(url => {
		particles.countPerStamp = 8;
		share.load(url);
	}, snap.url);
	const restored = await page.evaluate(() => ({mode: particles.mode, mass: particles.mass, cps: particles.countPerStamp}));
	assert.deepEqual(restored, {mode: 'free', mass: true, cps: 40}, 'restore reconfigures particles');

	assert.deepEqual(errors, [], `no page errors (${errors.join('; ')})`);
	await browser.close();
	console.log('particles browser probe: all assertions passed');
})().catch(error => {
	console.error('PROBE FAILED:', error.message);
	process.exit(1);
});
