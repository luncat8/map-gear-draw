// owns: node smoke harness — boots a prototype page in a stub DOM, runs frames
// edit for: stub gaps, when a prototype starts using a new DOM/browser API
// usage: node experiments/dom_smoke.js <dir-or-html> [...]

const fs = require('fs');
const path = require('path');
const vm = require('vm');

function makeCtx() {
	const fixed = {
		canvas: null,
		createLinearGradient: () => ({ addColorStop() {} }),
		createRadialGradient: () => ({ addColorStop() {} }),
		measureText: () => ({ width: 0 }),
	};
	const store = {};
	return new Proxy(fixed, {
		get(t, p) {
			if (p in t) return t[p];
			if (p in store) return store[p];
			return () => undefined;
		},
		set(t, p, v) {
			store[p] = v;
			return true;
		},
	});
}

function makeElement(tag, doc) {
	const listeners = new Map();
	const el = {
		tagName: (tag || 'div').toUpperCase(),
		id: '',
		style: {},
		dataset: {},
		children: [],
		attributes: {},
		classList: {
			add() {},
			remove() {},
			toggle() {},
			contains: () => false,
		},
		innerHTML: '',
		textContent: '',
		value: '',
		title: '',
		hidden: false,
		clientWidth: 960,
		clientHeight: 640,
		offsetWidth: 960,
		offsetHeight: 640,
		checked: false,
		addEventListener(type, fn) {
			if (!listeners.has(type)) listeners.set(type, []);
			listeners.get(type).push(fn);
		},
		removeEventListener(type, fn) {
			const list = listeners.get(type);
			if (list) {
				const i = list.indexOf(fn);
				if (i >= 0) list.splice(i, 1);
			}
		},
		dispatch(type, ev) {
			for (const fn of listeners.get(type) || []) fn(Object.assign({ type, target: el, currentTarget: el, preventDefault() {}, stopPropagation() {} }, ev));
		},
		appendChild(child) {
			this.children.push(child);
			child.parentElement = this;
			return child;
		},
		append(...nodes) {
			for (const n of nodes) this.children.push(n);
		},
		remove() {},
		removeChild() {},
		setAttribute(k, v) {
			this.attributes[k] = String(v);
		},
		getAttribute(k) {
			return this.attributes[k] ?? null;
		},
		getBoundingClientRect: () => ({ left: 0, top: 0, right: 960, bottom: 640, width: 960, height: 640, x: 0, y: 0 }),
		querySelector: () => null,
		querySelectorAll: () => [],
		focus() {},
		blur() {},
		closest: () => null,
		contains: () => false,
		setPointerCapture() {},
		releasePointerCapture() {},
		hasPointerCapture: () => false,
	};
	if (el.tagName === 'CANVAS') {
		const ctx = makeCtx();
		el.getContext = () => ctx;
		el.toDataURL = () => 'data:,';
	}
	return el;
}

