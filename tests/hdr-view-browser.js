// owns: real-WebGPU browser checks for the saved-file HDR preview: parse, views, metadata, legacy diagnostics
// edit for: hdr-view regressions that need a live adapter
const {chromium} = require('playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {pathToFileURL} = require('node:url');

// same ANGLE-on-Vulkan setup as gpu-browser.js so SwiftShader presents WebGPU canvases headless
const gpuArgs = ['--no-sandbox', '--disable-dev-shm-usage', '--enable-unsafe-webgpu',
	'--use-angle=vulkan', '--enable-features=Vulkan,DefaultANGLEVulkan,VulkanFromANGLE'];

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

async function saveHDR(page) {
	const [download] = await Promise.all([
		page.waitForEvent('download'),
		page.evaluate(() => saveSaveHDR()),
	]);
	const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'hdrview-')), download.suggestedFilename());
	await download.saveAs(file);
	return {name: download.suggestedFilename(), bytes: fs.readFileSync(file)};
}

async function openInViewer(page, bytes, name) {
	await page.evaluate(async (b64) => {
		const raw = Uint8Array.from(atob(b64), c => c.charCodeAt(0));
		await hdrView.open(new File([raw], 'map-gears-hdr.jpg', {type: 'image/jpeg'}));
	}, bytes.toString('base64'));
}

async function main() {
	const browser = await chromium.launch({headless: true, executablePath: process.env.CHROMIUM_PATH || undefined, args: gpuArgs});
	const page = await browser.newPage({viewport: {width: 1100, height: 800}, acceptDownloads: true});
	const errors = [];
	page.on('pageerror', error => errors.push(error.message));
	try {
		await page.goto(pathToFileURL(path.resolve(__dirname, '../index.html')).href);
		await page.waitForFunction(() => gpu.reason !== 'starting' && save.menu && $('open-hdr'));
		await paintPop(page);
		const hdr = await saveHDR(page);
		assert.ok(hdr.bytes[0] === 0xff && hdr.bytes[1] === 0xd8, 'HDR JPEG saved');

		// the vendored builder now marks the gain map JPEG-format in MPF
		const attrs = await page.evaluate(bytes64 => {
			const raw = Uint8Array.from(atob(bytes64), c => c.charCodeAt(0));
			return hdrViewParse(raw) && hvMpf(raw).items[1].attrs;
		}, hdr.bytes.toString('base64'));
		assert.equal(attrs, 0x30000, 'MPF gain entry carries JPEG format bits');

		await openInViewer(page, hdr.bytes);
		await page.waitForFunction(() => !$('hdr-view-panel').hidden && $('hv-meta').textContent.includes('MPF images 2'));
		const meta = await page.evaluate(() => $('hv-meta').textContent);
		assert.match(meta, /gain 0\.00…\d\.\d\d stops/, 'gain range from XMP');
		assert.ok(!meta.includes('legacy'), 'fresh files carry no legacy note');
		assert.equal(await page.evaluate(() => hv.view), 'hdr');

		// every view renders without page errors; the canvas runs on the viewer's own WebGPU device
		for (const view of ['gain', 'base', 'proof', 'hdr']) {
			await page.evaluate(v => hvSetView(v), view);
		}
		await page.waitForFunction(() => hv.view === 'hdr');

		// headroom drives the decode weight
		await page.evaluate(() => {
			$('hv-headroom').value = '8';
			$('hv-headroom').dispatchEvent(new Event('input'));
		});
		await page.waitForFunction(() => $('hv-headroom-val').textContent === '8.00×');

		// legacy file (secondary MPF attribute 0, as saved before the fix) gets a diagnostic note
		await page.evaluate(async bytes64 => {
			const raw = Uint8Array.from(atob(bytes64), c => c.charCodeAt(0));
			const at = hvMpf(raw).items[1].at;
			raw[at] = 0; raw[at + 1] = 0; raw[at + 2] = 0; raw[at + 3] = 0;
			await hdrView.open(new File([raw], 'legacy.jpg', {type: 'image/jpeg'}));
		}, hdr.bytes.toString('base64'));
		await page.waitForFunction(() => $('hv-meta').textContent.includes('legacy'));

		// a plain JPEG reports why it cannot preview
		await page.evaluate(async () => {
			const canvas = document.createElement('canvas');
			canvas.width = 8; canvas.height = 8;
			const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/jpeg'));
			await hdrView.open(new File([blob], 'plain.jpg', {type: 'image/jpeg'}));
		});
		await page.waitForFunction(() => /no Ultra HDR|no MPF/i.test($('hv-status').textContent));

		// the save menu opens the plugin's whole capture menu on demand
		await page.mouse.click(650, 320, {button: 'right'});
		assert.equal(await page.evaluate(() => !$('save-menu-view').hidden && !$('save-menu-plugin').hidden), true, 'menu items present');
		await page.evaluate(() => $('save-menu-plugin').click());
		await page.waitForFunction(() => !$('hdr-plugin-panel').hidden);
		assert.ok(await page.evaluate(() => document.querySelectorAll('#hdr-canvas-list .canvas-item').length >= 1), 'plugin canvas list found canvases');
		await page.evaluate(() => $('hdr-capture-btn').click());

		assert.deepEqual(errors, []);
		console.log('hdr_view=open pass views=4 headroom=pass legacy-note=pass plain-rejected=pass plugin-menu=pass');
	} finally {
		await page.close();
		await browser.close();
	}
}

main().catch(error => { console.error(error); process.exitCode = 1; });
