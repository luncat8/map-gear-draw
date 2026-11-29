// owns: real-browser startup and settings regression checks
// edit for: file/HTTP boot, responsive layout and control behavior
const {chromium} = require('playwright');
const assert = require('node:assert/strict');
const {pathToFileURL} = require('node:url');
const path = require('node:path');

async function snapshot(page) {
	return page.evaluate(() => gears.items.map(({x, y, r, omega, parent}) => ({x, y, r, omega, parent})));
}

async function range(page, key, value) {
	await page.locator(`#setting-${key}`).evaluate((input, value) => {
		input.value = value;
		input.dispatchEvent(new Event('input', {bubbles: true}));
	}, value);
}

async function checkPage(browser, url, mobile) {
	const page = await browser.newPage({viewport: mobile ? {width: 390, height: 844} : {width: 1440, height: 960}, deviceScaleFactor: 2});
	const errors = [];
	page.on('pageerror', error => errors.push(error.message));
	await page.goto(url);
	await page.waitForFunction(() => typeof gears !== 'undefined' && gears.items.length > 0);
	await page.waitForFunction(() => {
		const canvas = document.getElementById('gear-canvas');
		return canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height).data.some((value, index) => index % 4 === 3 && value > 0);
	});
	await page.locator('#pause-motion').click();
	assert.equal(await page.locator('#pause-motion').getAttribute('aria-pressed'), 'true');
	const original = await snapshot(page);
	await page.getByRole('button', {name: 'Regenerate'}).click();
	assert.deepEqual(await snapshot(page), original, 'regenerate with unchanged seed reproduces the scene');
	await range(page, 'grouping', 1);
	assert.notDeepEqual(await snapshot(page), original, 'structural change updates the scene immediately');
	const afterGrouping = await snapshot(page);
	await page.getByRole('button', {name: 'Regenerate'}).click();
	assert.deepEqual(await snapshot(page), afterGrouping, 'explicit regenerate with unchanged seed keeps the same scene');
	const seed = await page.locator('#composition-seed').inputValue();
	await page.locator('#new-seed').click();
	assert.notEqual(await page.locator('#composition-seed').inputValue(), seed);
	await page.locator('#setting-glass').uncheck();
	await page.locator('#setting-notch').uncheck();
	await page.selectOption('#setting-links', 'rims+axes');
	await page.selectOption('#setting-toneMap', 'reinhard');
	await page.selectOption('#setting-redistMode', 'level');
	await range(page, 'transferRate', 0.7);
	await range(page, 'fadeHalfLife', 4);
	await page.waitForFunction(() => !render.glass && !render.notch && render.links === 'rims+axes' && render.toneMap === 'reinhard' && ink.redistMode === 'level');
	await range(page, 'fadeHalfLife', 0);
	await page.selectOption('#setting-redistMode', 'empty');
	await page.selectOption('#setting-toneMap', 'hue');
	for (const key of ['countConnected', 'countConcentric', 'countOverlapped']) await range(page, key, 0);
	await page.getByRole('button', {name: 'Regenerate'}).click();
	assert.equal(await page.locator('#empty-scene').isVisible(), true);
	await page.locator('#fit-view').click();
	assert.equal(await page.evaluate(() => Number.isFinite(camera.scale)), true);
	await range(page, 'countConnected', 5);
	await page.getByRole('button', {name: 'Regenerate'}).click();
	assert.equal(await page.locator('#empty-scene').isVisible(), false);
	await range(page, 'timeScale', 2);
	const angle = await page.evaluate(() => gears.items[0].angle);
	await page.waitForFunction(before => gears.items[0].angle !== before, angle);
	await page.locator('#pause-motion').click();
	const paused = await page.evaluate(() => gears.items[0].angle);
	await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
	assert.equal(await page.evaluate(() => gears.items[0].angle), paused);
	const omegaBefore = await page.evaluate(() => gears.items.map(item => item.omega));
	const poseBefore = await page.evaluate(() => JSON.stringify(gears.items.map(item => [item.x, item.y, item.angle])));
	await range(page, 'speedAvg', 1.5);
	const omegaAfter = await page.evaluate(() => gears.items.map(item => item.omega));
	const poseAfter = await page.evaluate(() => JSON.stringify(gears.items.map(item => [item.x, item.y, item.angle])));
	assert.notDeepEqual(omegaAfter, omegaBefore, 'speed change must update omegas');
	assert.equal(poseAfter, poseBefore, 'speed change must not regenerate the scene');
	await page.setViewportSize(mobile ? {width: 360, height: 740} : {width: 1100, height: 720});
	await page.waitForFunction(() => camera.width === document.getElementById('gear-canvas').getBoundingClientRect().width);
	assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
	assert.equal(await page.evaluate(() => gears.items.every(item => camera.screenX(item.x - item.r) >= 0 && camera.screenX(item.x + item.r) <= camera.width && camera.screenY(item.y - item.r) >= 0 && camera.screenY(item.y + item.r) <= camera.height)), true);
	assert.equal(await page.evaluate(() => tools.active === 'brush'), true);
	await page.getByRole('button', {name: 'Living', exact: true}).click();
	assert.equal(await page.evaluate(() => tools.active === 'living'), true);
	assert.equal(await page.locator('#tool-edit-target').textContent(), 'New Living defaults');
	await page.getByRole('button', {name: 'Fill', exact: true}).click();
	assert.equal(await page.evaluate(() => tools.active === 'fill'), true);
	await page.getByRole('button', {name: 'Move', exact: true}).click();
	assert.equal(await page.evaluate(() => tools.active === 'move'), true);
	await page.getByRole('button', {name: 'Brush', exact: true}).click();
	assert.equal(await page.evaluate(() => tools.active === 'brush'), true);
	await page.getByRole('button', {name: 'Add random Living'}).click();
	assert.equal(await page.evaluate(() => tools.sources.length > 0), true);
	await page.getByRole('button', {name: 'Random palette fill'}).click();
	assert.equal(await page.evaluate(() => ink.mass() > 0), true);
	assert.equal(await page.locator('button').evaluateAll(buttons => buttons.every(button => button.getBoundingClientRect().height >= 24)), true);
	assert.deepEqual(errors, []);
	await page.close();
}

async function run() {
	const browser = await chromium.launch({
		headless: true, executablePath: process.env.CHROMIUM_PATH || undefined,
		args: ['--no-sandbox', '--disable-dev-shm-usage']
	});
	try {
		const file = pathToFileURL(path.resolve(__dirname, '../index.html')).href;
		await checkPage(browser, file, false);
		await checkPage(browser, file, true);
		if (process.env.PREVIEW_URL) await checkPage(browser, process.env.PREVIEW_URL, false);
		console.log(`file_desktop=pass file_mobile=pass http=${process.env.PREVIEW_URL ? 'pass' : 'not_run'}`);
	} finally { await browser.close(); }
}

run().catch(error => { console.error(error); process.exitCode = 1; });
