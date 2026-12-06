// owns: probe of the saved Ultra HDR bytes — reproduce save chain headless, dump file, verify container + decode
// edit for: HDR file structure/decode checks; never loaded by the page
const {chromium} = require('playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {pathToFileURL} = require('node:url');
const jpeg = require('jpeg-js');

const gpuArgs = ['--no-sandbox', '--disable-dev-shm-usage', '--enable-unsafe-webgpu',
	'--use-angle=vulkan', '--enable-features=Vulkan,DefaultANGLEVulkan,VulkanFromANGLE'];

async function captureHDRFile(page) {
	const [download] = await Promise.all([
		page.waitForEvent('download'),
		page.evaluate(() => saveSaveHDR()),
	]);
	const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'probe-')), download.suggestedFilename());
	await download.saveAs(file);
	return {name: download.suggestedFilename(), bytes: fs.readFileSync(file)};
}

// ── container parsing ──
function segments(bytes) {
	const out = [];
	let at = 2;
	while (at < bytes.length - 1) {
		if (bytes[at] !== 0xff) break;
		const marker = bytes[at + 1];
		if (marker === 0xd8 || marker === 0xd9 || (marker >= 0xd0 && marker <= 0xd7)) { at += 2; continue; }
		const len = (bytes[at + 2] << 8) | bytes[at + 3];
		out.push({marker, at, len, payload: bytes.subarray(at + 4, at + 2 + len)});
		at += 2 + len;
		if (marker === 0xda) break; // start of scan; entropy data follows
	}
	return out;
}

function xmpAttr(xmp, name) {
	const at = xmp.indexOf(`hdrgm:${name}="`);
	if (at < 0) return null;
	const start = at + name.length + 8;
	return parseFloat(xmp.slice(start, xmp.indexOf('"', start)));
}

function mpEntries(bytes) {
	const at = bytes.indexOf(Buffer.from('MPF\0'));
	assert.ok(at > 0, 'MPF signature');
	const tiff = at + 4;
	assert.equal(bytes[tiff], 0x49, 'TIFF little-endian');
	const u32 = p => (bytes[p] | bytes[p + 1] << 8 | bytes[p + 2] << 16 | bytes[p + 3] << 24) >>> 0;
	const ifd = tiff + u32(tiff + 4);
	const count = (bytes[ifd] | bytes[ifd + 1] << 8);
	let items = null, numImages = 0;
	for (let i = 0; i < count; i++) {
		const e = ifd + 2 + i * 12;
		const tag = bytes[e] | bytes[e + 1] << 8;
		if (tag === 0xb001) numImages = u32(e + 8);
		if (tag === 0xb002) {
			const table = tiff + u32(e + 8);
			const n = u32(e + 4) / 16;
			items = [];
			for (let k = 0; k < n; k++) {
				const m = table + k * 16;
				items.push({attrs: '0x' + u32(m).toString(16).padStart(8, '0'), size: u32(m + 4), offset: u32(m + 8)});
			}
		}
	}
	// secondary offsets are relative to the MP Endian (TIFF) start
	for (const item of items) if (item.offset) item.offset += tiff;
	return {numImages, items};
}

function srgbToLinear(v) { return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }

