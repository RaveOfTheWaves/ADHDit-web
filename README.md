# ADHDit-web

A 100% client-side, offline-first Web Progressive Web App (PWA) for learning and practicing Morse code (CW) using the LCWO Koch Method.

**Upstream project:** This web PWA follows [measterct/ADHDit](https://github.com/measterct/ADHDit) (Android) for design and functionality parity. See [`UPSTREAM_PARITY.md`](./UPSTREAM_PARITY.md) for the synced upstream commit, feature parity matrix, and platform deltas.

## Overview & Key Features

- **100% Client-Side Offline PWA**: Runs entirely in the browser with no backend or accounts. Pre-caches all app assets, fonts, icons, and the AudioWorklet processor via Workbox for full offline use.
- **AudioWorklet CW Engine & HF DSP**: Click-free raised-cosine CW synthesis (`public/worklets/cw-processor.js`) with configurable WPM, Farnsworth spacing, pitch, volume, and HF channel simulation (AWGN noise, QSB fading, QRM interference, and bandpass filtering).
- **40-Lesson LCWO Koch + Farnsworth Curriculum**: Full 41-character Koch progression with adaptive character mastery tracking and automatic lesson unlocks.
- **Five Copy Modes**: Tap Pad, Instant Echo, Keyboard, Head Copy, and Shadowing (eyes-free audio/speech loop).
- **On-Air Practice Suite**: DX / POTA / Contest burst drills, interactive QSO Simulator, and live Straight & Iambic Keyer with real-time Morse decoding.
- **Adaptive Overload Guard & Sprint Timer**: Automatic frustration/overload protection and focused sprint sessions designed for sustainable practice.
- **41-Character Mastery Matrix & Stats**: Detailed per-character accuracy heatmap, streaks, and session history stored locally in IndexedDB / LocalStorage.
- **Byte-Compatible `formatVersion: 1` JSON Backups**: Export and import local progress JSON files directly compatible with the upstream Android app.
- **Dark & Light Themes**: Full dark and light visual themes with bundled Space Grotesk, Plus Jakarta Sans, and JetBrains Mono fonts.

## Quick Start

```sh
# Install dependencies
npm install

# Start development server
npm run dev

# Run unit & golden-vector contract tests
npm test

# Type-check and build production PWA bundle
npm run build

# Preview production build locally
npm run preview -- --port 4173
```

## Known iOS Safari & Browser Caveats

- **iOS Mute Switch**: Web Audio in iOS Safari respects the hardware silent/mute switch. Flip the switch off (or connect headphones) to hear CW audio.
- **No Haptic Feedback**: Web browsers on iOS Safari do not expose the Vibration API (`navigator.vibrate`), so tap/keyer haptics are unavailable on iOS and limited on desktop browsers.
- **No Locked-Screen Shadowing**: Browsers suspend `AudioContext` and `speechSynthesis` when the screen locks or the tab is backgrounded. ADHDit-web uses the Screen Wake Lock API when supported to keep the screen awake during active sessions, but locked-screen background playback is not available on the web.
- **Speech Synthesis Voices**: Shadowing announcements rely on the browser's `window.speechSynthesis` voices, which vary by OS and browser and may require an initial user gesture to unlock.

## License

MIT License — see [`LICENSE`](./LICENSE). Original Android app and design copyright (c) 2026 measterct.
