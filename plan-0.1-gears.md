# 0.1 gears

model, generation, rotation and rendering of gears as glass circles on a map.
no teeth, no ink yet — flat friction-contact circles only, so layout and motion are proven first.
plan-teeth.1-contact.md later adds teeth / triangles / sine teeth with shared pitch and phase-correct contact.

## gear model

- flat mode: r is both contact and visible radius; teeth.1 keeps r as pitch radius and adds outer bounds.
- gear = plain object: x, y, r (world px), angle (rad, accumulated), omega (rad/s, signed), parent (gear id or 0).
- kind is derived from geometry, never stored:
	- concentric: same center as parent (dist < 1px), radius ratio <= 0.65 — the >30% size difference rule.
	- rim-touch: |dist - (r_a + r_b)| <= 0.5px — mechanical pair.
	- overlapped: dist < r_a + r_b - eps and not concentric — no mechanical link; ink redistribution partner (0.2).
- z order = array order: concentric child right after its parent, else generation order. top gear = last under a point.

## rotation

- per frame: angle += omega * dt * sim.timeScale.
- mechanical groups: rim-touch edges (sign flip, ratio match) + concentric edges (same omega). one driver per group — the gear whose omega the user set; at generation the first gear of the group.
- propagation (on generation and on any omega change): BFS over group edges from the driver:
	- rim-touch: omega_b = omega_a * (r_a / r_b) * -1
	- concentric: omega_b = omega_a
- flat prototype: conflicting loops keep the first assignment; generation should prefer trees so this does
	not produce visible sliding. teeth.1 rejects incompatible cycles instead of retaining this shortcut.

## generation

- counts 0/0/0 explicitly generates an empty map; fit handles it without invalid bounds.
- counts define relations: countConnected = rim-touch pairs, countOverlapped = gears added overlapping existing ones, countConcentric = concentric children.
- radii and |omega| drawn from avg +- spread * random, omega sign varied.
- gears.seed is an unsigned 32-bit seed. generation uses a local seeded PRNG, never Math.random; the same
	seed and structural settings produce identical geometry, order, angles and speeds, independent of viewport.
- gears.grouping (0..1, default 0.8) biases connected/concentric attachments toward one dominant group.
	at 0, grow several small satellite groups; at 1, prefer a single main mechanical tree. counts remain
	relationship budgets, not density multipliers; report actual counts if bounded placement cannot fulfill them.
- start one root (radius near radiusAvg), then grow countConnected rim-touch children. choose a parent from
	the main tree with probability grouping, otherwise from a satellite tree (create its root if needed).
	new roots sit outside existing discs with generous whitespace; no viewport-dependent packing box.
- connected children: dist = r_a + r_b, radius ratio 0.4..1.0. sample angles with bounded retries,
	reject incidental overlap/contact with any gear other than the parent. prefer outward growth over dense knots.
- concentric: choose parents with the same grouping bias; child ratio 0.25..0.65, same omega as parent.
	reject a child that introduces unintended contact with other layers; allow nested stacks but cap depth at 2.
- overlapped: add independent layers targeting main/satellite groups with the grouping bias. require a clear
	partial lens (not near-containment), intersect at most two existing discs and reject incidental mechanical
	contacts. leave the rest of the composition open rather than using overlaps to fill every gap.
- group identity follows explicit tree edges; geometric checks classify overlaps but never couple arbitrary
	layers. insert concentric children directly after their parent; stable ids are independent of array order.
- per placement, at most 80 attempts; skip impossible additions, expose requested/actual relation counts.
- Regenerate reapplies the current seed; New seed explicitly changes it. structural sliders regenerate immediately, while speed sliders update group drivers in place without regenerating.
	boot: generate with current settings, fit to view. gears.regenerate() is the same path for gui.1.

## non-destructive random actions

- gears.randomizePositions() places existing mechanical groups at random positions as rigid translations;
	isolated gears are one-member groups. keep ids, radii, angles, speeds, array order and gear-local material.
- choose new group positions with bounded retries, reject unintended new mechanical contacts/concentric
	relations between groups, and retain a group's old position if no valid placement is found. do not rebuild
	the scene through regenerate/buildFrom, which would reset material and Living sources.
- arbitrary overlaps between groups may change. rebuild overlap/lens caches once after the action, update
	bounds and refit the camera. preserve existing Living positions; they are world-fixed, not gear children.
- gears.randomizeSpeeds() samples one signed driver speed per group from speedAvg/speedSpread and then
	uses normal propagation. constrain the driver to keep every member within the supported speed range;
	do not clamp each gear independently and break ratios. preserve angles/mesh phase and positions.
- gui.1 exposes separate gear-position and rotation-speed icons beside Move; tools.1 owns the third icon's
	Living-position action. empty scenes are no-ops; randomization works while sim.timeScale = 0.

## camera

- camera.js: world<->screen transforms + fit(). bbox of all circles + 8% margin -> scale + center. pan/zoom arrives in ui.1.

## render

- glass (default): disc fill rgba(255,255,255,0.05), rim stroke 1.5px rgba(255,255,255,0.30), background visible through. opaque option: dark disc fill rgba(10,12,16,0.92) first, rims unchanged.
- notch: one short radial tick per gear at its angle, center to 0.85r, faint white — makes rotation readable before any ink exists (setting, on by default).
- connections: each mechanical group gets a stable hue; member rims stroked 1px in that hue over the white rim. dashed axes: line through the two centers (4-4 dash, alpha 0.4); concentric draws a dashed radius instead. setting: off / rims / rims+axes.
- draw order: background -> per gear (glass disc, ink from 0.2, rim, notch) -> connection overlays -> interaction highlights (ui.1).

## files

- gears.js — model, generation, groups, omega propagation, sim step. edit for layout/motion.
- camera.js — transforms, fit to view. edit for view mapping.
- render.js — canvas render pass. edit for visuals.
- main.js — composer: globals, boot tail, implements nothing.
- index.html — title 'Map gears', canvas, script order (grows with each plan: ink, input, tools, gui, share before main).

## settings keys

- gears.countOverlapped = 12, gears.countConnected = 9, gears.countConcentric = 8
- gears.seed = 34821, gears.grouping = 0.8
- gears.radiusAvg = 110, gears.radiusSpread = 0.55
- gears.speedAvg = 0.35 (rad/s), gears.speedSpread = 0.8
- render.glass = true, render.notch = true, render.links = 'rims' (render.js)
- sim.timeScale = 1 (main.js; consumed by gears and ink)

## validation

L1 per file, L2 at plan close (new boot files).

manual pass:
- same seed/settings across reloads and viewport sizes: identical geometry and motion; different seeds vary layouts.
- grouping 0 / 0.5 / 1: increasing dominance of the main group, bounded sparse overlaps, unchanged budgets.
- saturated counts and tiny radii: bounded generation, actual counts reported, no accidental mechanical edges.
- 20 reloads: layout always fits the view, no NaN, no gear half off-screen.
- small rim-touched gear does exactly the ratio turns vs its driver, opposite direction (ratio 2 -> 2 turns per 1).
- concentric pair: notches move together, same direction, same speed.
- overlapped pair: notches fully independent.
- opaque toggle: background hidden under discs, rims and notches unchanged.
- random position action preserves each group's internal distances and all gear ids/material; overlaps
	and fitted bounds update, while existing world-fixed Living sources are neither cleared nor moved.
- random speed action preserves rim ratios and concentric omega equality without moving or snapping gears.
