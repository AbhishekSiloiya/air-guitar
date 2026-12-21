# Air Guitar — Product Brief (`v1.0.0` Scope)

Derived from the Air Guitar section of the shared **Interactive Globe and Air Guitar** product brief.

## Decisions locked for `v1.0.0`
- **Separate project, folder & public GitHub repo:** `Air Guitar/` (`Source/` → `AbhishekSiloiya/air-guitar`, public for free GitHub Pages HTTPS camera permissions).
- **1 string first, then enhance:** Build and polish one adjustable string end-to-end before expanding to 6 strings, chords, and hum-and-suggest.
- **Physics & sound:** Fixed virtual tension (`f = baseFreq / lengthRatio`), semitone snap with stable note label (`C`, `C♯`, `D`, `D♯`...), pluck speed maps to volume/brightness (not pitch), Web Audio Karplus-Strong synthesis unlocked via explicit **`Enable sound`** control.
- **Zero-mic privacy in `v1`:** Local webcam processing only; microphone hum-and-suggest is deferred to `v2`.
