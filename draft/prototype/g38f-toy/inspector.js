// owns: selected-gear inspector panel — readouts, editing, snapping, deletion
// edit for: inspector sections, actions

const inspRefs = {};
const inspComp = { r: 0, g: 0, b: 0, total: 0, dominant: null };
let inspSelKey = '';
let inspMatKey = '';
let inspRelsKey = '';
let inspSnapKey = '';

function initInspector() {
	const box = $('inspector');
	inspRefs.box = box;
	inspRefs.freq = null;
	inspRefs.radius = null;

	box.addEventListener('click', onInspectorClick);
	box.addEventListener('input', onInspectorInput);
}

function onInspectorClick(e) {
	const actEl = e.target.closest('[data-act]');
	if (!actEl) return;
	const act = actEl.dataset.act;
	const gear = currentGear();
	if (act === 'close') {
		selectGear(null);
		return;
	}
	if (!gear) return;

	if (act === 'reverse') {
		gear.freq = -gear.freq;
		gear.isDriver = true;
		gearEdited(gear);
	} else if (act === 'stop') {
		gear.freq = 0;
		gear.isDriver = false;
		gearEdited(gear);
	} else if (act === 'driver') {
		gear.isDriver = !gear.isDriver;
	} else if (act === 'deposit') {
		const mat = state.selectedMaterial;
		gear.materials[mat.id] = Number(((gear.materials[mat.id] || 0) + 0.4).toFixed(2));
		sound.playMaterialSplash();
	} else if (act === 'purge') {
		gear.materials = {};
	} else if (act === 'delete') {
		state.gears = state.gears.filter(g => g.id !== gear.id);
		selectGear(null);
		state.dirty = true;
		sound.playSelect();
	} else if (act === 'select') {
		selectGear(actEl.dataset.gear);
	} else if (act === 'snap') {
		snapSelected(gear, actEl.dataset.target, actEl.dataset.mode);
	}
	syncInspector();
}

function onInspectorInput(e) {
	const gear = currentGear();
	if (!gear) return;
	if (e.target.id === 'insp-freq') {
		gear.freq = Number(e.target.value);
		gear.isDriver = true;
		gearEdited(gear);
	} else if (e.target.id === 'insp-radius') {
		gear.radius = Number(e.target.value);
		gear.teeth = Math.max(6, Math.round(gear.radius / 6));
		gearEdited(gear);
	}
}

// freq/radius edits ripple through the connected chain
function gearEdited(gear) {
	propagateKinematics(state.gears, state.rels, gear.id);
	state.dirty = true;
}

function snapSelected(gear, targetId, mode) {
	const target = state.gears.find(g => g.id === targetId);
	if (!target) return;
	const snapped = mode === 'touch' ? snapToMesh(gear, target) : snapToConcentric(gear, target);
	if (!snapped) {
		alert('Concentric pairing requires > 30% size difference between the two gears!');
		return;
	}
	gear.x = snapped.x;
	gear.y = snapped.y;
	propagateKinematics(state.gears, state.rels, target.id);
	state.dirty = true;
	sound.playSelect();
}

function currentGear() {
	if (!state.selectedGearId) return null;
	return state.gears.find(g => g.id === state.selectedGearId) || null;
}

function syncInspector() {
	const box = inspRefs.box;
	const gear = currentGear();
	if (!gear) {
		box.hidden = true;
		inspSelKey = '';
		return;
	}
	box.hidden = false;

	if (inspSelKey !== gear.id) {
		inspSelKey = gear.id;
		inspMatKey = '';
		inspRelsKey = '';
		inspSnapKey = '';
		box.innerHTML = inspectorMarkup(gear);
		inspRefs.freq = $('insp-freq');
		inspRefs.radius = $('insp-radius');
	}

	$('insp-coords').textContent =
		`X: ${Math.round(gear.x)} Y: ${Math.round(gear.y)} • Radius: ${gear.radius}px`;
	$('insp-freq-val').textContent = gear.freq.toFixed(2) + ' rad/s';
	$('insp-radius-val').textContent = `${gear.radius}px (${gear.teeth} teeth)`;
	if (document.activeElement !== inspRefs.freq) inspRefs.freq.value = gear.freq;
	if (document.activeElement !== inspRefs.radius) inspRefs.radius.value = gear.radius;

	syncMaterials(gear);
	syncRelationships(gear);
	syncSnapList(gear);
}

function syncMaterials(gear) {
	const comp = composeMaterials(gear.materials, inspComp);
	$('insp-dot').style.background = comp.dominant ? comp.dominant.color : '#38bdf8';
	const parts = [];
	for (const id in gear.materials) parts.push(id + ':' + gear.materials[id].toFixed(2));
	const matKey = parts.join(',');
	$('insp-mat-total').textContent = comp.total > 0 ? comp.total.toFixed(2) + ' units' : 'Empty';

	if (matKey !== inspMatKey) {
		inspMatKey = matKey;
		const list = $('insp-mat-list');
		if (comp.total <= 0.001) {
			list.innerHTML = '<p class="empty-note">Gear surface is clean. Click or draw to deposit material.</p>';
			return;
		}
		let html = '<div class="mat-box">';
		for (const id in gear.materials) {
			const amt = gear.materials[id];
			const mat = MATERIAL_MAP.get(id);
			if (!mat || amt <= 0.001) continue;
			const pct = Math.min(100, Math.round((amt / Math.max(1, comp.total)) * 100));
			html += `<div class="mat-row">
				<span class="mat-name"><i style="background:${mat.color}"></i>${mat.name}</span>
				<span class="mat-amt">${amt.toFixed(2)} (${pct}%)</span>
				<span class="mat-bar"><i style="width:${pct}%;background:${mat.color}"></i></span>
			</div>`;
		}
		list.innerHTML = html + '</div>';
	}
}

