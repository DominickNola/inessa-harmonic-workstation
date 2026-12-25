# INESSA — Independent Common-Practice Theory Report

> **Corpus:** `80` exported SMF Format-1 files (`1280` sonorities, `1199` evaluated transitions) • **Track Analyzed:** Track 1 (`Inessa Full Harmony`, Ch 1, 480 PPQ) • **Shared Engine Code:** `0` bytes

## 1. Per-Rule Summary Table

| Rule | Sev | Description | Count | Rate / 100 Trans | Worst 5 Pieces |
| :--- | :---: | :--- | ---: | ---: | :--- |
| **R1** | `V` | Parallel perfect 5ths / 8ves | 39 | 3.25 | `preset_arabesque` (23), `preset_beethoven` (14), `preset_tristan` (2) |
| **R1b** | `W` | Unequal 5ths (d5 -> P5 w/ Bass) | 23 | 1.92 | `auto_04_E_minor_2` (2), `auto_05_F_minor_2` (2), `auto_09_A_minor_2` (2), `auto_00_C_major_2` (1), `auto_00_C_minor_2` (1) |
| **R2** | `V` | Contrary perfect 5ths / 8ves | 0 | 0.00 | — |
| **R3** | `V` | Hidden (direct) outer-voice 5th / 8ve | 10 | 0.83 | `preset_tristan` (3), `preset_arabesque` (2), `auto_00_C_minor_1` (1), `auto_01_Db_minor_1` (1), `auto_02_D_minor_1` (1) |
| **R4** | `V` | Adjacent voice overlap | 32 | 2.67 | `preset_arabesque` (12), `preset_voiles` (7), `preset_tristan` (5), `preset_inessa` (4), `preset_bach` (3) |
| **R5** | `V` | Upper-voice spacing > octave (S-A / A-T) | 0 | 0.00 | — |
| **R5b** | `W` | SATB vocal range excursion | 465 | 38.78 | `preset_inessa` (29), `preset_bach` (28), `preset_arabesque` (26), `auto_08_Ab_major_1` (22), `preset_beethoven` (21) |
| **R6** | `V` | Unresolved leading tone (^7 -> ^1) | 1 | 0.08 | `preset_bach` (1) |
| **R7** | `V` | Unresolved chordal 7th (step down) | 141 | 11.76 | `preset_voiles` (11), `preset_tristan` (9), `preset_arabesque` (4), `auto_00_C_major_2` (3), `auto_01_Db_major_2` (3) |
| **R8** | `V` | Doubled leading tone on Dominant | 4 | 0.33 | `preset_tristan` (2), `preset_bach` (1), `preset_beethoven` (1) |
| **R9** | `V` | Melodic augmented 2nd (minor) | 0 | 0.00 | — |
| **R9b** | `W` | Melodic tritone (6 semitones) | 64 | 5.34 | `preset_tristan` (13), `preset_voiles` (5), `auto_03_Eb_minor_2` (3), `preset_inessa` (3), `scenario_partial` (3) |
| **R10:V** | `V` | Voice leap > octave (> 12 st) | 3 | 0.25 | `preset_tristan` (2), `preset_voiles` (1) |
| **R10:W** | `W` | Inner-voice leap > P5 (> 7 st) | 22 | 1.83 | `preset_arabesque` (5), `preset_voiles` (4), `preset_beethoven` (2), `preset_inessa` (2), `auto_05_F_minor_1` (1) |
| **R11:V** | `V` | Missing 3rd or doubled chordal 7th | 3 | 0.25 | `preset_beethoven` (1), `preset_tristan` (1), `preset_voiles` (1) |
| **R11:I** | `I` | Root-position triad doubling non-root | 148 | 12.34 | `preset_inessa` (7), `auto_05_F_major_1` (5), `auto_06_Gb_major_1` (5), `auto_07_G_major_1` (5), `auto_08_Ab_major_1` (5) |
| **R13** | `V` | Structural Ch 1 silence gap | 1 | 0.08 | `scenario_crossbar` (1) |
| **R13a** | `I` | Gate breath (< half bar, ends on barline) | 1197 | 99.83 | `auto_00_C_major_1` (15), `auto_00_C_major_2` (15), `auto_00_C_major_3` (15), `auto_00_C_minor_1` (15), `auto_00_C_minor_2` (15) |
| **R14m** | `W` | Engine label ≠ sounding chord | 66 | 5.50 | `preset_voiles` (16), `preset_tristan` (11), `preset_beethoven` (5), `preset_arabesque` (3), `scenario_crossbar` (3) |
| **R14u** | `W` | Unidentified pitch-class set | 6 | 0.50 | `preset_arabesque` (3), `preset_voiles` (3) |
| **R14v** | `W` | Non-standard vocabulary (e.g. dim7 + 9) | 0 | 0.00 | — |
| **R14s** | `I` | Label spelling only (maj7 / ø7 / 79) | 2 | 0.17 | `preset_bach` (2) |
| **R15** | `V` | Same-pitch Ch 1 note overlap | 0 | 0.00 | — |
| **INFO:frustrated-LT** | `I` | Frustrated inner-voice LT (^7 -> ^5) | 100 | 8.34 | `scenario_crossbar` (4), `scenario_partial` (3), `auto_03_Eb_major_1` (2), `auto_03_Eb_minor_1` (2), `auto_05_F_major_1` (2) |
| **INFO:texture-change** | `I` | Voice-count texture change (4 <-> 5/6) | 158 | 13.18 | `preset_tristan` (5), `auto_00_C_major_1` (4), `auto_00_C_minor_1` (4), `auto_01_Db_major_1` (4), `auto_01_Db_minor_1` (4) |
| **INFO:export-mismatch** | `I` | SMF Track 1 vs Tracks 2–5 SATB stem mismatch | 2 | 0.17 | `scenario_crossbar` (2) |

## 2. Per-Key Breakdown (72 `COMPOSE_AUTO` Pieces Across All 24 Keys)

