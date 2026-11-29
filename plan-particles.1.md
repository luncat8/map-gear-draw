# particles.1 particle material modes

alternative material model: discrete particles instead of ink buffers. a mode select switches the whole
material layer; ink buffers and particles never run at the same time.

## shared

- particles live in flat typed arrays (x, y, vx, vy, r, g, b, gearId), cap 20000, swap-remove on despawn.
	no allocations in the sim loop.
- brush / persistent Living / fill spawn particles instead of stamps (tools.1 spawn path); fade = global despawn timer.
- tools.1 random actions keep their same selection/preservation rules: never despawn old particles or remove
	sources. random Fill emits into its chosen targets; enforce the cap without clearing old particles.
- spatial hash grid rebuilt per step for particle-particle contact (cell ~2 particle radii).
- mass setting scales inertia; friction setting couples particles to surfaces.

## free mode (top-down, no gravity)

- looks like the normal scene; particles ride on gear surfaces.
- friction: particle velocity relaxes toward the surface velocity at its position (v_s = omega x r_vec).
- mass enabled: centrifugal drift pushes particles outward in the local frame — fast gears roll particles off
	their rim. a particle leaving gear A crosses into an overlapped gear B and sticks there, or flies free over the
	map and despawns off-view. a gear with no overlaps loses particles to open space.
- this lossy flux is intended: rotation speed visibly trades material between overlapped gears.

## gravity mode (side view)

- effective contact profile is flat regardless of the selected teeth.1 profile; hollow walls have no teeth.
	keep the scene profile intact so leaving gravity mode restores it without regenerating or losing sources.
- camera switches to a side projection: gears render as hollow rims (circles, no fill) with an axle tick;
	map x stays x, the second axis becomes height.
- particles inside a circle: gravity pulls down, circle walls contain them, friction against the rotating wall
	spinning the contents — washing-machine mixing.
- multilayer: where two circles overlap, the lens is an open passage — a particle reaching it drops into
	whichever circle's interior lies below; the passage is the only connection between layers, and particles
	fall to a lower layer whenever it has empty space.
- render: 2-3 px dots, additive; rims brighter than in ink mode.

## mode select

- settings: particles.mode = 'off' | 'free' | 'gravity' (off = ink buffers, the 0.2 path),
	particles.friction, particles.mass, particles.countPerStamp.
- gui.1 gains a particles group through the binding table: mode select, friction and mass as checks,
	countPerStamp range.
- share.1 keeps particle arrays out of the url payload, same rule as ink buffers.
- switching modes despawns particles and re-enables the ink path; buffer redistribution runs only in ink mode.

## open design (decide during work)

- gravity-mode window geometry: lens as a narrow passage vs overlapping circles forming one merged vessel with two rims.
- particle-particle collisions: needed for the pile look, or do friction + gravity suffice? measure before keeping.

## files

- particles.js — owns the whole sim. edit for particle behavior.
- render.js — mode branch: dots vs buffers; side view in gravity mode.
- tools.js — spawn path.
- gui.js — particles group rows through the existing binding table.

## validation

manual pass:
- free mode: a slow gear holds particles, a fast gear flings them at the rim; an overlapped neighbor catches a share,
	open map loses them.
- gravity mode: stopped gears pile particles at the bottom; spinning gears swirl them; a lens window lets particles
	cross between two circles and they settle in the lower one.
- mode back to off: ink brush works exactly as before.
- particles group controls take effect live: mode switch mid-run; friction/mass checks change slip without reload.
