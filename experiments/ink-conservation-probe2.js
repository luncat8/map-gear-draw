global.document = {createElement() {
	return {getContext() { return {
		createImageData(width, height) { return {data: new Uint8ClampedArray(width * height * 4)}; },
		putImageData() {}
	}; }};
}};
const {ink} = require('../ink');
const {render} = require('../render');
global.render = render;
const {gears} = require('../gears');
global.gears = gears;
const tex = ink.tex, stride = tex * tex * 3;
const sumArr = a => { let s = 0; for (let i = 0; i < a.length; i++) s += a[i]; return s; };
const maxArr = a => { let m = -Infinity; for (let i = 0; i < a.length; i++) if (a[i] > m) m = a[i]; return m; };
const minArr = a => { let m = Infinity; for (let i = 0; i < a.length; i++) if (a[i] < m) m = a[i]; return m; };

function setup() {
	ink.reset();
	gears.seed = 9003; gears.profile = 'flat'; gears.toothModule = 6;
	gears.countConnected = 0; gears.countOverlapped = 2; gears.countConcentric = 0;
	gears.radiusAvg = 80; gears.radiusSpread = 0.2; gears.placement = 'dense';
	gears.regenerate();
	for (const item of gears.items) item.omega = 1.0;
	ink.redistMode = 'level'; ink.transferRate = 0.6; ink.fadeHalfLife = 0; ink.gearColor = false; ink.fadeRandomHalfLife = 0;
	ink.fill(gears.items[0], {rgb: [1, 0.2, 0.05]}, true);
	ink.fill(gears.items[1], {rgb: [0.05, 0.2, 1]}, true);
	ink.pairsDirty = true; ink.rebuild();
}
function snap() { const m = new Map(); for (const it of gears.items) { const s = ink.surfaces.get(it); m.set(it, s ? Float32Array.from(s.data) : new Float32Array(stride)); } return m; }
function make(snapMap) { const m = new Map(); for (const it of gears.items) { const s = ink.createSurface(); s.data.set(snapMap.get(it)); m.set(it, s); } return m; }

function replica(surfaces, substeps, opts) {
	const n = gears.items.length;
	const deltaF = new Float32Array(n * stride);
	const deltaI = new Int32Array(n * stride);
	const FIX = opts.quantScale || 1024;
	for (let step = 0; step < substeps; step++) {
		for (const pair of ink.pairs) {
			if (pair.kind === 'rim') continue;
			const count = ink.lensMap(pair.fine, pair.coarse);
			if (!count) continue;
			const k = (ink.extent(pair.fine) / ink.extent(pair.coarse)) ** 2, rate = 0.6;
			const a = surfaces.get(pair.fine).data, b = surfaces.get(pair.coarse).data;
			const cSlot = gears.items.indexOf(pair.coarse);
			if (opts.sequential) {
				for (let i = 0; i < count; i++) {
					const f = ink.mapFine[i], c = ink.mapCoarse[i];
					for (let ch = 0; ch < 3; ch++) { const m = rate * (a[f + ch] - b[c + ch]); a[f + ch] -= m; b[c + ch] += m * k; }
				}
			} else {
				for (let i = 0; i < count; i++) {
					const f = ink.mapFine[i], c = ink.mapCoarse[i];
					for (let ch = 0; ch < 3; ch++) {
						const m = rate * (a[f + ch] - b[c + ch]); a[f + ch] -= m;
						if (opts.quantScale) deltaI[cSlot * stride + c + ch] += Math.floor(m * k * FIX + 0.5);
						else deltaF[cSlot * stride + c + ch] += m * k;
					}
				}
			}
		}
		if (!opts.sequential) {
			for (let s = 0; s < n; s++) {
				const d = surfaces.get(gears.items[s]).data; const base = s * stride;
				if (opts.quantScale) for (let i = 0; i < stride; i++) d[i] += deltaI[base + i] / FIX;
				else for (let i = 0; i < stride; i++) d[i] += deltaF[base + i];
			}
			deltaI.fill(0); deltaF.fill(0);
		}
	}
}

setup();
console.log('gears', gears.items.map((it,i)=>`${i}:r${it.r.toFixed(1)}@${it.x.toFixed(0)},${it.y.toFixed(0)}`).join(' '));
console.log('pairs', ink.pairs.map(p=>`${gears.items.indexOf(p.fine)}->${gears.items.indexOf(p.coarse)}`).join(' '));
const initial = snap();
console.log(`initial per-gear ${gears.items.map((it,i)=>sumArr(initial.get(it)).toFixed(1)).join(',')} sum01=${(sumArr(initial.get(gears.items[0]))+sumArr(initial.get(gears.items[1]))).toFixed(4)}`);
ink.pairsDirty = true;
for (let i = 0; i < 60; i++) ink.step(1/60);
const cpu = snap();
console.log(`cpu per-gear ${gears.items.map((it,i)=>sumArr(cpu.get(it)).toFixed(1)).join(',')} sum01=${(sumArr(cpu.get(gears.items[0]))+sumArr(cpu.get(gears.items[1]))).toFixed(4)} total=${gears.items.reduce((t,it)=>t+sumArr(cpu.get(it)),0).toFixed(4)}`);
gears.items.forEach((it,i)=>console.log(` cpu gear${i} min=${minArr(cpu.get(it)).toFixed(4)} max=${maxArr(cpu.get(it)).toFixed(4)}`));

function run(label, opts) {
	const surfaces = make(initial);
	ink.pairsDirty = true; ink.rebuild();
	replica(surfaces, 30, opts);
	const per = gears.items.map(it=>sumArr(surfaces.get(it).data));
	console.log(`${label} per-gear ${per.map(v=>v.toFixed(1)).join(',')} sum01=${(per[0]+per[1]).toFixed(4)} total=${per.reduce((a,b)=>a+b,0).toFixed(4)} sum01_diff=${((per[0]+per[1])-(sumArr(cpu.get(gears.items[0]))+sumArr(cpu.get(gears.items[1])))).toFixed(4)} total_diff=${(per.reduce((a,b)=>a+b,0)-gears.items.reduce((t,it)=>t+sumArr(cpu.get(it)),0)).toFixed(4)}`);
	gears.items.forEach((it,i)=>console.log(`  gear${i} min=${minArr(surfaces.get(it).data).toFixed(4)} max=${maxArr(surfaces.get(it).data).toFixed(4)}`));
	// per-texel diff stats
	let mean=0,max=0; for (const it of gears.items){ const g=surfaces.get(it).data,c=cpu.get(it); for(let i=0;i<g.length;i++){const d=Math.abs(g[i]-c[i]); mean+=d; if(d>max)max=d;} }
	mean/= (gears.items.length*stride);
	console.log(`  meanDiff=${mean.toFixed(5)} maxDiff=${max.toFixed(4)}`);
}
run('V0_Jacobi_quant1024', {sequential:false, quantScale:1024});
run('V1_Jacobi_noquant', {sequential:false, quantScale:0});
run('V2_sequential', {sequential:true, quantScale:0});
run('V3_Jacobi_quant1M', {sequential:false, quantScale:1048576});
run('V4_Jacobi_quant65536', {sequential:false, quantScale:65536});
run('V5_Jacobi_quant4096', {sequential:false, quantScale:4096});
run('V6_Jacobi_quant16384', {sequential:false, quantScale:16384});