function buildSandbox(html, dir, errors) {
	const ids = new Set([...html.matchAll(/id="([^"]+)"/g)].map(m => m[1]));
	const rafQueue = [];
	const winListeners = new Map();
	const els = new Map();
	const now = { t: 0 };

	const doc = {
		getElementById(id) {
			if (!els.has(id)) {
				const el = makeElement(ids.has(id) ? 'div' : 'div', doc);
				el.id = id;
				els.set(id, el);
			}
			return els.get(id);
		},
		createElement(tag) {
			return makeElement(tag, doc);
		},
		querySelector: () => null,
		querySelectorAll: () => [],
		addEventListener() {},
		removeEventListener() {},
		activeElement: null,
	};
	doc.body = makeElement('body', doc);
	doc.documentElement = makeElement('html', doc);
	// canvas ids get a canvas element parented to a sized container, like the real page
	for (const m of html.matchAll(/<canvas[^>]*id="([^"]+)"/g)) {
		const cv = makeElement('canvas', doc);
		cv.id = m[1];
		cv.parentElement = makeElement('div', doc);
		els.set(m[1], cv);
	}

	class ImageStub {
		constructor() {
			this.complete = false;
			this.naturalWidth = 0;
			this.naturalHeight = 0;
			this._src = '';
		}
		set src(v) {
			this._src = v;
			this.complete = true;
			this.naturalWidth = 1120;
			this.naturalHeight = 720;
		}
		get src() {
			return this._src;
		}
	}
	class ResizeObserverStub {
		observe() {}
		unobserve() {}
		disconnect() {}
	}
	const audioParam = () => ({ setValueAtTime() {}, exponentialRampToValueAtTime() {}, linearRampToValueAtTime() {} });
	class AudioContextStub {
		constructor() {
			this.currentTime = 0;
			this.state = 'running';
			this.destination = {};
		}
		resume() {
			return Promise.resolve();
		}
		createOscillator() {
			return { type: '', frequency: audioParam(), connect() {}, start() {}, stop() {} };
		}
		createGain() {
			return { gain: audioParam(), connect() {} };
		}
		createBiquadFilter() {
			return { type: '', frequency: audioParam(), connect() {} };
		}
	}

	const sandbox = {
		console,
		performance: { now: () => now.t },
		requestAnimationFrame(cb) {
			rafQueue.push(cb);
			return rafQueue.length;
		},
		cancelAnimationFrame() {},
		setTimeout: () => 1,
		clearTimeout() {},
		setInterval: () => 1,
		clearInterval() {},
		alert(msg) {
			errors.push('alert: ' + msg);
		},
		Image: ImageStub,
		ResizeObserver: ResizeObserverStub,
		AudioContext: AudioContextStub,
		webkitAudioContext: AudioContextStub,
		devicePixelRatio: 1,
		innerWidth: 1280,
		innerHeight: 800,
		addEventListener(type, fn) {
			if (!winListeners.has(type)) winListeners.set(type, []);
			winListeners.get(type).push(fn);
		},
		removeEventListener() {},
		location: { href: 'file://' + dir + '/index.html' },
	};
	sandbox.window = sandbox;
	sandbox.self = sandbox;
	sandbox.document = doc;
	sandbox.globalThis = sandbox;
	vm.createContext(sandbox);

	return {
		sandbox,
		el: id => els.get(id),
		runFrames(count, stepMs) {
			for (let i = 0; i < count; i++) {
				const cbs = rafQueue.splice(0);
				now.t += stepMs;
				for (const cb of cbs) cb(now.t);
			}
		},
		fireWindow(type, ev) {
			for (const fn of winListeners.get(type) || []) {
				fn(Object.assign({ type, target: doc.body, preventDefault() {}, stopPropagation() {} }, ev));
			}
		},
		fireResize() {
			for (const fn of winListeners.get('resize') || []) fn({ type: 'resize' });
		},
	};
}

function fireCanvasInput(ctx, html) {
	const m = html.match(/<canvas[^>]*id="([^"]+)"/);
	if (!m) return;
	const cv = ctx.el(m[1]);
	if (!cv) return;
	// mouse path (g38f) and pointer path (hy4f) over the view centre
	cv.dispatch('mousedown', { clientX: 480, clientY: 320, button: 0, buttons: 1 });
	cv.dispatch('mousemove', { clientX: 500, clientY: 330, buttons: 1 });
	cv.dispatch('mouseup', { button: 0 });
	cv.dispatch('pointerdown', { pointerId: 1, clientX: 480, clientY: 320, button: 0 });
	cv.dispatch('pointermove', { pointerId: 1, clientX: 500, clientY: 330, buttons: 1 });
	cv.dispatch('pointerup', { pointerId: 1, button: 0 });
	cv.dispatch('wheel', { deltaY: -100, clientX: 480, clientY: 320 });
	cv.dispatch('touchstart', { touches: [{ clientX: 480, clientY: 320 }] });
	cv.dispatch('touchend', { touches: [], changedTouches: [{ clientX: 480, clientY: 320 }] });
}

