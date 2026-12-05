measured on this repo's startup in headless Chromium, CPU:
- **Whole startup:** about 60 ms of blocking work.
- **Building the gears:** about 9 ms.
- **Particle calibration:** about 10 ms.
- **Copy link:** 20–30 ms the first time, then about 4 ms.

None of these is slow enough to be worth moving to a low-priority background job right now.