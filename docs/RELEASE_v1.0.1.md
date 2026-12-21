# Release Notes — `v1.0.1` (Smooth Slot-Swap Drag, Zero Overlap)

**Date:** 2026-12-21  
**Repo:** [AbhishekSiloiya/air-guitar](https://github.com/AbhishekSiloiya/air-guitar)  
**Tag:** `v1.0.1`  
**Live HTTPS URL:** [https://abhisheksiloiya.github.io/air-guitar/](https://abhisheksiloiya.github.io/air-guitar/)

## Fix
- **Automatic smooth slot swapping while dragging/pinching strings:** Dragging or pinch-holding any string's left 6-dot grip icon past a neighbor now **immediately swaps their slot order** and smoothly glides all other strings apart (`60fps` exponential ease) — releasing snaps the held string cleanly into its evenly spaced slot with **zero overlap and zero gaps**.
- **Stable DOM pointer capture across swaps:** Keyed `#string-rail-controls` rows in a persistent `rowByStringId` `Map` so swapping positions never interrupts active Touch/Mouse pointer capture.
- **Drawn on top & strictly locked sizing:** Held string renders above neighbors during swaps, and the fretboard container, `lanePx`, saddle bars, and row pill widths remain strictly fixed to string count.

## Verification
- **`node --check` & `git diff --check`:** Clean on all files.
- **`npm test`:** **`23 / 23` passing** (including slot-swap ordering, zero-overlap animated settle, and fixed lane spacing).
