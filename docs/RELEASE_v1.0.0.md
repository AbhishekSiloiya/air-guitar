# Release Notes — `v1.0.0` (Air Guitar)

**Date:** 2026-12-21  
**Repo:** [AbhishekSiloiya/air-guitar](https://github.com/AbhishekSiloiya/air-guitar)  
**Tag:** `v1.0.0`  
**Live HTTPS URL:** [https://abhisheksiloiya.github.io/air-guitar/](https://abhisheksiloiya.github.io/air-guitar/)

## Summary

First public release of **Air Guitar** — a zero-build, zero-dependency, 1-to-9-string interactive musical instrument built for laptops, tablets, phones, and TVs, applying every gesture, calibration, performance, and UX learning from **Gesture-Controlled Globe (`v1.3.0`)**.

## Key Features

- **1 to 9 Independently Tunable Strings (`+ String` / `−`, `G2`–`A4`):** Automatic harmonious C-major progression (`C3 → E3 → G3 → B3 → C4 → D4 → E4 → G4 → A4`, or `G2` first for Bass). Drag each string's right bridge knob to shorten/lengthen its vibrating length (`f = baseFreq / lengthRatio`) with semitone snap on release.
- **5 Synthesized String Voices (Web Audio Karplus-Strong):** **`Acoustic` (`AC`)**, **`Nylon` (`NY`)**, **`Electric` (`EL`)**, **`Bass` (`BA`)**, and **`Harp` (`HA`)** — mix freely on the same stage with distinct visual palettes, body EQ, Electric soft saturation, and soft master limiting. Zero external audio files.
- **Prominent Left Grip Icons & Free Individual Vertical Placement:** Replace arrows with crisp 6-dot drag/pinch grip icons beside each string (`40×34px` desktop, `48×40px` Tablet/TV). Press & drag (Touch/Mouse) or pinch & hold (Camera) to glide any individual string up or down freely while a dashed emerald glide guide appears; fret thickness, saddle heights, padding, and row pill widths stay strictly locked.
- **Alternating Fret Colors:** Warm amber-slate ↔ cool teal-glass vertical semitone columns plus subtle alternating horizontal string lanes for easy scanning up to 9 strings.
- **Dual-Hand & Multi-Finger Air Plucking:** Left hand (`#7ef7d4` mint) and Right hand (`#ffbd73` gold) pluck different strings simultaneously at independent velocities. Spread middle fingers activate as independent pluck tips with same-spot pair protection (`32ms` / `0.048` X).
- **Live Chord Detection & Strum:** Swipe vertically across strings (or press `Space` / **`Strum ♪`**). Playing 3+ distinct notes within `750ms` displays the detected chord name (`C major`, `A minor`, `C maj7`, etc.).
- **Low-Latency, Hang-Proof Runtime:**
  - Cached `(type, midi, velocityTier)` Karplus-Strong `AudioBuffer`s with `prewarm()` and `AudioContext({ latencyHint: 'interactive' })` (`0.00ms` cache hit).
  - Cached dwell button rects (eliminates per-frame DOM layout thrashing).
  - Strictly monotonic integer timestamps + `try/catch` around `detectForVideo()` + `try/catch/finally` around `requestAnimationFrame(tick)`.
  - `640×480` @ `30fps` webcam input on both desktop and mobile (3× less GPU upload than 720p) and disabled stacked `backdrop-filter: blur(...)` while live video is active.
- **Globe-Proven Accessibility & Calibration:** 3-step hand calibration (`air-guitar-hand-calibration-v1`), `2s` default dwell ring with `350ms` wobble grace (`air-guitar-dwell-ms-v1`), opt-in Tablet/TV center-frame reach (`64%×68%`), and full keyboard equivalents.

## Verification

- **`node --check`:** Clean on `config.mjs` and all `src/*.mjs`.
- **`npm test`:** **`23 / 23` passing** (pitch/length math, chord detection, pluck hysteresis, velocity scaling, bridge drag lock, teleport jump guard, 9-string `MultiStringRack`, locked lane spacing during drags, left handle pinch hit, simultaneous dual-hand plucks, spread middle-finger tip, camera mirror/labels, calibration wizard, and 6s synthetic hand replay).
- **Chrome Web Audio & Console Check:** All 5 voices verified (`0.00ms` cached hit, `0.3–5.7ms` cold), **`0` console errors**.
- **Visual QA:** Inspected desktop (`1440×900`, 1 / 5 / 9 strings), tablet (`1024×768`), and compact landscape (`844×390`).