| Key | Pieces | Trans | Non-Gap V | R1 //5/8 | R2 Contr | R3 Hid | R4 Ovlp | R5 Spac | R6 LT | R7 7th | R8 2xLT | R9 Aug2 | R10 >8ve | R11 Inc | R13 Gaps |
| :--- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| **C major** | 3 | 45 | **6** | 0 | 0 | 0 | 0 | 0 | 0 | 6 | 0 | 0 | 0 | 0 | 0 |
| **C minor** | 3 | 45 | **6** | 0 | 0 | 1 | 0 | 0 | 0 | 5 | 0 | 0 | 0 | 0 | 0 |
| **Db major** | 3 | 45 | **6** | 0 | 0 | 0 | 0 | 0 | 0 | 6 | 0 | 0 | 0 | 0 | 0 |
| **Db minor** | 3 | 45 | **6** | 0 | 0 | 1 | 0 | 0 | 0 | 5 | 0 | 0 | 0 | 0 | 0 |
| **D major** | 3 | 45 | **6** | 0 | 0 | 0 | 0 | 0 | 0 | 6 | 0 | 0 | 0 | 0 | 0 |
| **D minor** | 3 | 45 | **6** | 0 | 0 | 1 | 0 | 0 | 0 | 5 | 0 | 0 | 0 | 0 | 0 |
| **Eb major** | 3 | 45 | **5** | 0 | 0 | 0 | 0 | 0 | 0 | 5 | 0 | 0 | 0 | 0 | 0 |
| **Eb minor** | 3 | 45 | **6** | 0 | 0 | 1 | 0 | 0 | 0 | 5 | 0 | 0 | 0 | 0 | 0 |
| **E major** | 3 | 45 | **5** | 0 | 0 | 0 | 0 | 0 | 0 | 5 | 0 | 0 | 0 | 0 | 0 |
| **E minor** | 3 | 45 | **6** | 0 | 0 | 1 | 0 | 0 | 0 | 5 | 0 | 0 | 0 | 0 | 0 |
| **F major** | 3 | 45 | **4** | 0 | 0 | 0 | 0 | 0 | 0 | 4 | 0 | 0 | 0 | 0 | 0 |
| **F minor** | 3 | 45 | **4** | 0 | 0 | 0 | 0 | 0 | 0 | 4 | 0 | 0 | 0 | 0 | 0 |
| **Gb major** | 3 | 45 | **4** | 0 | 0 | 0 | 0 | 0 | 0 | 4 | 0 | 0 | 0 | 0 | 0 |
| **Gb minor** | 3 | 45 | **4** | 0 | 0 | 0 | 0 | 0 | 0 | 4 | 0 | 0 | 0 | 0 | 0 |
| **G major** | 3 | 45 | **4** | 0 | 0 | 0 | 0 | 0 | 0 | 4 | 0 | 0 | 0 | 0 | 0 |
| **G minor** | 3 | 45 | **4** | 0 | 0 | 0 | 0 | 0 | 0 | 4 | 0 | 0 | 0 | 0 | 0 |
| **Ab major** | 3 | 45 | **4** | 0 | 0 | 0 | 0 | 0 | 0 | 4 | 0 | 0 | 0 | 0 | 0 |
| **Ab minor** | 3 | 45 | **4** | 0 | 0 | 0 | 0 | 0 | 0 | 4 | 0 | 0 | 0 | 0 | 0 |
| **A major** | 3 | 45 | **5** | 0 | 0 | 0 | 0 | 0 | 0 | 5 | 0 | 0 | 0 | 0 | 0 |
| **A minor** | 3 | 45 | **5** | 0 | 0 | 0 | 0 | 0 | 0 | 5 | 0 | 0 | 0 | 0 | 0 |
| **Bb major** | 3 | 45 | **5** | 0 | 0 | 0 | 0 | 0 | 0 | 5 | 0 | 0 | 0 | 0 | 0 |
| **Bb minor** | 3 | 45 | **5** | 0 | 0 | 0 | 0 | 0 | 0 | 5 | 0 | 0 | 0 | 0 | 0 |
| **B major** | 3 | 45 | **4** | 0 | 0 | 0 | 0 | 0 | 0 | 4 | 0 | 0 | 0 | 0 | 0 |
| **B minor** | 3 | 45 | **4** | 0 | 0 | 0 | 0 | 0 | 0 | 4 | 0 | 0 | 0 | 0 | 0 |

## 3. First 50 Part-Writing & Spacing Violations (Excl. R13 Gate Gaps — See Section 4)

