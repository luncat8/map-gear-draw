// owns: shared state, stage view/resize, frame loop, wiring and boot tail
// edit for: wiring, frame phases, boot order

const $ = id => document.getElementById(id);

const DEFAULT_SETTINGS = {
	drawMode: true,
	glass: true,
	flux: true,
	showLinks: true,
	paused: false,
	showIds: true,
	brushSize: 38,
	color: '',
};

const state = {
	world: null,
	settings: DEFAULT_SETTINGS,
	selectedId: null,
	hoverId: null,
	layout: 0,
	fps: 60,
	view: { scale: 1, ox: 0, oy: 0, dpr: 1, width: 800, height: 520 },
};

// mutated in place each frame so the render path allocates nothing
const renderOpts = {
	view: state.view,
	settings: DEFAULT_SETTINGS,
	selectedId: null,
	hoverId: null,
	time: 0,
	charging: 0,
	pointer: null,
	canvas: null,
};

let stageEl = null;
let atlasCtx = null;
let lastFrame = 0;
let lastUi = 0;
let frames = 0;
let fpsClock = 0;

function resizeStage() {
	const rect = stageEl.getBoundingClientRect();
	const dpr = Math.min(window.devicePixelRatio || 1, 2);
	const canvas = renderOpts.canvas;
	canvas.width = Math.max(1, Math.floor(rect.width * dpr));
	canvas.height = Math.max(1, Math.floor(rect.height * dpr));
	const scale = Math.min(rect.width / WORLD.w, rect.height / WORLD.h);
	const v = state.view;
	v.scale = scale;
	v.ox = (rect.width - WORLD.w * scale) / 2;
	v.oy = (rect.height - WORLD.h * scale) / 2;
	v.dpr = dpr;
	v.width = rect.width;
	v.height = rect.height;
}

function frame(now) {
	const dt = Math.min(0.05, (now - lastFrame) / 1000);
	lastFrame = now;
	frames++;
	if (now - fpsClock > 500) {
		state.fps = Math.round((frames * 1000) / (now - fpsClock));
		frames = 0;
		fpsClock = now;
	}
	const s = state.settings;
	if (!s.paused) stepWorld(state.world, dt, s);

	renderOpts.settings = s;
	renderOpts.selectedId = state.selectedId;
	renderOpts.hoverId = state.hoverId;
	renderOpts.time = now / 1000;
	renderOpts.charging = chargeProgress(now);
	renderScene(atlasCtx, state.world, renderOpts);

	if (now - lastUi > 140) {
		lastUi = now;
		publishUi();
	}
	requestAnimationFrame(frame);
}

function boot() {
	state.world = createWorld(0);
	state.settings.color = PALETTE[0].hex;
	state.selectedId = 2;
	stageEl = $('stage');
	renderOpts.canvas = $('atlas');
	renderOpts.pointer = pointerPos;
	atlasCtx = renderOpts.canvas.getContext('2d');
	resizeStage();
	const ro = new ResizeObserver(resizeStage);
	ro.observe(stageEl);
	window.addEventListener('resize', resizeStage);
	initInput(renderOpts.canvas);
	initUi();
	publishUi();
	fpsClock = performance.now();
	lastFrame = fpsClock;
	requestAnimationFrame(frame);
}

boot();
