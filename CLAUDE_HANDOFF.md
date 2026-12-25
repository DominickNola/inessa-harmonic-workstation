# INESSA — Harmonic Workstation: Claude Handoff & JUCE/VST3 Audit Brief

> **Updated:** 2026-12-25 | **Repo:** `/home/antigravity/inessa-workstation` | **Remote:** `https://github.com/DominickNola/inessa-harmonic-workstation` (`origin/main` @ `7cdea4f`) | **Live GitHub Pages:** https://dominicknola.github.io/inessa-harmonic-workstation/

---

## 1. Ironclad Standing Rules (READ FIRST!)
1. **NEVER `git push` without explicit user approval after local testing.** Build (`npm run build`), run `npm run test:harmony`, bundle the standalone HTML preview locally, let the user test, and push *only* when they explicitly say "push".
2. **NEVER touch the visual layout/design of the right-hand `TempoRail` (BPM fader, `PPM FINE`, `CDJ`, `< NUDGE | NUDGE >` `±20ms` OLED Phase Correlator).** The user explicitly loves it (*"never touch the fader or bpm area"*).
3. **Zero-Allocation `O(1)` Real-Time Audio Contract:** `src/audio/scheduler.ts` reads strictly from the lock-free `6,148`-byte L1-cache double-buffer (`src/engine/scheduleBuffer.ts`) with zero heap allocations, zero string lookups, and zero sorting on the audio thread.
4. **Western Common-Practice Harmony Integrity:** Named after Dr. Inessa Bazayev (LSU Music Theory); obeys Burstein & Straus 4-voice SATB rules (0 parallel 5ths/8ves across ALL 6 pairs, 0 crossings, proper leading-tone `^7 ↑ ^1` & chordal 7th `^4 ↓ ^3` resolutions, 0 melodic augmented 2nds, no doubled leading tone).

---

## 2. Exact Git State & Recent Upgrades

### Pushed to `origin/main` (`7cdea4f` — Live on GitHub Pages)
| Commit | Summary |
| :--- | :--- |
| **`7cdea4f`** *(origin/main)* | **DAW State Serialization (`.inessa` v1) + Zero-Stuck-Note `7×128` MIDI Ledger + Master Knob Fix (`15/15 PASS`).** |
| **`ee0d3f1`** | **Melody Engine Craft & Sub-Bar Tracking (`13/13 PASS`):** Verified downbeat suspensions (0 ghosts), directional Melodic Minor scales, ornament-start locked Gruppetto/Trill/Tirata runs, `A→A'→B→A''` motifs, `HC (^2/^5)` vs `PAC (^1)` targets, and sub-bar chord tracking. |
| **`f005441`** | **Clean `COMPOSE_FRESH` + Audio-Crystal 0-Render Clock:** Clean-slate `FRESH` deck, direct `rAF` hardware audio-crystal LCD refs, zero 24-pad CSS filters, `startTransition` playback ticks, and 9th-chord (`V79`) upper-extension fix. |
| **`4a14408`** | **All-6-Pair `O(1)` SATB Solver + Playhead Live-Edit Anchor + `DUR` Smart-Step:** Zero-alloc SATB solver, Drop→Sculpt IRT across Bars 1–16, exact `3/4 → Beat 4` `DUR` stepping, zero-drift `.base` recall. |

### Committed Locally, NOT Pushed (`0d16e7c` on `main`, `17/17 PASS` — awaiting user test & push approval)
- **Conservatory Harmony & Counterpoint Upgrades (`H1`–`H4`):**
  - `src/engine/voiceLeading.ts`: Tendency-tone resolution scoring (`^7 ↑ ^1` leading tone, chordal 7th downward step `^4 ↓ ^3`), strict melodic augmented-2nd (`♯7 ↔ ♭6`) prohibition across all 24 keys (`0` aug-2nds across 144 `V7` transitions), deceptive `V7 → VI` doubled-3rd (`^1`) preference (`65/72` = `90.3%`), and full 6-voice `13th` chord realization (`root/3rd/5th/7th/9th/13th`, rose `#fb7185` 6th voice on `PianoRoll16`).
  - `src/engine/melodyEngine.ts`: Chord-aware active-pitch-class scale mask + strong-beat `m2/b9` cross-relation clash guard (`0` `m2/b9` rubs across all 16 composers in minor).
  - `src/engine/harmonyLut.ts`: Clean Natural Minor `VII` subtonic triad (implicit `7th` restricted to Major `vii°` & Harmonic Minor `vii°7`) + standard figured-bass inversion labels (`V6/5`, `V4/3`, `vii°6/5`, `vii°4/3`, `I6`, `I6/4`, `VII6` while preserving `V7`, `V79`).
