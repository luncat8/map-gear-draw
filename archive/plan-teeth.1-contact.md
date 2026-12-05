# teeth.1 contact profiles

mechanically consistent contact profiles: flat (friction contact circles) | teeth | triangles | sine teeth.
late subject: early gear/material development uses flat circles, not decorative teeth drawn over incompatible motion.

## geometry and settings

- gears.profile = 'flat' | 'teeth' | 'triangles' | 'sine'; default 'flat', scene-wide initially.
- gears.toothModule = 6 (2..12 world px) controls tooth size; circular pitch = pi * module.
- gears.toothAngle = 20 (15..60 degrees) is the common pressure angle for involute teeth and flank
	parameter for clearance-adjusted triangle/sine profiles. these are scene-wide, never per-gear sliders.
- above 30 degrees, progressively reduce tooth height to 20% at 45 degrees to maintain clearance.
	flat retains pending tooth settings without applying them. apply only on Regenerate, alongside profile.
- every contacting pair uses identical module, angle and profile. bound minimum tooth count for the chosen
	angle (involute: ceil(2 / sin(angle)^2) to avoid undercut), then quantize radii; never independently scale
	tooth depth or flank angle on a connected gear. quantize before placement so pitch distances remain exact.
- r remains the pitch/contact radius used by gear ratios. flat has coincident pitch, root and outer circles.
- toothed profiles share a pitch/module across mechanically connected gears. integer tooth counts define
	pitch radii (r = module * toothCount / 2); quantize requested sizes when generating toothed layouts.
- teeth: conventional involute-style flank profile with clearance; triangles: triangular flanks with root/tip
	clearance; sine: smooth periodic flanks. profile geometry must be conjugate or clearance-adjusted for the
	chosen rotation law, not arbitrary radial waves assumed to mesh because their counts match.
- keep tooth count/module, root radius, outer radius and phase as derived geometry owned by gears.js.
	precompute contour paths when geometry changes, not every frame.
- rim-contact center distance is the sum of pitch radii, not outer radii. fit-to-view and broad-phase bounds
	use outer radii; profile contact must never be mistaken for a redistribution overlap.
- use the common inner disc (inside the root circle) as the material surface for all non-flat profiles;
	tooth tips are visual/mechanical geometry, not extra ink cells. hit-testing uses the visible contour.

## meshing and motion

- flat: tangential friction contact, omega_b = -omega_a * r_a / r_b; no teeth or phase snapping.
- all toothed profiles: equal pitch spacing and locked tooth-to-gap phase at each contact; opposite rotation,
	omega_b = -omega_a * toothCount_a / toothCount_b. normalize displayed angles without losing phase locks.
- initialize phase from the contact-axis direction and propagate it with the mechanical group. speed edits
	change the driver but preserve contact phase; do not snap teeth on every render frame.
- concentric children still share omega with their parent; they are rigidly coupled layers, not internal ring
	gears, and need no tooth-to-tooth engagement with the parent.
- generation admits only consistent mechanical cycles. reject/retry contacts with incompatible speed or
	phase constraints; odd external-mesh cycles cannot rotate without slip and must not be silently accepted.
- arbitrary overlapped gears remain separate material layers, not colliding rigid bodies. only designated
	rim-contact edges engage teeth; no general rigid-body physics is implied.

## integration

- 0.1 supplies the flat model first. teeth.1 extends layout/contact validation and group phase constraints;
	the flat prototype's first-assignment conflict rule is not sufficient for toothed groups.
- profile changes are structural: apply with explicit Regenerate, which rebuilds contacts, material surfaces
	and view. do not silently quantize a painted layout or erase it on selecting a profile.
- gui.1 exposes requested profile and makes regeneration requirement clear; current profile stays active
	until regeneration. share.1 must capture both pending settings and the active scene profile, module and angle.
- render.js uses the cached contour for glass/opaque bodies, rims, selection and connection overlays.
	camera.js fits outer bounds; ink.js derives mask/lens geometry from actual material discs.
- particles.1 gravity mode forces effective flat hollow circles without changing the requested profile;
	returning to ink/free mode restores the active scene profile, module and angle. switching modes does not regenerate gears.
- sound.1 can add contact ticks at toothCount * |omega| / (2*pi), equal on both sides of a meshed contact.
	flat keeps its continuous friction modulation, with no synthetic tooth ticks.

## files

- gears.js — profile geometry, pitch/outer bounds, contact graph, phase propagation, generation constraints.
- render.js — contour rendering and selection; camera.js — outer-bound fit; input.js — visible-contour hit-testing.
- ink.js — profile-derived material mask and overlap classification.
- gui.js — profile setting and explicit apply/regenerate behavior.
- share.js — active profile, pitch geometry and phase round-trip; sound.js — optional tooth ticks.

## validation

- sweep module 2/6/12 and angles 15/20/30/45/60: shared pitch and flank parameters, valid minimum counts.
- geometry checks for each non-flat profile: compatible pitch/counts; sweep a full mesh cycle across small,
	equal and large ratios, checking clearance/no visible tooth intersection and stable tooth-gap alignment.
- verify angular speed ratio, pitch-line velocity and contact phase before/after driver speed edits, pauses
	and time-scale changes; concentric layers keep their rigid angular coupling.
- reject a conflicting cycle rather than rendering interpenetrating or slipping teeth.
- manual: compare all four profiles close up and in motion; flat circles touch without a gap, non-flat tips
	enter gaps without overlap, fit includes outer teeth, and highlights follow the actual contour.
- paint two mechanical partners: teeth interlock but there is no lens ink transfer; intentionally overlapped
	material discs still redistribute. profile regeneration resets ink/sources only on explicit confirmation/action.
- share reload restores the same contact phases; gravity shows flat hollow rims and leaving it restores profile.