| # | Piece | Pos | Rule | Voices | Notes (B→S) | Checker ID | Engine Bar Label | Detail |
| ---: | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| 1 | `auto_00_C_major_1` | `14.1.1` | **R7** | `T` | `B2 F3 D4 A4` | `V9 -> viiø7` | `viiø7` | Unresolved chordal 7th in T on V9 -> viiø7: F3 -> F3 (delta +0) |
| 2 | `auto_00_C_major_2` | `3.1.1` | **R7** | `S` | `B2 A3 D4 F4` | `V9 -> viiø7` | `viiø7` | Unresolved chordal 7th in S on V9 -> viiø7: F4 -> F4 (delta +0) |
| 3 | `auto_00_C_major_2` | `7.1.1` | **R7** | `A` | `B2 D3 F3 A3` | `V7 -> viiø7` | `viiø7` | Unresolved chordal 7th in A on V7 -> viiø7: F3 -> F3 (delta +0) |
| 4 | `auto_00_C_major_2` | `8.1.1` | **R7** | `S` | `C3 E3 G3 E4` | `viiø7 -> I` | `I` | Unresolved chordal 7th in S on viiø7 -> I: A3 -> E4 (delta +7) |
| 5 | `auto_00_C_major_3` | `4.1.1` | **R7** | `A` | `C3 E3 G3 C4` | `V7 -> I` | `I` | Unresolved chordal 7th in A on V7 -> I: F3 -> G3 (delta +2) |
| 6 | `auto_00_C_major_3` | `8.1.1` | **R7** | `A` | `C3 E3 G3 C4` | `V7 -> I` | `I` | Unresolved chordal 7th in A on V7 -> I: F3 -> G3 (delta +2) |
| 7 | `auto_00_C_minor_1` | `14.1.1` | **R7** | `T` | `B2 F3 D4 F4` | `V9 -> vii°` | `vii°7` | Unresolved chordal 7th in T on V9 -> vii°: F3 -> F3 (delta +0) |
| 8 | `auto_00_C_minor_1` | `16.1.1` | **R3** | `B,S` | `C2 Eb3 Eb4 C5` | `V9 -> i` | `i` | Hidden (direct) 8ve in outer voices [B, S]: G2/Ab5 -> C2/C5 (S leaps -8) |
| 9 | `auto_00_C_minor_2` | `3.1.1` | **R7** | `S` | `B2 D4 F4 Ab4` | `V9 -> vii°7` | `vii°7` | Unresolved chordal 7th in S on V9 -> vii°7: F4 -> Ab4 (delta +3) |
| 10 | `auto_00_C_minor_2` | `7.1.1` | **R7** | `S` | `B2 Ab3 D4 F4` | `V7 -> vii°7` | `vii°7` | Unresolved chordal 7th in S on V7 -> vii°7: F4 -> F4 (delta +0) |
| 11 | `auto_00_C_minor_3` | `4.1.1` | **R7** | `A` | `C3 Eb3 G3 C4` | `V7 -> i` | `i` | Unresolved chordal 7th in A on V7 -> i: F3 -> G3 (delta +2) |
| 12 | `auto_00_C_minor_3` | `8.1.1` | **R7** | `A` | `C3 Eb3 G3 C4` | `V7 -> i` | `i` | Unresolved chordal 7th in A on V7 -> i: F3 -> G3 (delta +2) |
| 13 | `auto_01_Db_major_1` | `14.1.1` | **R7** | `T` | `C2 F#3 Eb4 Bb4` | `V9 -> viiø7` | `viiø7` | Unresolved chordal 7th in T on V9 -> viiø7: F#3 -> F#3 (delta +0) |
| 14 | `auto_01_Db_major_2` | `3.1.1` | **R7** | `S` | `C3 Bb3 Eb4 F#4` | `V9 -> viiø7` | `viiø7` | Unresolved chordal 7th in S on V9 -> viiø7: F#4 -> F#4 (delta +0) |
| 15 | `auto_01_Db_major_2` | `7.1.1` | **R7** | `A` | `C3 Eb3 F#3 Bb3` | `V7 -> viiø7` | `viiø7` | Unresolved chordal 7th in A on V7 -> viiø7: F#3 -> F#3 (delta +0) |
| 16 | `auto_01_Db_major_2` | `8.1.1` | **R7** | `S` | `C#3 F3 Ab3 F4` | `viiø7 -> I` | `I` | Unresolved chordal 7th in S on viiø7 -> I: Bb3 -> F4 (delta +7) |
| 17 | `auto_01_Db_major_3` | `4.1.1` | **R7** | `A` | `C#3 F3 Ab3 C#4` | `V7 -> I` | `I` | Unresolved chordal 7th in A on V7 -> I: F#3 -> Ab3 (delta +2) |
| 18 | `auto_01_Db_major_3` | `8.1.1` | **R7** | `A` | `C#3 F3 Ab3 C#4` | `V7 -> I` | `I` | Unresolved chordal 7th in A on V7 -> I: F#3 -> Ab3 (delta +2) |
| 19 | `auto_01_Db_minor_1` | `14.1.1` | **R7** | `T` | `C2 F#3 Eb4 Eb5` | `V9 -> vii°` | `vii°7` | Unresolved chordal 7th in T on V9 -> vii°: F#3 -> F#3 (delta +0) |
| 20 | `auto_01_Db_minor_1` | `16.1.1` | **R3** | `B,S` | `C#2 E3 E4 C#5` | `V9 -> i` | `i` | Hidden (direct) 8ve in outer voices [B, S]: Ab2/A5 -> C#2/C#5 (S leaps -8) |
| 21 | `auto_01_Db_minor_2` | `3.1.1` | **R7** | `S` | `C3 Eb4 F#4 A4` | `V9 -> vii°7` | `vii°7` | Unresolved chordal 7th in S on V9 -> vii°7: F#4 -> A4 (delta +3) |
| 22 | `auto_01_Db_minor_2` | `7.1.1` | **R7** | `S` | `C3 A3 Eb4 F#4` | `V7 -> vii°7` | `vii°7` | Unresolved chordal 7th in S on V7 -> vii°7: F#4 -> F#4 (delta +0) |
| 23 | `auto_01_Db_minor_3` | `4.1.1` | **R7** | `A` | `C#3 E3 Ab3 C#4` | `V7 -> i` | `i` | Unresolved chordal 7th in A on V7 -> i: F#3 -> Ab3 (delta +2) |
| 24 | `auto_01_Db_minor_3` | `8.1.1` | **R7** | `A` | `C#3 E3 Ab3 C#4` | `V7 -> i` | `i` | Unresolved chordal 7th in A on V7 -> i: F#3 -> Ab3 (delta +2) |
| 25 | `auto_02_D_major_1` | `14.1.1` | **R7** | `T` | `C#2 G3 E4 B4` | `V9 -> viiø7` | `viiø7` | Unresolved chordal 7th in T on V9 -> viiø7: G3 -> G3 (delta +0) |
| 26 | `auto_02_D_major_2` | `3.1.1` | **R7** | `S` | `C#3 B3 E4 G4` | `V9 -> viiø7` | `viiø7` | Unresolved chordal 7th in S on V9 -> viiø7: G4 -> G4 (delta +0) |
| 27 | `auto_02_D_major_2` | `7.1.1` | **R7** | `A` | `C#3 E3 G3 B3` | `V7 -> viiø7` | `viiø7` | Unresolved chordal 7th in A on V7 -> viiø7: G3 -> G3 (delta +0) |
| 28 | `auto_02_D_major_2` | `8.1.1` | **R7** | `S` | `D3 F#3 A3 F#4` | `viiø7 -> I` | `I` | Unresolved chordal 7th in S on viiø7 -> I: B3 -> F#4 (delta +7) |
| 29 | `auto_02_D_major_3` | `4.1.1` | **R7** | `A` | `D3 F#3 A3 D4` | `V7 -> I` | `I` | Unresolved chordal 7th in A on V7 -> I: G3 -> A3 (delta +2) |
| 30 | `auto_02_D_major_3` | `8.1.1` | **R7** | `A` | `D3 F#3 A3 D4` | `V7 -> I` | `I` | Unresolved chordal 7th in A on V7 -> I: G3 -> A3 (delta +2) |
| 31 | `auto_02_D_minor_1` | `14.1.1` | **R7** | `T` | `C#2 G3 E4 E5` | `V9 -> vii°` | `vii°7` | Unresolved chordal 7th in T on V9 -> vii°: G3 -> G3 (delta +0) |
| 32 | `auto_02_D_minor_1` | `16.1.1` | **R3** | `B,S` | `D2 F3 F4 D5` | `V9 -> i` | `i` | Hidden (direct) 8ve in outer voices [B, S]: A2/Bb5 -> D2/D5 (S leaps -8) |
| 33 | `auto_02_D_minor_2` | `3.1.1` | **R7** | `S` | `C#3 E4 G4 Bb4` | `V9 -> vii°7` | `vii°7` | Unresolved chordal 7th in S on V9 -> vii°7: G4 -> Bb4 (delta +3) |
| 34 | `auto_02_D_minor_2` | `7.1.1` | **R7** | `S` | `C#3 Bb3 E4 G4` | `V7 -> vii°7` | `vii°7` | Unresolved chordal 7th in S on V7 -> vii°7: G4 -> G4 (delta +0) |
| 35 | `auto_02_D_minor_3` | `4.1.1` | **R7** | `A` | `D3 F3 A3 D4` | `V7 -> i` | `i` | Unresolved chordal 7th in A on V7 -> i: G3 -> A3 (delta +2) |
| 36 | `auto_02_D_minor_3` | `8.1.1` | **R7** | `A` | `D3 F3 A3 D4` | `V7 -> i` | `i` | Unresolved chordal 7th in A on V7 -> i: G3 -> A3 (delta +2) |
| 37 | `auto_03_Eb_major_1` | `14.1.1` | **R7** | `T` | `D2 Ab3 F4 C5` | `V9 -> viiø7` | `viiø7` | Unresolved chordal 7th in T on V9 -> viiø7: Ab3 -> Ab3 (delta +0) |
| 38 | `auto_03_Eb_major_2` | `3.1.1` | **R7** | `A` | `D3 C4 Ab4 F5` | `V9 -> viiø7` | `viiø7` | Unresolved chordal 7th in A on V9 -> viiø7: Ab4 -> Ab4 (delta +0) |
| 39 | `auto_03_Eb_major_2` | `7.1.1` | **R7** | `S` | `D3 C4 F4 Ab4` | `V7 -> viiø7` | `viiø7` | Unresolved chordal 7th in S on V7 -> viiø7: Ab4 -> Ab4 (delta +0) |
| 40 | `auto_03_Eb_major_3` | `4.1.1` | **R7** | `A` | `Eb3 G3 Bb3 Eb4` | `V7 -> I` | `I` | Unresolved chordal 7th in A on V7 -> I: Ab3 -> Bb3 (delta +2) |
| 41 | `auto_03_Eb_major_3` | `8.1.1` | **R7** | `A` | `Eb3 G3 Bb3 Eb4` | `V7 -> I` | `I` | Unresolved chordal 7th in A on V7 -> I: Ab3 -> Bb3 (delta +2) |
| 42 | `auto_03_Eb_minor_1` | `14.1.1` | **R7** | `T` | `D2 Ab3 F4 F5` | `V9 -> vii°` | `vii°7` | Unresolved chordal 7th in T on V9 -> vii°: Ab3 -> Ab3 (delta +0) |
| 43 | `auto_03_Eb_minor_1` | `16.1.1` | **R3** | `B,S` | `Eb2 F#3 F#4 Eb5` | `V9 -> i` | `i` | Hidden (direct) 8ve in outer voices [B, S]: Bb2/B5 -> Eb2/Eb5 (S leaps -8) |
| 44 | `auto_03_Eb_minor_2` | `3.1.1` | **R7** | `A` | `D3 F4 Ab4 B4` | `V9 -> vii°7` | `vii°7` | Unresolved chordal 7th in A on V9 -> vii°7: Ab4 -> Ab4 (delta +0) |
| 45 | `auto_03_Eb_minor_2` | `7.1.1` | **R7** | `S` | `D3 B3 F4 Ab4` | `V7 -> vii°7` | `vii°7` | Unresolved chordal 7th in S on V7 -> vii°7: Ab4 -> Ab4 (delta +0) |
| 46 | `auto_03_Eb_minor_3` | `4.1.1` | **R7** | `A` | `Eb3 F#3 Bb3 Eb4` | `V7 -> i` | `i` | Unresolved chordal 7th in A on V7 -> i: Ab3 -> Bb3 (delta +2) |
| 47 | `auto_03_Eb_minor_3` | `8.1.1` | **R7** | `A` | `Eb3 F#3 Bb3 Eb4` | `V7 -> i` | `i` | Unresolved chordal 7th in A on V7 -> i: Ab3 -> Bb3 (delta +2) |
| 48 | `auto_04_E_major_1` | `14.1.1` | **R7** | `T` | `Eb2 A3 F#4 C#5` | `V9 -> viiø7` | `viiø7` | Unresolved chordal 7th in T on V9 -> viiø7: A3 -> A3 (delta +0) |
| 49 | `auto_04_E_major_2` | `3.1.1` | **R7** | `T` | `Eb3 A3 F#4 C#5` | `V9 -> viiø7` | `viiø7` | Unresolved chordal 7th in T on V9 -> viiø7: A3 -> A3 (delta +0) |
| 50 | `auto_04_E_major_2` | `7.1.1` | **R7** | `T` | `Eb3 A3 F#4 C#5` | `V7 -> viiø7` | `viiø7` | Unresolved chordal 7th in T on V7 -> viiø7: A3 -> A3 (delta +0) |

