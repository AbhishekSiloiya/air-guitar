# Roadmap — Air Guitar

Tracks every phase of **Air Guitar**, kept in sync between GitHub (`AbhishekSiloiya/air-guitar`) and the Google Drive `Air Guitar/` project folder.

## Dual-Sync Workflow (GitHub + Google Drive)
- **GitHub** (`Source/`): code source of truth, release branches, version tags, automated tests (`npm test`), `docs/`, and live **GitHub Pages** deploy (free public HTTPS).
- **Google Drive** (`Air Guitar/` parent folder): mirrored `README.md`, `ROADMAP.md`, `LEARNINGS.md`, `INPUTS.md`, release notes, and versioned ZIP snapshots.

- **Live HTTPS URL:** [https://abhisheksiloiya.github.io/air-guitar/](https://abhisheksiloiya.github.io/air-guitar/)
- **Latest release report:** [RELEASE_v1.1.0.md](./RELEASE_v1.1.0.md)

## Phases

| Phase | Status | Scope & Deliverables |
| --- | --- | --- |
| **v1.0.0–v1.0.2 · Multi-String Air Guitar** | **Released** | **1 to 9 strings**, **5 synthesized voices**, alternating frets, prominent 6-dot left grip icons, smooth slot-swap drag, dual-hand & spread middle-finger plucking, live chord detection, cached low-latency audio, fast-swipe & motion-blur optimizations. |
| **v1.1.0 · Tablet / TV Performance & Off-Thread Tracking** | **Released (`v1.1.0`)** | **Web Worker tracking** (`direct` zero-copy stream / single-in-flight `copy` / `inlinePacer` fallback), **60fps + `16ms` manual shutter tuner**, `requestVideoFrameCallback` + `frameClock` + `180ms` staleness guard, **One-Euro filter** + bounded TV delay prediction (`0/90/120/185ms`), **`dpr <= 1.0` tablet pixel budget**, **`1H | 2H` toggle**, **`?debug=1` telemetry HUD**, **`30 / 30` tests**. |
| **v1.2.0 · Chord Presets & Play-Along** | Planned | One-tap/dwell chord shape presets (`C`, `G`, `D`, `Am`, `Em`, `F`), guided mini-songs, and multi-user saved hand profiles. |
| **v2.0.0 · Hum & Suggest (Opt-In Mic)** | Later | Local microphone pitch tracking for short hummed phrases → suggest 2–3 next notes or chords to audition and keep (zero audio stored or uploaded). |
