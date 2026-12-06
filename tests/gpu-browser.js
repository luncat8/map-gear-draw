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

// parity fixtures: identical deterministic scenes stepped on both backends — the GPU readback
// against the CPU arrays. Contacts may order differently (Jacobi vs Gauss-Seidel), so the
// gravity pile is compared as a sorted radial distribution instead of per index.
async function checkSimParity(browser, file) {
	const gpuPage = await browser.newPage({viewport: {width: 480, height: 360}});
	const cpuPage = await browser.newPage({viewport: {width: 480, height: 360}});
	try {
		for (const page of [gpuPage, cpuPage]) {
			await page.goto(page === gpuPage ? file : file + '?forcecpu=1');
			await page.waitForFunction(() => gears.items.length > 0 && gpu.reason !== 'starting');
		}
		assert.equal(await gpuPage.evaluate(() => gpu.available), true, 'parity: GPU page device');
		assert.equal(await cpuPage.evaluate(() => gpu.available), false, 'parity: CPU page fallback');

		// in-page fixture: one root gear plus one tangent gear, both backends get the same seed
		const setup = profile => {
			sim.timeScale = 0;
			gears.seed = 4242;
			gears.profile = profile;
			gears.toothModule = 6;
			gears.countConnected = 1;
			gears.countOverlapped = 0;
			gears.countConcentric = 0;
			gears.radiusAvg = 90;
			gears.radiusSpread = 0.3;
			gears.placement = 'dense';
			gears.regenerate();
			particles.reset();
			particles.mode = 'free';
			particles.layers = 'top';
			particles.mass = true;
			particles.friction = true;
			particles.lifetime = 0;
			particles.combine = false;
			particles.recycle = true;
		};
		const spawnFree = () => {
			const item = gears.items[0];
			const radius = gears.activeProfile === 'flat' ? item.r * 0.3 : (item.rootR + item.outerR) * 0.5;
			// orbit angle farthest from every other gear so a f32/f64 containment verdict cannot disagree
			let orbit = 0, best = -1;
			for (let k = 0; k < 12; k++) {
				const a = k * Math.PI / 6;
				let nearest = Infinity;
				for (let g = 1; g < gears.items.length; g++) {
					const other = gears.items[g];
					nearest = Math.min(nearest, Math.hypot(other.x - (item.x + Math.cos(a) * radius), other.y - (item.y + Math.sin(a) * radius)));
				}
				if (nearest > best) { best = nearest; orbit = a; }
			}
			for (let k = 0; k < 3; k++) {
				const a = orbit + k * (Math.PI * 2 / 3);
				particlesSpawn(item.x + Math.cos(a) * radius, item.y + Math.sin(a) * radius, 0, {rgb: [1, 0.4, 0.1]});
			}
			return {x: item.x, y: item.y};
		};
		const spawnGravity = () => {
			const item = gears.items[0];
			for (let i = 0; i < 60; i++) {
				particlesSpawn(item.x + (i % 8) * 3 - 10, item.y - 20 - Math.floor(i / 8) * 3, 0, {rgb: [0.2, 0.7, 1]});
			}
			return {x: item.x, y: item.y};
		};
		// bare `gpu` reaches the script-scope binding; window.gpu is undefined for const globals
		const runSteps = async steps => {
			let usedGpu = 0;
			for (let k = 0; k < steps; k++) {
				if (gpu.available) { usedGpu++; await gpu.stepMaterial(1 / 60); }
				else particles.step(1 / 60);
			}
			return {usedGpu, available: gpu.available};
		};
		const snapshot = center => {
			const n = particles.count;
			const x = new Array(n), y = new Array(n), color = new Array(n * 3);
			for (let i = 0; i < n; i++) {
				x[i] = particles.x[i]; y[i] = particles.y[i];
				color[i * 3] = particles.r[i]; color[i * 3 + 1] = particles.g[i]; color[i * 3 + 2] = particles.b[i];
			}
			return {n, x, y, color, cx: center.x, cy: center.y};
		};
		const both = (fn, ...args) => Promise.all([gpuPage.evaluate(fn, ...args), cpuPage.evaluate(fn, ...args)]);
		const drift = (a, b) => {
			let sum = 0, max = 0;
			for (let i = 0; i < a.n; i++) {
				const d = Math.hypot(a.x[i] - b.x[i], a.y[i] - b.y[i]);
				sum += d; max = Math.max(max, d);
			}
			return {mean: sum / Math.max(1, a.n), max};
		};

		// A: free roll-off on a flat disc — tight per-index tolerance (no contacts, no removals)
		await both(setup, 'flat');
		const freeCenters = await both(spawnFree);
		assert.deepEqual(freeCenters[0], freeCenters[1], 'free parity: both pages laid out the same gears');
		const afterSpawn = await gpuPage.evaluate(() => ({available: gpu.available, reason: gpu.reason}));
		const freeSteps = await both(runSteps, 60);
		const gpuState = await gpuPage.evaluate(() => ({available: gpu.available, reason: gpu.reason}));
		assert.deepEqual(freeSteps[0], {usedGpu: 60, available: true},
			`free parity: every step ran on compute; afterSpawn=${JSON.stringify(afterSpawn)} gpuState=${JSON.stringify(gpuState)}`);
		assert.deepEqual(freeSteps[1], {usedGpu: 0, available: false}, 'free parity: CPU page never touched the device');
		const [freeGpu, freeCpu] = await both(snapshot, freeCenters[0]);
		assert.equal(freeGpu.n, 3, 'free parity: count on GPU');
		assert.deepEqual(freeGpu.color, freeCpu.color, 'free parity: colors are physics-invariant');
		const free = drift(freeGpu, freeCpu);
		assert.ok(free.max < 0.05 && free.mean < 0.01,
			`free parity: mean ${free.mean.toFixed(4)} max ${free.max.toFixed(4)} px (want mean<0.01 max<0.05)`);

		// B: free orbit inside the tooth band — exercises the WGSL contour ray cast
		await both(setup, 'teeth');
		const teethCenters = await both(spawnFree);
		assert.deepEqual(teethCenters[0], teethCenters[1], 'teeth parity: both pages laid out the same gears');
		const teethSteps = await both(runSteps, 40);
		assert.deepEqual(teethSteps[0], {usedGpu: 40, available: true}, 'teeth parity: every step ran on compute');
		const [teethGpu, teethCpu] = await both(snapshot, teethCenters[0]);
		assert.equal(teethGpu.n, teethCpu.n, 'teeth parity: count');
		assert.deepEqual(teethGpu.color, teethCpu.color, 'teeth parity: colors');
		const teeth = drift(teethGpu, teethCpu);
		assert.ok(teeth.max < 1.5 && teeth.mean < 0.15,
			`teeth parity: mean ${teeth.mean.toFixed(4)} max ${teeth.max.toFixed(4)} px (want mean<0.15 max<1.5)`);

		// C: gravity pile — contacts, walls and layer transfer; compare sorted radial spread
		await both(setup, 'flat');
		await both(() => { particles.mode = 'gravity'; });
		const gravCenters = await both(spawnGravity);
		const gravSteps = await both(runSteps, 120);
		assert.deepEqual(gravSteps[0], {usedGpu: 120, available: true}, 'gravity parity: every step ran on compute');
		const [gravGpu, gravCpu] = await both(snapshot, gravCenters[0]);
		assert.equal(gravGpu.n, 60, 'gravity parity: count');
		assert.deepEqual(gravGpu.color, gravCpu.color, 'gravity parity: colors');
		const radial = snap => snap.x.map((x, i) => Math.hypot(x - snap.cx, snap.y[i] - snap.cy)).sort((a, b) => a - b);
		const rg = radial(gravGpu), rc = radial(gravCpu);
		let sum = 0, max = 0;
		for (let i = 0; i < rg.length; i++) {
			const d = Math.abs(rg[i] - rc[i]);
			sum += d; max = Math.max(max, d);
		}
		assert.ok(max < 5 && sum / rg.length < 1,
			`gravity parity: radial mean ${(sum / rg.length).toFixed(4)} max ${max.toFixed(4)} px (want mean<1 max<5)`);

		// random layer policy has no cross-backend RNG parity — just prove it stays finite and intact
		await both(setup, 'flat');
		await gpuPage.evaluate(() => {
			particles.layers = 'random';
			for (let i = 0; i < 40; i++) particlesSpawn(gears.items[0].x + (i % 5) * 3 - 6, gears.items[0].y - 15, 0, {rgb: [1, 1, 1]});
		});
		const randomSteps = await gpuPage.evaluate(runSteps, 20);
		assert.deepEqual(randomSteps, {usedGpu: 20, available: true}, 'random layers: still on compute');
		const randomSnap = await gpuPage.evaluate(() => {
			let finite = true;
			for (let i = 0; i < particles.count; i++) {
				finite = finite && Number.isFinite(particles.x[i]) && Number.isFinite(particles.y[i])
					&& Number.isFinite(particles.vx[i]) && Number.isFinite(particles.vy[i]);
			}
			return {n: particles.count, finite};
		});
		assert.deepEqual(randomSnap, {n: 40, finite: true}, 'random layers: GPU stays finite with a stable count');
		console.log(`parity_free_mean=${free.mean.toFixed(4)}_max=${free.max.toFixed(4)} teeth_mean=${teeth.mean.toFixed(4)}_max=${teeth.max.toFixed(4)} gravity_radial_mean=${(sum / rg.length).toFixed(4)}_max=${max.toFixed(4)}`);
	} finally {
		await gpuPage.close();
		await cpuPage.close();
	}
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

// ink parity: two overlapping discs, level mode, spun while the material steps on both backends; the
// GPU readback must match the CPU arrays within tolerance and leveling must have actually exchanged ink
async function checkInkParity(browser, file) {
	const setup = () => {
		sim.timeScale = 0;
		gears.seed = 9003;
		gears.profile = 'flat';
		gears.toothModule = 6;
		gears.countConnected = 0;
		gears.countOverlapped = 2;
		gears.countConcentric = 0;
		gears.radiusAvg = 80;
		gears.radiusSpread = 0.2;
		gears.placement = 'dense';
		gears.regenerate();
		for (const item of gears.items) item.omega = 1.0;
		ink.redistMode = 'level';
		ink.transferRate = 0.6;
		ink.fill(gears.items[0], {rgb: [1, 0.2, 0.05]}, true);
		ink.fill(gears.items[1], {rgb: [0.05, 0.2, 1]}, true);
		// regenerate while paused leaves the pairs of the boot scene behind (the app rebuilds them on
		// the first unpaused frame); stepping here must do the same bookkeeping before transferring
		ink.pairsDirty = true;
	};
	const stepInk = async steps => {
		for (let i = 0; i < steps; i++) {
			if (gpu.available) await gpu.stepInk(1 / 60);
			else ink.step(1 / 60);
		}
		return {available: gpu.available};
	};
	const snapshot = () => {
		const sum = item => { const s = ink.surfaces.get(item); if (!s) return 0; let t = 0; for (let i = 0; i < s.data.length; i++) t += s.data[i]; return t; };
		const both = item => { const s = ink.surfaces.get(item); if (!s) return false; let r = 0, g = 0, b = 0; for (let i = 0; i < s.data.length; i += 3) { if (s.data[i] > 0.01) r++; if (s.data[i + 1] > 0.01) g++; if (s.data[i + 2] > 0.01) b++; } return r > 0 && g > 0 && b > 0; };
		return {total: sum(gears.items[0]) + sum(gears.items[1]), bothA: both(gears.items[0]), bothB: both(gears.items[1]), available: gpu.available, reason: gpu.reason, gpuSteps: gpu.inkGpuSteps, cpuSteps: gpu.inkCpuSteps};
	};
	// the pages run one after the other so a constrained device never hosts two contexts at once
	const runFixture = async forceCpu => {
		const page = await browser.newPage({viewport: {width: 720, height: 560}});
		try {
			await page.goto(forceCpu ? file + '?forcecpu=1' : file);
			await page.waitForFunction(() => gears.items.length > 0 && gpu.reason !== 'starting');
			await page.evaluate(setup);
			await page.evaluate(stepInk, 60);
			const state = await page.evaluate(snapshot);
			const shot = await stageShot(page);
			return {state, shot};
		} finally {
			await page.close();
		}
	};
	const {state: gpuState, shot: gpuShot} = await runFixture(false);
	const {state: cpuState, shot: cpuShot} = await runFixture(true);
	assert.equal(gpuState.available, true, `ink parity: GPU page uses the WebGPU ink path (reason: ${gpuState.reason})`);
	assert.ok(gpuState.gpuSteps > 0, `ink parity: the device executed the ink compute (${gpuState.gpuSteps} gpu / ${gpuState.cpuSteps} cpu steps)`);
	assert.ok(gpuState.bothA && gpuState.bothB, 'ink parity: leveling exchanged both colors onto each gear');
	assert.ok(Math.abs(gpuState.total - cpuState.total) < 0.05, `ink parity: conserved totals agree (gpu=${gpuState.total.toFixed(4)} cpu=${cpuState.total.toFixed(4)})`);
	const diff = await compare(browser, gpuShot, cpuShot);
	console.log(`ink_parity_gpu_steps=${gpuState.gpuSteps} ink_parity_cpu_steps=${gpuState.cpuSteps} ink_parity_mean=${diff.mean.toFixed(3)} ink_parity_over=${diff.over.toFixed(5)}`);
	assert.ok(diff.mean < 1.0 && diff.over < 0.02, `ink parity (level, spun): ${JSON.stringify(diff)}`);
}

async function checkHdrBootAndPop(browser, file) {
	const hdrInit = () => {
		const orig = window.matchMedia.bind(window);
		window.matchMedia = query => query === '(dynamic-range: high)'
			? {matches: true, media: query, addEventListener() {}, removeEventListener() {}}
			: orig(query);
	};
	const page = await browser.newPage({viewport: {width: 1000, height: 720}});
	const errors = [];
	page.on('pageerror', error => errors.push(error.message));
	try {
		await page.addInitScript(hdrInit);
		await page.goto(file);
		await page.waitForFunction(() => gpu.available && gpu.reason !== 'starting' && presets.selected === 'custom-2');
		const boot = await page.evaluate(() => ({
			selected: presets.selected,
			selectValue: $('preset-select').value,
			name: presets.find(presets.selected).name,
			headroom: gpu.headroom,
			sources: tools.sources.length,
			toneMap: render.toneMap,
			exposure: render.exposure
		}));
		assert.equal(boot.selected, 'custom-2', 'HDR display boots on custom-2');
		assert.equal(boot.selectValue, 'custom-2', 'preset dropdown reflects custom-2');
		assert.equal(boot.name, 'hdr #2', 'custom-2 resolves to hdr #2');
		assert.ok(boot.headroom > 1, 'HDR headroom detected');
		assert.equal(boot.sources, 19, 'hdr #2 composition living brushes loaded');
		assert.equal(boot.toneMap, 'reinhard');
		assert.equal(boot.exposure, 2.5);

		// Switching to HDR pop flips to level mode on the live scene and steps on WebGPU cleanly
		const pop = await page.evaluate(async () => {
			sim.timeScale = 0;
			presets.apply('hdr-pop');
			sim.timeScale = 0;
			tools.step(1 / 30);
			const stepsBefore = gpu.inkGpuSteps;
			await gpu.stepInk(1 / 30);
			return {redist: ink.redistMode, available: gpu.available, gained: gpu.inkGpuSteps - stepsBefore};
		});
		assert.equal(pop.redist, 'level');
		assert.equal(pop.available, true);
		assert.ok(pop.gained >= 1, 'HDR pop executes ink compute on WebGPU');

		// Share links must not be overwritten by HDR auto-preset
		const shareUrl = await page.evaluate(() => {
			presets.apply('base', 'all');
			sim.timeScale = 0;
			return share.url();
		});
		const restoredPage = await browser.newPage({viewport: {width: 1000, height: 720}});
		try {
			await restoredPage.addInitScript(hdrInit);
			await restoredPage.goto(shareUrl);
			await restoredPage.waitForFunction(() => gpu.available && gpu.reason !== 'starting');
			await frames(restoredPage, 2);
			assert.notEqual(await restoredPage.evaluate(() => presets.selected), 'custom-2', 'share link scene is preserved on HDR display');
			assert.equal(await restoredPage.evaluate(() => tools.sources.length), 0);
		} finally {
			await restoredPage.close();
		}
		assert.deepEqual(errors, []);
	} finally {
		await page.close();
	}
}

async function run() {
	const browser = await chromium.launch({headless: true, executablePath: process.env.CHROMIUM_PATH || undefined, args: gpuArgs});
	try {
		const file = pathToFileURL(path.resolve(__dirname, '../index.html')).href;
		const glass = await checkParity(browser, file, {glass: true, toneMap: 'hue'});
		const opaque = await checkParity(browser, file, {glass: false, toneMap: 'reinhard'});
		await checkParticlesAndHdr(browser, file);
		await checkHdrBootAndPop(browser, file);
		await checkSimParity(browser, file);
		await checkInkParity(browser, file);
		await checkFallback(browser, file);
		console.log(`gpu_glass_mean=${glass.mean.toFixed(3)} gpu_glass_over=${glass.over.toFixed(5)} gpu_opaque_mean=${opaque.mean.toFixed(3)} gpu_opaque_over=${opaque.over.toFixed(5)} particles=pass hdr_boot=pass ink=pass fallback=pass`);
	} finally { await browser.close(); }
}

run().catch(error => { console.error(error); process.exitCode = 1; });
