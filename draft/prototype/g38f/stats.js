// owns: floating stats bar under the toolbar
// edit for: stat fields shown

const statRefs = {};

function initStats() {
	statRefs.total = $('st-total');
	statRefs.over = $('st-over');
	statRefs.conn = $('st-conn');
	statRefs.conc = $('st-conc');
	statRefs.size = $('st-size');
	statRefs.speed = $('st-speed');
	statRefs.mat = $('st-mat');
	statRefs.glassBtn = $('glass-btn');
	statRefs.glassLabel = $('glass-label');
	statRefs.drivers = $('drivers-active');

	statRefs.glassBtn.addEventListener('click', () => {
		state.globalGlassMode = !state.globalGlassMode;
		syncStats();
	});
}

function syncStats() {
	const r = statRefs;
	const s = state.stats;
	r.total.textContent = s.totalGears;
	r.over.textContent = s.overlappedCount;
	r.conn.textContent = s.connectedCount;
	r.conc.textContent = s.concentricCount;
	r.size.textContent = s.averageSize + 'px';
	r.speed.textContent = s.averageSpeed + ' rad/s';
	r.mat.textContent = s.totalMaterialStored;
	r.glassLabel.textContent = state.globalGlassMode ? 'Glass Transparent' : 'Opaque Metallic';
	r.glassBtn.classList.toggle('glass', state.globalGlassMode);
	r.glassBtn.classList.toggle('metal', !state.globalGlassMode);

	let drivers = 0;
	for (const g of state.gears) {
		if (g.isDriver && Math.abs(g.freq) > 0.01) drivers++;
	}
	r.drivers.hidden = drivers === 0;
	r.drivers.textContent = 'Drivers Active: ' + drivers;
}