*(Showing 50 of 233 non-gap V-level violations; full list in `theory_report.json`.)*

## 4. R13 Interior Silence Gaps

- **Total silent spans:** `1198` = `1` structural `R13` (V) + `1197` `R13a` gate breaths (I: gap < half bar ending on a barline, e.g. default `DURATION = 0.70` = `11/16` gate + `5/16` breath).

### 4.1 Structural Silence Gaps (R13)
| Piece | Scenario | Pos | Span [from, to) (16ths) | Duration (16ths) |
| :--- | :--- | :--- | :--- | ---: |
| `scenario_crossbar` | `crossbar` | `2.3.4` | `[27, 44)` | 17 |

### 4.2 Gate-Breath Count by Piece (R13a; spans in `theory_report.json`)
| Piece | Scenario | R13a Breaths |
| :--- | :--- | ---: |
| `auto_00_C_major_1` | `auto-24keys` | 15 |
| `auto_00_C_major_2` | `auto-24keys` | 15 |
| `auto_00_C_major_3` | `auto-24keys` | 15 |
| `auto_00_C_minor_1` | `auto-24keys` | 15 |
| `auto_00_C_minor_2` | `auto-24keys` | 15 |
| `auto_00_C_minor_3` | `auto-24keys` | 15 |
| `auto_01_Db_major_1` | `auto-24keys` | 15 |
| `auto_01_Db_major_2` | `auto-24keys` | 15 |
| `auto_01_Db_major_3` | `auto-24keys` | 15 |
| `auto_01_Db_minor_1` | `auto-24keys` | 15 |
| `auto_01_Db_minor_2` | `auto-24keys` | 15 |
| `auto_01_Db_minor_3` | `auto-24keys` | 15 |
| `auto_02_D_major_1` | `auto-24keys` | 15 |
| `auto_02_D_major_2` | `auto-24keys` | 15 |
| `auto_02_D_major_3` | `auto-24keys` | 15 |
| `auto_02_D_minor_1` | `auto-24keys` | 15 |
| `auto_02_D_minor_2` | `auto-24keys` | 15 |
| `auto_02_D_minor_3` | `auto-24keys` | 15 |
| `auto_03_Eb_major_1` | `auto-24keys` | 15 |
| `auto_03_Eb_major_2` | `auto-24keys` | 15 |
| `auto_03_Eb_major_3` | `auto-24keys` | 15 |
| `auto_03_Eb_minor_1` | `auto-24keys` | 15 |
| `auto_03_Eb_minor_2` | `auto-24keys` | 15 |
| `auto_03_Eb_minor_3` | `auto-24keys` | 15 |
| `auto_04_E_major_1` | `auto-24keys` | 15 |
| `auto_04_E_major_2` | `auto-24keys` | 15 |
| `auto_04_E_major_3` | `auto-24keys` | 15 |
| `auto_04_E_minor_1` | `auto-24keys` | 15 |
| `auto_04_E_minor_2` | `auto-24keys` | 15 |
| `auto_04_E_minor_3` | `auto-24keys` | 15 |
| `auto_05_F_major_1` | `auto-24keys` | 15 |
| `auto_05_F_major_2` | `auto-24keys` | 15 |
| `auto_05_F_major_3` | `auto-24keys` | 15 |
| `auto_05_F_minor_1` | `auto-24keys` | 15 |
| `auto_05_F_minor_2` | `auto-24keys` | 15 |
| `auto_05_F_minor_3` | `auto-24keys` | 15 |
| `auto_06_Gb_major_1` | `auto-24keys` | 15 |
| `auto_06_Gb_major_2` | `auto-24keys` | 15 |
| `auto_06_Gb_major_3` | `auto-24keys` | 15 |
| `auto_06_Gb_minor_1` | `auto-24keys` | 15 |
| `auto_06_Gb_minor_2` | `auto-24keys` | 15 |
| `auto_06_Gb_minor_3` | `auto-24keys` | 15 |
| `auto_07_G_major_1` | `auto-24keys` | 15 |
| `auto_07_G_major_2` | `auto-24keys` | 15 |
| `auto_07_G_major_3` | `auto-24keys` | 15 |
| `auto_07_G_minor_1` | `auto-24keys` | 15 |
| `auto_07_G_minor_2` | `auto-24keys` | 15 |
| `auto_07_G_minor_3` | `auto-24keys` | 15 |
| `auto_08_Ab_major_1` | `auto-24keys` | 15 |
| `auto_08_Ab_major_2` | `auto-24keys` | 15 |
| `auto_08_Ab_major_3` | `auto-24keys` | 15 |
| `auto_08_Ab_minor_1` | `auto-24keys` | 15 |
| `auto_08_Ab_minor_2` | `auto-24keys` | 15 |
| `auto_08_Ab_minor_3` | `auto-24keys` | 15 |
| `auto_09_A_major_1` | `auto-24keys` | 15 |
| `auto_09_A_major_2` | `auto-24keys` | 15 |
| `auto_09_A_major_3` | `auto-24keys` | 15 |
| `auto_09_A_minor_1` | `auto-24keys` | 15 |
| `auto_09_A_minor_2` | `auto-24keys` | 15 |
| `auto_09_A_minor_3` | `auto-24keys` | 15 |
| `auto_10_Bb_major_1` | `auto-24keys` | 15 |
| `auto_10_Bb_major_2` | `auto-24keys` | 15 |
| `auto_10_Bb_major_3` | `auto-24keys` | 15 |
| `auto_10_Bb_minor_1` | `auto-24keys` | 15 |
| `auto_10_Bb_minor_2` | `auto-24keys` | 15 |
| `auto_10_Bb_minor_3` | `auto-24keys` | 15 |
| `auto_11_B_major_1` | `auto-24keys` | 15 |
| `auto_11_B_major_2` | `auto-24keys` | 15 |
| `auto_11_B_major_3` | `auto-24keys` | 15 |
| `auto_11_B_minor_1` | `auto-24keys` | 15 |
| `auto_11_B_minor_2` | `auto-24keys` | 15 |
| `auto_11_B_minor_3` | `auto-24keys` | 15 |
| `preset_inessa` | `preset:INESSA` | 15 |
| `preset_bach` | `preset:BACH` | 15 |
| `preset_beethoven` | `preset:BEETHOVEN` | 15 |
| `preset_tristan` | `preset:TRISTAN` | 15 |
| `preset_arabesque` | `preset:ARABESQUE` | 15 |
| `preset_voiles` | `preset:VOILES` | 15 |
| `scenario_crossbar` | `crossbar` | 12 |
| `scenario_partial` | `partial` | 15 |

