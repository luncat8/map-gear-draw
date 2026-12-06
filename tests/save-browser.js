// owns: real-WebGPU browser checks for image export: context menu gating, PNG compose, Ultra HDR bytes
// edit for: save regressions that need a live adapter
const {chromium} = require('playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {pathToFileURL} = require('node:url');

// same ANGLE-on-Vulkan setup as gpu-browser.js so SwiftShader presents WebGPU canvases headless
const gpuArgs = ['--no-sandbox', '--disable-dev-shm-usage', '--enable-unsafe-webgpu',
	'--use-angle=vulkan', '--enable-features=Vulkan,DefaultANGLEVulkan,VulkanFromANGLE'];

// one bright fill on an opaque body: hdr-pop tone (reinhard, exposure 2.5) pushes it past SDR
// white at headroom 4, so the gain map must carry a real stop or two
async function paintPop(page) {
	await page.evaluate(() => {
		presets.apply('hdr-pop');
		sim.timeScale = 0;
		gpu.headroom = 4;
		save.sync();
		ink.fill(gears.items[0], {rgb: [4, 0.4, 0.1]}, true);
	});
	await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
}

// concurrent download capture: trigger() must start the save
async function saveVia(page, trigger) {
	const [download] = await Promise.all([page.waitForEvent('download'), trigger()]);
	const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'save-')), download.suggestedFilename());
	await download.saveAs(file);
	return {name: download.suggestedFilename(), file, bytes: fs.readFileSync(file)};
}

function gainMax(bytes) {
	const at = bytes.indexOf('hdrgm:GainMapMax="');
	assert.ok(at > 0, 'XMP carries hdrgm:GainMapMax');
	return parseFloat(bytes.slice(at + 18, bytes.indexOf('"', at + 18)).toString());
}

async function main() {
	const browser = await chromium.launch({headless: true, executablePath: process.env.CHROMIUM_PATH || undefined, args: gpuArgs});
	const page = await browser.newPage({viewport: {width: 1000, height: 720}, acceptDownloads: true});
	const errors = [];
	page.on('pageerror', error => errors.push(error.message));
	try {
		await page.goto(pathToFileURL(path.resolve(__dirname, '../index.html')).href);
		await page.waitForFunction(() => gpu.reason !== 'starting' && save.menu);
		assert.match(await page.evaluate(() => gpu.status()), /^GPU · WebGPU/, 'WebGPU backend is live');

		// the plugin patched the swapchain for readback
		const copySrc = await page.evaluate(() => !!(gpu.context.getConfiguration().usage & GPUTextureUsage.COPY_SRC));
		assert.ok(copySrc, 'swapchain usage gained COPY_SRC');

		// SDR headroom keeps only the PNG items; right-click opens the canvas menu
		assert.equal(await page.evaluate(() => save.ready()), false, 'HDR gated off at headroom 1');
		assert.equal(await page.evaluate(() => $('save-hdr').hidden), true);
		await page.mouse.click(650, 320, {button: 'right'});
		assert.equal(await page.evaluate(() => !save.menu.hidden), true, 'context menu opens');
		assert.equal(await page.evaluate(() => !$('save-menu-png').hidden), true);
		assert.equal(await page.evaluate(() => $('save-menu-hdr').hidden), true);
		await page.keyboard.press('Escape');
		assert.equal(await page.evaluate(() => save.menu.hidden), true, 'Escape closes the menu');

		await paintPop(page);
		assert.equal(await page.evaluate(() => save.ready()), true, 'HDR ready at headroom 4');
		assert.equal(await page.evaluate(() => !$('save-hdr').hidden), true, 'drawer gains the HDR item');

		// the menu click itself drives the PNG chain (dismiss, save, download)
		await page.mouse.click(650, 320, {button: 'right'});
		const png = await saveVia(page, () => page.locator('#save-menu-png').click());
		assert.equal(png.name, 'map-gears.png', 'menu PNG item saves');
		assert.equal(png.bytes.slice(0, 8).toString('binary'), '\u0089PNG\r\n\u001a\n', 'PNG signature');
		assert.equal(png.bytes.readUInt32BE(16), await page.evaluate(() => gpu.canvas.width), 'PNG width matches the GPU canvas');
		assert.equal(png.bytes[25], 6, 'PNG keeps alpha (color type RGBA)');

		const hdr = await saveVia(page, () => page.evaluate(() => saveSaveHDR()));
		assert.equal(hdr.name, 'map-gears-hdr.jpg', 'HDR save downloads');
		assert.ok(hdr.bytes[0] === 0xff && hdr.bytes[1] === 0xd8, 'JPEG SOI');
		const firstEOI = hdr.bytes.indexOf(Buffer.from([0xff, 0xd9]));
		assert.ok(firstEOI > 0, 'primary image ends');
		assert.ok(hdr.bytes[firstEOI + 2] === 0xff && hdr.bytes[firstEOI + 3] === 0xd8, 'gain map JPEG follows the primary');
		assert.ok(hdr.bytes.indexOf(Buffer.from('MPF')) > 0, 'MPF APP2 present');
		const max = gainMax(hdr.bytes);
		assert.ok(max > 0.3, `gain map carries the pop (${max.toFixed(2)} stops)`);
		assert.deepEqual(errors, []);
		console.log(`save_png=${(png.bytes.length / 1024) | 0}KB hdr=${(hdr.bytes.length / 1024) | 0}KB gain=${max.toFixed(2)}stops menu=pass`);
	} finally {
		await page.close();
		await browser.close();
	}
}

main().catch(error => { console.error(error); process.exitCode = 1; });
