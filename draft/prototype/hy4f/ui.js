// owns: panel DOM refs, readouts and section controls of the atlas
// edit for: panel layout, telemetry format, control wiring

const LAYOUT_NAMES = ['Workshop', 'Orrery', 'Cascade'];

const uiRefs = {};
const familyRows = [];
let toastTimer = 0;
let surfKey = '';
let familiesKey = '';

function initUi() {
	const r = uiRefs;
	r.hdrFamilies = $('hdr-families');
	r.hdrGears = $('hdr-gears');
	r.hdrStatus = $('hdr-status-text');
	r.hdrStatusWrap = $('hdr-status');
	r.hdrFps = $('hdr-fps');
	r.drawBtn = $('draw-btn');
	r.drawLabel = $('draw-label');
	r.drawSub = $('draw-sub');
	r.palette = $('palette-row');
	r.brush = $('brush');
	r.brushVal = $('brush-val');
	r.segGlass = $('seg-glass');
	r.segOpaque = $('seg-opaque');
	r.tgLinks = $('tg-links');
	r.tgFlux = $('tg-flux');
	r.tgIds = $('tg-ids');
	r.selTag = $('sel-tag');
	r.selHz = $('sel-hz');
	r.freqSlider = $('freq-slider');
	r.selControls = $('sel-controls');
	r.selHint = $('sel-hint');
	r.clearBtn = $('clear-btn');
	r.regenBtn = $('regen-btn');
	r.pauseBtn = $('pause-btn');
	r.pauseLabel = $('pause-label');
	r.badgeAtlas = $('badge-atlas');
	r.badgeSel = $('badge-sel');
	r.hintText = $('hint-text');
	r.atlas = $('atlas');
	r.toast = $('toast');
	r.teleSize = $('tele-size');
	r.teleSpeed = $('tele-speed');
	r.teleMaterial = $('tele-material');
	r.surfTag = $('surf-tag');
	r.surfBody = $('surf-body');
	r.familiesTag = $('families-tag');
	r.familiesList = $('families-list');

	buildPalette();
	r.drawBtn.addEventListener('click', () => {
		state.settings.drawMode = !state.settings.drawMode;
		publishUi();
	});
	r.segGlass.addEventListener('click', () => {
		state.settings.glass = true;
		publishUi();
	});
	r.segOpaque.addEventListener('click', () => {
		state.settings.glass = false;
		publishUi();
	});
	r.tgLinks.addEventListener('click', () => {
		state.settings.showLinks = !state.settings.showLinks;
		publishUi();
	});
	r.tgFlux.addEventListener('click', () => {
		state.settings.flux = !state.settings.flux;
		publishUi();
	});
	r.tgIds.addEventListener('click', () => {
		state.settings.showIds = !state.settings.showIds;
		publishUi();
	});
	r.brush.addEventListener('input', () => {
		state.settings.brushSize = Number(r.brush.value);
		publishUi();
	});
	r.freqSlider.addEventListener('input', () => {
		if (state.selectedId === null) return;
		setFrequency(state.world, state.selectedId, Number(r.freqSlider.value));
		publishUi();
	});
	$('freq-minus').addEventListener('click', () => bumpFrequency(-0.02));
	$('freq-plus').addEventListener('click', () => bumpFrequency(0.02));

	for (const btn of document.querySelectorAll('[data-layout]')) {
		btn.addEventListener('click', () => loadLayout(Number(btn.dataset.layout)));
	}
	r.clearBtn.addEventListener('click', () => {
		clearMaterial(state.world);
		publishUi();
		showToast('All surfaces drained');
	});
	r.regenBtn.addEventListener('click', () => loadLayout(state.layout, 'Map regenerated'));
	r.pauseBtn.addEventListener('click', () => {
		state.settings.paused = !state.settings.paused;
		publishUi();
	});
	r.familiesList.addEventListener('click', e => {
		const btn = e.target.closest('[data-family]');
		if (!btn) return;
		const familyId = Number(btn.dataset.family);
		const gear = state.world.gears.find(g => g.component === familyId);
		if (gear) {
			state.selectedId = gear.id;
			publishUi();
		}
	});
}

function buildPalette() {
	for (const p of PALETTE) {
		const btn = document.createElement('button');
		btn.title = p.name;
		btn.style.background = `radial-gradient(circle at 35% 30%, ${p.hex}, ${p.hex}55 60%, transparent)`;
		btn.addEventListener('click', () => {
			state.settings.color = p.hex;
			publishUi();
		});
		uiRefs.palette.appendChild(btn);
	}
}

