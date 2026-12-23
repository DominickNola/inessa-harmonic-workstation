# INESSA — Harmonic Workstation v1.0

**Harmonic Corridors**: A deterministic, O(1) playable functional-harmony MIDI superengine & 3D+1 harmonic manifold workstation.

## Architecture Highlights
- **Strict O(1) Runtime Execution:** Zero runtime graph searches or solver loops during playback. All harmonic contours, voice-leading transitions, and arp trajectories index precomputed lookup tables (`CONTOUR_TABLE[1..16][0..15]` and bounded 8-edge `TRANSITION_LUT`).
- **Decoupled Immutable State Machine:** Audio/MIDI scheduling (`scheduler.ts`) runs on a single unified lookahead queue with a shared `(audioTime, midiTimeMs)` timestamp pair feeding both the piano engine and WebMIDI Ch 1–6 (zero timer smear).
- **25-Zone Yamaha C5 Salamander Grand Piano:** Boot-preloaded multi-sample bank (`C1`–`C7`) with surgical **First-Zero-Crossing Sample-Start Trimming** (`trimBufferToFirstZeroCrossing`) + Concert Grand and Warm Studio Felt modes.
- **Unified 16-Glyph Modulation Matrix:** Independent step/bar clocks (`CHORDS`, `ARP`, `DISSONANCE`, `SPREAD`, `CADENCE`, `DURATION`) with explicit, undoable Touch-to-Touch assignment and 4px knob drag guard.
- **Dual OLED Viewports + 60 FPS `EXT VIEW` Pop-Out:**
  - **3D Harmonic Corridor:** Widescreen perspective projection of 16 Z-slices with 3 camera presets (`C1` Tunnel, `C2` Iso Orbit, `C3` Chase Cam), mouse/touch orbit drag, and chromeless `BroadcastChannel('inessa-state')` pop-out (`corridor-popout.html`).
  - **16-Bar Piano Roll & Arp Pattern Mode:** Full `C1–C5` roll, 16-step glowing Arp preview, live Interval-Class Vector (`ICV`) & parallel-5th/8ve audit, and 5-track Format-1 `.mid` export.

## Local Development
```bash
npm install
npm run dev
```

## Production Build
```bash
npm run build
```
