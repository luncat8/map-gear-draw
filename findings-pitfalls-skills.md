# findings, pitfalls and skills

- Canvas 2D `'lighter'` over a CSS-backed transparent `<canvas>` adds source alpha into destination alpha. Writing `A = 255` on unpainted `(0, 0, 0)` scratch texels turns translucent `0.05`-alpha glass discs opaque dark; set `A = max(R, G, B)` and divide RGB by `A` in `ImageData` so zero-ink texels stay `(0, 0, 0, 0)`.
- Draw all disc base fills before the `'lighter'` ink pass and rims/notches after it. Interleaving disc fills per gear makes upper discs attenuate lower gears' ink (`5%` in glass, `92%` in opaque), breaking visual invariance on empty-gear swaps.
- Max-channel Reinhard (`t = e / (1 + max(r, g, b) * e)`) beats Rec.709 luminance for `'hue'` tone mapping on `[0, 1]` RGB buffers: pure blue (`lum = 0.0722`) otherwise computes `t > 1` and clips on a single gear.
- Fixed-resolution (`TEX = 160`) gear buffers have world texel area `(2r / TEX)^2`. Conserving ink across differing gear radii requires area-weighted flux (`sum(c * texelArea)`); sampling leveling flux on `h = 0.5 * min(da, db)` keeps every texel update convex in `[0, 1]` without clamping loss.
- When painted ink lies wholly inside an overlap lens, an empty-gear swap `(a, 0) -> (0, a)` empties the source immediately; holding `pair.hold = dst.id` until the receiver empties or both hold ink prevents 30 Hz ping-pong resampling blur.
- Non-root gears promoted to group driver via `gears.setSpeed` must sync `speedSign` and `speedFactor` from the new `omega`, otherwise a later `speedAvg`/`speedSpread` edit flips rotation direction using the child's stale initial sign.
- Keep HTML `id` attributes hyphenated (`#tone-map`, `#redist-mode`, `#setting-*`) so browser `window[id]` globals never collide with top-level script bindings (`ink`, `input`, `tools`, `render`, `sim`).
