// owns: canvas viewport sizing, world/screen mapping and pan/zoom transforms
// edit for: fit margins, resolution and camera gestures
const camera = {
	x: 0, y: 0, scale: 1, fitScale: 1, width: 1, height: 1, pixelRatio: 1,
	canvas: null, init: cameraInit, fit: cameraFit, pan: cameraPan, zoomAt: cameraZoomAt,
	screenX: x => (x - camera.x) * camera.scale + camera.width / 2,
	screenY: y => (y - camera.y) * camera.scale + camera.height / 2,
	worldX: x => (x - camera.width / 2) / camera.scale + camera.x,
	worldY: y => (y - camera.height / 2) / camera.scale + camera.y
};

function cameraInit(canvas) {
	camera.canvas = canvas;
	new ResizeObserver(cameraResize).observe(canvas);
	cameraResize();
}

function cameraResize() {
	const rect = camera.canvas.getBoundingClientRect();
	const width = Math.max(1, rect.width);
	const height = Math.max(1, rect.height);
	const pixelRatio = Math.min(2, window.devicePixelRatio || 1);
	if (camera.width === width && camera.height === height && camera.pixelRatio === pixelRatio && camera.canvas.width === Math.round(width * pixelRatio)) return;
	camera.width = width;
	camera.height = height;
	camera.pixelRatio = pixelRatio;
	camera.canvas.width = Math.round(camera.width * camera.pixelRatio);
	camera.canvas.height = Math.round(camera.height * camera.pixelRatio);
	cameraFit();
}

function cameraFit() {
	camera.x = 0;
	camera.y = 0;
	camera.scale = 1;
	camera.fitScale = 1;
	if (!gears.items.length) return;
	let left = Infinity;
	let top = Infinity;
	let right = -Infinity;
	let bottom = -Infinity;
	for (const item of gears.items) {
		const radius = item.outerR ?? item.r;
		left = Math.min(left, item.x - radius);
		top = Math.min(top, item.y - radius);
		right = Math.max(right, item.x + radius);
		bottom = Math.max(bottom, item.y + radius);
	}
	camera.x = (left + right) / 2;
	camera.y = (top + bottom) / 2;
	camera.scale = Math.min(camera.width / ((right - left) * 1.16), camera.height / ((bottom - top) * 1.16));
	camera.fitScale = camera.scale;
}

function cameraPan(dx, dy) {
	camera.x -= dx / camera.scale;
	camera.y -= dy / camera.scale;
}

// zoom keeps the world point under the cursor fixed; the clamp is relative to the last fit
function cameraZoomAt(sx, sy, factor) {
	if (!Number.isFinite(factor) || factor <= 0) return;
	const wx = camera.worldX(sx);
	const wy = camera.worldY(sy);
	camera.scale = Math.max(camera.fitScale * 0.5, Math.min(camera.fitScale * 12, camera.scale * factor));
	camera.x = wx - (sx - camera.width / 2) / camera.scale;
	camera.y = wy - (sy - camera.height / 2) / camera.scale;
}

if (typeof module !== 'undefined') module.exports = {camera};
