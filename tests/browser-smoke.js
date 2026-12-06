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

async function checkShare(browser, url) {
	const page = await browser.newPage({viewport: {width: 1440, height: 960}});
	const errors = [];
	page.on('pageerror', error => errors.push(error.message));
	await page.goto(url);
	await page.waitForFunction(() => gears.items.length > 0);
	const link = await page.evaluate(() => {
		sim.timeScale = 0;
		gears.configure('profile', 'teeth');
		gears.configure('toothModule', 8);
		gears.configure('toothAngle', 55);
		gui.regenerate();
		gears.configure('profile', 'sine');
		gears.configure('toothModule', 10);
		gears.randomizePositions();
		gears.randomizeSpeeds();
		gears.setSpeed(gears.groups[0].members[gears.groups[0].members.length - 1], 0.2);
		tools.palette[0] = '#123456';
		tools.slots[0].size = 41.234567;
		tools.slots[0].animate = false;
		const first = toolsCreateSource(gears.items[0].x + 10, gears.items[0].y, gears.items[0]);
		first.size = 23.456789;
		first.color = '#abcdef';
		const second = toolsCreateSource(gears.items[1].x, gears.items[1].y, null);
		second.size = 76.54321;
		second.timeline.segments[0].color = null;
		tools.elapsed = 1234.5;
		camera.x = 123.456;
		camera.y = -78.9;
		camera.scale = 0.73;
		ink.fill(gears.items[0], tools.slots[0]);
		return share.url();
	});
	const expected = await page.evaluate(() => share.snapshot());
	assert.equal(expected.settings.tools.elapsed, undefined, 'elapsed time is excluded from shared state');
	assert.equal(expected.gears.profile, 'teeth');
	assert.equal(expected.gears.toothAngle, 55);
	assert.equal(expected.settings.gears.profile, 'sine');
	assert.ok(link.includes('#'));
	assert.equal(link.includes('#s='), false);
	assert.equal(await page.evaluate(link => share.load(link), link), true);
	assert.equal(await page.evaluate(() => tools.elapsed), 0, 'loading resets brush timeline elapsed to initial state');
	assert.deepEqual(await page.evaluate(() => share.snapshot()), expected);
	assert.equal(await page.evaluate(() => gears.edges.every(edge => edge.kind !== 'connected' || Math.abs(gears.phaseError(edge.a, edge.b)) < 1e-8)), true);
	assert.equal(await page.locator('#brush-swatches .brush-swatch').first().getAttribute('aria-label'), 'Set ink color #123456');
	assert.equal(await page.evaluate(() => ink.surfaces.size), 0);
	assert.equal(await page.evaluate(link => share.load(link), link), true);
	assert.deepEqual(await page.evaluate(() => share.snapshot()), expected);
	assert.equal(await page.evaluate(() => tools.sources.length), 2);
	assert.equal(await page.locator('#pause-motion').getAttribute('aria-pressed'), 'true');
	assert.equal(await page.evaluate(() => tools.paletteRgb[0][0].toFixed(3)), (0x12 / 255).toFixed(3));
	await page.evaluate(() => { tools.autoFlow = false; tools.step(0.1); });
	assert.ok(await page.evaluate(() => ink.surfaces.size > 0), 'restored sources resume painting');
	assert.equal(await page.evaluate(link => share.load(link), link), true);
	const invalid = await page.evaluate(() => {
		const data = share.snapshot();
		data.gears.items[0].parent = data.gears.items[0].id;
		data.gears.items[0].kind = 'connected';
		const raw = btoa(JSON.stringify(data.gears)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
		return `#g=${raw}`;
	});
	assert.equal(await page.evaluate(value => share.load(value), invalid), false);
	const badPhase = await page.evaluate(() => {
		const data = share.snapshot();
		const connected = data.gears.items.find(item => item.kind === 'connected');
		connected.angle += Math.PI / connected.teeth;
		const raw = btoa(JSON.stringify(data.gears)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
		return `#profile=teeth&angle=55&g=${raw}`;
	});
	assert.equal(await page.evaluate(value => share.load(value), badPhase), false, 'slipped tooth phase is rejected');
	assert.deepEqual(await page.evaluate(() => share.snapshot()), expected);
	const bootPage = await browser.newPage({viewport: {width: 1440, height: 960}});
	bootPage.on('pageerror', error => errors.push(error.message));
	await bootPage.goto(link);
	await bootPage.waitForFunction(() => sim.timeScale === 0 && tools.sources.length === 2);
	await bootPage.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
	assert.deepEqual(await bootPage.evaluate(() => share.snapshot()), expected, 'cold boot restores the saved toothed scene and camera');
	assert.equal(await bootPage.evaluate(() => ink.surfaces.size), 0);
	await bootPage.close();
	await page.locator('.share-panel summary').click();
	await page.locator('#share-url').fill('invalid');
	await page.getByRole('button', {name: 'Load link'}).click();
	assert.match(await page.locator('#share-status').textContent(), /Invalid/);
	await page.locator('#share-url').fill(link);
	await page.getByRole('button', {name: 'Load link'}).click();
	assert.match(await page.locator('#share-status').textContent(), /loaded/);
	assert.deepEqual(await page.evaluate(() => share.snapshot()), expected);
	await page.getByRole('button', {name: 'Copy link'}).click();
	assert.ok((await page.locator('#share-url').inputValue()).includes('#'));
	assert.ok((await page.evaluate(() => location.hash)).length > 1);
	const emptyLink = await page.evaluate(() => {
		for (const key of ['countConnected', 'countConcentric', 'countOverlapped']) gears.configure(key, 0);
		gui.regenerate();
		return share.url();
	});
	const emptyPage = await browser.newPage({viewport: {width: 1440, height: 960}});
	emptyPage.on('pageerror', error => errors.push(error.message));
	await emptyPage.goto(emptyLink);
	await emptyPage.waitForFunction(() => sim.timeScale === 0);
	assert.equal(await emptyPage.evaluate(() => gears.items.length), 0, 'empty scenes round-trip');
	assert.equal(await emptyPage.locator('#empty-scene').isVisible(), true);
	await emptyPage.close();
	assert.deepEqual(errors, []);
	await page.close();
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
	await page.locator('[data-panel="settings"]').click();
	await page.locator('#pause-motion').dispatchEvent('click');
	assert.equal(await page.locator('#pause-motion').getAttribute('aria-pressed'), 'true');
	const original = await snapshot(page);
	await page.locator('[data-panel="composition"]').click();
	await range(page, 'grouping', 1);
	await page.waitForTimeout(300);
	assert.notDeepEqual(await snapshot(page), original, 'structural change updates the scene automatically');
	const afterGrouping = await snapshot(page);
	await page.evaluate(() => gui.regenerate());
	assert.deepEqual(await snapshot(page), afterGrouping, 'unchanged seed reproduces the scene');
	await page.locator('[data-panel="settings"]').click();
	assert.equal(await page.locator('#setting-toothModule').isDisabled(), true);
	assert.equal(await page.locator('#setting-toothAngle').getAttribute('max'), '60');
	await page.evaluate(() => ink.fill(gears.items[0], tools.slots[0]));
	await page.locator('#profile-teeth').click();
	assert.equal(await page.evaluate(() => gears.activeProfile), 'teeth');
	assert.equal(await page.locator('#setting-toothModule').isDisabled(), false);
	await range(page, 'toothModule', 8);
	await range(page, 'toothAngle', 22);
	await page.waitForTimeout(200);
	assert.equal(await page.evaluate(() => gears.activeModule), 8);
	if (!mobile) assert.match(await page.locator('#mode-label').textContent(), /TEETH/);
	for (const profile of ['triangles', 'sine', 'flat']) {
		await page.locator(`#profile-${profile}`).click();
		assert.equal(await page.evaluate(() => gears.activeProfile), profile);
	}
	await page.locator('[data-panel="composition"]').click();
	const seed = await page.locator('#composition-seed').inputValue();
	await page.locator('#new-seed').click();
	assert.notEqual(await page.locator('#composition-seed').inputValue(), seed);
	await page.locator('[data-panel="settings"]').click();
	await page.locator('#glass-surface').uncheck();
	await page.locator('#rotation-marks').uncheck();
	await page.selectOption('#connection-style', 'rims+axes');
	await page.selectOption('#setting-toneMap', 'reinhard');
	await range(page, 'exposure', 2);
	await page.waitForFunction(() => !render.glass && !render.notch && render.links === 'rims+axes' && render.toneMap === 'reinhard' && render.exposure === 2);
	await page.selectOption('#setting-toneMap', 'clamp');
	assert.equal(await page.locator('#setting-exposure').isDisabled(), true);
	await page.selectOption('#setting-toneMap', 'hue');
	assert.equal(await page.locator('#setting-exposure').isDisabled(), false);
	await page.evaluate(() => presets.apply('hdr-pop'));
	assert.equal(await page.locator('#setting-paintCeiling').inputValue(), '4', 'preset apply syncs the paint ceiling slider');
	assert.equal(await page.locator('#setting-toneMap').inputValue(), 'reinhard');
	assert.equal(await page.evaluate(() => presets.selected), 'base', 'apply does not move the preset bar');
	await page.evaluate(() => presets.apply('base', 'all'));
	await page.locator('[data-panel="composition"]').click();
	for (const key of ['countConnected', 'countConcentric', 'countOverlapped']) await range(page, key, 0);
	await page.waitForTimeout(300);
	assert.equal(await page.locator('#empty-scene').isVisible(), true);
	await page.locator('#fit-view').click();
	assert.equal(await page.evaluate(() => Number.isFinite(camera.scale)), true);
	await range(page, 'countConnected', 5);
	await page.waitForTimeout(300);
	assert.equal(await page.locator('#empty-scene').isVisible(), false);
	await page.locator('[data-panel="settings"]').click();
	await range(page, 'timeScale', 2);
	const angle = await page.evaluate(() => gears.items[0].angle);
	await page.waitForFunction(before => gears.items[0].angle !== before, angle);
	await page.locator('#pause-motion').dispatchEvent('click');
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
	await page.locator('[data-panel="tools"]').click();
	// compact brush editor: swatch paints the selected element, plot points drag, loop toggles
	assert.ok(await page.locator('#brush-plot polygon.size-element').count() >= 2, 'the slot envelope renders');
	await page.locator('#brush-swatches .brush-swatch').nth(1).click();
	assert.equal(await page.evaluate(() => tools.slots[tools.slot].timeline.segments[0].color), 1);
	assert.equal(await page.locator('#brush-swatches .brush-swatch').nth(1).getAttribute('aria-pressed'), 'true');
	const sizeBefore = await page.evaluate(() => tools.slots[tools.slot].timeline.segments[0].sizeEnd);
	const handle = page.locator('#brush-plot [data-kind="point"][data-edge="end"][data-index="0"]');
	const box = await handle.boundingBox();
	await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
	await page.mouse.down();
	await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2 - 60, {steps: 4});
	await page.mouse.up();
	const sizeAfter = await page.evaluate(() => tools.slots[tools.slot].timeline.segments[0].sizeEnd);
	assert.ok(sizeAfter > sizeBefore, 'dragging a point up grows the element');
	assert.equal(await page.evaluate(() => tools.slots[tools.slot].timeline.segments[1].sizeStart), sizeAfter, 'envelope points stay joined');
	await page.locator('#undo-shape').click();
	assert.equal(await page.evaluate(() => tools.slots[tools.slot].timeline.segments[0].sizeEnd), sizeBefore, 'undo restores the shape');
	await page.locator('#brush-animate').uncheck();
	assert.equal(await page.evaluate(() => tools.slots[tools.slot].animate), false);
	assert.equal(await page.locator('#envelope-panel').isVisible(), false, 'a static brush hides the envelope editor');
	assert.equal(await page.locator('#brush-color-row').isVisible(), true, 'a static brush shows the ink picker');
	await page.locator('#brush-swatches .brush-swatch').nth(2).click();
	assert.equal(await page.evaluate(() => tools.slots[tools.slot].color), await page.evaluate(() => tools.palette[2]));
	assert.equal(await page.locator('#brush-color').inputValue(), await page.evaluate(() => tools.palette[2]));
	assert.equal(await page.locator('#brush-swatches .brush-swatch').nth(2).getAttribute('aria-pressed'), 'true', 'the picked circle reads as the active ink color');
	await page.locator('#brush-animate').check();
	assert.equal(await page.evaluate(() => tools.slots[tools.slot].animate), true);
	assert.equal(await page.locator('#envelope-panel').isVisible(), true, 'an animated brush shows the envelope editor again');
	assert.equal(await page.locator('#brush-color-row').isVisible(), false, 'an animated brush hides the ink picker');
	// brush slots: six chips, a click re-targets the editor, reroll replaces the presets
	assert.equal(await page.locator('#brush-slots .brush-slot').count(), 6);
	await page.locator('#brush-slots .brush-slot').nth(2).click();
	assert.equal(await page.evaluate(() => tools.slot), 2);
	assert.equal(await page.evaluate(() => tools.editor() === tools.slots[2]), true, 'the slot is the editor brush');
	const slotBefore = await page.evaluate(() => tools.slots[0]);
	await page.locator('#random-slots').click();
	assert.notEqual(await page.evaluate(() => tools.slots[0]), slotBefore, 'reroll replaces slot presets');
	assert.equal(await page.locator('#brush-slots .brush-slot').nth(2).getAttribute('aria-pressed'), 'true');
	await page.setViewportSize(mobile ? {width: 360, height: 740} : {width: 1100, height: 720});
	await page.waitForFunction(() => camera.width === document.getElementById('gear-canvas').getBoundingClientRect().width);
	assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
	assert.equal(await page.evaluate(() => gears.items.every(item => camera.screenX(item.x - item.r) >= 0 && camera.screenX(item.x + item.r) <= camera.width && camera.screenY(item.y - item.r) >= 0 && camera.screenY(item.y + item.r) <= camera.height)), true);
	assert.equal(await page.locator('button').evaluateAll(buttons => buttons.filter(button => button.getClientRects().length).every(button => button.getBoundingClientRect().height >= 24)), true);
	assert.deepEqual(errors, []);
	await page.close();
}

async function checkPainting(browser, url, mobile) {
	const page = await browser.newPage({viewport: mobile ? {width: 390, height: 844} : {width: 1440, height: 960}, deviceScaleFactor: 1});
	const errors = [];
	page.on('pageerror', error => errors.push(error.message));
	await page.goto(url);
	await page.waitForFunction(() => gears.items.length > 0 && camera.width > 1);
	await page.locator('#pause-motion').dispatchEvent('click');
	await page.locator('#gear-canvas').scrollIntoViewIfNeeded();
	const point = await page.evaluate(() => {
		const item = gears.items[gears.items.length - 1];
		const rect = document.getElementById('gear-canvas').getBoundingClientRect();
		return {x: rect.left + camera.screenX(item.x), y: rect.top + camera.screenY(item.y), id: item.id};
	});
	await page.mouse.move(point.x, point.y);
	assert.equal(await page.evaluate(() => ink.surfaces.size), 0, 'hover does not paint');
	await page.waitForTimeout(200);
	await page.mouse.click(point.x, point.y);
	assert.equal(await page.evaluate(() => ink.surfaces.size), 1, 'click paints while paused');
	const first = await page.evaluate(() => {
		const item = input.hovered;
		return {id: item.id, sum: ink.surfaces.get(item).data.reduce((a, b) => a + b, 0)};
	});
	assert.equal(first.id, point.id, 'topmost gear receives paint');
	assert.ok(first.sum > 0);
	const pixel = await page.evaluate(() => {
		const image = ink.image(input.hovered);
		return image.getContext('2d').getImageData(80, 80, 1, 1).data[3];
	});
	assert.ok(pixel > 0, 'paint produces a visible texture');
	await page.mouse.move(point.x, point.y);
	await page.mouse.down();
	await page.mouse.move(point.x + 3, point.y, {steps: 1});
	await page.mouse.up();
	assert.ok(await page.evaluate(() => ink.surfaces.get(input.hovered).data.reduce((a, b) => a + b, 0)) > first.sum, 'drag adds ink');
	await page.locator('#tool-fill').click();
	await page.locator('#gear-canvas').scrollIntoViewIfNeeded();
	const fillPoint = await page.evaluate(id => {
		const item = gears.items.find(gear => gear.id === id);
		const rect = document.getElementById('gear-canvas').getBoundingClientRect();
		return {x: rect.left + camera.screenX(item.x), y: rect.top + camera.screenY(item.y)};
	}, point.id);
	await page.mouse.move(fillPoint.x, fillPoint.y);
	await page.waitForTimeout(200);
	await page.mouse.click(fillPoint.x, fillPoint.y);
	assert.equal(await page.locator('#tool-fill').getAttribute('aria-pressed'), 'true');
	assert.ok(await page.evaluate(() => ink.surfaces.get(input.hovered).data.reduce((a, b) => a + b, 0)) > first.sum * 10, 'fill colors the gear');
	await page.locator('#clear-ink').click();
	assert.equal(await page.evaluate(() => ink.surfaces.size), 0);
	await page.locator('#tool-brush').click();
	await page.locator('#gear-canvas').scrollIntoViewIfNeeded();
	const canvasRect = await page.locator('#gear-canvas').boundingBox();
	const position = await page.evaluate(id => { const item = gears.items.find(gear => gear.id === id); return {x: camera.screenX(item.x), y: camera.screenY(item.y)}; }, point.id);
	await page.mouse.click(canvasRect.x + position.x, canvasRect.y + position.y);
	await page.locator('[data-panel="composition"]').click();
	await page.selectOption('#setting-placement', 'classic');
	assert.equal(await page.evaluate(() => ink.surfaces.size), 0, 'regeneration clears old surfaces');
	assert.deepEqual(errors, []);
	await page.close();
}

async function sourcePoint(page, sourceIndex = -1) {
	await page.locator('#gear-canvas').scrollIntoViewIfNeeded();
	return page.evaluate(index => {
		const rect = document.getElementById('gear-canvas').getBoundingClientRect();
		const item = index < 0 ? gears.items[gears.items.length - 1] : tools.sources[index];
		const x = item.x + (index < 0 ? item.r * 0.5 : 0);
		return {x: rect.left + camera.screenX(x), y: rect.top + camera.screenY(item.y)};
	}, sourceIndex);
}

async function checkLiving(browser, url, mobile) {
	const page = await browser.newPage({viewport: mobile ? {width: 390, height: 844} : {width: 1440, height: 960}, deviceScaleFactor: 1});
	const errors = [];
	page.on('pageerror', error => errors.push(error.message));
	await page.goto(url);
	await page.waitForFunction(() => gears.items.length > 0 && camera.width > 1);
	await page.locator('#pause-motion').dispatchEvent('click');
	await page.locator('#tool-living').click();
	const point = await sourcePoint(page);
	await page.mouse.move(point.x, point.y);
	await page.waitForTimeout(200);
	await page.mouse.click(point.x, point.y);
	assert.equal(await page.evaluate(() => tools.sources.length), 1);
	assert.equal(await page.evaluate(() => ink.surfaces.size), 0, 'paused source does not paint');
	assert.equal(await page.locator('#brush-editor').textContent(), 'SELECTED LIVING BRUSH');
	assert.equal(await page.locator('#auto-flow').getAttribute('aria-pressed'), 'true', 'auto flow starts on');
	await page.locator('#auto-flow').click();
	assert.equal(await page.locator('#auto-flow').getAttribute('aria-pressed'), 'false');
	assert.equal(await page.evaluate(() => tools.autoFlow), false);
	await page.locator('#gear-canvas').scrollIntoViewIfNeeded();
	const empty = await page.evaluate(() => {
		const rect = document.getElementById('gear-canvas').getBoundingClientRect();
		for (let y = 5; y < rect.height; y += 10) for (let x = 5; x < rect.width; x += 10) {
			const wx = camera.worldX(x), wy = camera.worldY(y);
			if (!input.hitGear(wx, wy) && !tools.hitSource(wx, wy)) return {x: rect.left + x, y: rect.top + y};
		}
		return null;
	});
	assert.ok(empty, 'background is available');
	await page.mouse.click(empty.x, empty.y);
	assert.equal(await page.evaluate(() => tools.selected === null && input.selected === null), true);
	assert.equal(await page.locator('#auto-flow').isDisabled(), false, 'auto flow is global, not tied to a selection');
	assert.equal(await page.locator('#auto-flow').getAttribute('aria-pressed'), 'false');
	const oldSource = await page.evaluate(() => JSON.stringify(tools.sources[0]));
	await page.locator('#brush-slots .brush-slot').nth(1).click();
	assert.equal(await page.evaluate(() => JSON.stringify(tools.sources[0])), oldSource, 'new slot does not edit deselected source');
	const markerAgain = await sourcePoint(page, 0);
	await page.mouse.click(markerAgain.x, markerAgain.y);
	await page.locator('#auto-flow').click();
	assert.equal(await page.evaluate(() => tools.autoFlow), true);
	assert.equal(await page.locator('#setting-flow').getAttribute('max'), '0.4');
	assert.equal(await page.locator('#brush-cap').isChecked(), true);
	await page.locator('#brush-mix').selectOption('cover');
	assert.equal(await page.evaluate(() => ink.brushMix), 'cover');
	assert.equal(await page.locator('#brush-cap').isDisabled(), true, 'cap only applies to additive mix');
	await page.locator('#brush-mix').selectOption('add');
	await page.locator('#brush-cap').uncheck();
	assert.equal(await page.evaluate(() => ink.brushCap), false);
	await page.locator('#brush-cap').check();
	await range(page, 'size', 70);
	assert.equal(await page.evaluate(() => tools.selected.size), 70);
	await page.locator('#tool-brush').click();
	const slotSize = await page.evaluate(() => tools.slots[tools.slot].size);
	assert.equal(await page.locator('#setting-size').inputValue(), String(slotSize), 'brush settings show the active slot');
	await page.locator('#pause-motion').dispatchEvent('click');
	await page.waitForFunction(() => ink.surfaces.size > 0);
	// the painted gear may sit on an empty overlapped neighbor: ink drains there per the 0.2
	// empty-gear rule, so the growth check watches total ink across all surfaces
	const before = await page.evaluate(() => Array.from(ink.surfaces.values()).reduce((total, surface) => total + surface.total, 0));
	await page.waitForFunction(before => Array.from(ink.surfaces.values()).reduce((total, surface) => total + surface.total, 0) > before, before);
	await page.locator('#pause-motion').dispatchEvent('click');
	await page.locator('#tool-move').click();
	const marker = await sourcePoint(page, 0);
	const oldX = await page.evaluate(() => tools.sources[0].x);
	await page.mouse.move(marker.x, marker.y);
	await page.mouse.down();
	await page.mouse.move(marker.x + 8, marker.y);
	await page.mouse.up();
	assert.notEqual(await page.evaluate(() => tools.sources[0].x), oldX);
	assert.equal(await page.evaluate(() => tools.sources.length), 1);
	await page.locator('#tool-remove-source').click();
	await page.mouse.click(marker.x + 8, marker.y);
	assert.equal(await page.evaluate(() => tools.sources.length), 0);
	await page.locator('#add-random-living').focus();
	await page.keyboard.press('Enter');
	const batch = await page.evaluate(() => Math.ceil(gears.items.length / 2));
	assert.equal(await page.evaluate(() => tools.sources.length), batch);
	assert.equal(await page.evaluate(() => new Set(tools.sources.map(source => source.target)).size), batch);
	await page.keyboard.press('Space');
	assert.equal(await page.evaluate(() => tools.sources.length), batch * 2);
	assert.equal(await page.locator('#tool-remove-source').getAttribute('aria-pressed'), 'true');
	await page.locator('#clear-sources').click();
	assert.equal(await page.evaluate(() => tools.sources.length), 0);
	// random action icons: one action each, active tool unchanged, no canvas paint
	await range(page, 'timeScale', 0);
	for (const id of ['random-living-positions', 'random-gear-positions', 'random-speeds', 'random-fill', 'add-random-living']) {
		await page.locator(`#${id}`).click();
		assert.equal(await page.evaluate(() => document.querySelectorAll('[aria-pressed="true"].tool-button').length), 1, 'active tool unchanged by random actions');
	}
	assert.equal(await page.evaluate(() => tools.sources.length), await page.evaluate(() => Math.ceil(gears.items.length / 2)), 'add random living ran');
	assert.ok(await page.evaluate(() => Array.from(ink.surfaces.values()).reduce((total, surface) => total + surface.total, 0)) > 0, 'random fill produced ink');
	const speedsBefore = await page.evaluate(() => gears.items.map(item => item.omega));
	await page.locator('#random-speeds').click();
	assert.notDeepEqual(await page.evaluate(() => gears.items.map(item => item.omega)), speedsBefore, 'random speeds ran');
	await page.locator('#clear-sources').click();
	assert.deepEqual(errors, []);
	await page.close();
}

async function checkBrushMixAndPreview(browser, url) {
	const page = await browser.newPage({viewport: {width: 1440, height: 960}});
	const errors = [];
	page.on('pageerror', error => errors.push(error.message));
	await page.goto(url);
	await page.waitForFunction(() => gears.items.length > 0 && brushGraph.previewWidth > 0);
	const result = await page.evaluate(() => {
		sim.timeScale = 0;
		tools.reset();
		ink.reset();
		const brush = tools.editor();
		brush.animate = true;
		brush.flow = 0.2;
		ink.fadeHalfLife = 0.5;
		brush.falloff = 'flat';
		brush.timeline = {segments: [
			{duration: 300, sizeStart: 30, sizeEnd: 30, color: 0},
			{duration: 300, sizeStart: 30, sizeEnd: 30, color: 1},
			{duration: 300, sizeStart: 30, sizeEnd: 30, color: null}
		]};
		brushEditor.tick();
		const reference = ink.createSurface();
		const gear = {x: 0, y: 0, r: 100, angle: 0};
		for (let i = 0; i < 75; i++) {
			ink.fadeHalfLife = i < 25 ? 0.5 : i < 50 ? 0 : 0.2;
			ink.brushMix = i < 40 ? 'add' : 'cover';
			ink.brushCap = i < 20;
			tools.step(1 / 30);
			gear.angle = tools.elapsed * 0.0009;
			const stamp = toolsStampFor(brush);
			if (stamp) ink.paintSurface(reference, gear, 50, 0, stamp);
			ink.fadeSurface(reference);
			brushEditor.tick();
		}
		const preview = brushGraph.previewSurface;
		const matches = preview.data.every((value, index) => value === reference.data[index]);
		const nonzero = preview.data.reduce((count, value) => count + (value > 0 ? 1 : 0), 0);
		const time = tools.elapsed;
		const snapshot = Array.from(preview.data);
		tools.step(0);
		brushEditor.tick();
		const frozen = tools.elapsed === time && preview.data.every((value, index) => value === snapshot[index]);
		const sceneUntouched = ink.surfaces.size === 0;
		const item = gears.items[0];
		gears.items = [item];
		tools.set('color', '#3dff9a');
		ink.brushMix = 'add';
		ink.brushCap = true;
		tools.fillGear(item);
		for (let i = 0; i < 10; i++) tools.fillGear(item);
		const center = (80 * ink.tex + 80) * 3;
		const manual = Array.from(ink.surfaces.get(item).data.slice(center, center + 3));
		ink.reset();
		ink.fadeHalfLife = 0;
		const random = Math.random;
		Math.random = () => 0;
		try { for (let i = 0; i < 10; i++) tools.randomFill(); } finally { Math.random = random; }
		const capped = Array.from(ink.surfaces.get(item).data.slice(center, center + 3));
		ink.brushCap = false;
		Math.random = () => 0;
		try { tools.randomFill(); } finally { Math.random = random; }
		const uncapped = Array.from(ink.surfaces.get(item).data.slice(center, center + 3));
		ink.brushMix = 'cover';
		tools.palette[0] = '#000000';
		Math.random = () => 0;
		try { tools.randomFill(); } finally { Math.random = random; }
		const covered = Array.from(ink.surfaces.get(item).data.slice(center, center + 3));
		ink.reset();
		ink.fadeHalfLife = 0.1;
		ink.brushMix = 'add';
		ink.fill(item, {rgb: [0.2, 0.8, 0.4]});
		const canvas = document.createElement('canvas');
		canvas.width = canvas.height = ink.tex;
		const ctx = canvas.getContext('2d');
		const composite = () => {
			ctx.globalCompositeOperation = 'source-over';
			ctx.fillStyle = '#395c7e';
			ctx.fillRect(0, 0, ink.tex, ink.tex);
			ctx.globalCompositeOperation = 'lighter';
			ctx.drawImage(ink.image(item), 0, 0);
			return Array.from(ctx.getImageData(80, 80, 1, 1).data);
		};
		const painted = composite();
		for (let i = 0; i < 3; i++) ink.fadeSurface(ink.surfaces.get(item));
		const fading = composite();
		for (let i = 0; i < 120; i++) ink.fadeSurface(ink.surfaces.get(item));
		const cleared = composite();
		return {matches, nonzero, frozen, sceneUntouched, manual, capped, uncapped, covered, painted, fading, cleared};
	});
	assert.ok(result.matches && result.nonzero > 100, 'preview stamps into the same rotating local surface and uses brush mixing');
	assert.ok(result.frozen && result.sceneUntouched, 'paused preview freezes and never paints scene gears');
	assert.ok(Math.abs(result.manual[0] - 61 / 255) < 1e-6);
	assert.ok(Math.abs(result.capped[0] - 61 / 510) < 1e-6);
	assert.deepEqual(result.uncapped, result.capped, 'random fill replaces even with uncapped add');
	assert.deepEqual(result.covered, [0, 0, 0], 'random black replaces all prior color');
	assert.deepEqual(result.cleared, [57, 92, 126, 255], 'faded ink reveals the original nonblack background');
	assert.ok(result.painted[1] > result.fading[1] && result.fading[1] > result.cleared[1], 'ink fades toward the underlying color');
	assert.deepEqual(errors, []);
	await page.close();
}

async function checkTouch(browser, url) {
	const page = await browser.newPage({viewport: {width: 390, height: 844}, hasTouch: true, isMobile: true});
	await page.goto(url);
	await page.waitForFunction(() => gears.items.length > 0 && camera.width > 1);
	await page.locator('#tool-living').tap();
	const point = await sourcePoint(page);
	await page.touchscreen.tap(point.x, point.y);
	assert.equal(await page.evaluate(() => tools.sources.length), 0, 'the first tap only selects');
	assert.equal(await page.evaluate(() => input.selected !== null), true, 'touch selection persists');
	await page.waitForTimeout(200);
	await page.touchscreen.tap(point.x, point.y);
	assert.equal(await page.evaluate(() => tools.sources.length), 1, 'a tap past the gate places a source');
	await page.waitForFunction(() => ink.surfaces.size > 0);
	await page.locator('#tool-move').tap();
	const marker = await sourcePoint(page, 0);
	await page.touchscreen.tap(marker.x, marker.y);
	assert.equal(await page.evaluate(() => tools.selected === tools.sources[0]), true, 'touch selects a marker');
	await page.locator('#tool-remove-source').tap();
	await page.touchscreen.tap(marker.x, marker.y);
	assert.equal(await page.evaluate(() => tools.sources.length), 0);
	await page.close();
}

async function run() {
	const browser = await chromium.launch({
		headless: true, executablePath: process.env.CHROMIUM_PATH || undefined,
		args: ['--no-sandbox', '--disable-dev-shm-usage']
	});
	try {
		const file = pathToFileURL(path.resolve(__dirname, '../index.html')).href;
		await checkShare(browser, file);
		await checkPage(browser, file, false);
		await checkPage(browser, file, true);
		await checkPainting(browser, file, false);
		await checkPainting(browser, file, true);
		await checkLiving(browser, file, false);
		await checkLiving(browser, file, true);
		await checkTouch(browser, file);
		await checkBrushMixAndPreview(browser, file);
		if (process.env.PREVIEW_URL) {
			await checkShare(browser, process.env.PREVIEW_URL);
			await checkPage(browser, process.env.PREVIEW_URL, false);
			await checkPainting(browser, process.env.PREVIEW_URL, false);
			await checkLiving(browser, process.env.PREVIEW_URL, false);
			await checkTouch(browser, process.env.PREVIEW_URL);
		}
		console.log(`file_desktop=pass file_mobile=pass http=${process.env.PREVIEW_URL ? 'pass' : 'not_run'}`);
	} finally { await browser.close(); }
}

run().catch(error => { console.error(error); process.exitCode = 1; });
