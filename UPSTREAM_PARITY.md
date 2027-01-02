# Upstream Parity Checklist

This repository tracks design and functionality parity with the upstream Android project.

- **Upstream Repository**: https://github.com/measterct/ADHDit
- **Synced Commit SHA**: `3760bd1bf5efbac424f7fe3cbf6a2e04cc47f028`
- **Commit Date**: `2026-12-31 22:09:03 -0500`
- **Commit Subject**: `docs: add MIT License and update README`

## Feature Parity Checklist

- [x] **CW Audio & HF DSP**: Raised-cosine click-free CW tone generation via AudioWorklet (`public/worklets/cw-processor.js`) with configurable WPM, Farnsworth WPM, pitch, volume, AWGN noise floor, QSB fading, QRM interference, and bandpass filtering.
- [x] **40-Lesson LCWO Koch + Farnsworth**: Exact 41-character Koch sequence, Morse lookup table, QWERTY rows, lesson character unlocks, and 90% pass threshold validated against `spec/golden-vectors.json`.
- [x] **Copy Modes**:
  - [x] Tap Pad
  - [x] Instant Echo
  - [x] Keyboard
  - [x] Head Copy
  - [x] Shadowing (with Web Speech announcer and Screen Wake Lock while foregrounded)
- [x] **On-Air Practice**:
  - [x] DX / POTA / Contest bursts
  - [x] QSO Simulator
  - [x] Straight & Iambic Keyer (with real-time decoder)
- [x] **41-Character Mastery Matrix & Stats**: Per-character accuracy tracking, mastery heatmap, streaks, and session history.
- [x] **Adaptive Overload Guard**: Frustration/overload detection and automatic difficulty easing verified against shared golden vectors.
- [x] **Sprint Timer**: Focused timed practice sprints.
- [x] **`formatVersion: 1` JSON Backup / Restore**: Import/export codec matching the upstream Android JSON schema and filename conventions, verified against `spec/golden-vectors.json`.
- [x] **Dark & Light Themes**: Full dark and light palettes with bundled typography.

## Platform Deltas (Web vs. Android)

| Area | Android (`measterct/ADHDit`) | Web PWA (`ADHDit-web`) |
| --- | --- | --- |
| **Audio Engine** | Native Android `AudioTrack` PCM synthesis | Web Audio API `AudioWorklet` (`public/worklets/cw-processor.js`) |
| **Background / Locked-Screen Shadowing** | Foreground service keeps audio + TTS running with screen locked | Foreground-only; uses Screen Wake Lock API (`src/audio/wakeLock.ts`) when supported; OS suspends Web Audio on screen lock |
| **iOS Mute Switch** | N/A (Android media stream) | iOS Safari Web Audio obeys the hardware silent switch |
| **Haptics** | Native `VibrationEffect` / `HapticFeedback` | Unavailable on iOS Safari and desktop; limited `navigator.vibrate` support on Android Chrome |
| **Speech Announcements** | Native Android `TextToSpeech` | Browser `window.speechSynthesis` (`src/audio/cwSpeechAnnouncer.ts`); voice quality/availability varies by OS |
| **Local Persistence** | Room / SharedPreferences | IndexedDB + LocalStorage (`src/storage/localDb.ts`); browser storage eviction policies apply unless installed/persistent |
| **Backup Import / Export** | Android Storage Access Framework (SAF) | Browser file download / `<input type="file">` picker (same `formatVersion: 1` JSON payload) |
| **Offline Distribution** | APK / Play Store install | Service Worker + Web App Manifest via `vite-plugin-pwa` (Workbox) |
| **Mastery stats for drills finished early** | Unplayed characters count as misses | Only graded characters count (`totalChars` limits `sentText`); spaces in head-copied bursts are not graded |
| Dyslexia-friendly font | Not available | Settings toggle swaps all text to OpenDyslexic; stored per browser, not part of the backup document |

## How to Sync Upstream Changes

1. Inspect new commits in `https://github.com/measterct/ADHDit` since the synced commit SHA recorded at the top of this file.
2. Update `spec/golden-vectors.json` whenever upstream changes curriculum data, Morse tables, scoring rules, Adaptive Overload Guard thresholds, DX/POTA/QSO generators, or the `formatVersion: 1` backup schema.
3. Port corresponding domain, audio, or UI updates into `src/` and `public/worklets/cw-processor.js`.
4. Run `npm test` to verify all domain logic passes against `spec/golden-vectors.json`, and run `npm run build` to verify TypeScript compilation and PWA asset precaching.
5. Update the **Synced Commit SHA**, **Commit Date**, **Commit Subject**, and checklist items in this file.
