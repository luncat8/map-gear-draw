# gpu.1 ink conservation parity fix

plan id: gpu.1 phase 3 — GPU level transfer must conserve ink exactly like the CPU step.

changed: gpu.js (fix: transferPass is now one sequential thread over the pairs in CPU order applying each move to both sides — inkLevel verbatim; the i32 atomic delta buffer, applyDelta pass and fixed-point scale are gone).
changed: tests/ink-gpu-math.test.js (fix: replica mirrors the sequential WGSL; parity vs ink.step tightened from mean<0.01/max<0.06 to 1e-6, now exact in f64).
validation: node --check touched files; npm test 189/189; gpu-browser sandbox-unverifiable (Playwright CDN blocked, no chromium).
evidence: experiments/ink-conservation-probe.js — Jacobi+quant1024 total drift -19.78/60 steps on the seed-9003 fixture; Jacobi unquantized +0.001; quant sweeps 4096-1M still drift or only reach 0.002 at 1M; sequential replica exact; f32 sequential stays within 3e-8 (experiments/ink-f32-probe.js).
decisions: shared coarse texels make the Jacobi coarse update overshoot and quantization of deferred deltas bias the total, so parallelism is traded for exactness — one thread walks the pair maps (~70k channel moves per substep at tex 160, ~1ms in Node), still cheap vs the frame budget; fade stays parallel.
next: rerun checkInkParity + test:gpu in a real browser, then the real-HDR-display manual pass.
