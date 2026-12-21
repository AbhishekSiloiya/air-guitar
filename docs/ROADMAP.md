# Roadmap — Air Guitar

Tracks every phase of **Air Guitar**, kept in sync between GitHub (`AbhishekSiloiya/air-guitar`) and the Google Drive `Air Guitar/` project folder.

## Dual-Sync Workflow (GitHub + Google Drive)
- **GitHub** (`Source/`): code source of truth, release branches, version tags, automated tests (`npm test`), `docs/`, and live **GitHub Pages** deploy (free public HTTPS).
- **Google Drive** (`Air Guitar/` parent folder): mirrored `README.md`, `ROADMAP.md`, `LEARNINGS.md`, `INPUTS.md`, release notes, and versioned ZIP snapshots.

## Phases

| Phase | Status | Scope & Deliverables |
| --- | --- | --- |
| **v1.0.0 · 1-String Lab** | **Built & verified locally** | Full-screen dark acoustic stage, 1 adjustable Karplus-Strong string (`C3`, `E3`, `G3`, `A3`, `C4`), drag bridge to tune with semitone snap, crossing-speed velocity, single-pluck hysteresis & wobble safety, Touch/Camera/Tablet-TV modes, Globe-proven MediaPipe `0.10.21` + 3-step hand calibration + `2s` dwell ring (`350ms` grace), keyboard controls, 16 unit + 6s replay tests. |
| **v1.1.0 · 6-String Guitar & Chords** | Next | Expand from 1 string to 6 standard strings (`E A D G B E`), add chord presets (`C`, `G`, `D`, `Am`, `Em`, `F`), strum-across detection, and live chord name identification. |
| **v1.2.0 · Play-Along & Tablet/TV Polish** | Planned | Guided mini-songs / chord progressions, sustain/tone presets (acoustic / electric / nylon), multi-user saved hand profiles, and family TV latency tuning. |
| **v2.0.0 · Hum & Suggest (Opt-In Mic)** | Later | Local microphone pitch tracking for short hummed phrases → suggest 2–3 next notes or chords to audition and keep (zero audio stored or uploaded). |
