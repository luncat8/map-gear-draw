// owns: particle controls, material routing, shared settings and rendered-mode regressions
// edit for: file boot, layer policy controls, clear/regenerate and cold-link particle restoration
const {chromium} = require('playwright');
const assert = require('node:assert/strict');
const {pathToFileURL} = require('node:url');
const path = require('node:path');

async function check(browser, viewport) {
	const page = await browser.newPage({viewport});
	const errors = [];
	page.on('pageerror', error => errors.push(error.message));
	await page.goto(pathToFileURL(path.resolve(__dirname, '../index.html')).href);
	await page.waitForFunction(() => gears.items.length && camera.width > 1);
	await page.evaluate(() => { sim.timeScale = 0; tools.slots[tools.slot].animate = false; });
	await page.locator('[data-panel="settings"]').click();
	assert.equal(await page.locator('#setting-mode').inputValue(), 'off');
	assert.equal(await page.locator('#particle-mass').isDisabled(), true);
	assert.match(await page.locator('#particle-hint').textContent(), /inactive until Material switches/);
	assert.match(await page.locator('#ink-hint').textContent(), /Fade 0 keeps ink/);
	await page.evaluate(() => { tools.fillGear(gears.items[0]); });
	const dormant = await page.evaluate(() => ink.surfaces.get(gears.items[0]).total);
	await page.selectOption('#setting-mode', 'free');
	assert.equal(await page.locator('#setting-transferRate').isDisabled(), true);
	assert.equal(await page.locator('#setting-fadeRandomHalfLife').isDisabled(), false);
	assert.equal(await page.locator('#setting-fadeHalfLife').isDisabled(), true);
	assert.equal(await page.locator('#setting-layers').isDisabled(), false);
	assert.equal(await page.locator('#redist-mode').isDisabled(), true);
	assert.match(await page.locator('#ink-hint').textContent(), /inactive until Material switches to Ink/);
	assert.match(await page.locator('#brush-mix-hint').textContent(), /inactive while Material is particles/);
	const suggested = await page.evaluate(() => ({limit: particles.limit, ms: particles.calibrationMs}));
	assert.ok(suggested.limit >= 500 && suggested.limit <= 4000);
	assert.ok(suggested.ms > 0);
	assert.equal(await page.locator('#setting-limit').inputValue(), String(suggested.limit));
	// placing a fully nested inner gear must not change material-control availability
	await page.evaluate(() => {
		const big = gears.items.reduce((a, b) => a.r > b.r ? a : b);
		gears.add(big.x + 10, big.y, Math.min(30, big.r * 0.3));
	});
	assert.equal(await page.locator('#setting-layers').isDisabled(), false);
	assert.equal(await page.locator('#setting-limit').isDisabled(), false);
	assert.equal(await page.locator('#redist-mode').isDisabled(), true);
	await page.locator('#setting-limit').evaluate(el => { el.value = '5000'; el.dispatchEvent(new Event('input', {bubbles: true})); });
	assert.equal(await page.evaluate(() => particles.limit), 5000);
	await page.selectOption('#setting-layers', 'random');
	assert.equal(await page.evaluate(() => particles.layers), 'random');
	await page.locator('#setting-limit').evaluate(el => { el.value = '20000'; el.dispatchEvent(new Event('input', {bubbles: true})); });
	await page.locator('#setting-lifetime').evaluate(el => { el.value = '35'; el.dispatchEvent(new Event('input', {bubbles: true})); });
	await page.locator('#particle-combine').check();
	assert.deepEqual(await page.evaluate(() => [particles.limit, particles.lifetime, particles.combine]), [20000, 35, true]);
	await page.locator('#particle-mass').uncheck();
	await page.locator('#particle-friction').uncheck();
	assert.deepEqual(await page.evaluate(() => [particles.mass, particles.friction]), [false, false]);
	await page.selectOption('#setting-layers', 'random');
	await page.locator('#setting-countPerStamp').evaluate(el => { el.value = '24'; el.dispatchEvent(new Event('input', {bubbles: true})); });
	const emission = await page.evaluate(() => {
		const item = gears.items[0];
		const brush = tools.slots[tools.slot];
		brush.animate = false;
		tools.stroke(item, item.x, item.y);
		const stroke = particles.count;
		tools.fillGear(item);
		const fill = particles.count;
		tools.randomFill();
		const random = particles.count;
		tools.autoFlow = false;
		const source = tools.placeSource(item.x + 10, item.y);
		source.animate = false;
		tools.step(0.04);
		return {stroke, fill, random, living: particles.count, inkTotal: ink.surfaces.get(item).total};
	});
	assert.ok(emission.stroke > 0);
	assert.ok(emission.fill > emission.stroke);
	assert.ok(emission.random > emission.fill);
	assert.ok(emission.living > emission.random);
	assert.equal(emission.inkTotal, dormant, 'particle tools never alter dormant ink');
	await page.locator('[data-panel="tools"]').click();
	await page.locator('#clear-ink').click();
	assert.equal(await page.evaluate(() => particles.count), 0);
	assert.equal(await page.evaluate(() => tools.sources.length), 1);
	await page.locator('[data-panel="settings"]').click();
	await page.selectOption('#setting-mode', 'gravity');
	assert.equal(await page.locator('#particle-mass').isDisabled(), true);
	assert.equal(await page.locator('#setting-layers').isDisabled(), true);
	assert.equal(await page.locator('#profile-teeth').isDisabled(), true);
	assert.match(await page.locator('#particle-hint').textContent(), /Y is down/);
	assert.equal(await page.locator('#mode-label').textContent(), 'GRAVITY / HOLLOW');
	const gravity = await page.evaluate(async () => {
		tools.fillGear(gears.items[0]);
		const before = [particles.x[0], particles.y[0]];
		particles.step(0);
		const paused = before[0] === particles.x[0] && before[1] === particles.y[0];
		const elapsed = ink.elapsed;
		const total = ink.surfaces.get(gears.items[0]).total;
		const originalInkStep = ink.step;
		let calls = 0;
		ink.step = () => { calls++; };
		sim.timeScale = 1;
		await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
		sim.timeScale = 0;
		ink.step = originalInkStep;
		render.glass = false;
		render.draw();
		return {paused, calls, elapsed: ink.elapsed === elapsed, total: ink.surfaces.get(gears.items[0]).total === total};
	});
	assert.deepEqual(gravity, {paused: true, calls: 0, elapsed: true, total: true});
	const expected = await page.evaluate(() => share.snapshot());
	assert.deepEqual(expected.settings.particles, {mode: 'gravity', layers: 'random', mass: false, friction: false, countPerStamp: 24, limit: 20000, lifetime: 35, combine: true, recycle: true});
	assert.equal('x' in expected.settings.particles, false);
	const link = await page.evaluate(() => share.url());
	assert.equal(await page.evaluate(link => share.load(link), link), true);
	assert.equal(await page.evaluate(() => particles.count), 0);
	assert.deepEqual(await page.evaluate(() => share.snapshot()), expected);
	const cold = await browser.newPage({viewport});
	cold.on('pageerror', error => errors.push(error.message));
	await cold.goto(link);
	await cold.waitForFunction(() => particles.mode === 'gravity');
	assert.deepEqual(await cold.evaluate(() => share.snapshot()), expected);
	assert.equal(await cold.evaluate(() => particles.count), 0);
	await cold.close();
	const malformed = await page.evaluate(() => {
		function valid(patch) {
			const data = share.snapshot();
			Object.assign(data.settings.particles, patch);
			return shareValid(data);
		}
		return [valid({mode: 'unknown'}), valid({mass: 1}), valid({friction: 'yes'}), valid({layers: 'depth'}),
			valid({countPerStamp: 0}), valid({countPerStamp: 101}), valid({countPerStamp: 1.5}),
			valid({limit: 0}), valid({limit: 20001}), valid({limit: 105}), valid({lifetime: -1}), valid({lifetime: 121}), valid({combine: 1}), valid({recycle: 'no'})];
	});
	assert.ok(malformed.every(value => !value));
	const limited = await page.evaluate(() => {
		tools.randomFill();
		return particles.count;
	});
	assert.ok(limited > 100);
	await page.locator('#setting-limit').evaluate(el => { el.value = '100'; el.dispatchEvent(new Event('input', {bubbles: true})); });
	assert.equal(await page.evaluate(() => particles.count), 100, 'lowering limit immediately returns excess slots to the pool');
	await page.locator('#particle-recycle').uncheck();
	assert.match(await page.locator('#particle-budget-hint').textContent(), /spawning stops/);
	const blocked = await page.evaluate(() => {
		const oldest = particles.x[0];
		tools.randomFill();
		return [particles.count, particles.x[0] === oldest];
	});
	assert.deepEqual(blocked, [100, true], 'limit spawn keeps existing particles and refuses new ones');
	await page.locator('#particle-recycle').check();
	await page.locator('#setting-lifetime').evaluate(el => { el.value = '1'; el.dispatchEvent(new Event('input', {bubbles: true})); });
	await page.locator('#particle-combine').uncheck();
	await page.evaluate(() => { for (let frame = 0; frame < 61; frame++) particles.step(1 / 60); });
	assert.equal(await page.evaluate(() => particles.count), 0, 'lifetime recycles particles while paused emission stays off');
	await page.evaluate(() => { particles.recycle = false; });
	assert.equal(await page.evaluate(() => share.load('#material=free')), true);
	assert.deepEqual(await page.evaluate(() => [particles.limit, particles.lifetime, particles.combine, particles.recycle]), [2000, 20, false, true]);
	assert.equal(await page.evaluate(() => share.load('#p=base')), true);
	assert.equal(await page.evaluate(() => particles.mode), 'off');
	assert.equal(await page.locator('#setting-mode').inputValue(), 'off');
	await page.evaluate(() => tools.fillGear(gears.items[0]));
	assert.equal(await page.evaluate(() => ink.surfaces.size > 0), true, 'ink tools resume');
	await page.selectOption('#setting-mode', 'free');
	await page.evaluate(() => { tools.randomFill(); gui.regenerate(); });
	assert.deepEqual(await page.evaluate(() => [particles.count, ink.surfaces.size, tools.sources.length]), [0, 0, 0]);
	const rendering = await page.evaluate(() => {
		tools.clearSources();
		input.reset();
		gears.items = [{id: 1, x: 0, y: 0, r: 80, omega: 0, angle: 0, neighbors: []},
			{id: 2, x: 0, y: 0, r: 60, omega: 0, angle: 0, neighbors: []}];
		camera.fit();
		render.glass = false;
		particles.reset();
		particles.count = 1;
		particles.x[0] = -20;
		particles.y[0] = 20;
		particles.r[0] = 1;
		particles.g[0] = particles.b[0] = 0;
		particles.gearId[0] = 0;
		render.draw();
		const sx = Math.round(camera.screenX(-20) * camera.pixelRatio);
		const sy = Math.round(camera.screenY(20) * camera.pixelRatio);
		const dot = render.context.getImageData(sx, sy, 1, 1).data[0];
		particles.setMode('gravity');
		render.draw();
		const hollow = render.context.getImageData(sx, sy, 1, 1).data[3];
		gears.activeProfile = 'triangles';
		const item = gears.items[0];
		item.teeth = 30;
		gears.attachGeometry(item);
		gears.items.length = 1;
		particles.setMode('free');
		let tipX = 0, tipY = 0;
		for (let a = 0; a < Math.PI * 2; a += 0.01) {
			tipX = Math.cos(a) * (item.r + 0.5);
			tipY = Math.sin(a) * (item.r + 0.5);
			if (particles.contains(item, tipX, tipY)) break;
		}
		const freeHit = input.hitGear(tipX, tipY) === item;
		particles.setMode('gravity');
		const gravityHit = input.hitGear(tipX, tipY);
		const contour = item.contour;
		render.draw();
		particles.setMode('off');
		const restored = input.hitGear(tipX, tipY) === item && item.contour === contour;
		return {dot, hollow, freeHit, gravityHit, restored};
	});
	assert.ok(rendering.dot > 200, 'opaque gears do not hide particle dots on lower Z layers');
	assert.equal(rendering.hollow, 0, 'gravity circles are hollow even with glass disabled');
	assert.equal(rendering.freeHit, true);
	assert.equal(rendering.gravityHit, null, 'gravity picking matches flat rims');
	assert.equal(rendering.restored, true, 'leaving gravity restores the untouched tooth shape');
	assert.deepEqual(errors, []);
	await page.close();
}

(async () => {
	const browser = await chromium.launch({headless: true, executablePath: process.env.CHROMIUM_PATH || undefined,
		args: ['--no-sandbox', '--disable-dev-shm-usage']});
	try {
		await check(browser, {width: 1440, height: 960});
		await check(browser, {width: 390, height: 844});
		console.log('particles_desktop=pass particles_mobile=pass particle_links=pass');
	} finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