function bumpFrequency(delta) {
	if (state.selectedId === null) return;
	const g = state.world.gears.find(x => x.id === state.selectedId);
	if (!g) return;
	const hz = g.omega / TAU + delta;
	setFrequency(state.world, g.id, hz);
	publishUi();
}

// called from the frame loop (~7Hz) and directly after control changes
function publishUi() {
	const r = uiRefs;
	const w = state.world;
	const stats = getStats(w);
	const sel = state.selectedId !== null ? w.gears.find(g => g.id === state.selectedId) : null;
	const s = state.settings;

	r.hdrFamilies.textContent = stats.components;
	r.hdrGears.textContent = w.gears.length;
	r.hdrStatus.textContent = s.paused ? 'PAUSED' : 'RUNNING';
	r.hdrStatusWrap.classList.toggle('is-paused', s.paused);
	r.hdrFps.textContent = state.fps + ' FPS';

	r.drawLabel.textContent = s.drawMode ? 'DRAW ACTIVE' : 'DRAW IDLE';
	r.drawSub.textContent = s.drawMode ? 'Press map to deposit material' : 'Selection & inspection only';
	r.drawBtn.classList.toggle('is-on', s.drawMode);
	for (let i = 0; i < PALETTE.length; i++) {
		r.palette.children[i].classList.toggle('is-on', PALETTE[i].hex === s.color);
	}
	if (Number(r.brush.value) !== s.brushSize && document.activeElement !== r.brush) r.brush.value = s.brushSize;
	r.brushVal.textContent = s.brushSize + 'px';

	r.segGlass.classList.toggle('is-on', s.glass);
	r.segOpaque.classList.toggle('is-on', !s.glass);
	r.tgLinks.classList.toggle('is-on', s.showLinks);
	r.tgFlux.classList.toggle('is-on', s.flux);
	r.tgIds.classList.toggle('is-on', s.showIds);

	r.pauseLabel.textContent = s.paused ? 'Resume rotation' : 'Pause rotation';
	r.badgeAtlas.textContent = 'Atlas / ' + LAYOUT_NAMES[state.layout];
	r.badgeSel.hidden = state.selectedId === null;
	if (state.selectedId !== null) r.badgeSel.textContent = 'SELECTED G' + String(state.selectedId).padStart(2, '0');
	r.hintText.textContent = s.drawMode
		? 'CLICK TO DEPOSIT · DRAG TO PAINT · 2-FINGER TO TUNE'
		: 'CLICK A GEAR TO SELECT · WHEEL TO TUNE';
	r.atlas.classList.toggle('draw', s.drawMode);

	if (sel) {
		r.selTag.textContent = 'G' + String(sel.id).padStart(2, '0');
		const hz = sel.omega / TAU;
		r.selHz.textContent = (hz >= 0 ? '+' : '') + hz.toFixed(3);
		if (document.activeElement !== r.freqSlider && Number(r.freqSlider.value) !== hz) r.freqSlider.value = hz;
		r.selControls.hidden = false;
		r.selHint.hidden = true;
	} else {
		r.selTag.textContent = 'NONE';
		r.selControls.hidden = true;
		r.selHint.hidden = false;
	}

	r.teleSize.textContent = stats.avgSize.toFixed(1);
	r.teleSpeed.textContent = stats.avgSpeed.toFixed(3);
	r.teleMaterial.textContent = Math.round(stats.totalMaterial);
	setPairs('mesh', stats.meshPairs, stats.meshGears);
	setPairs('overlap', stats.overlapPairs, stats.overlapGears);
	setPairs('conc', stats.concentricPairs, stats.concentricGears);

	publishSurface(sel);
	publishFamilies(w);
}

function setPairs(key, pairs, gears) {
	$(key + '-pairs').textContent = pairs;
	$(key + '-gears').textContent = gears + 'g';
}