- **Ableton-Style Cross-Bar Piano Roll & Future Chord Map (`src/ui/viewports/PianoRoll16.tsx`, `src/engine/stateMachine.ts`, `src/ui/controls/HarmonicMatrix.tsx`):**
  - Removed all full-bar highlight cages/column washes from `PianoRoll16.tsx` in favor of a single crisp vertical playhead line (gold when playing, crimson when stopped + `● ARM`, cyan dashed when unarmed) at exact `(bar, subdiv)`.
  - Unclamped chord stamping, drag-resize, drag-move, `.inessa` serialization (`0.25..64` sixteenths), and L1 `barDurations` up to `64` sixteenths (4 bars) so syncopated cross-bar chords like `3.4 → 4.2` (`durSixteenths = 8`) render, sustain, and audition across barlines seamlessly.
  - Added `reconcileCrossBarOverlaps` (Ableton same-pitch overlap trimming across barlines without touching unrelated pitches) and `findPrecedingChordRef` so stepping `▶` in `DUR` mode from `3.4` (`dur=8/16`) lands directly on `4.2` and immediately triggers the Future Chord Map from `3.4`'s chord (`◀` from empty `4.2` snaps back to `3.4`).
- **Zero-Button Smart Co-Composer `AUTO` + `● ARM` Perform Lock (`src/engine/stateMachine.ts`, `src/ui/TransportStrip.tsx`):**
  - **Perform Lock:** While `playing && !stepArmed` (`● ARM` OFF), `COMPOSE_AUTO` and `COMPOSE_FRESH` are locked against accidental live bumps.
  - **3-Mode Context-Aware `AUTO`:** (A) Partial Deck (`0 < written < 16`): preserves all user-composed bars verbatim and fills only empty bars (automatically offsetting entry after cross-bar sustains like `3.4 → 4.2` so Bar 4 enters cleanly at `4.2`!); (B) Sub-Loop Bracket (`loopStart..loopEnd`, e.g. Bars `5–8`): punches in strictly inside the golden bracket while keeping outside bars 100% byte-identical and solving a 0-parallel contrapuntal bridge into `loopEnd`; (C) Empty or Full `1–16` Deck: generates a fresh 16-bar piece. All 1-click Undoable.
- **`6,148`-Byte L1 Audio-Visual Parity & Per-Voice SATB MIDI Flush (`src/engine/scheduleBuffer.ts`, `src/audio/scheduler.ts`, `src/ui/ChassisShell.tsx`):**
  - Packed 6-bit per-bar locked dissonance (`barDisPacked`, 192 free tail bytes `2872..3063`) + `CodeU8.SOPRANO_ACTIVE` inside the existing **`6,148`-byte** L1 double-buffer (`0` extra bytes, `0` audio-thread allocations).
  - `scheduler.ts` tracks cross-bar sustaining clusters (`extractSustainingCluster`) for `ARP` and `MEL`, flushes individual `B/T/A/S` MIDI channels (`1 << (v + 1)`) on voice pattern `OFF` or `SATB OFF`, and re-syncs playback immediately on live phrase/MIDI/project loads.

---

