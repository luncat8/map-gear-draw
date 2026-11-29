# 0.1 gears

Generate and display rotating glass circles; no teeth or material yet. World positions and radii are in world pixels, angles in radians, angular velocity in radians per simulation second.

## model and motion

- Each gear has a stable nonzero integer id, x, y, positive r, angle and signed omega. Array order is draw and hit-test order; the last gear under a point is topmost.
- Store explicit undirected mechanical edges with endpoint ids and kind `rim` or `concentric`. Build a forest: each generated child has exactly one parent edge, so propagation has no conflicting loops. Unlinked overlaps do not couple motion, including incidental overlaps. Concentric linked gears also overlap and may exchange ink; rim contacts have no overlap area.
- A rim edge places centers exactly rA + rB apart and sets omegaB = -omegaA * rA / rB. A concentric edge shares a center and omega; child radius is 0.25..0.65 of parent. Preserve edges rather than inferring them from rounded geometry. Shared layouts must validate these invariants.
- Each component has a driver. At generation use its root; when a user changes a gear's speed, make it the driver and traverse its component once to recompute all omega values. Independent gears are one-gear components.
- Advance angle by omega * simulated dt, wrapping to a bounded interval to preserve precision. Simulation owns timeScale, default 1; 0.2 defines fixed stepping.

## generation

- Counts mean *additional gears*: connected = rim-linked children, concentric = concentric children, overlapped = unlinked children placed across an existing gear. With all counts zero the scene is empty; otherwise start with one root and attempt the requested children in that order. No off-by-one base gears or implicit additional links.
- Choose radius from radiusAvg * (1 + uniform(-spread, spread)), with a positive minimum of 10 world px. Root driver speed uses the same spread formula around speedAvg, with random sign. Newly created independent overlap gears get their own driver speed; linked children derive speed from their parent.
- Rim children: choose an existing parent, radius ratio 0.4..1.0, and an angle, placing at exact external tangency. Concentric children: choose a parent and place at its center. Overlap children: pick a parent and place with a positive-area partial intersection, not concentric. Retry boundedly; reject unintended tangent or concentric geometry with any other gear, and reject overlaps for rim children. Intentional overlap with other gears is allowed for overlap and concentric children, but never creates a mechanical edge.
- A child may be skipped after bounded retries; report actual vs requested counts in the UI when gui.1 lands. Always terminate, including extreme settings. Regenerate clears future material and fits the new scene.

## camera and render

- camera.js owns world/screen transforms and fit. Fit the bounding box of all discs with 8% margin; for an empty scene use a finite default center and scale. Refit on generation, not automatically on resize after interaction; resize preserves center and scale while keeping the canvas backing size in sync with device pixel ratio.
- render.js draws background, gear discs, then later ink, rims/notches, links and interaction overlays. Glass is translucent with background visible; opaque uses a dark fill. A faint off-center radial tick rotated by angle makes motion visible.
- Give each mechanical component with an edge a stable hue. `links` selects off, colored rims, or rims plus dashed lines between rim-linked centers and a dashed radius for concentric links. No teeth.

## ownership and settings

- gears.js: gear data, generation, edges, components, driver propagation and motion.
- camera.js: transforms, fitting and resize. render.js: canvas drawing. main.js: shared roots and wiring only. index.html: canvas and classic script order.
- Defaults: gears.countOverlapped = 4, countConnected = 3, countConcentric = 2; radiusAvg = 110, radiusSpread = 0.55, speedAvg = 0.35, speedSpread = 0.8; render.glass = true, notch = true, links = 'rims'; sim.timeScale = 1.

## validation

- Automated: generate seeded layouts including all-zero and extreme settings; check finite values, bounded completion, unique ids, forest edges, geometry, actual counts and velocity equations after changing every possible driver. Verify camera transforms round-trip and empty fit is finite.
- Manual: reload 20 times; all discs fit and rotation is visible. A rim pair turns oppositely with the radius ratio; a concentric pair turns together; unlinked overlaps rotate independently. Glass and opaque rendering and link modes are distinct. Resize and regenerate without errors.
- L2 at plan close because boot and script order are touched.
