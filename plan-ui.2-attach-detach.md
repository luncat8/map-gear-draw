# ui.2 move modes, attach and detach

two explicit Move tools let the user reposition a single gear or an entire connected train, attach
gears at rim contact or on a shared axis, unattach gears by pulling them away, and match speed by
gear ratio or concentric axis.

## tools and gestures

- the Move cluster exposes two primary tool buttons (`tools.active = 'move' | 'move-group'`) beside
	the three non-destructive random icons (`Random Living positions`, `Random gear positions`,
	`Random rotation speeds`):
	- `Move` (`#tool-move`): drags **one gear** alone. Partners and Living brushes stay at their world
		positions while the gear moves. Clicking/dragging a Living marker selects and drags that marker.
	- `Move group` (`#tool-move-group`): drags the hit gear **together with every connected and
		concentric gear in its mechanical group and all Living brushes on those gears**
		(`gears.translateGroup` -> `tools.moveWithGroup`). Clicking/dragging a Living marker still
		selects and drags that marker.
- both tools use ordinary primary-pointer drag on mouse, touch and pen; no hidden right-button or
	modifier-only mode is required.
- magnetic snap during drag:
	- `Move` tests the dragged gear against all other gears, including its former train partners so a
		pulled gear can easily re-seat; snap window is `max(12, 18 / camera.scale)` world px for pitch
		rim contact (`|dist - (r_a + r_b)|`) and concentric centers (`dist`).
	- `Move group` tests members of the dragged group against gears outside the group with the same
		snap window and translates the whole group (and its Living brushes) by the winning snap delta.
- background drag pans in every tool; middle-button drag (`button === 1`) pans anywhere on the
	canvas in every tool.
- dynamic canvas cursor (`input.js`, written only when state changes): `grabbing` during pan or
	gear/marker drag; `grab` over Living markers in `move`/`move-group`/`living`, over gears in
	`move`/`move-group`, and over empty background; `crosshair` over gears in `brush`/`living`/`fill`.
- keyboard shortcuts (`input.js`, ignored when focus is in an input/select/textarea or `#brush-plot`):
	`Delete` / `Backspace` removes `tools.selected`; `Escape` clears source and gear selection.

## unattach and attach resolution

- single-gear `Move` detaches edges as soon as movement pulls the gear beyond `2` world px of an
	edge's contact geometry (or resolves on release if stationary):
	- any existing edge still within `2` world px at release survives and re-snaps to exact contact;
		every broken edge is removed from `gears.edges` and both endpoints' `neighbors`.
	- connected components of the remaining graph form the updated `gears.groups`: a component keeping
		the previous `group.driver` retains it, while any newly split component promotes its root and
		updates `speedFactor` / `speedSign` so every gear's `omega` continues unchanged without a jump.
	- living sources do not move during single-gear `Move`; per `tools.1`, a targeted source whose
		target gear moved away stays at its world position and only stamps when overlapping its target.
- release-time attach runs for both `Move` (moved set = `[dragGear]`) and `Move group` (moved set =
	`group.members`):
	- candidate contacts between moved members and external gears sort tightest-first (concentric axes
		`dist < 1`, then rim contacts `|dist - (r_a + r_b)| <= 0.5` landed by the magnet).
	- concentric candidates require symmetric size separation `min(r_a, r_b) / max(r_a, r_b) <= 0.65`
		against every gear already on that axis and stack depth `<= 2`. Concentric stacks in
		`gears.items` stay ordered largest `r` to smallest `r` (with `depth` updated) so smaller gears
		render and hit-test on top.
	- rim candidates validate shared `activeModule`, `teeth >= minTeeth(activeAngle)`, cycle ratio
		compatibility and tooth-gap phase through `gears.connect`; failed candidates are skipped.
	- any candidate placement that would leave an unconnected toothed pair inside the interleave band
		(`rootR_a + rootR_b - 1 <= dist < outerR_a + outerR_b + 2`) is refused, and release resolution
		nudges the moved gear or group clear along its release offset so unconnected teeth never
		interpenetrate. Deep overlaps (`dist < rootR_a + rootR_b - 1`) and full clearance remain valid.

## speed, axis and phase matching

- attaching moved side `M` onto stationary anchor `A` treats `A`'s train as the reference:
	- **rim contact (`connected`)**: `M`'s train rotates by the minimal tooth-phase delta
		(`gearPropagatePhases`) so teeth engage along the `A -> M` axis without jumping `A`; speed
		matches according to gear ratio (`omega_M = -omega_A * teeth_A / teeth_M`, or
		`-omega_A * r_A / r_M` when flat) and propagates across the merged group.
	- **axis contact (`concentric`)**: `M` snaps to `(A.x, A.y)`, keeps its rotational angle, and
		matches speed and direction to the axis (`omega_M = omega_A`), propagating through `M`'s train.
	- if `A`'s group driver is stopped (`omega === 0`) while `M`'s driver turns, `M`'s driver drives
		the merged group instead so motion is preserved.

## spanning-tree and share invariants

- every split rebuilds rooted `parent` pointers (`parent === 0` at the single component root) and
	concentric `depth` by BFS from each group's root/driver.
- cross-group `gears.connect(a, b, kind)` re-roots `b`'s component tree at `b` (`b.parent = a.id`)
	before merging so every group keeps exactly one root (`roots[group] === 1`).
- `gears.snapshot()` resolves each child's parent edge across both endpoints (`link.a` or `link.b`)
	and records any extra cycle-closing edges in an optional `cycles` list validated on `share.load`;
	`share.js` also accepts `'move-group'` in `settings.tools.active`.

## files

- `gears.js` — `detach`, tree re-rooting, release-time `relink`, concentric stack ordering,
	interleave-band nudge, unordered parent-edge snapshot + optional cycle edges.
- `tools.js` — `'move-group'` tool state and editor target parity with `'move'`.
- `input.js` — single-gear vs. group drag dispatch, release relink, middle-button pan, cursors,
	`Delete`/`Backspace`/`Escape` shortcuts.
- `gui.js`, `index.html`, `style.css` — `#tool-move` and `#tool-move-group` buttons and hints.
- `share.js` — allow `'move-group'` active tool and optional validated `cycles` edges.

## validation

- node: single-gear detach from the middle of a 3-gear train produces 3 valid rooted groups with
	unchanged omegas and passes `shareValid`; re-attaching at rim contact restores 1 group with exact
	ratio (`omega_a * r_a === -omega_b * r_b`) and `phaseError < 1e-4`.
- node: concentric attach works both small-onto-large and large-onto-small when ratio `<= 0.65`,
	refuses `> 0.65`, matches `omega` to the axis, and orders smaller gears after larger ones.
- node: `Move` leaves Living brushes in place while moving one gear; `Move group` translates all
	connected/concentric gears and their Living brushes together and attaches the group on drop.
- node: attaching two multi-gear trains at non-root leaves re-roots `parent` links cleanly and
	round-trips through `share.url()` / `share.load()`, including valid 4-gear even cycles; odd loops
	and interleave-band drops leave teeth clear.
- browser / manual: touch and mouse both detach with `Move` and drag full assemblies with
	`Move group`; cursors reflect hover/drag state; middle-drag pans in any tool; `Delete` removes a
	selected Living source.
