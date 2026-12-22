# Release Notes — `v1.1.0` (Tablet / TV Performance & Off-Thread Tracking)

**Date:** 2026-12-22  
**Repo:** [AbhishekSiloiya/air-guitar](https://github.com/AbhishekSiloiya/air-guitar)  
**Tag:** `v1.1.0`  
**Live HTTPS URL:** [https://abhisheksiloiya.github.io/air-guitar/](https://abhisheksiloiya.github.io/air-guitar/)

## Summary

Applies the measured tablet-to-TV engineering findings from [AR-Games (Romp)](https://github.com/AbhishekSiloiya/AR-Games) directly to **Air Guitar** while staying zero-build on GitHub Pages.

## Key Upgrades
- **Off-Thread Hand Tracking Worker (`src/hand.worker.js`, `src/tracking.mjs`):** Moves MediaPipe `HandLandmarker` off the main UI thread so `60fps` canvas drawing, touch input, and Web Audio plucking never stall during ML inference. Prefers zero-copy `MediaStreamTrackProcessor` (`direct` route, `maxBufferSize: 1`), falls back to single-in-flight `createImageBitmap` (`copy` route via `trackingWork()` — never queues stale images), and cleanly falls back to half-duty `inlinePacer()` if workers are unavailable.
- **60fps Negotiation & `16ms` Shutter Cap (`src/camera.mjs`):** Requests `frameRate: { ideal: 60 }` (`applyConstraints` when camera supports `>= 50fps`) and caps indoor manual shutter at `16ms` (boosting ISO first via a tiny `16×16` brightness servo) to kill fast-hand motion blur on tablets like Galaxy Tab S7.
- **`requestVideoFrameCallback` + Clock Calibration:** Replaces `video.currentTime` polling with true video frame callbacks and `frameClock()`, rejecting stale tracking frames older than `180ms`.
- **One-Euro Adaptive Filtering & Optional TV Delay Prediction (`src/gestures.mjs`):** Calm smoothing during hover/dwell, near-zero lag on fast swipes, plus selectable bounded velocity prediction (`0 / 90 / 120 / 185ms`) in Tablet/TV mode (or `?delay=120`).
- **Tablet Canvas Pixel Budget (`src/renderer.mjs`):** Caps Tablet/TV mode at `<= 921,600px` (`dpr <= 1.0`), cutting `36%` of canvas fill cost on `1024×768` tablets.
- **1-Hand / 2-Hand Toggle (`1H | 2H`) & `?debug=1` HUD:** Lets older tablets double tracking FPS in 1-hand mode, and adds live `camFps`, `trackFps`, `modelMs`, `lagMs`, `route`, `delegate`, and `camera` telemetry via `?debug=1`.
- **Visibility Pause:** Automatically idles worker inference when the tab is backgrounded.

## Verification
- **`node --check`:** Clean on `config.mjs`, `src/hand.worker.js`, and all `src/*.mjs`.
- **`npm test`:** **`30 / 30` passing** (added 6 tests covering `OneEuroFilter`, `frameClock` / `freshTrackingResult`, `trackingWork`, `inlinePacer`, `predictPoint`, and `tabletCanvasDpr`).
- **Chrome smoke & visual check:** Verified zero JS/console errors and clean `?debug=1` / `?tablet=1` rendering.