async function main() {
	const browser = await chromium.launch({headless: true, executablePath: process.env.CHROMIUM_PATH || undefined, args: gpuArgs});
	const page = await browser.newPage({viewport: {width: 1000, height: 720}, acceptDownloads: true});
	try {
		await page.goto(pathToFileURL(path.resolve(__dirname, '../index.html')).href);
		await page.waitForFunction(() => gpu.reason !== 'starting' && save.menu);
		await page.evaluate(() => {
			presets.apply('hdr-pop');
			sim.timeScale = 0;
			gpu.headroom = 4;
			save.sync();
			ink.fill(gears.items[0], {rgb: [4, 0.4, 0.1]}, true);
		});
		await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
		const {bytes} = await captureHDRFile(page);
		const out = '.cache/map-gears-hdr.jpg';
		fs.mkdirSync('.cache', {recursive: true});
		fs.writeFileSync(out, bytes);
		console.log(`file=${out} bytes=${bytes.length}`);

		const segs = segments(bytes);
		const xmpSeg = segs.find(s => s.marker === 0xe1 && s.payload.slice(0, 29).toString('binary').startsWith('http://ns.adobe.com/xap/1.0/'));
		assert.ok(xmpSeg, 'base XMP APP1 present');
		const xmp = xmpSeg.payload.toString('latin1');
		const meta = {
			gainMapMin: xmpAttr(xmp, 'GainMapMin'),
			gainMapMax: xmpAttr(xmp, 'GainMapMax'),
			hdrCapacityMin: xmpAttr(xmp, 'HDRCapacityMin'),
			hdrCapacityMax: xmpAttr(xmp, 'HDRCapacityMax'),
			offsetSDR: xmpAttr(xmp, 'OffsetSDR'),
			offsetHDR: xmpAttr(xmp, 'OffsetHDR'),
		};
		const mp = mpEntries(bytes);
		const primary = mp.items[0], gainItem = mp.items[1];
		// MPF offsets are relative to the start of the file (base image offset 0)
		const gainBytes = bytes.subarray(gainItem.offset, gainItem.offset + gainItem.size);
		assert.equal(gainBytes[0], 0xff, 'gain map item lands on a JPEG SOI');
		const gainXmpSeg = segments(gainBytes).find(s => s.marker === 0xe1);
		const hasGainXmp = !!gainXmpSeg;
		const primaryEOI = bytes.indexOf(Buffer.from([0xff, 0xd9]));

		// decode both jpegs and reconstruct what a spec decoder shows at full headroom
		const base = jpeg.decode(bytes.subarray(0, primaryEOI + 2), {useTArray: true, formatAsRGBA: true});
		const gain = jpeg.decode(gainBytes, {useTArray: true, formatAsRGBA: true});
		let gMin = 255, gMax = 0;
		for (let i = 0; i < gain.width * gain.height; i++) {
			const v = gain.data[i * 4];
			if (v < gMin) gMin = v;
			if (v > gMax) gMax = v;
		}
		let maxRecon = 0, maxSdr = 0;
		const gw = gain.width, gh = gain.height;
		for (let y = 0; y < base.height; y++) {
			const gy = Math.min(gh - 1, y * gh / base.height | 0);
			for (let x = 0; x < base.width; x++) {
				const i = (y * base.width + x) * 4;
				const gx = Math.min(gw - 1, x * gw / base.width | 0);
				const rec = gain.data[(gy * gw + gx) * 4] / 255;
				const boost = meta.gainMapMin + (meta.gainMapMax - meta.gainMapMin) * rec;
				for (let c = 0; c < 3; c++) {
					const s = srgbToLinear(base.data[i + c] / 255);
					const h = s * Math.pow(2, boost);
					if (h > maxRecon) maxRecon = h;
					if (s > maxSdr) maxSdr = s;
				}
			}
		}
		console.log(`xmp gainMapMin=${meta.gainMapMin.toFixed(3)} gainMapMax=${meta.gainMapMax.toFixed(3)} capMin=${meta.hdrCapacityMin.toFixed(3)} capMax=${meta.hdrCapacityMax.toFixed(3)} offsetSDR=${meta.offsetSDR} offsetHDR=${meta.offsetHDR}`);
		console.log(`mpf images=${mp.numImages} primary=${primary.size}B attrs=${primary.attrs} gain=${gainItem.size}B offset=${gainItem.offset} attrs=${gainItem.attrs} primaryEOI=${primaryEOI + 2} gainXmp=${hasGainXmp}`);
		console.log(`gainjpeg ${gain.width}x${gain.height} pixels ${gMin}..${gMax} (of 255) basejpeg ${base.width}x${base.height}`);
		console.log(`recon_at_full_headroom maxLinear=${maxRecon.toFixed(3)} sdrMaxLinear=${maxSdr.toFixed(3)} pop=${(Math.log2(maxRecon / Math.max(maxSdr, 1e-6))).toFixed(2)}stops`);
	} finally {
		await page.close();
		await browser.close();
	}
}

main().catch(error => { console.error(error); process.exitCode = 1; });
