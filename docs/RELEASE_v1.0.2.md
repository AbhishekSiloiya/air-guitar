# Release Notes — `v1.0.2` (Fast Finger Pluck & Motion-Blur Optimization)

**Date:** 2026-12-22  
**Repo:** [AbhishekSiloiya/air-guitar](https://github.com/AbhishekSiloiya/air-guitar)  
**Tag:** `v1.0.2`  
**Live HTTPS URL:** [https://abhisheksiloiya.github.io/air-guitar/](https://abhisheksiloiya.github.io/air-guitar/)

## Fixes & Optimizations
- **Removed fast-swipe rejection ceiling (`config.mjs`):** Raised `maxPointerStepDist` from `0.28` → **`0.68`** so fast finger sweeps across half the screen in a single `33ms` webcam frame trigger cleanly instead of being silently discarded.
- **Bridged 1–2 frame motion-blur dropouts (`src/strings.mjs`, `src/app.mjs`):** Added a `95ms` `pointerGraceMs` retention window inside `prunePointers(activeIds, nowMs)` (while still dropping bridge drags immediately) so if MediaPipe momentarily loses a fast-moving hand mid-swipe, the crossing still connects when it reappears on the other side of the string.
- **Faster alternating down/up strums (`config.mjs`, `src/camera.mjs`, `src/app.mjs`):**
  - Lowered `pluckCooldownMs` (`65ms` → **`45ms`**), `rearmDistance` (`0.045` → **`0.042`**), and `minPluckSpeed` (`0.075` → **`0.065`**), and raised `maxPointerStepDt` (`0.18` → **`0.22`**).
  - Lowered MediaPipe `minTrackingConfidence` (`0.50` → **`0.36`** desktop / **`0.40`** mobile) to keep motion-blurred fingers locked mid-strum.
  - Tightened `detectInterval` (`20ms` → **`12ms`** desktop / **`22ms`** mobile) while keeping `detectBusy` and monotonic timestamps.

## Verification
- **`node --check` & `git diff --check`:** Clean on all files.
- **`npm test`:** **`24 / 24` passing** (added fast full-height swipe, 1-frame motion-blur bridge, long-dropout expiry, and rapid `50ms` down/up strumming tests).
