// owns: direct manipulation browser checks for Atelier brush shape studies
// edit for: handle dragging, precision keys, pencil/undo and responsive input
const {chromium} = require('playwright');
const {pathToFileURL} = require('node:url');
const path = require('node:path');
const assert = require('node:assert/strict');

async function drag(page, locator, dx, dy) {
	await locator.scrollIntoViewIfNeeded();
	const rect = await locator.boundingBox();
	const x = rect.x + rect.width / 2; const y = rect.y + rect.height / 2;
	await page.mouse.move(x, y); await page.mouse.down();
	await page.mouse.move(x + dx, y + dy, {steps: 6}); await page.mouse.up();
}

async function check(browser, url, width) {
	const page = await browser.newPage({viewport: {width, height: 1000}, acceptDownloads: true});
	const errors = []; page.on('pageerror', error => errors.push(error.message));
	await page.goto(url);
	await page.waitForFunction(() => typeof shapeGraph !== 'undefined' && labStage.width > 0);
	await page.locator('#pause-stage').click();
	assert.equal(await page.locator('.shape-section input, .shape-section select').count(), 0);
	assert.equal(await page.locator('.brush-slot').count(), 6);
	await drag(page, page.locator('[data-kind=point][data-index="0"][data-edge=start] .handle-dot'), 0, -20);
	assert.ok(await page.evaluate(() => labCurrentBrush().timeline.segments[0].sizeStart > 15));
	const end = page.locator('[data-kind=length]');
	await end.focus(); await page.keyboard.press('Shift+ArrowRight'); await page.keyboard.press('Alt+ArrowRight');
	assert.equal(await page.evaluate(() => brushLabModel.duration(labCurrentBrush())), 1301);
	assert.equal(await end.getAttribute('aria-valuenow'), '1301');
	await drag(page, end, -12, 0);
	assert.ok(await page.evaluate(() => brushLabModel.duration(labCurrentBrush()) < 1301));
	const initial = await page.evaluate(() => labCurrentBrush().timeline.segments[0].duration);
	await drag(page, page.locator('[data-kind=boundary][data-index="0"] .handle-dot'), 12, 0);
	assert.ok(await page.evaluate(initial => labCurrentBrush().timeline.segments[0].duration > initial, initial));
	const ramp = await page.evaluate(() => JSON.stringify(labCurrentBrush().timeline));
	await page.locator('button[data-study=envelope]').click();
	const handle = page.locator('[data-kind=point][data-index="0"][data-edge=end]');
	await handle.focus(); await page.keyboard.press('ArrowUp'); await page.keyboard.press('Alt+ArrowRight');
	assert.deepEqual(await page.evaluate(() => [labCurrentBrush().timeline.segments[0].sizeEnd, labCurrentBrush().timeline.segments[1].sizeStart, labCurrentBrush().timeline.segments[0].duration]), [81, 81, 401]);
	await page.locator('#add-shape').click();
	assert.equal(await page.evaluate(() => labCurrentBrush().timeline.segments.length), 5);
	await page.locator('button[data-study=ramps]').click();
	assert.equal(await page.evaluate(() => JSON.stringify(labCurrentBrush().timeline)), ramp, 'study edits survive switching');
	await page.locator('button[data-study=pencil]').click();
	await page.locator('#shape-colors [data-color="4"]').click();
	const before = await page.evaluate(() => JSON.stringify(labCurrentBrush().timeline));
	await page.locator('#shape-plot').scrollIntoViewIfNeeded();
	const bounds = await page.locator('#shape-plot').boundingBox();
	const x = value => bounds.x + value / 600 * bounds.width;
	const y = value => bounds.y + value / 330 * bounds.height;
	await page.mouse.move(x(60), y(190)); await page.mouse.down();
	await page.mouse.move(x(420), y(70), {steps: 10}); await page.mouse.up();
	assert.notEqual(await page.evaluate(() => JSON.stringify(labCurrentBrush().timeline)), before);
	assert.ok(await page.evaluate(() => labCurrentBrush().timeline.segments.filter(segment => segment.color === 4).length > 3));
	await page.locator('#undo-shape').click();
	assert.equal(await page.evaluate(() => JSON.stringify(labCurrentBrush().timeline)), before, 'one undo restores the whole pencil stroke');
	await page.locator('#pencil-mode').click();
	assert.equal(await page.locator('#pencil-mode').textContent(), '↗ Refine');
	await page.locator('[data-kind=point][data-index="0"][data-edge=start]').focus();
	await page.keyboard.press('ArrowUp');
	assert.equal(await page.evaluate(() => labCurrentBrush().timeline.segments[0].sizeStart), 16);
	for (const study of ['ramps', 'envelope', 'pencil']) {
		await page.locator(`button[data-study=${study}]`).click();
		assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
	}
	const downloadEvent = page.waitForEvent('download'); await page.locator('#export-brushes').click();
	assert.equal((await downloadEvent).suggestedFilename(), 'brush-shapes.json');
	assert.deepEqual(errors, []);
	console.log(`brush_shapes_width_${width}=pass protocol=${new URL(url).protocol}`);
	await page.close();
}

async function run() {
	const browser = await chromium.launch({executablePath: process.env.CHROMIUM_PATH || undefined, headless: true, args: ['--no-sandbox', '--disable-dev-shm-usage']});
	try {
		const file = pathToFileURL(path.resolve(__dirname, '../prototypes/brush-shapes/index.html')).href;
		await check(browser, file, 1440); await check(browser, file, 390);
		if (process.env.BRUSH_SHAPES_URL) await check(browser, process.env.BRUSH_SHAPES_URL, 1440);
		const page = await browser.newPage({viewport: {width: 390, height: 900}, hasTouch: true, isMobile: true, reducedMotion: 'reduce'});
		await page.goto(file);
		assert.equal(await page.evaluate(() => labSession.paused), true);
		const handle = page.locator('[data-kind=point][data-index="0"][data-edge=start] .handle-dot');
		await handle.scrollIntoViewIfNeeded(); const rect = await handle.boundingBox();
		const client = await page.context().newCDPSession(page);
		const x = rect.x + rect.width / 2; const y = rect.y + rect.height / 2;
		await client.send('Input.dispatchTouchEvent', {type: 'touchStart', touchPoints: [{x, y}]});
		await client.send('Input.dispatchTouchEvent', {type: 'touchMove', touchPoints: [{x, y: y - 20}]});
		await client.send('Input.dispatchTouchEvent', {type: 'touchEnd', touchPoints: []});
		assert.ok(await page.evaluate(() => labCurrentBrush().timeline.segments[0].sizeStart > 15));
		console.log('brush_shapes_touch_drag=pass reduced_motion=pass');
		await page.close();
	} finally { await browser.close(); }
}
run().catch(error => { console.error(error); process.exitCode = 1; });