function publishSurface(sel) {
	const r = uiRefs;
	if (!sel) {
		r.surfTag.textContent = '—';
		if (surfKey !== 'none') {
			surfKey = 'none';
			r.surfBody.innerHTML = '<p class="muted">Nothing selected.</p>';
		}
		return;
	}
	const links = state.world.links.filter(l => l.a === sel.id || l.b === sel.id);
	// rebuild only when selection, stored colour or links actually changed
	const key = sel.id + '|' + Math.round(sel.material.r) + ',' + Math.round(sel.material.g) + ',' + Math.round(sel.material.b) +
		'|' + links.map(l => (l.a === sel.id ? l.b : l.a) + l.type).join(',');
	if (key === surfKey) return;
	surfKey = key;
	r.surfTag.textContent = '#' + sel.id;
	const color = COMPONENT_COLORS[sel.component % COMPONENT_COLORS.length];
	const relChips = links.length
		? '<div class="chips">' + links.map(l => {
				const other = l.a === sel.id ? l.b : l.a;
				return `<span class="chip">G${other} <b class="${l.type}">${l.type}</b></span>`;
			}).join('') + '</div>'
		: '<p class="muted small">No mechanical links — free spinner.</p>';
	r.surfBody.innerHTML = `
		<div class="surf-head">
			<span class="surf-id" style="border-color:${color}55;color:${color};background:${color}12">G${sel.id}</span>
			<div>
				<p class="line">Radius ${sel.r.toFixed(0)}u · ${sel.teeth} teeth</p>
				<p class="muted small">${sel.omega >= 0 ? 'Clockwise' : 'Counter-clockwise'} · ${sel.isRoot ? 'family root' : 'ratio ' + sel.ratio.toFixed(2) + '×'}</p>
			</div>
		</div>
		<div class="bars">
			${['r', 'g', 'b'].map(ch => {
				const val = sel.material[ch];
				const pct = Math.min(100, (val / 235) * 100);
				const barColor = ch === 'r' ? '#ff8f7a' : ch === 'g' ? '#8effb4' : '#7fc7ff';
				return `<div class="bar-row"><span class="ch">${ch}</span><div class="bar"><i style="width:${pct}%;background:${barColor}"></i></div><span class="num">${Math.round(val)}</span></div>`;
			}).join('')}
		</div>
		<p class="muted small caps">Relations</p>
		${relChips}`;
}

function publishFamilies(w) {
	const rows = [];
	const counts = new Map();
	const freqs = new Map();
	for (const g of w.gears) {
		counts.set(g.component, (counts.get(g.component) || 0) + 1);
		freqs.set(g.component, w.freqs[g.component] || 0);
	}
	const ids = [...counts.keys()].sort((a, b) => counts.get(b) - counts.get(a));
	const key = ids.join(',') + '|' + ids.map(id => counts.get(id)).join(',');
	uiRefs.familiesTag.textContent = ids.length;
	if (key !== familiesKey) {
		familiesKey = key;
		uiRefs.familiesList.innerHTML = '';
		familyRows.length = 0;
		for (const id of ids) {
			const btn = document.createElement('button');
			btn.className = 'family';
			btn.dataset.family = id;
			const dot = document.createElement('span');
			dot.className = 'dot';
			dot.style.background = COMPONENT_COLORS[id % COMPONENT_COLORS.length];
			const fname = document.createElement('span');
			fname.className = 'fname';
			fname.textContent = 'Family ' + (id + 1);
			const fcount = document.createElement('span');
			fcount.className = 'fcount';
			fcount.textContent = counts.get(id) + 'g';
			const hz = document.createElement('span');
			hz.className = 'fhz';
			btn.append(dot, fname, fcount, hz);
			uiRefs.familiesList.appendChild(btn);
			familyRows.push({ id, hz, btn });
		}
	}
	const selComp = state.selectedId !== null ? w.gears.find(g => g.id === state.selectedId)?.component : null;
	for (const row of familyRows) {
		const hz = freqs.get(row.id) || 0;
		row.hz.textContent = (hz >= 0 ? '+' : '') + hz.toFixed(2);
		row.btn.classList.toggle('is-sel', row.id === selComp);
	}
}

function showToast(msg) {
	uiRefs.toast.textContent = msg;
	uiRefs.toast.classList.add('is-on');
	if (toastTimer) clearTimeout(toastTimer);
	toastTimer = setTimeout(() => {
		uiRefs.toast.classList.remove('is-on');
		toastTimer = 0;
	}, 2200);
}

function loadLayout(idx, msg) {
	state.world = createWorld(idx);
	state.layout = idx;
	state.selectedId = state.world.gears[0].id;
	surfKey = '';
	familiesKey = '';
	publishUi();
	showToast(msg || LAYOUT_NAMES[idx] + ' loaded');
}
