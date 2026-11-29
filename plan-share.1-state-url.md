# share.1 state URL

Copy and apply a scene without material arrays or particles. A shared scene starts unpainted; this is a layout/settings share, not a full simulation snapshot.

## payload

- Versioned JSON contains settings namespaces owned by implemented features, ordered gear records with stable id, x, y, r and angle, explicit mechanical edges with kind and endpoint ids, component driver id and signed omega, and camera center/scale. Include persistent tool/emitter configuration only if its owner defines serializable state; do not include material or audio runtime objects.
- Preserve sufficient numeric precision for geometry and ratios; do not round coordinates to two decimals. On load derive all linked velocities from each driver, not separately rounded per-gear omegas. JSON -> UTF-8 -> base64url in `#s=...`; Unicode settings must round-trip. Copy must not silently mutate the current scene or URL.
- Construct the URL from the current page, retaining its path and query, replacing the hash. Clipboard API when available, otherwise a selectable readonly text field. A file:// URL is only directly usable where that file path exists; hosted copies are shareable at their deployed URL.

## apply safely

- On boot, parse a present hash; panel input accepts a full URL or hash. Validate version, payload size, allowed setting keys/types/ranges, finite numbers, positive radii, unique ids, edge endpoints, acyclic graph, link geometry, one valid driver per component, gear/edge count limits and finite bounded camera scale. Reject malformed, unsupported or oversized data with a visible message; never partially mutate an existing scene. Boot falls back to normal generation on invalid input.
- Construct and validate a candidate first, then atomically apply settings, gears, edges, drivers and camera; cancel input/emitter, clear all material and refresh controls. Prevent arbitrary property assignment or executable input. Use the same path for boot and panel paste.

## files and validation

- share.js owns serialization, validation and apply coordination; gears.js exposes a validated scene construction API, camera and settings owners expose setters; gui.js owns controls.
- Automated: UTF-8/base64url and complete scene round-trip, edge ratios and draw order; reject malformed encoding, unsupported versions, huge payloads, NaN/non-finite values, invalid edges/cycles and settings without changing the current scene.
- Manual: copy and paste on file:// and HTTP, verify layout, angles, speed ratios, camera and settings, with empty ink. Invalid input shows an error and leaves the current scene intact.
