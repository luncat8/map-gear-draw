// owns: gui.2 feedback probe (profile buttons, debounces, counts, gear status, fill flash)
// edit for: browser regressions after gui/index/render changes
// CHROMIUM_PATH=<binary> LD_LIBRARY_PATH=<nss libs> node experiments/gui.2-browser-check.js
const {chromium} = require('playwright');
const assert = require('assert');

(async () => {
	const browser = await chromium.launch({executablePath: process.env.CHROMIUM_PATH || undefined, headless: true});
	const page = await browser.newPage({viewport: {width: 1440, height: 900}});
	const errors = [];
	page.on('pageerror', error => errors.push(String(error)));
	await page.goto('file:///home/user/map-gear-draw/index.html');
	await page.waitForTimeout(250);

	// --- clean exact-pitch flat scene: small enough for minTeeth at module 6 ---
	await page.evaluate(() => {
		const item = (id, x, y, r, parent, group, kind, omega, depth) =>
			({id, x, y, r, teeth: 0, angle: 0, omega, parent, group, depth, speedFactor: 0,
				speedSign: omega < 0 ? -1 : 1, kind, neighbors: []});
		const g1 = item(1, 0, 0, 90, 0, 0, null, 0.5, 0);
		const g2 = item(2, 240, 0, 150, 1, 0, 'connected', -0.5, 1);
		const g3 = item(3, 240, 0, 90, 2, 0, 'concentric', -0.5, 2);
		gears.buildFrom({profile: 'flat', toothModule: 6, toothAngle: 20, items: [g1, g2, g3],
			drivers: [1], actual: {connected: 1, concentric: 1, overlapped: 0}});
		gears.configure('profile', 'flat');
		gears.configure('toothModule', 6);
		gears.configure('toothAngle', 20);
		camera.x = 120; camera.y = 0; camera.scale = 2;
		render.refresh();
		guiSceneStatus();
	});

	// --- structural wiring: sections and controls exist ---
	assert.ok(await page.$('#profile-flat'), 'Teeth section profile buttons exist');
	assert.ok(await page.$('#profile-sine'));
	assert.ok(await page.$('#fill-flash'), 'Appearance fill-flash checkbox exists');
	assert.ok(await page.$('#gear-status'), 'stage-footer gear status exists');
	assert.ok(await page.$('.timeline-panel'), 'envelope editor wrapped in timeline-panel');
	assert.ok(await page.$('#simulation-controls #setting-speedAvg'), 'speed sliders live in Simulation');
	assert.equal(await page.$('#geometry-controls #setting-speedAvg'), null, 'speed sliders left Composition');

	// --- profile buttons apply live and drive disabled state ---
	assert.equal(await page.evaluate(() => gears.activeProfile), 'flat');
	assert.equal(await page.getAttribute('#profile-flat', 'aria-pressed'), 'true');
	await page.click('#profile-teeth');
	assert.equal(await page.evaluate(() => gears.activeProfile), 'teeth', 'teeth applies immediately');
	assert.equal(await page.getAttribute('#profile-teeth', 'aria-pressed'), 'true');
	assert.equal(await page.getAttribute('#profile-flat', 'aria-pressed'), 'false');
	assert.equal(await page.evaluate(() => document.querySelector('#setting-toothModule').disabled), false,
		'tooth module enables on toothed profiles');
	await page.click('#profile-flat');
	assert.equal(await page.evaluate(() => gears.activeProfile), 'flat');
	assert.equal(await page.evaluate(() => document.querySelector('#setting-toothModule').disabled), true,
		'tooth module disables on flat');
	assert.match(await page.textContent('#mode-label'), /FLAT/);

	// --- tooth module slider debounces 120 ms then applies ---
	await page.click('#profile-teeth');
	const activeBefore = await page.evaluate(() => gears.activeModule);
	await page.evaluate(() => {
		const field = document.querySelector('#setting-toothModule');
		field.value = '8';
		field.dispatchEvent(new Event('input', {bubbles: true}));
	});
	assert.equal(await page.evaluate(() => gears.activeModule), activeBefore, 'apply waits for the debounce');
	await page.waitForTimeout(250);
	assert.equal(await page.evaluate(() => gears.activeModule), 8, 'module applies after the debounce');

	// --- regenerate slider debounces 220 ms ---
	await page.evaluate(() => {
		window.__regens = 0;
		const original = guiRegenerate;
		window.guiRegenerate = function wrapped(...args) {
			window.__regens++;
			return original.apply(this, args);
		};
	});
	await page.evaluate(() => {
		const field = document.querySelector('#setting-countConnected');
		field.value = '4';
		field.dispatchEvent(new Event('input', {bubbles: true}));
	});
	assert.equal(await page.evaluate(() => window.__regens), 0, 'regenerate waits for the debounce');
	await page.waitForTimeout(350);
	assert.ok(await page.evaluate(() => window.__regens) >= 1, 'regenerate fires after the debounce');
	await page.evaluate(() => { window.guiRegenerate = undefined; delete window.guiRegenerate; });

	// --- random action counts land in the tool hint ---
	await page.click('#random-fill');
	assert.match(await page.textContent('#tool-hint'), /Painted \d+ of \d+ gears/);
	await page.click('#add-random-living');
	assert.match(await page.textContent('#tool-hint'), /Added \d+ sources \(\d+ total\)/);
	await page.click('#random-living-positions');
	assert.match(await page.textContent('#tool-hint'), /Moved \d+ sources/);
	await page.click('#random-gear-positions');
	assert.match(await page.textContent('#tool-hint'), /Moved \d+ groups/);
	await page.click('#random-speeds');
	assert.match(await page.textContent('#tool-hint'), /Respun \d+ drivers/);

	// --- gear status shows id, size and signed omega on selection ---
	await page.evaluate(() => {
		input.selected = gears.items[0];
		input.onSelect();
	});
	assert.match(await page.textContent('#gear-status'), /^#\d+ · (r \d+|\d+T) · ω [+-]\d/);
	await page.evaluate(() => {
		input.selected = null;
		input.onSelect();
	});
	assert.equal((await page.textContent('#gear-status')).trim(), '');

	// --- fill flash: off by default, rings after enabling, decays on the wall clock ---
	assert.equal(await page.evaluate(() => render.fillFlash), false, 'flash starts off');
	assert.equal(await page.evaluate(() => document.querySelector('#fill-flash').checked), false,
		'checkbox mirrors the off default');
	await page.evaluate(() => tools.fillGear(gears.items[0]));
	assert.equal(await page.evaluate(() => render.flashCount()), 0, 'no ring while off');
	await page.check('#fill-flash');
	assert.equal(await page.evaluate(() => render.fillFlash), true, 'checkbox enables the flash');
	await page.evaluate(() => tools.fillGear(gears.items[0]));
	assert.ok(await page.evaluate(() => render.flashCount()) >= 1, 'fill rings when enabled');
	await page.waitForTimeout(450);
	assert.equal(await page.evaluate(() => render.flashCount()), 0, 'ring decays on wall-clock time');

	// --- pending message on a staged profile switch ---
	await page.evaluate(() => gears.configure('profile', 'triangles'));
	await page.evaluate(() => guiSceneStatus());
	// triangle on this flat scene may apply or fall back; either way the status must read truthfully
	const status = await page.textContent('#pending-status');
	assert.ok(/Seed is repeatable|Regenerate to apply|Cycle conflict/.test(status), 'status reads truthfully: ' + status);

	assert.deepEqual(errors, [], 'no page errors: ' + errors.join('; '));
	console.log('gui.2 browser probe: PASS');
	await browser.close();
})().catch(error => {
	console.error('gui.2 browser probe: FAIL', error);
	process.exit(1);
});
