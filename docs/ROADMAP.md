# Roadmap — Air Guitar

Tracks every phase of **Air Guitar**, kept in sync between GitHub (`AbhishekSiloiya/air-guitar`) and the Google Drive `Air Guitar/` project folder.

## Dual-Sync Workflow (GitHub + Google Drive)
- **GitHub** (`Source/`): code source of truth, release branches, version tags, automated tests (`npm test`), `docs/`, and live **GitHub Pages** deploy (free public HTTPS).
- **Google Drive** (`Air Guitar/` parent folder): mirrored `README.md`, `ROADMAP.md`, `LEARNINGS.md`, `INPUTS.md`, release notes, and versioned ZIP snapshots.

- **Live HTTPS URL:** [https://abhisheksiloiya.github.io/air-guitar/](https://abhisheksiloiya.github.io/air-guitar/)
- **Latest release report:** [RELEASE_v1.0.0.md](./RELEASE_v1.0.0.md)

## Phases

| Phase | Status | Scope & Deliverables |
| --- | --- | --- |
| **v1.0.0 · Multi-String Air Guitar** | **Released (`v1.0.0`)** | **1 to 9 strings** (`G2`–`A4`), **5 synthesized voices** (`Acoustic`, `Nylon`, `Electric`, `Bass`, `Harp`), alternating fret colors, prominent **6-dot left grip icons** with free individual drag/pinch-hold positioning, locked fret thickness, **dual-hand & spread middle-finger plucking**, live chord detection, cached low-latency Karplus-Strong audio, hang-proof monotonic MediaPipe loop (`640×480`), `2s` dwell ring (`350ms` grace), **`23 / 23` tests**, public GitHub Pages HTTPS. |
| **v1.1.0 · Chord Presets & Play-Along** | Planned | One-tap/dwell chord shape presets (`C`, `G`, `D`, `Am`, `Em`, `F`), guided mini-songs, and multi-user saved hand profiles. |
| **v2.0.0 · Hum & Suggest (Opt-In Mic)** | Later | Local microphone pitch tracking for short hummed phrases → suggest 2–3 next notes or chords to audition and keep (zero audio stored or uploaded). |
