# ui.2 detach-and-attach worklog

plan id: ui.2 (plan-ui.2-attach-detach.md).
changed: gears.js — feature: snapGroup (members vs outside gears), detach with component re-rooting (driver kept or root promoted, omega unchanged), gearRelink resolve/attach/band-clear loop (concentric 0.65+depth<=2, rim 0.5, band push along release offset, re-resolve after nudges), snapshot cycles round-trip.
changed: input.js — feature: Move/Move-group drag dispatch with grab offsets, live detach during single Move, release relink, middle-button pan, dynamic cursor (grab/grabbing/crosshair), Delete/Backspace remove source, Escape clear selection (focus-guarded).
changed: share.js — validation: 'move-group' active tool, optional scene.cycles; tools.js — refactor: toolsEditing covers move-group, preview gated; gui.js/index.html/style.css — feature: #tool-move-group button + hints, cluster wrap; main.js — wiring: gears.onGroupsChanged = render.refresh.
changed: tests/attach-detach.test.js — new 7-test suite (train split/rejoin, 0.65/depth/speed, single vs group move, brushes ride, 4-gear cycle round-trip, odd-loop band); input/tools test mocks grow document/style/snapGroup/detach/relink; experiments/ui.2-browser-check.js — browser probe.
validation: node --check all; npm test 73/73; browser smoke file desktop+mobile pass; probe passes (tear to 4 roots, exact re-seat, group+brush translation, Escape/Delete, cursors, no page errors).
decisions: group snap probes every member against gears OUTSIDE the group (plan wording) — own-member candidates would quantize the drag; band-clear reports push count so relink re-resolves contacts a nudge disturbed; snap scratch zeroes dx/dy when nothing matches (stale-snapshot bug found by gear-movement).
decisions: test fixtures must read gears.items AFTER buildFrom clones them, and raw-pushed items need neighbors: [] — both caused phantom no-op detach/attach.
pitfalls: camera.screenX is canvas-local — playwright mouse coords need +rect.left/top; inputCursor must run above the pointerId capture guard or hover cursors never update.
next: teeth.2 tooth-surface ink, then gui.2 feedback plan.
