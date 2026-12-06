## Combine 2 → 1: nearby consolidation (`particles.js`)

**Before:** a retiring particle merged into the *oldest* same-layer particle anywhere — the color could jump across the whole gear, and the partner walk was O(queue).

**Now:**
- **Near partner, fast math** — `particlesNearPartner` scans the spatial hash around the retiree: own cell first, then the 3×3 ring, first usable hit wins. No distance computations, no "strictly nearest" — cell membership caps the walk, so a far survivor can never steal the retiring color. It's also faster than the old FIFO walk on big queues.
- **Cross-gear under Random exchange** — when *Random exchange* is selected (free mode), any nearby particle qualifies regardless of carrier, so colors can consolidate across overlapping gears. Top mode and gravity still never combine across Z.
- **Never-discard fallback** — if no scanned cell holds a partner, the old behavior remains: merge into the oldest qualifying particle anywhere. Only a particle with no partner at all is simply removed.
- `particlesRetire` lazily refreshes a stale spatial hash **once per retirement batch** (expiry batches otherwise run dirty); removals then maintain it incrementally, so a batch costs one O(n) build. Merge math is unchanged: average RGB + velocity equally, survivor keeps position/layer/radius, age renewed, moved to the newest end of the queue.
