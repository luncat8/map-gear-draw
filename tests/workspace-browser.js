// owns: responsive workspace, preset export/diff and automatic composition regressions
// edit for: panels, clipboard/download actions, gear selection, appearance and layout
const {chromium} = require('playwright');
const assert = require('node:assert/strict');
const {pathToFileURL} = require('node:url');
const path = require('node:path');

async function checkPresetExport(page) {
	await page.locator('.share-panel summary').click();
	assert.equal(await page.locator('#preset-diff-copy').isDisabled(), true);
	await page.evaluate(() => {
		sim.timeScale = 0;
		ink.fill(gears.items[0], tools.slots[0]);
		tools.addRandom();
		input.selected = gears.items[0];
		window.exportBefore = {
			scene: JSON.stringify(share.snapshot()), items: gears.items, edges: gears.edges, groups: gears.groups,
			item: gears.items[0], data: Array.from(ink.surfaces.get(gears.items[0]).data), sources: tools.sources
		};
		Object.defineProperty(navigator, 'clipboard', {configurable: true, value: {writeText() { return Promise.reject(new Error('denied')); }}});
	});
	await page.locator('#preset-copy').click();
	await page.waitForFunction(() => $('share-status').textContent.includes('Select and copy'));
	assert.equal(await page.evaluate(() => !!presets.parse($('share-url').value)), true);
	const downloadEvent = page.waitForEvent('download');
	await page.locator('#preset-save-file').click();
	const download = await downloadEvent;
	assert.match(download.suggestedFilename(), /^custom-.*\.js$/);
	assert.equal(await download.failure(), null);
	assert.equal(await page.evaluate(() => {
		const b = window.exportBefore;
		return JSON.stringify(share.snapshot()) === b.scene && gears.items === b.items && gears.edges === b.edges &&
			gears.groups === b.groups && input.selected === b.item && tools.sources === b.sources &&
			ink.surfaces.get(b.item).data.every((value, i) => value === b.data[i]);
	}), true, 'Copy JS and Save .js preserve live objects, selection, sources and ink');
	await page.locator('#preset-diff-baseline').click();
	assert.equal(await page.locator('#preset-diff-copy').isEnabled(), true);
	await page.evaluate(() => {
		gears.step(2);
		tools.active = 'move';
		tools.slot = 1;
		tools.slots[1].timeline.segments[0].duration = 999;
	});
	await page.locator('#preset-diff-copy').click();
	await page.waitForFunction(() => $('share-status').textContent.includes('parameter difference'));
	const expected = {'settings.tools.slots[1].timeline.segments[0].duration': 999};
	assert.deepEqual(JSON.parse(await page.locator('#share-url').inputValue()), expected);
	await page.evaluate(() => {
		window.copyWrites = [];
		navigator.clipboard.writeText = async text => { window.copyWrites.push(text); };
	});
	await page.locator('#preset-diff-copy').click();
	await page.waitForFunction(() => window.copyWrites.length === 1);
	assert.deepEqual(await page.evaluate(() => JSON.parse(window.copyWrites[0])), expected);
	await page.locator('#preset-diff-baseline').click();
	await page.locator('#preset-diff-copy').click();
	assert.match(await page.locator('#share-status').textContent(), /No parameter changes/);
	assert.equal(await page.evaluate(() => window.copyWrites.length), 1, 'empty diff does not overwrite clipboard');
	await page.evaluate(() => {
		delete navigator.clipboard;
		delete window.copyWrites;
		delete window.exportBefore;
		presets.apply('base', 'all');
	});
	await page.locator('.share-panel summary').click();
}

