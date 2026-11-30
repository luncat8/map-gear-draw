// owns: standalone brush lab browser validation
// edit for: design switching, timeline input, shared editing and responsive checks
const {chromium} = require('playwright');
const assert = require('node:assert/strict');
const {pathToFileURL} = require('node:url');
const path = require('node:path');

async function setValue(page, id, value, type = 'input') {
	await page.locator('#' + id).evaluate((input, data) => {
		input.value = data.value;
		input.dispatchEvent(new Event(data.type, {bubbles: true}));
	}, {value: String(value), type});
}

async function check(page, url, mobile) {
	const errors = [];
	page.on('pageerror', error => errors.push(error.message));
	await page.goto(url);
	await page.waitForFunction(() => typeof labSession !== 'undefined' && labStage.width > 0);
	assert.equal(await page.locator('.brush-slot').count(), 6);
	assert.equal(await page.locator('.palette-color').count(), 6);
	await page.locator('#pause-stage').click();
	assert.equal(await page.evaluate(() => labSession.paused), true);
	await setValue(page, 'brush-size', 77);
	assert.equal(await page.evaluate(() => labSession.data.brushes[0].size), 77);
	await setValue(page, 'zone-duration', 600, 'change');
	assert.equal(await page.locator('#loop-duration').inputValue(), '1400');
	await setValue(page, 'zone-duration', 400, 'change');
	const boundary = page.locator('.timeline-handle').first();
	await boundary.focus();
	await page.keyboard.press('ArrowRight');
	assert.equal(await page.locator('#zone-duration').inputValue(), '410');
	await page.keyboard.press('Shift+ArrowRight');
	assert.equal(await page.locator('#zone-duration').inputValue(), '510');
	assert.equal(await page.locator('#loop-duration').inputValue(), '1200');
	const box = await boundary.boundingBox();
	await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
	await page.mouse.down();
	await page.mouse.move(box.x + box.width / 2 + 25, box.y + box.height / 2, {steps: 4});
	await page.mouse.up();
	assert.ok(Number(await page.locator('#zone-duration').inputValue()) > 510);
	assert.equal(await page.locator('#loop-duration').inputValue(), '1200');
	await page.locator('#split-zone').click();
	assert.equal(await page.locator('.zone').count(), 3);
	await page.locator('#zone-color').selectOption('4');
	assert.equal(await page.evaluate(() => labSession.data.brushes[0].timeline.segments[1].color), 4);
	await page.locator('#remove-zone').click();
	assert.equal(await page.locator('.zone').count(), 2);
	await page.locator('#animation-enabled').uncheck();
	await page.locator('.palette-color').first().evaluate(input => {
		input.value = '#123456';
		input.dispatchEvent(new Event('input', {bubbles: true}));
	});
	assert.equal(await page.evaluate(() => labSession.data.palette[0]), '#123456');
	for (const design of ['console', 'folio', 'atelier']) {
		await page.locator(`[data-design-choice="${design}"]`).click();
		assert.equal(await page.locator('body').getAttribute('data-design'), design);
		assert.equal(await page.locator('#brush-size').inputValue(), '77');
		await page.waitForTimeout(80);
		assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), design + ' fits viewport');
		await page.locator('#brush-size').scrollIntoViewIfNeeded();
		assert.ok(await page.locator('#brush-size').isVisible());
	}
	await page.locator('#living-mode').click();
	const point = await page.evaluate(() => {
		const rect = labStage.canvas.getBoundingClientRect();
		const gear = labStage.gears[0];
		return {x: rect.left + gear.x, y: rect.top + gear.y};
	});
	const before = await page.evaluate(() => labStage.sources.length);
	await page.mouse.click(point.x, point.y);
	assert.equal(await page.evaluate(() => labStage.sources.length), before + 1);
	assert.equal(await page.evaluate(() => labStage.sources.at(-1).brushId), 1);
	await setValue(page, 'brush-size', 84);
	assert.equal(await page.evaluate(() => {
		const source = labStage.sources.at(-1);
		return labSession.data.brushes.find(brush => brush.id === source.brushId).size;
	}), 84);
	await page.locator('#remove-sources').click();
	assert.equal(await page.evaluate(() => labStage.sources.length), 0);
	await page.locator('#clear-stage').click();
	await page.locator('#manual-mode').click();
	await page.locator('#lab-canvas').scrollIntoViewIfNeeded();
	const paintPoint = await page.evaluate(() => {
		const rect = labStage.canvas.getBoundingClientRect();
		return {x: rect.left + labStage.gears[0].x, y: rect.top + labStage.gears[0].y};
	});
	await page.mouse.click(paintPoint.x, paintPoint.y);
	assert.ok(await page.evaluate(() => labStage.gears[0].ctx.getImageData(250, 250, 10, 10).data.some((value, index) => index % 4 === 3 && value > 0)), 'manual brush paints the same preset');
	await page.locator('#animation-enabled').check();
	await page.locator('.zone').first().click();
	await page.locator('#zone-color').selectOption('off');
	await page.evaluate(() => { labSession.elapsed = 0; });
	await page.locator('#clear-stage').click();
	await page.locator('#lab-canvas').scrollIntoViewIfNeeded();
	await page.mouse.click(paintPoint.x, paintPoint.y);
	assert.equal(await page.evaluate(() => labStage.gears[0].ctx.getImageData(250, 250, 10, 10).data.some((value, index) => index % 4 === 3 && value > 0)), false, 'off zone gates manual painting');
	const downloadEvent = page.waitForEvent('download');
	await page.locator('#export-brushes').click();
	const download = await downloadEvent;
	assert.equal(download.suggestedFilename(), 'map-gears-brushes.json');
	assert.deepEqual(errors, []);
	console.log(`brush_lab_${mobile ? 'mobile' : 'desktop'}=pass protocol=${new URL(url).protocol}`);
}

async function run() {
	const browser = await chromium.launch({headless: true, executablePath: process.env.CHROMIUM_PATH || undefined, args: ['--no-sandbox', '--disable-dev-shm-usage']});
	try {
		const file = pathToFileURL(path.resolve(__dirname, '../prototypes/brush-lab/index.html')).href;
		for (const width of [1440, 390]) {
			const page = await browser.newPage({viewport: {width, height: 1000}, acceptDownloads: true});
			await check(page, file, width < 600);
			await page.close();
		}
		if (process.env.BRUSH_LAB_URL) {
			const page = await browser.newPage({viewport: {width: 1440, height: 1000}, acceptDownloads: true});
			await check(page, process.env.BRUSH_LAB_URL, false);
			await page.close();
		}
		const page = await browser.newPage({viewport: {width: 390, height: 844}, hasTouch: true, isMobile: true, reducedMotion: 'reduce'});
		await page.goto(file);
		assert.equal(await page.evaluate(() => labSession.paused), true);
		await page.locator('#living-mode').tap();
		await page.locator('#lab-canvas').scrollIntoViewIfNeeded();
		const point = await page.evaluate(() => {
			const rect = labStage.canvas.getBoundingClientRect();
			return {x: rect.left + labStage.gears[0].x, y: rect.top + labStage.gears[0].y};
		});
		await page.touchscreen.tap(point.x, point.y);
		assert.equal(await page.evaluate(() => labStage.sources.length), 4);
		await page.close();
		console.log('brush_lab_touch=pass reduced_motion=pass');
	} finally { await browser.close(); }
}

run().catch(error => { console.error(error); process.exitCode = 1; });
