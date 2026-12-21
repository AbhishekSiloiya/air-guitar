# Air Guitar (`v1.0.0` — Multi-String & 5 Voices)

An interactive **1-to-6-string Air Guitar** built with zero dependencies for laptops, tablets, phones, and TVs — applying every gesture, calibration, performance, and UX learning from [Gesture-Controlled Globe](https://github.com/AbhishekSiloiya/gesture-controlled-globe).

- **Phase:** `v1.0.0` (1–6 strings, 5 string types, live chord detection — ready for local test & GitHub publish)
- **Planned repo (public, GitHub Pages HTTPS):** `https://github.com/AbhishekSiloiya/air-guitar`
- **Roadmap & phases:** [ROADMAP.md](./docs/ROADMAP.md)
- **Learnings & bugs caught:** [LEARNINGS.md](./docs/LEARNINGS.md)
- **Input register:** [INPUTS.md](./INPUTS.md)
- **Product brief:** [PRODUCT_BRIEF.md](./docs/PRODUCT_BRIEF.md)

## Quick start (local)

```sh
python3 -m http.server 8000 --bind 127.0.0.1
```

Open [http://127.0.0.1:8000/](http://127.0.0.1:8000/) in Chrome, Edge, or Safari. Supports deep links such as `?base=E3`, `?strings=4&type=electric`, `?strings=6&type=harp`, or `?tablet=1`.

## How to play

1. Tap **`Enable sound`** (unlocks Web Audio Karplus-Strong plucked string synthesis).
2. **Build your instrument (1 to 6 strings):**
   - Pick a **string type** (**`Acoustic`**, **`Nylon`**, **`Electric`**, **`Bass`**, or **`Harp`**) — each string keeps its own distinct synthesized voice and visual palette (`AC`, `NY`, `EL`, `BA`, `HA`).
   - Tap **`+ String`** to add up to 6 strings (defaulting to a lush C-major harmony: `C3 → E3 → G3 → B3 → D4 → E4`, or `G2` first for Bass!) and **`−`** to remove the selected string.
   - Click any string's **left badge** (e.g. `E3 · EL`) to select it and change its **open pitch** (`G2`–`E4`) or **string type** independently.
3. **Touch / Mouse mode (default):**
   - **Drag any movable bridge knob** left to shorten that string (higher pitch) or right to lengthen it (lower pitch). Releasing snaps cleanly to the nearest semitone.
   - **Swipe vertically across all strings to strum**, or **click directly** on a string to pluck it. Playing 3+ distinct notes together displays the **detected chord** (e.g., `C major`, `A minor`, `C maj7`).
   - Tap **`Pluck ♪`** / **`Strum ♪`** to trigger all active strings in a staggered sweep.
4. **Camera mode:**
   - **Sweep your fingertip** across one or more glowing strings to pluck or strum — one crossing fires one clean note, with clearance re-arming so hand wobble never double-triggers.
   - **Pinch any bridge knob** and slide left/right to tune the pitch; release to lock it.
   - **Point & hold (`2s` default, `1.5s / 2s / 3s` picker)** on any HUD button, string type, `+ String`, or open-pitch preset to trigger it with the circular dwell ring (`350ms` wobble grace).
   - **Tablet / TV reach** maps the comfortable middle `64%×68%` of the camera frame to the whole screen.
5. **Keyboard shortcuts:** `Space` pluck/strum · `+ / −` add/remove string · `← / →` raise / lower selected string by 1 semitone · `↑ / ↓` switch open pitch · `M` toggle sound · `R` reset to 1 string · `Escape` close calibration.

## Run tests

Zero dependencies — requires Node.js 20+:

```sh
npm test
```

Runs **19 automated unit & synthetic replay tests** covering pitch/length math, chord detection (`C major`, `A minor`, `C maj7`), single-crossing pluck hysteresis, speed-to-velocity without pitch drift, bridge drag lock, teleport jump guard, vibration decay, multi-string `MultiStringRack` add/remove/mix-types/strum, camera mirroring, mobile/iPadOS detection, 3-step hand calibration, pinch debounce, and a full **6-second synthetic hand replay**.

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
