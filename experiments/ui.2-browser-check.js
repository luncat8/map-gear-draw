// owns: ui.2 interaction probe (detach/relink drags, Move group, shortcuts, cursors)
// edit for: browser regressions after input/gears/tool-button changes
// CHROMIUM_PATH=<binary> LD_LIBRARY_PATH=<nss libs> node experiments/ui.2-browser-check.js
const {chromium} = require('playwright');
const assert = require('assert');

(async () => {
	const browser = await chromium.launch({executablePath: process.env.CHROMIUM_PATH || undefined, headless: true});
	const page = await browser.newPage({viewport: {width: 1440, height: 900}});
	const errors = [];
	page.on('pageerror', error => errors.push(String(error)));
	await page.goto('file:///home/user/map-gear-draw/index.html');
	await page.waitForTimeout(200);

	// --- build a clean 3-gear train plus one loose gear ---
	await page.evaluate(() => {
		const TAU = Math.PI * 2;
		const wrap = a => ((a % TAU) + TAU) % TAU;
		const meshAngle = (a, b) => {
			const axis = Math.atan2(b.y - a.y, b.x - a.x);
			return wrap(axis + Math.PI - (Math.PI - a.teeth * (axis - a.angle)) / b.teeth);
		};
		const item = (id, x, y, teeth, angle, omega, parent, group, kind) =>
			({id, x, y, r: 3 * teeth, teeth, angle, omega, parent, group, depth: 0, speedFactor: 0,
				speedSign: omega < 0 ? -1 : 1, kind, neighbors: []});
		const a = item(1, 0, 0, 20, 0, 0.4, 0, 0, null);
		const b = item(2, 120, 0, 20, meshAngle(a, {x: 120, y: 0, teeth: 20, angle: a.angle}), -0.4, 1, 0, 'connected');
		const c = item(3, 240, 0, 20, meshAngle(b, {x: 240, y: 0, teeth: 20, angle: b.angle}), 0.4, 2, 0, 'connected');
		const d = item(4, 0, 260, 20, 0, 0.25, 0, 1, null);
		gears.buildFrom({profile: 'teeth', toothModule: 6, toothAngle: 20, items: [a, b, c, d], drivers: [1, 4],
			actual: {connected: 2, concentric: 0, overlapped: 0}});
		camera.x = 120; camera.y = 100; camera.scale = 3;
		render.refresh();
	});

	// camera.screenX/Y are canvas-local; mouse coordinates are viewport-global
	const screen = (wx, wy) => page.evaluate(([x, y]) => {
		const rect = document.querySelector('#gear-canvas').getBoundingClientRect();
		return {x: camera.screenX(x) + rect.left, y: camera.screenY(y) + rect.top};
	}, [wx, wy]);
	const gearPos = id => page.evaluate(what => {
		const gear = gears.items.find(item => item.id === what);
		return {x: gear.x, y: gear.y};
	}, id);
	const groupCount = () => page.evaluate(() => gears.groups.length);

	// --- tool buttons + hints ---
	await page.click('#tool-move');
	assert.equal(await page.getAttribute('#tool-move', 'aria-pressed'), 'true');
	assert.match(await page.textContent('#tool-hint'), /reposition it alone/);
	await page.click('#tool-move-group');
	assert.equal(await page.getAttribute('#tool-move-group', 'aria-pressed'), 'true');
	assert.equal(await page.getAttribute('#tool-move', 'aria-pressed'), 'false');
	assert.match(await page.textContent('#tool-hint'), /whole connected group/);
	await page.click('#tool-move'); // single Move for the tear test
	assert.equal(await groupCount(), 2, 'train + loose gear');

	// --- hover cursors: grab over gears in Move, crosshair in Brush ---
	let p = await screen(120, 0);
	await page.mouse.move(p.x, p.y);
	await page.waitForTimeout(50);
	assert.equal(await page.evaluate(() => document.querySelector('#gear-canvas').style.cursor), 'grab',
		'Move shows grab over a gear');
	await page.click('#tool-brush');
	await page.mouse.move(p.x + 1, p.y);
	await page.mouse.move(p.x, p.y);
	await page.waitForTimeout(50);
	assert.equal(await page.evaluate(() => document.querySelector('#gear-canvas').style.cursor), 'crosshair',
		'Brush shows crosshair over a gear');
	await page.click('#tool-move');
	await page.mouse.move(p.x + 1, p.y);
	await page.mouse.move(p.x, p.y);
	await page.waitForTimeout(50);

	// --- drag b far: edges tear ---
	await page.mouse.down();
	await page.mouse.move(p.x + 150, p.y, {steps: 8});
	await page.mouse.up();
	assert.equal(await groupCount(), 4, 'one drag tears both of b\'s edges into four roots');

	// --- drag b back to contact; release re-attaches ---
	const b1 = await gearPos(2);
	p = await screen(b1.x, b1.y);
	await page.mouse.move(p.x, p.y);
	await page.mouse.down();
	const back = await screen(120, 0);
	await page.mouse.move(back.x, back.y, {steps: 10});
	await page.mouse.up();
	assert.equal(await groupCount(), 2, 'release back at contact re-attaches the train');
	assert.deepEqual(await gearPos(2), {x: 120, y: 0}, 'b seats back at exact rim contact');

	// --- Move group translates gears and its Living brush together ---
	await page.evaluate(() => {
		toolsCreateSource(-20, 0, gears.items[0]); // Living brush in world coords on gear a
	});
	await page.click('#tool-move-group');
	const a0 = await gearPos(1);
	p = await screen(a0.x, a0.y);
	await page.mouse.move(p.x, p.y);
	await page.mouse.down();
	await page.mouse.move(p.x + 60, p.y + 40, {steps: 8});
	await page.mouse.up();
	const a1 = await gearPos(1);
	const b2 = await gearPos(2);
	assert.ok(Math.abs(a1.x - (a0.x + 20)) < 1e-6 && Math.abs(a1.y - (a0.y + 40 / 3)) < 1e-6,
		'group follows the grab exactly ' + JSON.stringify(a1));
	assert.ok(Math.abs(b2.x - 140) < 1e-6 && Math.abs(b2.y - 40 / 3) < 1e-6, 'partner moves with the group');
	const brush = await page.evaluate(() => {
		const source = tools.sources[0];
		return {x: source.x, y: source.y};
	});
	assert.ok(Math.abs(brush.x - 0) < 1e-6 && Math.abs(brush.y - 40 / 3) < 1e-6, 'Living brush rides the group');
	assert.equal(await groupCount(), 2, 'group stays connected during the drag');

	// --- Escape clears selection; Delete removes the selected Living source ---
	await page.evaluate(() => tools.selectSource(tools.sources[0]));
	await page.keyboard.press('Escape');
	assert.equal(await page.evaluate(() => tools.selected), null, 'Escape clears the selection');
	await page.evaluate(() => tools.selectSource(tools.sources[0]));
	await page.keyboard.press('Delete');
	assert.equal(await page.evaluate(() => tools.sources.length), 0, 'Delete removes the selected source');
	assert.equal(await page.evaluate(() => gears.items.length), 4, 'gears are untouched by Delete');

	// --- cursor is grab over background and after leaving the canvas ---
	p = await screen(120, 100); // empty background between the trains
	await page.mouse.move(p.x, p.y);
	await page.waitForTimeout(50);
	assert.equal(await page.evaluate(() => document.querySelector('#gear-canvas').style.cursor), 'grab',
		'background shows grab');
	await page.mouse.move(1420, 450); // side panel: pointer leaves the canvas
	await page.waitForTimeout(50);
	assert.equal(await page.evaluate(() => document.querySelector('#gear-canvas').style.cursor), 'grab',
		'leaving the canvas keeps grab');

	assert.deepEqual(errors, [], 'no page errors: ' + errors.join('; '));
	console.log('ui.2 browser probe: PASS');
	await browser.close();
})().catch(error => {
	console.error('ui.2 browser probe: FAIL', error);
	process.exit(1);
});
