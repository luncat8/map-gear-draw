// owns: real-browser audio authorization, output, controls and scene-link regressions
// edit for: rim synth graph, mute/pause behavior, cleanup and responsive audio controls
const {chromium} = require('playwright');
const assert = require('node:assert/strict');
const {pathToFileURL} = require('node:url');
const path = require('node:path');

async function output(page) {
	return page.evaluate(() => {
		const data = new Float32Array(window.soundProbe.fftSize);
		window.soundProbe.getFloatTimeDomainData(data);
		let sum = 0;
		for (let i = 0; i < data.length; i++) sum += data[i] * data[i];
		return Math.sqrt(sum / data.length);
	});
}

async function check(browser, viewport) {
	const page = await browser.newPage({viewport});
	const errors = [];
	page.on('pageerror', error => errors.push(error.message));
	const file = pathToFileURL(path.resolve(__dirname, '../index.html')).href;
	await page.goto(file);
	await page.waitForFunction(() => gears.items.length > 0);
	assert.deepEqual(await page.evaluate(() => [sound.muted, sound.context]), [true, null]);
	assert.equal(await page.locator('#sound-toggle').textContent(), 'Sound off');
	await page.evaluate(() => {
		Object.assign(gears, {profile: 'flat', countConnected: 1, countConcentric: 1, countOverlapped: 0});
		gui.regenerate();
		tools.randomFill();
	});
	assert.equal(await page.evaluate(() => sound.context), null, 'paint and layout never initialize audio');
	await page.locator('#sound-toggle').click();
	await page.waitForFunction(() => !sound.muted && sound.context.state === 'running' && sound.voices.length === 1);
	assert.equal(await page.locator('#sound-toggle').getAttribute('aria-pressed'), 'true');
	const graph = await page.evaluate(() => {
		window.soundProbe = sound.context.createAnalyser();
		window.soundProbe.fftSize = 4096;
		sound.master.connect(window.soundProbe);
		return {voices: sound.voices.length, rim: gears.edges.filter(edge => edge.kind === 'connected').length,
			pitch: sound.voices[0].pitch, expected: 6050 / ((gears.edges[0].a.r + gears.edges[0].b.r) / 2)};
	});
	assert.equal(graph.voices, graph.rim);
	assert.ok(Math.abs(graph.pitch - Math.max(40, Math.min(520, graph.expected))) < 1e-8);
	await page.waitForTimeout(300);
	assert.ok(await output(page) > 0.001, 'real Web Audio produces a nonzero tone');
	await page.evaluate(() => { sim.timeScale = 0; });
	await page.waitForFunction(() => sound.voices[0].level === 0);
	await page.waitForTimeout(300);
	assert.ok(await output(page) < 0.0001, 'pause fades actual audio output to silence');
	await page.evaluate(() => { sim.timeScale = 1; });
	await page.waitForFunction(() => sound.voices[0].level > 0);
	await page.waitForTimeout(200);
	assert.ok(await output(page) > 0.001);
	const previousRate = await page.evaluate(() => sound.voices[0].rate);
	await page.evaluate(() => { const edge = gears.edges.find(edge => edge.kind === 'connected'); gears.setSpeed(edge.a, edge.a.omega * 0.5); });
	await page.waitForFunction(previousRate => sound.voices[0].rate < previousRate, previousRate);
	await page.locator('[data-panel="settings"]').click();
	await page.locator('#setting-volume').evaluate(el => { el.value = '0.27'; el.dispatchEvent(new Event('input', {bubbles: true})); });
	assert.equal(await page.evaluate(() => sound.volume), 0.27);
	const shared = await page.evaluate(() => ({url: share.url(), snapshot: share.snapshot()}));
	assert.deepEqual(shared.snapshot.settings.sound, {volume: 0.27, instrument: 'mechanical'}, 'playback state is not serialized');
	assert.equal(await page.evaluate(value => share.load(value), shared.url), true);
	assert.equal(await page.evaluate(() => sound.muted), true, 'loading a link mutes even an authorized context');
	await page.waitForFunction(() => sound.context.state === 'suspended');
	assert.equal(await page.locator('#sound-toggle').textContent(), 'Sound off');
	assert.equal(await page.locator('#setting-volume').inputValue(), '0.27');
	const cold = await browser.newPage({viewport});
	cold.on('pageerror', error => errors.push(error.message));
	await cold.goto(shared.url);
	await cold.waitForFunction(() => gears.items.length > 0);
	assert.deepEqual(await cold.evaluate(() => [sound.muted, sound.context, sound.volume]), [true, null, 0.27]);
	await cold.close();
	const invalid = await page.evaluate(() => {
		return [-1, 1.01, '0.5', null].map(volume => {
			const data = share.snapshot();
			data.settings.sound = {volume};
			return shareValid(data);
		});
	});
	assert.ok(invalid.every(value => !value));
	const old = await page.evaluate(() => {
		const data = share.snapshot();
		delete data.settings.sound;
		return '#s=' + btoa(JSON.stringify(data)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
	});
	assert.equal(await page.evaluate(value => share.load(value), old), true);
	assert.deepEqual(await page.evaluate(() => [sound.muted, sound.volume]), [true, 0.6]);
	await page.locator('#sound-toggle').click();
	await page.waitForFunction(() => !sound.muted && sound.context.state === 'running');
	await page.evaluate(() => {
		window.soundRemoved = 0;
		for (const voice of sound.voices) voice.tone.addEventListener('ended', () => window.soundRemoved++);
		Object.assign(gears, {countConnected: 0, countConcentric: 1, countOverlapped: 1});
		gui.regenerate();
	});
	await page.waitForFunction(() => sound.voices.length === 0 && window.soundRemoved === 1);
	assert.match(await page.locator('#sound-status').textContent(), /No rim contacts/);
	await page.waitForTimeout(200);
	assert.ok(await output(page) < 0.0001, 'removed rim voices do not leave a tone playing');
	await page.locator('#sound-toggle').click();
	await page.waitForFunction(() => sound.muted && sound.context.state === 'suspended');
	assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
	assert.deepEqual(errors, []);
	await page.close();
}

async function checkColor(browser, viewport) {
	const page = await browser.newPage({viewport});
	const errors = [];
	page.on('pageerror', error => errors.push(error.message));
	await page.goto(pathToFileURL(path.resolve(__dirname, '../index.html')).href);
	await page.waitForFunction(() => gears.items.length > 0);
	await page.evaluate(() => {
		Object.assign(gears, {profile: 'flat', countConnected: 1, countConcentric: 0, countOverlapped: 0});
		gui.regenerate();
		gears.setSpeed(gears.items[0], 0);
	});
	await page.locator('[data-panel="settings"]').click();
	await page.selectOption('#setting-instrument', 'color');
	assert.equal(await page.evaluate(() => sound.context), null, 'selecting color does not unlock audio');
	await page.locator('#sound-toggle').click();
	await page.waitForFunction(() => sound.context.state === 'running' && sound.voices.length === 1);
	await page.evaluate(() => {
		window.soundProbe = sound.context.createAnalyser();
		window.soundProbe.fftSize = 4096;
		sound.master.connect(window.soundProbe);
	});
	await page.waitForTimeout(250);
	assert.ok(await output(page) < 0.0001, 'empty color scene produces no signal');
	await page.evaluate(() => { ink.fill(gears.items[0], {rgb: [1, 0, 0]}, true); });
	await page.waitForFunction(() => sound.voices[0].level > 0 && sound.voices[0].cutoff === 220);
	await page.waitForTimeout(250);
	assert.ok(await output(page) > 0.001, 'material on a stationary gear drives color sound');
	assert.equal(await page.evaluate(() => sound.voices[0].pitch), 110);
	await page.evaluate(() => { ink.fill(gears.items[0], {rgb: [0, 0, 1]}, true); });
	await page.waitForFunction(() => sound.voices[0].cutoff === 2120);
	assert.equal(await page.evaluate(() => sound.voices[0].pitch), 110);
	await page.evaluate(() => { sim.timeScale = 0; });
	await page.waitForFunction(() => sound.voices[0].level === 0);
	await page.waitForTimeout(250);
	assert.ok(await output(page) < 0.0001, 'pause still silences the color instrument');
	await page.evaluate(() => { sim.timeScale = 1; ink.reset(); });
	await page.waitForTimeout(400);
	assert.equal(await page.evaluate(() => sound.voices[0].level), 0);
	await page.evaluate(() => {
		ink.fill(gears.items[0], {rgb: [1, 0, 0]}, true);
		particles.setMode('free');
	});
	await page.waitForTimeout(300);
	assert.equal(await page.evaluate(() => sound.voices[0].level), 0, 'dormant ink is ignored');
	await page.evaluate(() => { particles.fill(gears.items[0], {rgb: [0, 0, 1]}); });
	await page.waitForFunction(() => sound.voices[0].level > 0 && sound.voices[0].cutoff === 2120);
	await page.waitForTimeout(200);
	assert.ok(await output(page) > 0.001, 'particle colors drive the real graph');
	await page.evaluate(() => { particles.reset(); });
	await page.waitForFunction(() => sound.voices[0].level === 0);
	const link = await page.evaluate(() => share.url());
	assert.equal(await page.evaluate(value => share.load(value), link), true);
	assert.deepEqual(await page.evaluate(() => [sound.muted, sound.instrument]), [true, 'color']);
	assert.equal(await page.locator('#setting-instrument').inputValue(), 'color');
	const cold = await browser.newPage({viewport});
	await cold.goto(link);
	await cold.waitForFunction(() => gears.items.length > 0);
	assert.deepEqual(await cold.evaluate(() => [sound.instrument, sound.context, sound.muted]), ['color', null, true]);
	await cold.close();
	await page.locator('#sound-toggle').click();
	await page.waitForFunction(() => sound.context.state === 'running' && !sound.muted);
	await page.evaluate(() => {
		window.colorEnded = 0;
		const voice = sound.voices[0];
		for (const oscillator of [voice.tone, voice.tremolo, voice.harmonic]) oscillator.addEventListener('ended', () => window.colorEnded++);
	});
	await page.selectOption('#setting-instrument', 'mechanical');
	await page.waitForFunction(() => sound.voices[0].instrument === 'mechanical' && window.colorEnded === 3);
	assert.equal(await page.evaluate(() => sound.voices[0].harmonic), null);
	const compatibility = await page.evaluate(() => {
		const data = share.snapshot();
		data.settings.sound.instrument = 'unknown';
		const invalid = shareValid(data);
		delete data.settings.sound.instrument;
		const old = '#s=' + btoa(JSON.stringify(data)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
		return {invalid, loaded: share.load(old), instrument: sound.instrument, muted: sound.muted};
	});
	assert.deepEqual(compatibility, {invalid: false, loaded: true, instrument: 'mechanical', muted: true});
	assert.deepEqual(errors, []);
	await page.close();
}

(async () => {
	const browser = await chromium.launch({headless: true, executablePath: process.env.CHROMIUM_PATH || undefined,
		args: ['--no-sandbox', '--disable-dev-shm-usage', '--autoplay-policy=user-gesture-required']});
	try {
		await check(browser, {width: 1440, height: 960});
		await check(browser, {width: 390, height: 844});
		await checkColor(browser, {width: 1440, height: 960});
		await checkColor(browser, {width: 390, height: 844});
		const unsupported = await browser.newPage();
		await unsupported.addInitScript(() => { window.AudioContext = undefined; });
		await unsupported.goto(pathToFileURL(path.resolve(__dirname, '../index.html')).href);
		await unsupported.waitForFunction(() => gears.items.length > 0);
		assert.equal(await unsupported.locator('#sound-toggle').isDisabled(), true);
		assert.match(await unsupported.locator('#sound-status').textContent(), /not supported/);
		await unsupported.close();
		console.log('sound_desktop=pass sound_mobile=pass sound_signal=pass sound_links=pass sound_unsupported=pass color_sound=pass');
	} finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
