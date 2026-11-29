# ui.1 interaction

Replace 0.2 temporary input with selection, gated painting, speed control and camera gestures. Input owns pointer state; ink and tools own material writes.

## selection and drawing

- Hit-test in world coordinates in reverse gear array order. Mouse hover highlights and selects the topmost gear; touch/pen press selects it. Touch selection persists on release; mouse selection clears on leaving the canvas or hovering background. GUI pointer events never reach the canvas.
- A change of selected gear starts a 180 ms real-time draw delay. While pressed, paint only after the pointer has remained on that gear for the delay; repeated samples of the same gear do not restart it. A first press on a previously selected gear can paint immediately. Cancel pending strokes on pointer cancel, lost capture, regeneration or switching to a gesture.
- Use pointer capture for a drag, interpolate samples between accepted positions to avoid gaps, and convert each sample with the current camera and gear transform. Discard the pre-delay path on selection change. The temporary 0.2 brush remains until tools.1 supplies the tool API.

## speed and camera

- Wheel over a gear selects it as driver and scales its signed omega by 1.12 per normalized wheel notch; wheel over background zooms at the cursor. Pinch starting with both fingers on the same topmost gear scales its driver speed; otherwise pinch zooms and pans the camera. Do not also paint during a two-pointer gesture.
- Clamp the *driver* magnitude to a range that keeps all component gear speeds within a documented safe maximum after ratio propagation; do not clamp each linked gear independently and break the ratio. Define a small nonzero speed for restarting a stopped driver. Preserve direction.
- Drag starting on background pans; wheel/pinch zoom keeps the world point under the cursor/gesture centroid stable. Scale range = fit scale * 0.5..12. Use pointer events and `touch-action: none` on the canvas; handle wheel delta modes and prevent default only for handled canvas gestures.

## files and validation

- input.js owns event dispatch, selection and delay. camera.js owns transforms and camera actions; render.js draws highlight overlays. main.js wires them.
- Automated: topmost hit test, timer reset and cancellation, gesture transitions, driver ratios/clamping, cursor-anchored zoom and transform round trips.
- Manual: sweep pressed across overlaps without immediate marks, dwell to paint; wheel over a gear changes its entire group while background wheel zooms; mouse drag pans; touch pinch on gear changes speed, background pinch pans/zooms, with no stray paint. Check pointer cancellation and UI controls.