## 3. Latest Verified Test Scorecard (`npm run test:harmony` — 17/17 PASS in 140.6ms)
| Suite | Persona / Scope | Result | Verified Proof |
| :--- | :--- | :--- | :--- |
| `hs-4bar` | High Schooler (4-Bar) | **PASS** | Color-coded `Green→Yellow→Red→Green` + `3/4` chords w/ `Shift+▶` bar-step (`0` parallels) |
| `hs-8bar` | High Schooler (8-Bar) | **PASS** | Lit corridor walk + deceptive `VI` + `MEL` (43 notes) + `ARP` + `ARCO` (`0` parallels) |
| `hs-16bar` | High Schooler (16-Bar) | **PASS** | `COMPOSE_AUTO` (`0` par) + Eb Major transpose (`0` par, incl. `V79`) + `UNDO` restore |
| `college-all-24-keys` | College Student (24 Keys × 4B) | **PASS** | All 12 Minor + 12 Major keys (`72` transitions, `0` parallels, exact `ii6` bass `^4`, single LT `^7`, live Screen C teaching brief) |
| `college-8bar-period` | College Student (8-Bar Period) | **PASS** | Antecedent HC + Consequent PAC + mid-period Bar 4 live re-sculpt (`0` downstream parallels) |
| `college-16bar-repertoire` | College Student (16-Bar Presets) | **PASS** | All 6 presets (`96` bars geometry/ICV audited; `INESSA` & `BACH` strict `0` par) + 5 bidirectional motions |
| `producer-action-order-irt` | Studio Producer (16-Bar IRT) | **PASS** | Drop→Sculpt IRT across 16 bars (`0` parallels; Bars 5, 11, 15 live-sculpt confirmed) |
| `producer-subbar-and-capture` | Studio Producer (Sub-Bar + CAP) | **PASS** | Beat 1 + Beat 3 sub-bar chords, `DUR→subdiv 8`, sub-bar IRT sculpt, pedal-lift trim, `✦ CAP` |
| `producer-buffer-midi-perf` | Studio Producer (Buffer/MIDI/Perf) | **PASS** | `6,148B` L1 buffer 100% parity, CDJ `±25ms` clamp, `2,240B` MIDI export, **`O(1)` `30.2 µs/op`** |
| `durations-sweep` | All Durations (`1/16 → 1/1`) | **PASS** | All 8 duration tiers incl. exact `3/4 → Beat 4 (subdiv 12)`, zero overlap, 16× `1/16` rapid bar, L1 `importedGrid` parity |
| `param-persistence` | Parameter Persistence (3 Contracts) | **PASS** | Sealed-bar immutability, empty-slot carry-over, zero-drift `◀` back-step recall (incl. glyph-patched `DISSONANCE`), L1 parity |
| `melody-craft` | Melody Craft (`16 × 5` Matrix) | **PASS** | `5,260` notes audited: `0` overlaps, `0` ghost suspensions, `1,610` smooth Melodic Minor 16ths (`0` aug-2nds), sub-bar tracking, **`1.2 µs/op`** |
| `melody-form-and-arcs` | Melody Form & Arcs | **PASS** | `4B/8B/16B` ~72% swell peak, `1B pp–ff` (`41→127`), `HC ^2/^5` vs `PAC ^1`, `A→A'` motif unity & Copy-on-Edit preservation |
| `daw-state-serialization` | DAW State Serialization (`.inessa`) | **PASS** | Schema `v1` (`14.3KB`) lossless round-trip + sub-bar/custom-melody + hardware binding preservation + L1 sync + `UNDO` + corrupt guards |
| `midi-stuck-note-ledger` | Zero-Stuck-Note MIDI Ledger (`Ch 1–7`) | **PASS** | `533` MIDI msgs audited: overlap & Ch 0 retrigger pre-offs, per-layer mute flush, `0x80` + `CC 123` + `CC 64=0` panic, **`0` stuck notes** |
| `conservatory-tendency-and-notation` | Conservatory 24-Key Tendency & Notation | **PASS** | `144` 24-key `V7` transitions (`0` aug-2nds, outer Sop `^7↑^1` & `7th↓`, `65/72` deceptive `2×3rd`), figured bass, 6-voice `13th`, `218` minor strong beats (`0` `b9` rubs), `6,148B` L1 dis OK |
| `ableton-crossbar-and-smart-auto` | Ableton Cross-Bar (`3.4→4.2`) & Smart `AUTO` | **PASS** | `3.4→4.2` cross-bar sustain (`dur=8/16`), Future Chord Map trigger at `4.2`, `◀` back-snap to `3.4`, same-pitch overlap trim, Smart `AUTO` (partial + cross-bar `4.2` offset + `5–8` bracket bridge) & `● ARM` Perform Lock |

---

## 4. JUCE 8 / C++20 Porting Notes for Claude
1. Run `npm run test:harmony` and `npm run build` first to confirm `17/17 PASS` and clean production bundle.
2. The `6,148`-byte `BinaryScheduleSlot` (`src/engine/scheduleBuffer.ts`) maps 1-to-1 to a `alignas(64) struct BinaryScheduleSlot` swapped via `std::atomic<uint8_t>` triple/double index between the JUCE `MessageManager` / WebView bridge and `AudioProcessor::processBlock`.
3. `src/engine/projectSerializer.ts` (`Schema v1`) maps directly to `getStateInformation` / `setStateInformation`.
4. `src/audio/webMidiBus.ts` (`7×128` active-note ledger + `flushChannelMask`) maps directly to sample-accurate `juce::MidiBuffer::addEvent` Note-Off tracking across host transport stops, loop jumps, and per-voice SATB mutes.