## 5. R12 Harmonic Rhythm & Phrase Variety Metrics

| Scenario | Pieces | 8-Bar Phrases | Avg Tonic Downbeat Share | Max Tonic Share | Consecutive Identical Downbeats | Top Chord Histogram |
| :--- | ---: | ---: | ---: | ---: | ---: | :--- |
| `auto-24keys` | 72 | 144 | 47.9% | 62.5% | 96 | `I:276, i:276, V7:240, IV:72, V9:72, iv:72, ii7:36, viiø7:36` |
| `preset:INESSA` | 1 | 2 | 31.3% | 37.5% | 0 | `i:5, iv:3, V7:3, ii°:2, VI:2, vii°7:1` |
| `preset:BACH` | 1 | 2 | 25.0% | 37.5% | 0 | `I:2, ii4/2:1, V6/5:1, vi6:1, V4/2/V:1, V6:1, Imaj4/2:1, vi7:1` |
| `preset:BEETHOVEN` | 1 | 2 | 31.3% | 50.0% | 0 | `i:4, V7:2, III:2, i4/2:1, VI:1, bII6:1, V6/5:1, VII6/5:1` |
| `preset:TRISTAN` | 1 | 2 | 0.0% | 0.0% | 3 | `V7:3, bviø7:2, VII7:2, VImaj6/5:1, vii°6:1, viiø7:1, ii6:1, iiø7:1` |
| `preset:ARABESQUE` | 1 | 2 | 12.5% | 12.5% | 0 | `IV6:2, iii6:1, ii6:1, I6:1, vi6:1, ?{1,4,9,11}:1, ii7:1, V9:1` |
| `preset:VOILES` | 1 | 2 | 0.0% | 0.0% | 4 | `V11/IV:3, V13/IV:3, V4/2(13)/V:2, #IV9:1, V9/IV:1, bVI6/5(13):1, ?{4,10}:1, iv7:1` |
| `crossbar` | 1 | 2 | 37.5% | 50.0% | 1 | `i:7, V7:3, V9:2, iv:1, iv7:1, ii7:1, vii°7:1` |
| `partial` | 1 | 2 | 31.3% | 37.5% | 0 | `i:5, V7:3, iv:2, V9:2, ii°:1, iv7:1, ii7:1, vii°:1` |

## 6. R14 Label & Vocabulary Findings

- `R14m` label ≠ chord: **66** • `R14u` unidentified: **6** • `R14v` non-standard: **0** • `R14s` spelling only (not listed): 2

