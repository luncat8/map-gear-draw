## comparison task

read

draft/prototype/deepseek41-b2b-geometry.html

draft/prototype/deepseek41-b3.html

compare with current implementation. make plan to get good ideas.

#### rim-contact trickle
rims exchange a trickle through the tooth gaps
- mark this as optional, disable by default in settings

#### fill flash
- mark this as optional, disable by default in settings

#### Add to plan:

Move drags one gear
Another move button to  drag a gear with all connected gears and living brushes
GUI improvements, i like buttons for switch teeth shape and better usability. And in cases when possible - apply change without rebuild


**Comparison verdict by Agent — where the prototypes are ahead:**

| Idea in b2b / b3 | Current implementation | Verdict |
|---|---|---|
| **Drop-to-mesh / pull-off-to-detach** — Move drags one gear; on release links rebuild by distance, phases re-align, speeds re-propagate (`settleGears`, `alignPhases`, release dispatch) | `gearConnect` + phase validation exist but nothing ever calls them; Move only drags rigid groups; draft.txt explicitly wants attach/unattach | **plan-ui.2** — the biggest gap |
| **Ink follows the tooth silhouette** with a `SIL_PAD` soft border, so meshed rims exchange a trickle through the tooth gaps | teeth.1 decided ink = inner root disc only; teeth are bare glass | **plan-teeth.2** — revises that teeth.1 decision, with conservation kept |
| **Regen debounce (220 ms), fill-flash ring, action feedback counts, HUD readouts, middle-drag pan** | regenerate fires on every slider tick; fill/random actions give no feedback | **plan-gui.2** (readout/halo/gate-arc deferred) |
| Tooth-shape radio switching live (sine/tri/sq/flat) | Profile switch is structural Regenerate | **Rejected** — current semantics (module, phase, contact tolerance) genuinely differ per profile; teeth.1's decision stands |
| Alpha-blend mix modes (average/hue-keep/dominant), long-press random actions, single-file IIFE with per-frame allocations | Conservative material transport, icon-button random row, modular preallocated architecture | **Rejected** — roadmap already decided these; prototype patterns violate AGENTS rules |

**Where the current code is clearly ahead** (no action): involute profiles vs. trapezoid teeth, seeded deterministic generation vs. `Math.random`, cycle-rejecting phase propagation, conservative conserved ink transport vs. non-conservative alpha blending, validated versioned share links, the brush editor/timelines.

**Files:**
- `plan-ui.2-attach-detach.md` — drop-to-mesh, detach-drag (right-button/Alt), release-time relinking with forest split, interleave-band nudge, motion re-propagation rules
- `plan-teeth.2-tooth-surface-ink.md` — per-gear coverage masks from cached contours, mask-weighted paint/fill/transfer, rim-contact trickle
- `plan-gui.2-feedback.md` — debounce, fill flash, action counts
- `plan-roadmap.md` updated with the three subjects; `draft/prototype/` restored with the two HTML files

Suggested next step: implement **ui.2** first — teeth.2's rim-trickle benefits from the release-relink machinery, and gui.2 is independent filler.