// owns: real-WebGPU browser checks (GPU vs forced-CPU frame parity, translucency, HDR canvas, fallback)
// edit for: GPU present regressions that need a live adapter
const {chromium} = require('playwright');
const assert = require('node:assert/strict');
const {pathToFileURL} = require('node:url');
const path = require('node:path');

// ANGLE-on-Vulkan lets headless Chromium present WebGPU canvases; with VK_ICD_FILENAMES pointing at
// SwiftShader this runs on CPU-only machines (findings: WebGPU validation without a GPU)
const gpuArgs = ['--no-sandbox', '--disable-dev-shm-usage', '--enable-unsafe-webgpu',
	'--use-angle=vulkan', '--enable-features=Vulkan,DefaultANGLEVulkan,VulkanFromANGLE'];

async function openScene(browser, url, setup) {
	const page = await browser.newPage({viewport: {width: 1000, height: 720}});
	const errors = [];
	page.on('pageerror', error => errors.push(error.message));
	await page.goto(url);
	await page.waitForFunction(() => gears.items.length > 0 && gpu.reason !== 'starting');
	await page.evaluate(setup);
	await frames(page, 3);
	return {page, errors};
}

function frames(page, count) {
	return page.evaluate(count => new Promise(resolve => {
		const tick = () => (--count <= 0 ? resolve() : requestAnimationFrame(tick));
		requestAnimationFrame(tick);
	}), count);
}

// paused scene, one strong and one faint fill on two gears whose discs do not overlap any other
// painted disc, so the per-gear CPU tone and the summed GPU tone must agree
function paintScene(opts) {
	sim.timeScale = 0;
	// angles depend on how many frames ran before the pause; pin them so both pages match
	gears.items.forEach((item, index) => { item.angle = index * 0.7; });
	render.glass = opts.glass;
	render.toneMap = opts.toneMap;
	camera.fit();
	const items = gears.items;
	const strong = items[0];
	let faint = items[1];
	let best = 0;
	for (const item of items) {
		const gap = Math.hypot(item.x - strong.x, item.y - strong.y) - (item.outerR ?? item.r) - (strong.outerR ?? strong.r);
		if (gap > best) { best = gap; faint = item; }
	}
	ink.fill(strong, {rgb: [1, 0.35, 0.1]}, true);
	ink.fill(faint, {rgb: [0.03, 0.01, 0.04]}, true);
	window.parityFaint = {x: faint.x, y: faint.y};
}

async function stageShot(page) {
	return page.locator('#gear-canvas').screenshot();
}

// mean channel delta and share of pixels off by more than 24/255, measured in a scratch page
async function compare(browser, a, b) {
	const page = await browser.newPage();
	const result = await page.evaluate(async ([a, b]) => {
		const load = async data => {
			const image = new Image();
			image.src = 'data:image/png;base64,' + data;
			await image.decode();
			const canvas = document.createElement('canvas');
			canvas.width = image.width; canvas.height = image.height;
			const context = canvas.getContext('2d');
			context.drawImage(image, 0, 0);
			return context.getImageData(0, 0, image.width, image.height).data;
		};
		const pa = await load(a);
		const pb = await load(b);
		let sum = 0, over = 0;
		for (let i = 0; i < pa.length; i += 4) {
			let worst = 0;
			for (let c = 0; c < 3; c++) {
				const delta = Math.abs(pa[i + c] - pb[i + c]);
				sum += delta;
				if (delta > worst) worst = delta;
			}
			if (worst > 24) over++;
		}
		return {mean: sum / (pa.length / 4 * 3), over: over / (pa.length / 4)};
	}, [a.toString('base64'), b.toString('base64')]);
	await page.close();
	return result;
}

async function checkParity(browser, file, opts) {
	const gpuScene = await openScene(browser, file, `(${paintScene})(${JSON.stringify(opts)})`);
	assert.match(await gpuScene.page.evaluate(() => gpu.status()), /^GPU · WebGPU/, 'WebGPU backend is live');
	assert.equal(await gpuScene.page.evaluate(() => gpu.extended), true, 'float canvas accepts extended tone mapping');
	const cpuScene = await openScene(browser, file + '?forcecpu=1', `(${paintScene})(${JSON.stringify(opts)})`);
	const diff = await compare(browser, await stageShot(gpuScene.page), await stageShot(cpuScene.page));
	assert.ok(diff.mean < 0.5 && diff.over < 0.001, `GPU frame matches CPU (${JSON.stringify(opts)}): ${JSON.stringify(diff)}`);
	assert.deepEqual(gpuScene.errors, []);
	await gpuScene.page.close();
	await cpuScene.page.close();
	return diff;
}

async function checkParticlesAndHdr(browser, file) {
	const {page, errors} = await openScene(browser, file, () => {
		sim.timeScale = 0;
		particles.setMode('free');
		gpu.headroom = 4;
		const item = gears.items[0];
		particles.fill(item, {rgb: [0.2, 0.8, 1]});
	});
	const state = await page.evaluate(() => ({count: particles.count, status: gpu.status(), active: gpu.materialActive}));
	assert.ok(state.count > 0, 'particles spawned');
	assert.equal(state.status, 'GPU · WebGPU HDR 4×');
	assert.equal(state.active, true, 'particles present through the GPU material pass');
	assert.deepEqual(errors, []);
	await page.close();
}

async function checkFallback(browser, file) {
	const {page} = await openScene(browser, file, () => { sim.timeScale = 0; ink.fill(gears.items[0], {rgb: [1, 0, 0]}, true); });
	await page.evaluate(() => gpu.device.destroy());
	await page.waitForFunction(() => !gpu.available);
	await frames(page, 2);
	const state = await page.evaluate(() => ({
		status: $('gpu-status').textContent, hidden: $('gpu-canvas').style.visibility, active: gpu.materialActive,
		headroomDisabled: $('setting-headroom').disabled
	}));
	assert.match(state.status, /CPU · device lost/);
	assert.equal(state.hidden, 'hidden');
	assert.equal(state.active, false);
	assert.equal(state.headroomDisabled, true);
	await page.close();
}

async function run() {
	const browser = await chromium.launch({headless: true, executablePath: process.env.CHROMIUM_PATH || undefined, args: gpuArgs});
	try {
		const file = pathToFileURL(path.resolve(__dirname, '../index.html')).href;
		const glass = await checkParity(browser, file, {glass: true, toneMap: 'hue'});
		const opaque = await checkParity(browser, file, {glass: false, toneMap: 'reinhard'});
		await checkParticlesAndHdr(browser, file);
		await checkFallback(browser, file);
		console.log(`gpu_glass_mean=${glass.mean.toFixed(3)} gpu_glass_over=${glass.over.toFixed(5)} gpu_opaque_mean=${opaque.mean.toFixed(3)} gpu_opaque_over=${opaque.over.toFixed(5)} particles=pass fallback=pass`);
	} finally { await browser.close(); }
}

run().catch(error => { console.error(error); process.exitCode = 1; });
