# Engineering & UX Learnings — Air Guitar

Lessons carried over from **Gesture-Controlled Globe** (`v0.1.0` → `v1.3.0`) plus new bugs caught while building **Air Guitar `v1.0.0`**.

## Reused directly from Globe
- **Zero-build vanilla ES modules + `.nojekyll`:** Instant GitHub Pages HTTPS deploy and `node --test` with zero npm dependencies.
- **2-mode HUD (`Touch | Camera`):** Cleaner than cluttering the screen with Replay or extra modes.
- **GPU-first MediaPipe `0.10.21` + mobile throttle:** `640×480` mobile video at `24–30fps`, `~20Hz` detect throttle, dynamic DPR (`1.0x`/`1.25x`), and disabled stacked `backdrop-filter` blurs on coarse/mobile devices.
- **Separate calibration storage key:** `air-guitar-hand-calibration-v1` and `air-guitar-dwell-ms-v1` so Globe and Air Guitar never overwrite each other.
- **Forgiving `2s` dwell with `350ms` wobble grace** and **`confirmFrames = 2`** for reliable pinch detection at TV distance.
- **Tablet/TV center-frame reach (`64%×68%`):** All string geometry lives inside the comfortable central band (`x: 0.16–0.84, y: 0.54`).
- **Separate UI dwell vs. instrument state:** `lockStrings` / `dwellState.overUi` prevents strumming the string while pointing at HUD buttons.
- **`[hidden] { display: none !important; }` and `width: max-content;`:** Prevents hidden overlays and wrapped centered docks on tablets.

## New bugs caught & fixed while building Air Guitar `v1.0.0`
1. **Same-frame re-arm + pluck bug (`src/strings.mjs`):** Checking `rearmDistance` *before* evaluating `crossed` let a single fast return stroke both re-arm and pluck on the same frame. Fixed by capturing `wasArmed = prev.armed` before crossing detection and only re-arming afterwards.
2. **Instant teleport phantom plucks (`src/strings.mjs`):** Single-frame hand jumps (tracking glitches or hand swaps) generated fake `vel = 1.00` plucks. Fixed with `maxPointerStepDist = 0.24` alongside `maxPointerStepDt = 0.12`.
3. **Bridge-grab twang (`src/strings.mjs`):** Reaching vertically to grab the movable bridge knob at `bridgeX` could accidentally cross and pluck the far right tip of the string. Added a `0.016` quiet cushion inside `bridgeX` so tuning grabs stay silent.
4. **Passive mouse-hover accidental plucks (`src/app.mjs`):** Moving the mouse across the stage toward top buttons shouldn't strum the string. Restricted mouse/touch crossings to active pointer-down swipes (plus direct clicks on the string body).
5. **Landscape phone header overlap (`styles.css`):** At `844×390` with `tablet-mode` active, 48px wrapped buttons covered the top of the note readout. Fixed by tightening short-viewport button heights, hiding `.hud-status`, and keeping `.hud-top` strictly single-row.
6. **Fret label colliding with bridge bar (`src/renderer.mjs`):** The `C3` label sat directly over the white sliding saddle bar. Moved labels down to `neckHalfH + 18` for clean clearance and added full natural scale labels (`C3 D E F G A B C4 D E F G`) on wider screens.
