# Air Guitar (`v1.0.0`)

An interactive **1-string Air Guitar** built with zero dependencies for laptops, tablets, phones, and TVs — applying every gesture, calibration, performance, and UX learning from [Gesture-Controlled Globe](https://github.com/AbhishekSiloiya/gesture-controlled-globe).

- **Phase:** `v1.0.0` (1-String Lab — tested locally, ready for GitHub publish)
- **Planned repo (public, GitHub Pages HTTPS):** `https://github.com/AbhishekSiloiya/air-guitar`
- **Roadmap & phases:** [ROADMAP.md](./docs/ROADMAP.md)
- **Learnings & bugs caught:** [LEARNINGS.md](./docs/LEARNINGS.md)
- **Input register:** [INPUTS.md](./INPUTS.md)
- **Product brief:** [PRODUCT_BRIEF.md](./docs/PRODUCT_BRIEF.md)

## Quick start (local)

```sh
python3 -m http.server 8000 --bind 127.0.0.1
```

Open [http://127.0.0.1:8000/](http://127.0.0.1:8000/) in Chrome, Edge, or Safari. Supports deep links such as `?base=E3` or `?tablet=1`.

## How to play

1. Tap **`Enable sound`** (unlocks Web Audio Karplus-Strong plucked string synthesis).
2. **Touch / Mouse mode (default):**
   - **Drag the movable bridge knob** left to shorten the vibrating string (higher pitch) or right to lengthen it (lower pitch). Releasing snaps cleanly to the nearest semitone.
   - **Swipe vertically** or **click directly** on the active string to pluck it. Faster swipes play louder & brighter without changing the pitch.
   - Use the bottom dock to change the **open string** (`C3`, `E3`, `G3`, `A3`, `C4`) or tap **`Pluck ♪`**.
3. **Camera mode:**
   - **Sweep your fingertip** across the glowing string segment to pluck — one crossing fires one clean note, with clearance re-arming so hand wobble never double-triggers.
   - **Pinch the bridge knob** and slide left/right to tune the pitch; release to lock it.
   - **Point & hold (`2s` default, `1.5s / 2s / 3s` picker)** on any HUD button or open-string preset to trigger it with the circular dwell ring (`350ms` wobble grace).
   - **Tablet / TV reach** maps the comfortable middle `64%×68%` of the camera frame to the whole screen.
4. **Keyboard shortcuts:** `Space` pluck · `← / →` raise / lower pitch by 1 semitone · `↑ / ↓` switch open string · `M` toggle sound · `R` reset · `Escape` close calibration.

## Run tests

Zero dependencies — requires Node.js 20+:

```sh
npm test
```

Runs **16 automated unit & synthetic replay tests** covering pitch/length math (`C, C♯, D, D♯` and octave doubling), single-crossing pluck hysteresis, speed-to-velocity without pitch drift, bridge drag lock, teleport jump guard, vibration decay, camera mirroring, mobile/iPadOS detection, 3-step hand calibration, pinch debounce, and a full **6-second synthetic hand replay**.

## Project structure

| Path | Purpose |
| --- | --- |
| `index.html`, `styles.css` | Full-screen acoustic stage, TV-readable note readout, bottom single-row dock |
| `config.mjs` | Frozen string geometry, crossing thresholds, dwell defaults, pinch constants |
| `src/music.mjs` | Fixed-tension length→freq math, semitone snap, cent offset, fret markers |
| `src/strings.mjs` | Pure `StringInstrument` state machine (crossing, velocity, re-arm, bridge drag, wave decay) |
| `src/audio.mjs` | Karplus-Strong plucked string Web Audio engine (fractional-delay tuning, pick comb, limiter) |
| `src/renderer.mjs` | Retina Canvas renderer (standing-wave harmonics, nut/bridge, trails, ripples, dwell ring) |
| `src/gestures.mjs` | `AirStringController` (multi-hand fingertips, debounced pinch, Tablet/TV reach) |
| `src/camera.mjs` | Reused from Globe: pinned MediaPipe `0.10.21`, GPU-first, mobile `640×480` throttle |
| `src/calibration.mjs` | Reused from Globe: 3-step hand calibration wizard (`air-guitar-hand-calibration-v1`) |
| `src/replay.mjs` | Deterministic 6s synthetic landmark replay fixture |
| `src/app.mjs` | Touch / Camera / Tablet-TV orchestration, separate UI dwell, keyboard shortcuts |
| `tests/` | `music.test.mjs`, `strings.test.mjs`, `gestures.test.mjs` |

## Privacy & credits

- Hand tracking runs **100% locally in your browser** via MediaPipe Tasks Vision (`0.10.21`). No video uploads, recordings, microphone access, or backend.
- String audio is synthesized locally with Web Audio (zero external sound files).