function topLevelNames(code) {
	const names = new Map();
	for (const m of code.matchAll(/^(?:const|let|var|function|class)\s+([A-Za-z_$][\w$]*)/gm)) {
		if (!names.has(m[1])) names.set(m[1], m.index);
	}
	return names;
}

function smoke(htmlPath) {
	const dir = path.dirname(htmlPath);
	const html = fs.readFileSync(htmlPath, 'utf8');
	const srcs = [...html.matchAll(/<script[^>]*\bsrc="([^"]+)"/g)].map(m => m[1]);
	if (!srcs.length) throw new Error('no script src found in ' + htmlPath);

	const errors = [];
	const ctx = buildSandbox(html, dir, errors);
	const seen = new Map(); // name -> file (top-level scan)
	const idSet = new Set([...html.matchAll(/id="([^"]+)"/g)].map(m => m[1]));

	for (const src of srcs) {
		const file = path.join(dir, src);
		const code = fs.readFileSync(file, 'utf8');
		for (const [name] of topLevelNames(code)) {
			if (seen.has(name) && seen.get(name) !== src) {
				// function redeclare is silent at runtime; flag it here
				const a = fs.readFileSync(path.join(dir, seen.get(name)), 'utf8');
				const bIsFn = new RegExp('(?:^|\\n)function\\s+' + name + '\\b').test(code);
				const aIsFn = new RegExp('(?:^|\\n)function\\s+' + name + '\\b').test(a);
				if (bIsFn && aIsFn) errors.push(`duplicate global function "${name}" in ${seen.get(name)} and ${src}`);
			}
			seen.set(name, src);
			if (idSet.has(name)) errors.push(`global "${name}" (${src}) collides with element id`);
		}
		try {
			vm.runInContext(code, ctx.sandbox, { filename: src });
		} catch (e) {
			errors.push(`${src}: ${e.message}`);
			break;
		}
	}
	if (errors.length) return errors;

	try {
		ctx.runFrames(6, 16.7);
		ctx.fireResize();
		ctx.runFrames(3, 16.7);
		ctx.fireWindow('keydown', { code: 'KeyD', key: 'd' });
		ctx.fireWindow('keydown', { code: 'Space', key: ' ' });
		ctx.fireWindow('keydown', { code: 'Digit1', key: '1' });
		ctx.fireWindow('keydown', { key: 'Escape' });
		fireCanvasInput(ctx, html);
		for (const id of ['mode-select', 'mode-draw', 'btn-play', 'btn-flux', 'btn-reset', 'glass-btn', 'btn-presets', 'draw-btn', 'pause-btn', 'clear-btn', 'tg-links', 'seg-opaque']) {
			const el = ctx.el(id);
			if (el) el.dispatch('click', {});
		}
		ctx.runFrames(4, 16.7);
	} catch (e) {
		errors.push(`input: ${e.stack || e.message}`);
	}

	try {
		const gearsLen = vm.runInContext('typeof state !== "undefined" && state.gears ? state.gears.length : -1', ctx.sandbox);
		if (gearsLen === 0) errors.push('state.gears empty after boot');
	} catch (e) {
		errors.push('state probe: ' + e.message);
	}
	return errors;
}

let failed = 0;
const targets = process.argv.slice(2);
if (!targets.length) {
	console.error('usage: node experiments/dom_smoke.js <dir-or-html> [...]');
	process.exit(2);
}
for (const t of targets) {
	const html = t.endsWith('.html') ? t : path.join(t, 'index.html');
	const errors = smoke(html);
	if (errors.length) {
		failed++;
		console.log(`FAIL ${html}`);
		for (const e of errors) console.log('  - ' + e);
	} else {
		console.log(`ok   ${html}`);
	}
}
process.exit(failed ? 1 : 0);