| # | Class | Piece | Pos | Detail |
| ---: | :--- | :--- | :--- | :--- |
| 1 | `R14m` | `auto_00_C_minor_1` | `10.1.1` | Bar 10 downbeat label mismatch: checker="ii7" vs engine="iiø7" ([D3, F3, D4, C5]) |
| 2 | `R14m` | `auto_00_C_minor_1` | `14.1.1` | Bar 14 downbeat label mismatch: checker="vii°" vs engine="vii°7" ([B2, F3, D4, F4]) |
| 3 | `R14m` | `auto_01_Db_minor_1` | `10.1.1` | Bar 10 downbeat label mismatch: checker="ii7" vs engine="iiø7" ([Eb2, F#3, Eb4, C#5]) |
| 4 | `R14m` | `auto_01_Db_minor_1` | `14.1.1` | Bar 14 downbeat label mismatch: checker="vii°" vs engine="vii°7" ([C2, F#3, Eb4, Eb5]) |
| 5 | `R14m` | `auto_02_D_minor_1` | `10.1.1` | Bar 10 downbeat label mismatch: checker="ii7" vs engine="iiø7" ([E2, G3, E4, D5]) |
| 6 | `R14m` | `auto_02_D_minor_1` | `14.1.1` | Bar 14 downbeat label mismatch: checker="vii°" vs engine="vii°7" ([C#2, G3, E4, E5]) |
| 7 | `R14m` | `auto_03_Eb_minor_1` | `10.1.1` | Bar 10 downbeat label mismatch: checker="ii7" vs engine="iiø7" ([F2, Ab3, F4, Eb5]) |
| 8 | `R14m` | `auto_03_Eb_minor_1` | `14.1.1` | Bar 14 downbeat label mismatch: checker="vii°" vs engine="vii°7" ([D2, Ab3, F4, F5]) |
| 9 | `R14m` | `auto_04_E_minor_1` | `10.1.1` | Bar 10 downbeat label mismatch: checker="ii7" vs engine="iiø7" ([F#2, A3, F#4, E5]) |
| 10 | `R14m` | `auto_04_E_minor_1` | `14.1.1` | Bar 14 downbeat label mismatch: checker="vii°" vs engine="vii°7" ([Eb2, A3, F#4, F#5]) |
| 11 | `R14m` | `auto_04_E_minor_2` | `3.1.1` | Bar 3 downbeat label mismatch: checker="vii°" vs engine="vii°7" ([Eb3, A3, F#4, A4]) |
| 12 | `R14m` | `auto_04_E_minor_2` | `7.1.1` | Bar 7 downbeat label mismatch: checker="vii°" vs engine="vii°7" ([Eb3, A3, F#4, A4]) |
| 13 | `R14m` | `auto_05_F_minor_1` | `10.1.1` | Bar 10 downbeat label mismatch: checker="ii7" vs engine="iiø7" ([G2, Bb3, G4, F5]) |
| 14 | `R14m` | `auto_05_F_minor_2` | `3.1.1` | Bar 3 downbeat label mismatch: checker="vii°" vs engine="vii°7" ([E3, Bb3, G4, Bb4]) |
| 15 | `R14m` | `auto_05_F_minor_2` | `7.1.1` | Bar 7 downbeat label mismatch: checker="vii°" vs engine="vii°7" ([E3, Bb3, G4, Bb4]) |
| 16 | `R14m` | `auto_06_Gb_minor_1` | `10.1.1` | Bar 10 downbeat label mismatch: checker="ii7" vs engine="iiø7" ([Ab2, B3, Ab4, F#5]) |
| 17 | `R14m` | `auto_06_Gb_minor_2` | `3.1.1` | Bar 3 downbeat label mismatch: checker="vii°" vs engine="vii°7" ([F3, B3, Ab4, B4]) |
| 18 | `R14m` | `auto_07_G_minor_1` | `10.1.1` | Bar 10 downbeat label mismatch: checker="ii7" vs engine="iiø7" ([A2, C4, A4, G5]) |
| 19 | `R14m` | `auto_07_G_minor_2` | `3.1.1` | Bar 3 downbeat label mismatch: checker="vii°" vs engine="vii°7" ([F#3, C4, A4, C5]) |
| 20 | `R14m` | `auto_08_Ab_minor_1` | `10.1.1` | Bar 10 downbeat label mismatch: checker="ii7" vs engine="iiø7" ([Bb2, C#4, Bb4, Ab5]) |
| 21 | `R14m` | `auto_08_Ab_minor_2` | `3.1.1` | Bar 3 downbeat label mismatch: checker="vii°" vs engine="vii°7" ([G3, C#4, Bb4, C#5]) |
| 22 | `R14m` | `auto_09_A_minor_1` | `10.1.1` | Bar 10 downbeat label mismatch: checker="ii7" vs engine="iiø7" ([B2, D3, B3, A4]) |
| 23 | `R14m` | `auto_09_A_minor_2` | `7.1.1` | Bar 7 downbeat label mismatch: checker="vii°" vs engine="vii°7" ([Ab2, B3, D4, D5]) |
| 24 | `R14m` | `auto_10_Bb_minor_1` | `10.1.1` | Bar 10 downbeat label mismatch: checker="ii7" vs engine="iiø7" ([C3, Eb3, C4, Bb4]) |
| 25 | `R14m` | `auto_11_B_minor_1` | `10.1.1` | Bar 10 downbeat label mismatch: checker="ii7" vs engine="iiø7" ([C#3, E3, C#4, B4]) |
| 26 | `R14m` | `preset_bach` | `12.1.1` | Bar 12 downbeat label mismatch: checker="vii°4/3/ii" vs engine="vii°7/ii" ([G2, Bb2, E3, G3, C#4]) |
| 27 | `R14m` | `preset_beethoven` | `4.1.1` | Bar 4 downbeat label mismatch: checker="bII6" vs engine="N6" ([F#2, F#3, A3, D4, F#4]) |
| 28 | `R14m` | `preset_beethoven` | `10.1.1` | Bar 10 downbeat label mismatch: checker="VII6/5" vs engine="V6/5/III" ([Eb2, Eb3, A3, B3, F#4]) |
| 29 | `R14m` | `preset_beethoven` | `12.1.1` | Bar 12 downbeat label mismatch: checker="biii" vs engine="iii" ([E2, E3, G3, B3, E4]) |
| 30 | `R14m` | `preset_beethoven` | `13.1.1` | Bar 13 downbeat label mismatch: checker="VII" vs engine="bVI/III" ([C2, C3, G3, C4, E4]) |
| 31 | `R14m` | `preset_beethoven` | `14.1.1` | Bar 14 downbeat label mismatch: checker="VII7" vs engine="V7/iii" ([B1, B2, A3, Eb4, F#4]) |
| 32 | `R14m` | `preset_tristan` | `1.1.1` | Bar 1 downbeat label mismatch: checker="VImaj6/5" vs engine="i(sigh)" ([A2, F3, A3, E4]) |
| 33 | `R14m` | `preset_tristan` | `2.1.1` | Bar 2 downbeat label mismatch: checker="bviø7" vs engine="TRISTAN" ([F3, B3, Eb4, Ab4]) |
| 34 | `R14m` | `preset_tristan` | `4.1.1` | Bar 4 downbeat label mismatch: checker="V7" vs engine="V7(sus)" ([E2, E3, Ab3, D4, E4]) |
| 35 | `R14m` | `preset_tristan` | `5.1.1` | Bar 5 downbeat label mismatch: checker="vii°6" vs engine="ii°(m3)" ([B2, Ab3, D4, Ab4]) |
| 36 | `R14m` | `preset_tristan` | `6.1.1` | Bar 6 downbeat label mismatch: checker="viiø7" vs engine="TRIST+3" ([Ab3, D4, F#4, B4]) |
| 37 | `R14m` | `preset_tristan` | `7.1.1` | Bar 7 downbeat label mismatch: checker="VII7" vs engine="V7/III" ([G2, G3, B3, F4, B4]) |
| 38 | `R14m` | `preset_tristan` | `8.1.1` | Bar 8 downbeat label mismatch: checker="VII7" vs engine="G7(sus)" ([G2, G3, B3, F4, G4]) |
| 39 | `R14m` | `preset_tristan` | `9.1.1` | Bar 9 downbeat label mismatch: checker="ii6" vs engine="iv(m3)" ([D3, B3, D4, B4]) |
| 40 | `R14m` | `preset_tristan` | `10.1.1` | Bar 10 downbeat label mismatch: checker="iiø7" vs engine="TRIST+6" ([B3, F4, A4, D5]) |
| 41 | `R14m` | `preset_tristan` | `12.1.1` | Bar 12 downbeat label mismatch: checker="bviø7" vs engine="TRIST*" ([F3, B3, Eb4, Ab4, Eb5]) |
| 42 | `R14m` | `preset_tristan` | `14.1.1` | Bar 14 downbeat label mismatch: checker="V9" vs engine="V7b9" ([E2, E3, Ab3, D4, F4]) |
| 43 | `R14u` | `preset_arabesque` | `6.1.1` | Unidentified pitch-class set [1, 4, 9, 11]: ?{1,4,9,11} ([A2, E3, A3, B3, C#4]) |
| 44 | `R14u` | `preset_arabesque` | `13.1.1` | Unidentified pitch-class set [1, 4, 6, 8]: ?{1,4,6,8} ([F#2, C#3, E3, Ab3, C#4]) |
| 45 | `R14u` | `preset_arabesque` | `16.1.1` | Unidentified pitch-class set [4, 6, 8, 11]: ?{4,6,8,11} ([E2, B2, F#3, Ab3, E4]) |
| 46 | `R14m` | `preset_arabesque` | `6.1.1` | Bar 6 downbeat label mismatch: checker="?{1,4,9,11}" vs engine="IVadd9" ([A2, E3, A3, B3, C#4]) |
| 47 | `R14m` | `preset_arabesque` | `13.1.1` | Bar 13 downbeat label mismatch: checker="?{1,4,6,8}" vs engine="ii9" ([F#2, C#3, E3, Ab3, C#4]) |
| 48 | `R14m` | `preset_arabesque` | `16.1.1` | Bar 16 downbeat label mismatch: checker="?{4,6,8,11}" vs engine="Imaj9" ([E2, B2, F#3, Ab3, E4]) |
| 49 | `R14u` | `preset_voiles` | `8.1.1` | Unidentified pitch-class set [4, 10]: ?{4,10} ([Bb1, E3, Bb3, E4, Bb4]) |
| 50 | `R14u` | `preset_voiles` | `12.1.1` | Unidentified pitch-class set [3, 6, 8, 10]: ?{3,6,8,10} ([Ab2, F#3, Bb3, Eb4, Ab4]) |
| 51 | `R14u` | `preset_voiles` | `13.1.1` | Unidentified pitch-class set [1, 6, 8]: ?{1,6,8} ([C#2, C#3, Ab3, C#4, F#4]) |
| 52 | `R14m` | `preset_voiles` | `1.1.1` | Bar 1 downbeat label mismatch: checker="#IV9" vs engine="WT0(M3)" ([E4, Ab4, D5, F#5]) |
| 53 | `R14m` | `preset_voiles` | `2.1.1` | Bar 2 downbeat label mismatch: checker="V9/IV" vs engine="WT0(M3)" ([Bb3, D4, Ab4, C5]) |
| 54 | `R14m` | `preset_voiles` | `3.1.1` | Bar 3 downbeat label mismatch: checker="V11/IV" vs engine="WT0/Bb" ([Bb1, Bb3, E4, Ab4, D5]) |
| 55 | `R14m` | `preset_voiles` | `4.1.1` | Bar 4 downbeat label mismatch: checker="V4/2(13)/V" vs engine="WT0(aug)" ([Bb1, Ab3, C4, E4, Bb4]) |
| 56 | `R14m` | `preset_voiles` | `5.1.1` | Bar 5 downbeat label mismatch: checker="V4/2(13)/V" vs engine="WT0(full)" ([Bb1, E3, Ab3, C4, F#4]) |
| 57 | `R14m` | `preset_voiles` | `6.1.1` | Bar 6 downbeat label mismatch: checker="bVI6/5(13)" vs engine="WT0(d2)" ([Bb1, D3, F#3, Bb3, E4]) |
| 58 | `R14m` | `preset_voiles` | `7.1.1` | Bar 7 downbeat label mismatch: checker="V11/IV" vs engine="WT0(hi)" ([Bb1, C4, E4, Ab4, D5]) |
| 59 | `R14m` | `preset_voiles` | `8.1.1` | Bar 8 downbeat label mismatch: checker="?{4,10}" vs engine="WT0(tr)" ([Bb1, E3, Bb3, E4, Bb4]) |
| 60 | `R14m` | `preset_voiles` | `9.1.1` | Bar 9 downbeat label mismatch: checker="V13/IV" vs engine="WT0(aug)" ([Bb1, F#3, Bb3, D4, Ab4]) |
| 61 | `R14m` | `preset_voiles` | `10.1.1` | Bar 10 downbeat label mismatch: checker="V13/IV" vs engine="WT0->P5" ([Bb1, Ab3, D4, F#4, Bb4]) |
| 62 | `R14m` | `preset_voiles` | `11.1.1` | Bar 11 downbeat label mismatch: checker="iv7" vs engine="PENT(Eb)" ([Eb2, Eb3, Bb3, C#4, F#4]) |
| 63 | `R14m` | `preset_voiles` | `12.1.1` | Bar 12 downbeat label mismatch: checker="?{3,6,8,10}" vs engine="PENT(Ab)" ([Ab2, F#3, Bb3, Eb4, Ab4]) |
| 64 | `R14m` | `preset_voiles` | `13.1.1` | Bar 13 downbeat label mismatch: checker="?{1,6,8}" vs engine="PENT(Db)" ([C#2, C#3, Ab3, C#4, F#4]) |
| 65 | `R14m` | `preset_voiles` | `14.1.1` | Bar 14 downbeat label mismatch: checker="V13/IV" vs engine="WT0(ret)" ([Bb1, E3, Ab3, D4, F#4]) |
| 66 | `R14m` | `preset_voiles` | `15.1.1` | Bar 15 downbeat label mismatch: checker="V11/IV" vs engine="WT0(M3)" ([Bb1, D3, Ab3, C4, E4]) |
| 67 | `R14m` | `preset_voiles` | `16.1.1` | Bar 16 downbeat label mismatch: checker="V4/2/V" vs engine="WT0(C-E)" ([Bb1, C3, E3, C4, E4]) |
| 68 | `R14m` | `scenario_crossbar` | `3.1.1` | Bar 3 downbeat label mismatch: checker="REST" vs engine="V7" ([silence]) |
| 69 | `R14m` | `scenario_crossbar` | `4.1.1` | Bar 4 downbeat label mismatch: checker="V7" vs engine="i" ([G2, F3, B3, D4]) |
| 70 | `R14m` | `scenario_crossbar` | `10.1.1` | Bar 10 downbeat label mismatch: checker="ii7" vs engine="iiø7" ([D2, C3, F3, D4]) |
| 71 | `R14m` | `scenario_partial` | `10.1.1` | Bar 10 downbeat label mismatch: checker="ii7" vs engine="iiø7" ([D2, F2, D3, C4]) |
| 72 | `R14m` | `scenario_partial` | `14.1.1` | Bar 14 downbeat label mismatch: checker="vii°" vs engine="vii°7" ([B2, D3, F3, D4]) |

### 6.1 SMF Track 1 vs Tracks 2–5 SATB Stem Mismatches (`2` bars)
| # | Piece | Pos | Detail |
| ---: | :--- | :--- | :--- |
| 1 | `scenario_crossbar` | `3.1.1` | Bar 3 SMF Track 1 vs Tracks 2–5 mismatch at downbeat: Track 1=[] vs SATB tracks=[G2, F3, B3, D4] |
| 2 | `scenario_crossbar` | `4.1.1` | Bar 4 SMF Track 1 vs Tracks 2–5 mismatch at downbeat: Track 1=[G2, F3, B3, D4] vs SATB tracks=[C3, Eb3, G3, C4] |

## 7. Engine Bugs & Conservatory Findings (Plain-Language Summary)

1. **Unaudited Extension-Voice Parallels (`R1` = `39` total; `0` in `COMPOSE_AUTO`, `39` in planing/romantic presets):** The voicing solver sorts first, then audits parallels on `notes[0..3]` only — extension voices 5/6 are never checked, and the fallback extension placement can land inside the SATB span so voice indices shift after sorting (e.g. `auto_04_E_minor_2` `[T, V5]: C4/G5 -> B3/F#5`, `auto_08_Ab_major_2` `[A, S]: Bb4/F5 -> C5/G5`). The repo test helper also checks only 4 voices, and `parallelClean` is reported but not enforced.
2. **Unlabeled Altered/Cluster Pitch Sets & Displaced 7ths (`R14m` = `66`, `R14u` = `6`):** High dissonance modulation injects chromatic alteration/extension tones into non-dominant chords without updating the Roman numeral — producing split-3rd clusters like `[C3, Eb3, E3, E4]` labeled plain `"I"` (`auto_00_C_major_3` Bar 5) and `[F3, G3, A3, F4]` (no 5th) labeled `"IV"` (Bar 6), or dropping the chordal 7th `F` for `A` on `[G3, A3, D4, B4]` while still labeling the bar `"V7"` (`auto_00_C_major_1` Bar 3).
3. **Doubled Chordal 7ths (`R11:V` = `3`) & Non-Dominant 7th / `vii°` Resolution Leaks (`R7` = `141`, `R6` = `1`, `R9` = `0` in `AUTO`):** Non-dominant 7ths (`IVmaj7`, `iv7`, `Imaj7`) occasionally omit the 5th and double the 7th (`[Bb2, D4, A4, A5]` in `auto_05_F_major_1`), and do not enforce downward-step 7th resolution (`R7`). On `vii° -> V` (`auto_01_Db_minor_1` Bar 15), Soprano leaps an augmented 2nd `A5 -> C6` (`R9`) because the aug-2nd guard only checked `V7` exits, and Bass `^7` on `vii°7 -> I7` drops an octave `B2 -> C2` instead of `+1` (`R6`).
4. **Unchecked Counterpoint Rules in Voicing Solver (`R2` = `0`, `R3` = `10`, `R4` = `32`, `R5` = `0`):** The solver has no cost terms for adjacent-voice overlap (`R4`), contrary 5ths/8ves (`R2`, e.g. `G2/D4 -> C2/G4`), outer-voice hidden 5ths/8ves (`R3`), or upper-voice `<= 12 st` chorale spacing (`R5`, triggered when default `spread = 0.60` targets wide ~22-semitone piano voicings).
5. **Roman Numeral Spelling & `vii°79` Vocabulary (`R14s` = `2`, `R14v` = `0`):** Engine labels major-7th chords as `I7`/`IV7` instead of `Imaj7`/`IVmaj7`, minor half-diminished `iiø7` as `ii°7`, ninth chords as `V79`/`I79` instead of `V9`/`Imaj9`, and generates non-standard `vii°79` (`vii°7`/`viiø7` + added 9th).
6. **Mid-Bar Pre-Chord Silence Gap (`R13`) & Tonic Camping (`R12`):** In `scenario_crossbar`, placing `V7` at `3.4` marks Bar 3 as written so `COMPOSE_AUTO` leaves `3.1–3.3` completely silent (`[27, 44)` = `17` sixteenths after Bar 2's `11/16` gate). Across `72` `AUTO` runs, tonic appears on `39.8%` of downbeats (up to `62.5%`, `5/8` bars) with `35` consecutive identical downbeats.
7. **SMF Track 2–5 SATB Stem Desync (`INFO:export-mismatch` = `2`):** Tracks 2–5 write one bar-aligned chord from `voicingMidi` and ignore sub-bar/cross-bar `noteEvents`, playing `V7` on `3.1` (while Track 1 is silent until `3.4`) and `i` on `4.1` (while Track 1 is still sustaining `V7` until `4.2`).
