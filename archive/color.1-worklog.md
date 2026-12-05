color.1 — gear color recolor and swap transfer
changed: gears.js feature (item.tint/tintStyle, setTint, clearTints, snapshot/buildFrom tint)
changed: ink.js feature (gearColor/recolorRate/recolorKeep, random-texel recolor, swap lens + rim transfer)
changed: particles.js feature (carried-particle recolor), tools.js feature (fill assigns gear color with Gear color on)
changed: render.js feature (tinted rim), index.html/gui.js feature (Gear color section, Swap pixels option), share.js feature (tints + settings, legacy-tolerant)
changed: tests ink/particles/tools/gear-movement/workspace-browser new cases; attach-detach/gear-movement ink stubs gain the new fields
validation: npm test 136/136 (baseline 131); browser-smoke, workspace-browser, particles-browser pass; manual screenshots ink+swap and free particles, 0 page errors
decisions: gear color only from fill (user choice), none by default; full recolor by default, keep brightness optional (user choice)
decisions: recolor floor 0.03 channel sum so leveling halos are not promoted to full color; uniform tex² sampling keeps per-texel pace independent of coverage
decisions: swap = per-pair probability Transfer rate, pure permutation — no blending, exact cache deltas; particles keep usual transfer (user choice)
decisions: recolor settings live on ink (material owner) and are read by particles inside step
pitfalls: recolor slider step must contain the default (0.25 with step 0.02 displayed 0.26) → range 0.01–2 step 0.01
next: ink.js is ~770 lines; a pure move of the rim trickle block (inkRimMap..inkRimSwap) into ink-rim.js would bring it under 600