function syncRelationships(gear) {
	const rels = state.rels.filter(r => r.gear1Id === gear.id || r.gear2Id === gear.id);
	const parts = [];
	for (const rel of rels) {
		const partner = rel.gear1Id === gear.id ? rel.g2 : rel.g1;
		parts.push(partner.id + rel.type + partner.freq.toFixed(2));
	}
	const relsKey = parts.join('|');
	$('insp-rel-count').textContent = `Active Gear Relationships (${rels.length}):`;
	if (relsKey === inspRelsKey) return;
	inspRelsKey = relsKey;

	const list = $('insp-rels');
	if (!rels.length) {
		list.innerHTML = '<p class="empty-note">Isolated gear. Drag near another gear to connect or overlap.</p>';
		return;
	}
	let html = '';
	for (const rel of rels) {
		const partner = rel.gear1Id === gear.id ? rel.g2 : rel.g1;
		let detail = '';
		if (rel.type === 'mesh') detail = `Touch Rim (${(gear.radius / partner.radius).toFixed(2)}x ratio)`;
		else if (rel.type === 'concentric') detail = 'Concentric Locked (1:1)';
		else detail = `Overlap Flux Area: ${Math.round(rel.overlapArea || 0)}`;
		html += `<button class="rel-item" data-act="select" data-gear="${partner.id}">
			<span class="rel-main">
				<b>${partner.name || 'Gear #' + partner.id.slice(0, 4)}</b>
				<i>${detail}</i>
			</span>
			<span class="rel-freq">${partner.freq.toFixed(2)} rad/s</span>
		</button>`;
	}
	list.innerHTML = html;
}

function syncSnapList(gear) {
	// rebuilding interactive rows every tick would eat clicks; only refresh when the gear set changes
	const others = state.gears.filter(g => g.id !== gear.id).slice(0, 3);
	const snapKey = others.map(g => g.id).join(',');
	if (snapKey === inspSnapKey) return;
	inspSnapKey = snapKey;
	const list = $('insp-snap');
	if (!others.length) {
		list.innerHTML = '';
		return;
	}
	let html = '';
	for (const target of others) {
		html += `<div class="snap-row">
			<span class="snap-name">${target.name || target.id}</span>
			<button class="snap-btn touch" data-act="snap" data-mode="touch" data-target="${target.id}">Touch Rim</button>
			<button class="snap-btn conc" data-act="snap" data-mode="concentric" data-target="${target.id}">Concentric</button>
		</div>`;
	}
	list.innerHTML = html;
}

function inspectorMarkup(gear) {
	return `
		<div class="insp-head">
			<span class="insp-dot" id="insp-dot"></span>
			<div class="insp-title">
				<b id="insp-name">${gear.name || 'Gear #' + gear.id.slice(0, 5)}</b>
				<i id="insp-coords"></i>
			</div>
			<button class="icon-btn" data-act="close" title="Close">✕</button>
		</div>
		<div class="insp-sec">
			<div class="insp-row"><span>⚙ Rotation Frequency:</span><b id="insp-freq-val" class="sky"></b></div>
			<input type="range" id="insp-freq" min="-4" max="4" step="0.05" value="${gear.freq}">
			<div class="btn-row">
				<button data-act="reverse" title="Reverse rotation direction">Reverse</button>
				<button data-act="stop" title="Stop this gear">Stop</button>
				<button data-act="driver" class="${gear.isDriver ? 'rose' : ''}" title="Driver gears lead kinematic propagation">⚡ Driver</button>
			</div>
			<p class="hint-note">Mouse wheel or 2-finger pinch on canvas tunes speed!</p>
		</div>
		<div class="insp-sec">
			<div class="insp-row"><span>Radius / Size:</span><b id="insp-radius-val" class="green"></b></div>
			<input type="range" id="insp-radius" min="35" max="160" step="1" value="${gear.radius}">
		</div>
		<div class="insp-sec">
			<div class="insp-row"><span>✨ Stored Material Surface:</span><b id="insp-mat-total" class="pink"></b></div>
			<div id="insp-mat-list"></div>
			<div class="btn-row">
				<button data-act="deposit" class="grow">💧 + Deposit ${state.selectedMaterial.name.split(' ')[0]}</button>
				<button data-act="purge" class="rose">Purge</button>
			</div>
		</div>
		<div class="insp-sec">
			<span class="insp-label" id="insp-rel-count">Active Gear Relationships (0):</span>
			<div id="insp-rels"></div>
		</div>
		<div class="insp-sec">
			<span class="insp-label">Quick Alignment Snapping:</span>
			<div id="insp-snap"></div>
		</div>
		<div class="insp-foot">
			<button data-act="delete" class="rose">🗑 Delete Gear</button>
			<span class="gear-id">ID: ${gear.id}</span>
		</div>`;
}
