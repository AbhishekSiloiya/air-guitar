# Air Guitar (`v1.0.0` — 9 Strings, Dual-Hand Play & 5 Voices)

An interactive **1-to-9-string Air Guitar** built with zero dependencies for laptops, tablets, phones, and TVs — applying every gesture, calibration, performance, and UX learning from [Gesture-Controlled Globe](https://github.com/AbhishekSiloiya/gesture-controlled-globe).

- **Live app (HTTPS, works on laptops, tablets & phones):** [https://abhisheksiloiya.github.io/air-guitar/](https://abhisheksiloiya.github.io/air-guitar/)
- **GitHub repo:** [AbhishekSiloiya/air-guitar](https://github.com/AbhishekSiloiya/air-guitar)
- **Release notes (`v1.1.0`):** [RELEASE_v1.1.0.md](./docs/RELEASE_v1.1.0.md) (previous: [v1.0.2](./docs/RELEASE_v1.0.2.md), [v1.0.1](./docs/RELEASE_v1.0.1.md), [v1.0.0](./docs/RELEASE_v1.0.0.md))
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
2. **Build your instrument (1 to 9 strings):**
   - Pick a **string type** (**`Acoustic`**, **`Nylon`**, **`Electric`**, **`Bass`**, or **`Harp`**) — each string keeps its own distinct synthesized voice and visual palette (`AC`, `NY`, `EL`, `BA`, `HA`).
   - Tap **`+ String`** to add up to **9 strings** (harmonious progression: `C3 → E3 → G3 → B3 → C4 → D4 → E4 → G4 → A4`, or `G2` first for Bass!) and **`−`** to remove the selected string.
   - Alternating vertical fret color columns and alternating horizontal string lanes keep up to 9 slimmer frets crisp and scannable.
   - **Swap any string position smoothly** by dragging (Touch/Mouse) or pinching & holding (Camera) its **prominent 6-dot grip icon** on the left (or its `C3·AC` pill). Sliding past another string automatically swaps slots and smoothly glides neighbors apart — zero overlap ever! Move the whole fretboard together with the top-center **`↕ Move frets`** pill, dock **`▲ / ▼`** buttons, or **`Shift + ↑ / ↓`**. Fret lane thickness and row pill widths stay strictly locked.
   - Click any string's **left badge** (e.g. `E3·EL`) to select it and change its **open pitch** (`G2`–`A4`) or **string type** independently.
3. **Touch / Mouse mode (default):**
   - **Drag any movable bridge knob** left to shorten that string (higher pitch) or right to lengthen it (lower pitch). Releasing snaps cleanly to the nearest semitone.
   - **Use multiple fingers independently** on touchscreens or **swipe vertically across strings to strum**. Playing 3+ distinct notes together displays the **detected chord** (e.g., `C major`, `A minor`, `C maj7`).
   - Tap **`Pluck ♪`** / **`Strum ♪`** to trigger all active strings in a staggered sweep.
4. **Camera mode (dual-hand & multi-finger):**
   - **Left hand (mint)** and **Right hand (gold)** track independently — pluck different strings at different speeds simultaneously! When your **middle finger** spreads clear of your index finger, it tracks as its own plucking tip too (with same-spot pair protection so adjacent fingers never double-fire one note).
   - **Pinch any bridge knob** to tune; **pinch `↕ Move frets`** to slide the fretboard up or down.
   - **Point & hold (`2s` default, `1.5s / 2s / 3s` picker)** on any HUD button, string type, `+ String`, **`▲ / ▼`**, or open-pitch preset (`350ms` wobble grace).
5. **Keyboard shortcuts:** `Space` pluck/strum · `+ / −` add/remove string · `Shift + ↑ / ↓` move frets up/down · `← / →` raise / lower selected string by 1 semitone · `↑ / ↓` switch open pitch · `M` toggle sound · `R` reset · `Escape` close calibration.

## Run tests

Zero dependencies — requires Node.js 20+:

```sh
npm test
```

Runs **30 automated unit & synthetic replay tests** covering pitch/length math, chord detection, single-crossing pluck hysteresis, fast full-height swipes, 1-frame motion-blur bridging, 9-string `MultiStringRack`, smooth slot-swap drag, locked lane spacing, simultaneous dual-hand/multi-finger plucking, One-Euro filtering, frameClock/staleness guard, `trackingWork` backpressure, `inlinePacer`, velocity prediction, tablet DPR pixel budget, camera mirroring, calibration, and the **6-second synthetic hand replay**.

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
