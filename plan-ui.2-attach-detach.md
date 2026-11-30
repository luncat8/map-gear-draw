# ui.2 attach and detach

drop a gear at rim contact to mesh it into a train, pull it away to free it. Move keeps group drags
and gains release-time relinking. source: draft/prototype/deepseek41-b2b-geometry.html and
draft/prototype/deepseek41-b3.html (release relink, settle, align-on-drop); implements the draft
"attach/unattach gears, match speed to gear according ratio, and to axis".

## gestures

- primary drag on a gear moves its mechanical group rigidly (ui.1 unchanged). on release the moved
	group attaches: every moved member sitting at rim contact with a gear of another group proposes an
	edge; gears.connect validates ratio, module, tooth count and phase and refuses contradictions, so a
	drop cannot close a loop its ratios cannot satisfy. failed proposals are skipped silently.
- right-button drag (or Alt+drag) moves the dragged gear alone — detach mode. edges stay in the model
	while pressed and partners hold position; release resolves everything by distance:
	- an existing edge survives only if the drop sits within 2 world px of its contact geometry (rim
		distance at pitch sum, concentric axis); the gear then re-snaps to exact contact for the surviving
		edge. every other edge of the gear is removed; child pointers of removed edges clear to 0; groups
		recompute from the remaining forest with one driver per component; every omega stays as it was —
		each side stays ratio-consistent on its own.
	- every rim contact at the drop proposes an edge, including former partners; gears.connect validates
		as above. concentric proposals additionally need the drop centered on another gear's axis and the
		generation size rule (child ≤ 0.65 of every gear already on that axis).
	- proposals are accepted one at a time against the updated graph, so a later proposal that would
		contradict an accepted one is refused by the same validation.
- detach-mode magnets include the dragged gear's own train partners (they are the usual re-attach
	targets) and the contact snap threshold widens to 12 world px so attaching needs no pixel precision;
	gears.connect keeps its exact 0.5 check — the magnet lands the drop inside it.
- touch has no detach gesture; group drags attach as above and a solo gear attaches on drop the same
	way.
- middle-button drag pans in every tool, matching wheel/pinch background behavior.

## geometry hygiene

- the toothed interleave band without an edge (distance between the root sums and the outer sums)
	must not persist after a drop: release resolution nudges the moved side along its release offset
	until teeth clear, for both gesture kinds. deep overlap (root discs intersect) and full separation
	stay legal overlapped-layer states.

## motion

- after attach the merged group re-propagates: from the target driver normally; if that driver is
	stopped and any member of the incoming side turns, that member becomes the driver at its own omega
	(gears.setSpeed already accepts any member as driver).
- after detach both sides keep their omegas; no re-propagation.
- attach rotates the incoming side to tooth phase through gears.connect's existing angle propagation;
	no per-frame snapping and no post-drag phase fudging.

## integration

- edge changes call ink.rebuild() (pair set) and render.refresh() (group colors) on release only.
- share payloads need no change: snapshot serializes whatever forest results and validation already
	accepts any tree with consistent ratios and phases; regeneration stats (actual counts) stay frozen
	after manual edits and keep describing the last generation.
- living sources ride through attach/detach: transport targets resolve by gear hit, not group
	membership, so nothing new is needed in tools.

## files

- gears.js — detach/split helper, release-time attach dispatch, interleave-band nudge.
- input.js — detach-drag gesture (button 2 / Alt), middle-button pan, release dispatch.
- render.js, ink.js — refresh calls only; no behavior change.

## validation

- node: split a connected train — component count, drivers and parent chains correct, omegas
	unchanged; re-attach at contact restores one group with exact ratio and phase (phaseError < 1e-4).
- node: attach refused on module mismatch and on a drop that closes an odd loop; an interleave-band
	drop ends with teeth clear; a concentric drop obeys the 0.65 rule and is refused otherwise.
- node: living and targeted sources ride with their gears through attach and detach.
- browser: right-drag a middle gear out of a train and drop it onto another — teeth engage, ratio
	holds, ink survives; the same works while paused.
- manual: magnet feel on attach, no visible phase pop, group colors update after a split, middle-drag
	pans without tool change.
