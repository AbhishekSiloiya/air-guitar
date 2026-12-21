# Air Guitar Input Register

## Runtime inputs

| Input | Purpose | Source / format | Verification |
| --- | --- | --- | --- |
| Camera feed (optional) | Hand-gesture pluck & bridge tuning | User-facing camera via `getUserMedia` (`640×480` mobile, `1280×720` desktop) | Mirrored preview, zero upload, Camera stops cleanly on exit |
| MediaPipe Hand Landmarker | 21-point two-hand tracking | Pinned `@mediapipe/tasks-vision@0.10.21` + float16 `hand_landmarker.task` | GPU delegate with CPU fallback |
| Web Audio context | Karplus-Strong string synthesis | Local `AudioBuffer` generated per pluck (fractional-delay tuning) | Unlocks cleanly via **`Enable sound`** button |
| Hand calibration | Adapts pinch threshold to hand size | `localStorage` key `air-guitar-hand-calibration-v1` | Open → Pinch → Reach wizard + Child/Standard presets |
| Synthetic replay | Automated regression testing | `src/replay.mjs` (6s deterministic fixture) | `npm test` (16/16 passing) |

## Defaults (`config.mjs`)

| Constant | Default | Meaning |
| --- | --- | --- |
| `defaultBaseId` | `'C3'` | Open string frequency (`130.81 Hz`, warm & clear on laptop/tablet/TV speakers) |
| `minLengthRatio` / `maxLengthRatio` | `0.3333` / `1.0` | Up to 19 semitones above open string (`C3` → `G4`) |
| `minPluckSpeed` / `maxPluckSpeed` | `0.10` / `2.6` | Normalized vertical speed mapped to pluck velocity (`0.22–1.0`) |
| `rearmDistance` | `0.055` | Fingertip must clear string band before re-arming |
| `maxPointerStepDist` | `0.24` | Rejects single-frame teleports / hand swaps |
| `pluckCooldownMs` | `95` | Prevents tremor double-triggers |
| `dwellDefaultMs` / `dwellGraceMs` | `2000` / `350` | Button hold duration and wobble pause grace window |
