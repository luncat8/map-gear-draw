// owns: presets and help modals — open/close state, preset card list
// edit for: modal content wiring

const modalRefs = {};

function initModals() {
	modalRefs.presets = $('modal-presets');
	modalRefs.help = $('modal-help');
	modalRefs.list = $('presets-list');

	for (const modal of [modalRefs.presets, modalRefs.help]) {
		modal.addEventListener('click', e => {
			if (e.target === modal) closeAll();
		});
	}
	for (const btn of document.querySelectorAll('[data-close]')) {
		btn.addEventListener('click', closeAll);
	}

	buildPresetCards();
	syncModals();
}

function buildPresetCards() {
	for (const preset of PRESET_SCENES) {
		const card = document.createElement('button');
		card.className = 'preset-card';
		card.dataset.preset = preset.id;
		card.innerHTML = `
			<span class="preset-main">
				<span class="preset-title">${preset.title}<em class="preset-active">Active</em></span>
				<span class="preset-sub">${preset.subtitle}</span>
				<span class="preset-desc">${preset.description}</span>
				<span class="preset-meta">${preset.gears.length} Gears · ${preset.theme.replace('-', ' ')}</span>
			</span>
			<span class="preset-load">Load Scene</span>`;
		card.addEventListener('click', () => {
			loadPreset(preset.id);
			closeAll();
		});
		modalRefs.list.appendChild(card);
	}
}

function openModal(name) {
	if (name === 'presets') state.presetsOpen = true;
	else state.helpOpen = true;
	syncModals();
}

function closeAll() {
	state.presetsOpen = false;
	state.helpOpen = false;
	syncModals();
}

function syncModals() {
	modalRefs.presets.hidden = !state.presetsOpen;
	modalRefs.help.hidden = !state.helpOpen;
	for (const card of modalRefs.list.children) {
		card.classList.toggle('active', card.dataset.preset === state.activePresetId);
	}
}
