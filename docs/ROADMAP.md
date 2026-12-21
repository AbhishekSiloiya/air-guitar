# Roadmap — Air Guitar

Tracks every phase of **Air Guitar**, kept in sync between GitHub (`AbhishekSiloiya/air-guitar`) and the Google Drive `Air Guitar/` project folder.

## Dual-Sync Workflow (GitHub + Google Drive)
- **GitHub** (`Source/`): code source of truth, release branches, version tags, automated tests (`npm test`), `docs/`, and live **GitHub Pages** deploy (free public HTTPS).
- **Google Drive** (`Air Guitar/` parent folder): mirrored `README.md`, `ROADMAP.md`, `LEARNINGS.md`, `INPUTS.md`, release notes, and versioned ZIP snapshots.

## Phases

| Phase | Status | Scope & Deliverables |
| --- | --- | --- |
| **v1.0.0 · 1-String Lab** | **Done** | Full-screen dark acoustic stage, 1 adjustable Karplus-Strong string, drag bridge to tune with semitone snap, crossing-speed velocity, single-pluck hysteresis & wobble safety, Touch/Camera/Tablet-TV modes, MediaPipe `0.10.21` + hand calibration + `2s` dwell ring (`350ms` grace). |
| **v1.1.0 · Multi-String Rack & 5 Voices** | **Done** | Add/remove **1 to 6 strings** (`+ String` / `−`), choose per-string **string type** (**`Acoustic`**, **`Nylon`**, **`Electric`**, **`Bass`**, **`Harp`**) with distinct Web Audio synthesis & visuals, left-badge string selector, swipe strumming, **`Strum ♪`** staggered rake, live chord detection. |
| **v1.2.0 · 9 Strings, Alternating Frets & Dual-Hand Play** | **Built & verified locally** | Expand to **9 strings** (`G2`–`A4`), slimmer lane heights & handles, **alternating warm/cool vertical fret columns & string lanes**, **move frets up/down** (`↕ Move frets` drag handle + `▲/▼` buttons + `Shift+↑/↓`), color-coded **dual-hand & independent spread middle-finger plucking** with same-spot pair guard, **`22 / 22` tests**. |
| **v1.3.0 · Play-Along & Tablet/TV Polish** | Planned | Guided mini-songs / chord progressions, multi-user saved hand profiles, and family TV latency tuning. |
| **v2.0.0 · Hum & Suggest (Opt-In Mic)** | Later | Local microphone pitch tracking for short hummed phrases → suggest 2–3 next notes or chords to audition and keep (zero audio stored or uploaded). |