async function check(browser, viewport) {
	const page = await browser.newPage({viewport});
	const errors = [];
	page.on('pageerror', error => errors.push(error.message));
	await page.goto(pathToFileURL(path.resolve(__dirname, '../index.html')).href);
	await page.waitForFunction(() => gears.items.length && camera.width > 1);
	await checkPresetExport(page);
	assert.equal(await page.evaluate(() => gears.placement), 'dense');
	assert.equal(await page.locator('#gear-list button').count(), await page.evaluate(() => gears.items.length));
	await page.locator('#gear-list button').last().click();
	assert.equal(await page.locator('#gear-list button').last().getAttribute('aria-pressed'), 'true');
	assert.equal(await page.evaluate(() => input.selected.id), Number(await page.locator('#gear-list button').last().getAttribute('data-gear-id')));
	await page.locator('[data-panel="composition"]').click();
	await page.evaluate(() => { ink.fill(gears.items[0], tools.slots[0]); tools.addRandom(); });
	await page.selectOption('#setting-placement', 'classic');
	assert.deepEqual(await page.evaluate(() => [gears.placement, ink.surfaces.size, tools.sources.length, input.selected]), ['classic', 0, 0, null]);
	const first = await page.evaluate(() => gears.items.map(g => [g.x, g.y, g.r]));
	await page.selectOption('#setting-placement', 'dense');
	assert.notDeepEqual(await page.evaluate(() => gears.items.map(g => [g.x, g.y, g.r])), first);
	await page.locator('#setting-grouping').evaluate(el => { el.value = '1'; el.dispatchEvent(new Event('input', {bubbles: true})); });
	await page.waitForFunction(() => gears.grouping === 1 && gears.groups[0].members.length > 1);
	const link = await page.evaluate(() => share.url());
	assert.equal(await page.evaluate(link => share.load(link), link), true);
	assert.equal(await page.locator('#setting-placement').inputValue(), 'dense');
	assert.equal(await page.evaluate(() => share.load('#place=classic')), true);
	assert.equal(await page.locator('#setting-placement').inputValue(), 'classic');
	await page.locator('#preset-all').uncheck();
	const aligned = await page.evaluate(() => {
		const cBtn = $('preset-load-composition').getBoundingClientRect();
		const sBtn = $('preset-load-settings').getBoundingClientRect();
		const cTab = document.querySelector('[data-panel="composition"]').getBoundingClientRect();
		const sTab = document.querySelector('[data-panel="settings"]').getBoundingClientRect();
		return Math.abs(cBtn.left - cTab.left) <= 2 && Math.abs(sBtn.left - sTab.left) <= 2 && cBtn.bottom <= cTab.top;
	});
	assert.equal(aligned, true, 'partial preset load buttons align directly above Composition and Settings tabs');
	const seedBefore = await page.evaluate(() => gears.seed);
	await page.selectOption('#preset-select', 'color-swap');
	assert.equal(await page.evaluate(() => gears.seed), seedBefore, 'selecting preset with Load all unchecked waits for partial button');
	await page.locator('#preset-load-settings').click();
	assert.deepEqual(await page.evaluate(() => [gears.seed, ink.redistMode, ink.gearColor]), [seedBefore, 'swap', true]);
	await page.locator('#preset-all').check();
	await page.selectOption('#preset-select', 'base');
	assert.equal(await page.evaluate(() => gears.seed), 34821);
	await page.locator('[data-panel="settings"]').click();
	assert.equal(await page.locator('#setting-flow').getAttribute('max'), '0.4');
	assert.equal(await page.locator('#setting-fadeHalfLife').getAttribute('max'), '7');
	assert.equal(await page.locator('#setting-fadeRandomHalfLife').getAttribute('max'), '7');
	await page.locator('#random-settings').click();
	assert.equal(await page.evaluate(() => gears.seed), 34821, 'Random settings preserves current composition');
	await page.selectOption('#preset-select', 'base');
	await page.locator('[data-panel="settings"]').click();
	await page.locator('#glass-surface').uncheck();
	assert.equal(await page.evaluate(() => render.glass), false);
	await page.locator('#glass-surface').check();
	assert.equal(await page.evaluate(() => render.glass), true);
	assert.equal(await page.locator('#setting-recolorRate').isDisabled(), true, 'recolor controls wait for gear color');
	assert.equal(await page.locator('#setting-recolorRate').inputValue(), '0.25');
	await page.locator('#gear-color').check();
	await page.selectOption('#redist-mode', 'swap');
	assert.deepEqual(await page.evaluate(() => [ink.gearColor, ink.redistMode, $('setting-recolorRate').disabled, $('setting-transferRate').disabled]), [true, 'swap', false, false]);
	assert.equal(await page.evaluate(() => { tools.randomFill(); return gears.items.filter(item => item.tintStyle).length; }), Math.ceil(await page.evaluate(() => gears.items.length) / 2));
	await page.locator('#clear-gear-colors').click();
	assert.equal(await page.evaluate(() => gears.items.some(item => item.tint)), false);
	await page.locator('#gear-color').uncheck();
	await page.selectOption('#redist-mode', 'level');
	await page.locator('#profile-teeth').click();
	assert.equal(await page.evaluate(() => gears.activeProfile), 'teeth');
	await page.evaluate(() => {
		ink.fill(gears.items[0], tools.slots[0]);
		window.savedApplyProfile = gears.applyProfile;
		gears.applyProfile = () => { gears.applyPending = 'cycle'; };
	});
	await page.locator('#profile-sine').click();
	assert.deepEqual(await page.evaluate(() => [gears.activeProfile, gears.applyPending, ink.surfaces.size]), ['sine', false, 0]);
	await page.evaluate(() => { gears.applyProfile = window.savedApplyProfile; delete window.savedApplyProfile; });
	assert.equal(await page.getByRole('button', {name: 'Regenerate', exact: true}).count(), 0);
	await page.locator('#tool-fill').click();
	assert.equal(await page.evaluate(() => tools.active), 'fill');
	const colors = await page.evaluate(() => {
		sim.timeScale = 0;
		ink.reset();
		const bottom = gears.items[0], top = gears.items[1];
		bottom.x = top.x = 0; bottom.y = top.y = 0;
		gears.items = [bottom, top];
		camera.x = camera.y = 0;
		camera.scale = 1;
		input.selected = input.hovered = null;
		render.links = 'off'; render.notch = false;
		ink.fill(bottom, {rgb: [1, 0, 0]});
		const sample = glass => {
			render.glass = glass;
			render.draw();
			return render.context.getImageData(Math.round(camera.width * camera.pixelRatio / 2), Math.round(camera.height * camera.pixelRatio / 2), 1, 1).data[0];
		};
		return [sample(true), sample(false)];
	});
	assert.ok(colors[0] > colors[1] + 20, `solid surface hides lower ink: ${colors}`);
	assert.deepEqual(errors, []);
	await page.close();
}

(async () => {
	const executablePath = process.env.CHROMIUM_PATH || undefined;
	const browser = await chromium.launch({headless: true, executablePath, args: ['--no-sandbox', '--disable-dev-shm-usage']});
	try {
		await check(browser, {width: 1440, height: 960});
		await check(browser, {width: 390, height: 844});
		console.log('workspace_desktop=pass workspace_mobile=pass');
	} finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
