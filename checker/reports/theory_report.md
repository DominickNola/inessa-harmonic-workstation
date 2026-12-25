# INESSA — Independent Common-Practice Theory Report

> **Corpus:** `80` exported SMF Format-1 files (`1280` sonorities, `1199` evaluated transitions) • **Track Analyzed:** Track 1 (`Inessa Full Harmony`, Ch 1, 480 PPQ) • **Shared Engine Code:** `0` bytes

## 1. Per-Rule Summary Table

| Rule | Sev | Description | Count | Rate / 100 Trans | Worst 5 Pieces |
| :--- | :---: | :--- | ---: | ---: | :--- |
| **R1** | `V` | Parallel perfect 5ths / 8ves | 39 | 3.25 | `preset_arabesque` (23), `preset_beethoven` (14), `preset_tristan` (2) |
| **R1b** | `W` | Unequal 5ths (d5 -> P5 w/ Bass) | 14 | 1.17 | `auto_09_A_minor_2` (2), `auto_00_C_minor_2` (1), `auto_01_Db_minor_2` (1), `auto_02_D_minor_2` (1), `auto_03_Eb_minor_2` (1) |
| **R2** | `V` | Contrary perfect 5ths / 8ves | 24 | 2.00 | `auto_00_C_minor_2` (2), `auto_01_Db_minor_2` (2), `auto_02_D_minor_2` (2), `auto_03_Eb_minor_2` (2), `auto_04_E_major_3` (2) |
| **R3** | `V` | Hidden (direct) outer-voice 5th / 8ve | 14 | 1.17 | `preset_tristan` (3), `preset_arabesque` (2), `auto_00_C_major_1` (1), `auto_00_C_minor_1` (1), `auto_01_Db_minor_1` (1) |
| **R4** | `V` | Adjacent voice overlap | 103 | 8.59 | `preset_arabesque` (12), `preset_voiles` (7), `preset_tristan` (5), `auto_09_A_minor_1` (4), `auto_00_C_major_3` (3) |
| **R5** | `V` | Upper-voice spacing > octave (S-A / A-T) | 42 | 3.50 | `auto_00_C_minor_1` (2), `auto_00_C_minor_2` (2), `auto_01_Db_minor_1` (2), `auto_01_Db_minor_2` (2), `auto_02_D_minor_1` (2) |
| **R5b** | `W` | SATB vocal range excursion | 448 | 37.36 | `preset_bach` (28), `preset_arabesque` (26), `preset_beethoven` (21), `auto_08_Ab_major_1` (20), `preset_inessa` (20) |
| **R6** | `V` | Unresolved leading tone (^7 -> ^1) | 15 | 1.25 | `auto_00_C_major_2` (1), `auto_00_C_minor_2` (1), `auto_01_Db_major_2` (1), `auto_01_Db_minor_2` (1), `auto_02_D_major_2` (1) |
| **R7** | `V` | Unresolved chordal 7th (step down) | 385 | 32.11 | `preset_voiles` (11), `preset_tristan` (9), `auto_05_F_major_1` (8), `auto_06_Gb_major_1` (8), `auto_07_G_major_1` (8) |
| **R8** | `V` | Doubled leading tone on Dominant | 4 | 0.33 | `preset_tristan` (2), `preset_bach` (1), `preset_beethoven` (1) |
| **R9** | `V` | Melodic augmented 2nd (minor) | 0 | 0.00 | — |
| **R9b** | `W` | Melodic tritone (6 semitones) | 124 | 10.34 | `preset_tristan` (13), `preset_voiles` (5), `scenario_partial` (5), `auto_05_F_minor_1` (4), `auto_06_Gb_minor_1` (4) |
| **R10:V** | `V` | Voice leap > octave (> 12 st) | 5 | 0.42 | `preset_tristan` (2), `auto_09_A_major_2` (1), `auto_10_Bb_major_2` (1), `preset_voiles` (1) |
| **R10:W** | `W` | Inner-voice leap > P5 (> 7 st) | 52 | 4.34 | `preset_arabesque` (5), `preset_voiles` (4), `auto_00_C_major_3` (2), `auto_00_C_minor_3` (2), `auto_01_Db_major_3` (2) |
| **R11:V** | `V` | Missing 3rd or doubled chordal 7th | 11 | 0.92 | `auto_05_F_major_1` (1), `auto_05_F_minor_1` (1), `auto_06_Gb_major_1` (1), `auto_06_Gb_minor_1` (1), `auto_07_G_major_1` (1) |
| **R11:I** | `I` | Root-position triad doubling non-root | 87 | 7.26 | `auto_07_G_minor_2` (4), `auto_08_Ab_minor_2` (4), `preset_inessa` (4), `auto_04_E_major_1` (3), `auto_04_E_minor_2` (3) |
| **R13** | `V` | Structural Ch 1 silence gap | 1 | 0.08 | `scenario_crossbar` (1) |
| **R13a** | `I` | Gate breath (< half bar, ends on barline) | 1197 | 99.83 | `auto_00_C_major_1` (15), `auto_00_C_major_2` (15), `auto_00_C_major_3` (15), `auto_00_C_minor_1` (15), `auto_00_C_minor_2` (15) |
| **R14m** | `W` | Engine label ≠ sounding chord | 38 | 3.17 | `preset_voiles` (16), `preset_tristan` (11), `preset_beethoven` (5), `preset_arabesque` (3), `scenario_crossbar` (2) |
| **R14u** | `W` | Unidentified pitch-class set | 6 | 0.50 | `preset_arabesque` (3), `preset_voiles` (3) |
| **R14v** | `W` | Non-standard vocabulary (e.g. dim7 + 9) | 50 | 4.17 | `auto_00_C_major_1` (1), `auto_00_C_major_2` (1), `auto_00_C_minor_1` (1), `auto_00_C_minor_2` (1), `auto_01_Db_major_1` (1) |
| **R14s** | `I` | Label spelling only (maj7 / ø7 / 79) | 298 | 24.85 | `auto_00_C_major_1` (5), `auto_00_C_major_2` (5), `auto_01_Db_major_1` (5), `auto_01_Db_major_2` (5), `auto_02_D_major_1` (5) |
| **R15** | `V` | Same-pitch Ch 1 note overlap | 0 | 0.00 | — |
| **INFO:frustrated-LT** | `I` | Frustrated inner-voice LT (^7 -> ^5) | 118 | 9.84 | `auto_00_C_major_3` (3), `auto_00_C_minor_3` (3), `auto_01_Db_major_3` (3), `auto_01_Db_minor_3` (3), `auto_02_D_major_3` (3) |
| **INFO:texture-change** | `I` | Voice-count texture change (4 <-> 5/6) | 250 | 20.85 | `auto_00_C_major_3` (6), `auto_00_C_minor_3` (6), `auto_01_Db_major_3` (6), `auto_01_Db_minor_3` (6), `auto_02_D_major_3` (6) |
| **INFO:export-mismatch** | `I` | SMF Track 1 vs Tracks 2–5 SATB stem mismatch | 2 | 0.17 | `scenario_crossbar` (2) |

## 2. Per-Key Breakdown (72 `COMPOSE_AUTO` Pieces Across All 24 Keys)

| Key | Pieces | Trans | Non-Gap V | R1 //5/8 | R2 Contr | R3 Hid | R4 Ovlp | R5 Spac | R6 LT | R7 7th | R8 2xLT | R9 Aug2 | R10 >8ve | R11 Inc | R13 Gaps |
| :--- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| **C major** | 3 | 45 | **23** | 0 | 0 | 1 | 4 | 1 | 1 | 16 | 0 | 0 | 0 | 0 | 0 |
| **C minor** | 3 | 45 | **23** | 0 | 2 | 1 | 4 | 4 | 1 | 11 | 0 | 0 | 0 | 0 | 0 |
| **Db major** | 3 | 45 | **21** | 0 | 0 | 0 | 4 | 1 | 1 | 15 | 0 | 0 | 0 | 0 | 0 |
| **Db minor** | 3 | 45 | **23** | 0 | 2 | 1 | 4 | 4 | 1 | 11 | 0 | 0 | 0 | 0 | 0 |
| **D major** | 3 | 45 | **21** | 0 | 0 | 0 | 4 | 1 | 1 | 15 | 0 | 0 | 0 | 0 | 0 |
| **D minor** | 3 | 45 | **23** | 0 | 2 | 1 | 4 | 4 | 1 | 11 | 0 | 0 | 0 | 0 | 0 |
| **Eb major** | 3 | 45 | **17** | 0 | 0 | 0 | 3 | 1 | 1 | 12 | 0 | 0 | 0 | 0 | 0 |
| **Eb minor** | 3 | 45 | **22** | 0 | 2 | 1 | 4 | 4 | 1 | 10 | 0 | 0 | 0 | 0 | 0 |
| **E major** | 3 | 45 | **22** | 0 | 2 | 0 | 3 | 2 | 1 | 14 | 0 | 0 | 0 | 0 | 0 |
| **E minor** | 3 | 45 | **25** | 0 | 1 | 1 | 5 | 3 | 1 | 14 | 0 | 0 | 0 | 0 | 0 |
| **F major** | 3 | 45 | **24** | 0 | 1 | 0 | 3 | 0 | 1 | 18 | 0 | 0 | 0 | 1 | 0 |
| **F minor** | 3 | 45 | **22** | 0 | 0 | 0 | 5 | 0 | 1 | 15 | 0 | 0 | 0 | 1 | 0 |
| **Gb major** | 3 | 45 | **19** | 0 | 1 | 0 | 0 | 0 | 0 | 17 | 0 | 0 | 0 | 1 | 0 |
| **Gb minor** | 3 | 45 | **19** | 0 | 2 | 0 | 0 | 0 | 0 | 16 | 0 | 0 | 0 | 1 | 0 |
| **G major** | 3 | 45 | **20** | 0 | 1 | 0 | 0 | 1 | 0 | 17 | 0 | 0 | 0 | 1 | 0 |
| **G minor** | 3 | 45 | **17** | 0 | 1 | 0 | 0 | 1 | 0 | 14 | 0 | 0 | 0 | 1 | 0 |
| **Ab major** | 3 | 45 | **20** | 0 | 1 | 0 | 0 | 1 | 0 | 17 | 0 | 0 | 0 | 1 | 0 |
| **Ab minor** | 3 | 45 | **17** | 0 | 1 | 0 | 0 | 1 | 0 | 14 | 0 | 0 | 0 | 1 | 0 |
| **A major** | 3 | 45 | **28** | 0 | 1 | 0 | 6 | 1 | 0 | 19 | 0 | 0 | 1 | 0 | 0 |
| **A minor** | 3 | 45 | **21** | 0 | 1 | 0 | 4 | 1 | 0 | 15 | 0 | 0 | 0 | 0 | 0 |
| **Bb major** | 3 | 45 | **29** | 0 | 1 | 0 | 6 | 2 | 0 | 19 | 0 | 0 | 1 | 0 | 0 |
| **Bb minor** | 3 | 45 | **22** | 0 | 1 | 0 | 3 | 2 | 0 | 16 | 0 | 0 | 0 | 0 | 0 |
| **B major** | 3 | 45 | **18** | 0 | 1 | 0 | 1 | 1 | 1 | 14 | 0 | 0 | 0 | 0 | 0 |
| **B minor** | 3 | 45 | **17** | 0 | 0 | 0 | 2 | 2 | 1 | 12 | 0 | 0 | 0 | 0 | 0 |

## 3. First 50 Part-Writing & Spacing Violations (Excl. R13 Gate Gaps — See Section 4)

| # | Piece | Pos | Rule | Voices | Notes (B→S) | Checker ID | Engine Bar Label | Detail |
| ---: | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| 1 | `auto_00_C_major_1` | `16.1.1` | **R5** | `T,A` | `C2 E3 G4 C5` | `I` | `I` | Spacing A–T = 15 semitones (> 12): E3–G4 |
| 2 | `auto_00_C_major_1` | `6.1.1` | **R4** | `B,T` | `C3 E3 C4 G4` | `IV -> I` | `I` | Voice overlap [B, T]: T moves to E3 below previous B F3 |
| 3 | `auto_00_C_major_1` | `8.1.1` | **R7** | `T` | `C3 G3 E4 C5` | `V7 -> I` | `I` | Unresolved chordal 7th in T on V7 -> I: F3 -> G3 (delta +2) |
| 4 | `auto_00_C_major_1` | `10.1.1` | **R7** | `A` | `D3 A3 F4 C5` | `IVmaj7 -> ii7` | `ii7` | Unresolved chordal 7th in A on IVmaj7 -> ii7: E4 -> F4 (delta +1) |
| 5 | `auto_00_C_major_1` | `11.1.1` | **R7** | `S` | `G2 B3 F4 D5` | `ii7 -> V7` | `V7` | Unresolved chordal 7th in S on ii7 -> V7: C5 -> D5 (delta +2) |
| 6 | `auto_00_C_major_1` | `13.1.1` | **R7** | `S` | `G2 F3 D4 B4 A5` | `Imaj7 -> V9` | `V79` | Unresolved chordal 7th in S on Imaj7 -> V9: B4 -> B4 (delta +0) |
| 7 | `auto_00_C_major_1` | `14.1.1` | **R7** | `T` | `B2 F3 D4 A4 C#5` | `V9 -> viiø9` | `vii°79` | Unresolved chordal 7th in T on V9 -> viiø9: F3 -> F3 (delta +0) |
| 8 | `auto_00_C_major_1` | `15.1.1` | **R7** | `S` | `G2 F3 D4 B4 A5` | `viiø9 -> V9` | `V79` | Unresolved chordal 7th in S on viiø9 -> V9: A4 -> B4 (delta +2) |
| 9 | `auto_00_C_major_1` | `16.1.1` | **R3** | `B,S` | `C2 E3 G4 C5` | `V9 -> I` | `I` | Hidden (direct) 8ve in outer voices [B, S]: G2/A5 -> C2/C5 (S leaps -9) |
| 10 | `auto_00_C_major_2` | `3.1.1` | **R7** | `S` | `B2 A3 D4 F4 C#5` | `V9 -> viiø9` | `vii°79` | Unresolved chordal 7th in S on V9 -> viiø9: F4 -> F4 (delta +0) |
| 11 | `auto_00_C_major_2` | `6.1.1` | **R7** | `S` | `G2 F3 B3 D4` | `ii7 -> V7` | `V7` | Unresolved chordal 7th in S on ii7 -> V7: C4 -> D4 (delta +2) |
| 12 | `auto_00_C_major_2` | `7.1.1` | **R7** | `T` | `B2 F3 A3 D4` | `V7 -> viiø7` | `vii°7` | Unresolved chordal 7th in T on V7 -> viiø7: F3 -> F3 (delta +0) |
| 13 | `auto_00_C_major_2` | `8.1.1` | **R6** | `B` | `C2 B2 G3 E4` | `viiø7 -> Imaj7` | `I7` | Unresolved leading tone (^7) in B on viiø7 -> Imaj7: B2 -> C2 |
| 14 | `auto_00_C_major_2` | `9.1.1` | **R7** | `T` | `F2 C3 A3 C4` | `Imaj7 -> IV` | `IV` | Unresolved chordal 7th in T on Imaj7 -> IV: B2 -> C3 (delta +1) |
| 15 | `auto_00_C_major_2` | `12.1.1` | **R7** | `A` | `C2 E3 G3 C4` | `V7 -> I` | `I` | Unresolved chordal 7th in A on V7 -> I: F3 -> G3 (delta +2) |
| 16 | `auto_00_C_major_2` | `16.1.1` | **R7** | `A` | `C2 E3 G3 C4` | `V7 -> I` | `I` | Unresolved chordal 7th in A on V7 -> I: F3 -> G3 (delta +2) |
| 17 | `auto_00_C_major_3` | `4.1.1` | **R7** | `A` | `C3 E3 B3 C4 D4` | `V7 -> Imaj9` | `I79` | Unresolved chordal 7th in A on V7 -> Imaj9: F3 -> B3 (delta +6) |
| 18 | `auto_00_C_major_3` | `5.1.1` | **R7** | `A` | `C3 E3 G3 C4` | `Imaj9 -> I` | `I` | Unresolved chordal 7th in A on Imaj9 -> I: B3 -> G3 (delta -4) |
| 19 | `auto_00_C_major_3` | `6.1.1` | **R4** | `B,T` | `F3 C4 F4 A4` | `I -> IV` | `IV` | Voice overlap [B, T]: B moves to F3 above previous T E3 |
| 20 | `auto_00_C_major_3` | `6.1.1` | **R4** | `T,A` | `F3 C4 F4 A4` | `I -> IV` | `IV` | Voice overlap [T, A]: T moves to C4 above previous A G3 |
| 21 | `auto_00_C_major_3` | `6.1.1` | **R4** | `A,S` | `F3 C4 F4 A4` | `I -> IV` | `IV` | Voice overlap [A, S]: A moves to F4 above previous S C4 |
| 22 | `auto_00_C_major_3` | `9.1.1` | **R7** | `A` | `C3 G3 C4 E4` | `Imaj9 -> I` | `I` | Unresolved chordal 7th in A on Imaj9 -> I: B3 -> C4 (delta +1) |
| 23 | `auto_00_C_major_3` | `13.1.1` | **R7** | `A` | `C3 G3 C4 E4` | `Imaj9 -> I` | `I` | Unresolved chordal 7th in A on Imaj9 -> I: B3 -> C4 (delta +1) |
| 24 | `auto_00_C_minor_1` | `12.1.1` | **R5** | `A,S` | `C2 Eb3 Bb3 C5` | `i7` | `i7` | Spacing S–A = 14 semitones (> 12): Bb3–C5 |
| 25 | `auto_00_C_minor_1` | `16.1.1` | **R5** | `T,A` | `C2 Eb3 G4 C5` | `i` | `i` | Spacing A–T = 16 semitones (> 12): Eb3–G4 |
| 26 | `auto_00_C_minor_1` | `8.1.1` | **R7** | `T` | `C3 G3 Eb4 C5` | `V7 -> i` | `i` | Unresolved chordal 7th in T on V7 -> i: F3 -> G3 (delta +2) |
| 27 | `auto_00_C_minor_1` | `10.1.1` | **R7** | `A` | `D3 Ab3 F4 C5` | `iv7 -> iiø7` | `ii°7` | Unresolved chordal 7th in A on iv7 -> iiø7: Eb4 -> F4 (delta +2) |
| 28 | `auto_00_C_minor_1` | `13.1.1` | **R7** | `A` | `G2 F3 D4 B4 Ab5` | `i7 -> V9` | `V79` | Unresolved chordal 7th in A on i7 -> V9: Bb3 -> D4 (delta +4) |
| 29 | `auto_00_C_minor_1` | `14.1.1` | **R7** | `T` | `B2 Ab3 D4 F4 C#5` | `V9 -> vii°9` | `vii°79` | Unresolved chordal 7th in T on V9 -> vii°9: F3 -> Ab3 (delta +3) |
| 30 | `auto_00_C_minor_1` | `15.1.1` | **R7** | `T` | `G2 F3 D4 B4 Ab5` | `vii°9 -> V9` | `V79` | Unresolved chordal 7th in T on vii°9 -> V9: Ab3 -> F3 (delta -3) |
| 31 | `auto_00_C_minor_1` | `16.1.1` | **R3** | `B,S` | `C2 Eb3 G4 C5` | `V9 -> i` | `i` | Hidden (direct) 8ve in outer voices [B, S]: G2/Ab5 -> C2/C5 (S leaps -8) |
| 32 | `auto_00_C_minor_2` | `12.1.1` | **R5** | `T,A` | `C2 Eb3 G4 C5` | `i` | `i` | Spacing A–T = 16 semitones (> 12): Eb3–G4 |
| 33 | `auto_00_C_minor_2` | `16.1.1` | **R5** | `T,A` | `C2 Eb3 G4 C5` | `i` | `i` | Spacing A–T = 16 semitones (> 12): Eb3–G4 |
| 34 | `auto_00_C_minor_2` | `3.1.1` | **R4** | `B,T` | `B2 F3 D4 Ab4 C#5` | `V9 -> vii°9` | `vii°79` | Voice overlap [B, T]: T moves to F3 below previous B G3 |
| 35 | `auto_00_C_minor_2` | `3.1.1` | **R7** | `S` | `B2 F3 D4 Ab4 C#5` | `V9 -> vii°9` | `vii°79` | Unresolved chordal 7th in S on V9 -> vii°9: F4 -> Ab4 (delta +3) |
| 36 | `auto_00_C_minor_2` | `7.1.1` | **R7** | `S` | `B2 Ab3 D4 F4` | `V7 -> vii°7` | `vii°7` | Unresolved chordal 7th in S on V7 -> vii°7: F4 -> F4 (delta +0) |
| 37 | `auto_00_C_minor_2` | `8.1.1` | **R6** | `B` | `C2 G3 Eb4 Bb4` | `vii°7 -> i7` | `i7` | Unresolved leading tone (^7) in B on vii°7 -> i7: B2 -> C2 |
| 38 | `auto_00_C_minor_2` | `12.1.1` | **R2** | `B,A` | `C2 Eb3 G4 C5` | `V7 -> i` | `i` | Contrary P5 in [B, A]: G2/D4 -> C2/G4 |
| 39 | `auto_00_C_minor_2` | `16.1.1` | **R2** | `B,A` | `C2 Eb3 G4 C5` | `V7 -> i` | `i` | Contrary P5 in [B, A]: G2/D4 -> C2/G4 |
| 40 | `auto_00_C_minor_3` | `4.1.1` | **R7** | `A` | `C3 Eb3 Bb3 C4 D4` | `V7 -> i9` | `i79` | Unresolved chordal 7th in A on V7 -> i9: F3 -> Bb3 (delta +5) |
| 41 | `auto_00_C_minor_3` | `5.1.1` | **R7** | `A` | `C3 Eb3 G3 C4` | `i9 -> i` | `i` | Unresolved chordal 7th in A on i9 -> i: Bb3 -> G3 (delta -3) |
| 42 | `auto_00_C_minor_3` | `6.1.1` | **R4** | `B,T` | `F3 C4 F4 Ab4` | `i -> iv` | `iv` | Voice overlap [B, T]: B moves to F3 above previous T Eb3 |
| 43 | `auto_00_C_minor_3` | `6.1.1` | **R4** | `T,A` | `F3 C4 F4 Ab4` | `i -> iv` | `iv` | Voice overlap [T, A]: T moves to C4 above previous A G3 |
| 44 | `auto_00_C_minor_3` | `6.1.1` | **R4** | `A,S` | `F3 C4 F4 Ab4` | `i -> iv` | `iv` | Voice overlap [A, S]: A moves to F4 above previous S C4 |
| 45 | `auto_00_C_minor_3` | `9.1.1` | **R7** | `A` | `C3 G3 C4 Eb4` | `i9 -> i` | `i` | Unresolved chordal 7th in A on i9 -> i: Bb3 -> C4 (delta +2) |
| 46 | `auto_00_C_minor_3` | `13.1.1` | **R7** | `A` | `C3 G3 C4 Eb4` | `i9 -> i` | `i` | Unresolved chordal 7th in A on i9 -> i: Bb3 -> C4 (delta +2) |
| 47 | `auto_01_Db_major_1` | `12.1.1` | **R5** | `A,S` | `C#2 F3 C4 C#5` | `Imaj7` | `I7` | Spacing S–A = 13 semitones (> 12): C4–C#5 |
| 48 | `auto_01_Db_major_1` | `6.1.1` | **R4** | `B,T` | `C#3 F3 C#4 Ab4` | `IV -> I` | `I` | Voice overlap [B, T]: T moves to F3 below previous B F#3 |
| 49 | `auto_01_Db_major_1` | `8.1.1` | **R7** | `T` | `C#3 Ab3 F4 C#5` | `V7 -> I` | `I` | Unresolved chordal 7th in T on V7 -> I: F#3 -> Ab3 (delta +2) |
| 50 | `auto_01_Db_major_1` | `10.1.1` | **R7** | `A` | `Eb2 Bb3 F#4 C#5` | `IVmaj7 -> ii7` | `ii7` | Unresolved chordal 7th in A on IVmaj7 -> ii7: F4 -> F#4 (delta +1) |

*(Showing 50 of 642 non-gap V-level violations; full list in `theory_report.json`.)*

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
| `auto-24keys` | 72 | 144 | 47.9% | 62.5% | 48 | `V7:240, I:204, i:204, IV:72, V9:72, iv:72, Imaj9:48, i9:48` |
| `preset:INESSA` | 1 | 2 | 31.3% | 37.5% | 0 | `i:5, iv:3, V7:3, ii°:2, VI:2, vii°7:1` |
| `preset:BACH` | 1 | 2 | 25.0% | 37.5% | 0 | `I:2, ii4/2:1, V6/5:1, vi6:1, V4/2/V:1, V6:1, Imaj4/2:1, vi7:1` |
| `preset:BEETHOVEN` | 1 | 2 | 31.3% | 50.0% | 0 | `i:4, V7:2, III:2, i4/2:1, VI:1, bII6:1, V6/5:1, VII6/5:1` |
| `preset:TRISTAN` | 1 | 2 | 0.0% | 0.0% | 3 | `V7:3, bviø7:2, VII7:2, VImaj6/5:1, vii°6:1, viiø7:1, ii6:1, iiø7:1` |
| `preset:ARABESQUE` | 1 | 2 | 12.5% | 12.5% | 0 | `IV6:2, iii6:1, ii6:1, I6:1, vi6:1, ?{1,4,9,11}:1, ii7:1, V9:1` |
| `preset:VOILES` | 1 | 2 | 0.0% | 0.0% | 4 | `V11/IV:3, V13/IV:3, V4/2(13)/V:2, #IV9:1, V9/IV:1, bVI6/5(13):1, ?{4,10}:1, iv7:1` |
| `crossbar` | 1 | 2 | 37.5% | 50.0% | 1 | `i:6, V7:3, V9:2, iv:1, iv7:1, iiø7:1, i7:1, vii°9:1` |
| `partial` | 1 | 2 | 31.3% | 37.5% | 0 | `i:4, V7:3, iv:2, V9:2, ii°:1, iv7:1, iiø7:1, i7:1` |

## 6. R14 Label & Vocabulary Findings

- `R14m` label ≠ chord: **38** • `R14u` unidentified: **6** • `R14v` non-standard: **50** • `R14s` spelling only (not listed): 298

| # | Class | Piece | Pos | Detail |
| ---: | :--- | :--- | :--- | :--- |
| 1 | `R14v` | `auto_00_C_major_1` | `14.1.1` | Diminished/half-diminished 7th with added extension (9) is non-standard common-practice vocabulary: viiø9 ([B2, F3, D4, A4, C#5]) |
| 2 | `R14v` | `auto_00_C_major_2` | `3.1.1` | Diminished/half-diminished 7th with added extension (9) is non-standard common-practice vocabulary: viiø9 ([B2, A3, D4, F4, C#5]) |
| 3 | `R14v` | `auto_00_C_minor_1` | `14.1.1` | Diminished/half-diminished 7th with added extension (9) is non-standard common-practice vocabulary: vii°9 ([B2, Ab3, D4, F4, C#5]) |
| 4 | `R14v` | `auto_00_C_minor_2` | `3.1.1` | Diminished/half-diminished 7th with added extension (9) is non-standard common-practice vocabulary: vii°9 ([B2, F3, D4, Ab4, C#5]) |
| 5 | `R14v` | `auto_01_Db_major_1` | `14.1.1` | Diminished/half-diminished 7th with added extension (9) is non-standard common-practice vocabulary: viiø9 ([C2, Bb3, F#4, Eb5, D6]) |
| 6 | `R14v` | `auto_01_Db_major_2` | `3.1.1` | Diminished/half-diminished 7th with added extension (9) is non-standard common-practice vocabulary: viiø9 ([C3, Bb3, Eb4, F#4, D5]) |
| 7 | `R14v` | `auto_01_Db_minor_1` | `14.1.1` | Diminished/half-diminished 7th with added extension (9) is non-standard common-practice vocabulary: vii°9 ([C2, A3, F#4, Eb5, D6]) |
| 8 | `R14v` | `auto_01_Db_minor_2` | `3.1.1` | Diminished/half-diminished 7th with added extension (9) is non-standard common-practice vocabulary: vii°9 ([C3, F#3, Eb4, A4, D5]) |
| 9 | `R14v` | `auto_02_D_major_1` | `14.1.1` | Diminished/half-diminished 7th with added extension (9) is non-standard common-practice vocabulary: viiø9 ([C#2, B3, G4, E5, Eb6]) |
| 10 | `R14v` | `auto_02_D_major_2` | `3.1.1` | Diminished/half-diminished 7th with added extension (9) is non-standard common-practice vocabulary: viiø9 ([C#3, B3, E4, G4, Eb5]) |
| 11 | `R14v` | `auto_02_D_minor_1` | `14.1.1` | Diminished/half-diminished 7th with added extension (9) is non-standard common-practice vocabulary: vii°9 ([C#2, Bb3, G4, E5, Eb6]) |
| 12 | `R14v` | `auto_02_D_minor_2` | `3.1.1` | Diminished/half-diminished 7th with added extension (9) is non-standard common-practice vocabulary: vii°9 ([C#3, G3, E4, Bb4, Eb5]) |
| 13 | `R14v` | `auto_03_Eb_major_1` | `14.1.1` | Diminished/half-diminished 7th with added extension (9) is non-standard common-practice vocabulary: viiø9 ([D2, C4, Ab4, F5, E6]) |
| 14 | `R14v` | `auto_03_Eb_major_2` | `3.1.1` | Diminished/half-diminished 7th with added extension (9) is non-standard common-practice vocabulary: viiø9 ([D3, C4, Ab4, F5, E6]) |
| 15 | `R14v` | `auto_03_Eb_minor_1` | `14.1.1` | Diminished/half-diminished 7th with added extension (9) is non-standard common-practice vocabulary: vii°9 ([D2, B3, Ab4, F5, E6]) |
| 16 | `R14v` | `auto_03_Eb_minor_2` | `3.1.1` | Diminished/half-diminished 7th with added extension (9) is non-standard common-practice vocabulary: vii°9 ([D3, F4, Ab4, B4, E5]) |
| 17 | `R14v` | `auto_04_E_major_1` | `14.1.1` | Diminished/half-diminished 7th with added extension (9) is non-standard common-practice vocabulary: viiø9 ([Eb2, C#4, A4, F#5, F6]) |
| 18 | `R14v` | `auto_04_E_major_2` | `3.1.1` | Diminished/half-diminished 7th with added extension (9) is non-standard common-practice vocabulary: viiø9 ([Eb3, A3, F#4, C#5, F5]) |
| 19 | `R14v` | `auto_04_E_minor_1` | `14.1.1` | Diminished/half-diminished 7th with added extension (9) is non-standard common-practice vocabulary: vii°9 ([Eb2, C4, A4, F#5, F6]) |
| 20 | `R14v` | `auto_04_E_minor_2` | `3.1.1` | Diminished/half-diminished 7th with added extension (9) is non-standard common-practice vocabulary: vii°9 ([Eb3, C4, F#4, A4, F5]) |
| 21 | `R14v` | `auto_05_F_major_1` | `14.1.1` | Diminished/half-diminished 7th with added extension (9) is non-standard common-practice vocabulary: viiø9 ([E2, D4, Bb4, G5, F#6]) |
| 22 | `R14v` | `auto_05_F_major_2` | `3.1.1` | Diminished/half-diminished 7th with added extension (9) is non-standard common-practice vocabulary: viiø9 ([E3, Bb3, G4, D5, F#5]) |
| 23 | `R14v` | `auto_05_F_minor_1` | `14.1.1` | Diminished/half-diminished 7th with added extension (9) is non-standard common-practice vocabulary: vii°9 ([E2, G3, C#4, Bb4, F#5]) |
| 24 | `R14v` | `auto_05_F_minor_2` | `3.1.1` | Diminished/half-diminished 7th with added extension (9) is non-standard common-practice vocabulary: vii°9 ([E3, C#4, G4, Bb4, F#5]) |
| 25 | `R14v` | `auto_06_Gb_major_1` | `14.1.1` | Diminished/half-diminished 7th with added extension (9) is non-standard common-practice vocabulary: viiø9 ([F2, Eb4, B4, Ab5, G6]) |
| 26 | `R14v` | `auto_06_Gb_major_2` | `3.1.1` | Diminished/half-diminished 7th with added extension (9) is non-standard common-practice vocabulary: viiø9 ([F3, B3, Ab4, Eb5, G5]) |
| 27 | `R14v` | `auto_06_Gb_minor_1` | `14.1.1` | Diminished/half-diminished 7th with added extension (9) is non-standard common-practice vocabulary: vii°9 ([F2, Ab3, D4, B4, G5]) |
| 28 | `R14v` | `auto_06_Gb_minor_2` | `3.1.1` | Diminished/half-diminished 7th with added extension (9) is non-standard common-practice vocabulary: vii°9 ([F3, D4, Ab4, B4, G5]) |
| 29 | `R14v` | `auto_07_G_major_1` | `14.1.1` | Diminished/half-diminished 7th with added extension (9) is non-standard common-practice vocabulary: viiø9 ([F#2, E4, C5, A5, Ab6]) |
| 30 | `R14v` | `auto_07_G_major_2` | `3.1.1` | Diminished/half-diminished 7th with added extension (9) is non-standard common-practice vocabulary: viiø9 ([F#3, C4, A4, E5, Ab5]) |
| 31 | `R14v` | `auto_07_G_minor_1` | `14.1.1` | Diminished/half-diminished 7th with added extension (9) is non-standard common-practice vocabulary: vii°9 ([F#2, A3, Eb4, C5, Ab5]) |
| 32 | `R14v` | `auto_07_G_minor_2` | `3.1.1` | Diminished/half-diminished 7th with added extension (9) is non-standard common-practice vocabulary: vii°9 ([F#3, Eb4, A4, C5, Ab5]) |
| 33 | `R14v` | `auto_08_Ab_major_1` | `14.1.1` | Diminished/half-diminished 7th with added extension (9) is non-standard common-practice vocabulary: viiø9 ([G2, F4, C#5, Bb5, A6]) |
| 34 | `R14v` | `auto_08_Ab_major_2` | `3.1.1` | Diminished/half-diminished 7th with added extension (9) is non-standard common-practice vocabulary: viiø9 ([G3, C#4, Bb4, F5, A5]) |
| 35 | `R14v` | `auto_08_Ab_minor_1` | `14.1.1` | Diminished/half-diminished 7th with added extension (9) is non-standard common-practice vocabulary: vii°9 ([G2, Bb3, E4, C#5, A5]) |
| 36 | `R14v` | `auto_08_Ab_minor_2` | `3.1.1` | Diminished/half-diminished 7th with added extension (9) is non-standard common-practice vocabulary: vii°9 ([G3, E4, Bb4, C#5, A5]) |
| 37 | `R14v` | `auto_09_A_major_1` | `14.1.1` | Diminished/half-diminished 7th with added extension (9) is non-standard common-practice vocabulary: viiø9 ([Ab2, D4, B4, F#5, Bb5]) |
| 38 | `R14v` | `auto_09_A_major_2` | `3.1.1` | Diminished/half-diminished 7th with added extension (9) is non-standard common-practice vocabulary: viiø9 ([Ab3, B3, D4, F#4, Bb4]) |
| 39 | `R14v` | `auto_09_A_minor_1` | `14.1.1` | Diminished/half-diminished 7th with added extension (9) is non-standard common-practice vocabulary: vii°9 ([Ab2, F3, B3, D4, Bb4]) |
| 40 | `R14v` | `auto_09_A_minor_2` | `3.1.1` | Diminished/half-diminished 7th with added extension (9) is non-standard common-practice vocabulary: vii°9 ([Ab3, B3, D4, F4, Bb4]) |
| 41 | `R14v` | `auto_10_Bb_major_1` | `14.1.1` | Diminished/half-diminished 7th with added extension (9) is non-standard common-practice vocabulary: viiø9 ([A2, Eb4, C5, G5, B5]) |
| 42 | `R14v` | `auto_10_Bb_major_2` | `3.1.1` | Diminished/half-diminished 7th with added extension (9) is non-standard common-practice vocabulary: viiø9 ([A3, C4, Eb4, G4, B4]) |
| 43 | `R14v` | `auto_10_Bb_minor_1` | `14.1.1` | Diminished/half-diminished 7th with added extension (9) is non-standard common-practice vocabulary: vii°9 ([A2, C4, F#4, Eb5, B5]) |
| 44 | `R14v` | `auto_10_Bb_minor_2` | `3.1.1` | Diminished/half-diminished 7th with added extension (9) is non-standard common-practice vocabulary: vii°9 ([A3, C4, Eb4, F#4, B4]) |
| 45 | `R14v` | `auto_11_B_major_1` | `14.1.1` | Diminished/half-diminished 7th with added extension (9) is non-standard common-practice vocabulary: viiø9 ([Bb2, E3, C#4, Ab4, C5]) |
| 46 | `R14v` | `auto_11_B_major_2` | `3.1.1` | Diminished/half-diminished 7th with added extension (9) is non-standard common-practice vocabulary: viiø9 ([Bb3, C#4, E4, Ab4, C5]) |
| 47 | `R14v` | `auto_11_B_minor_1` | `14.1.1` | Diminished/half-diminished 7th with added extension (9) is non-standard common-practice vocabulary: vii°9 ([Bb2, G3, C#4, E4, C5]) |
| 48 | `R14v` | `auto_11_B_minor_2` | `3.1.1` | Diminished/half-diminished 7th with added extension (9) is non-standard common-practice vocabulary: vii°9 ([Bb3, C#4, E4, G4, C5]) |
| 49 | `R14m` | `preset_bach` | `12.1.1` | Bar 12 downbeat label mismatch: checker="vii°4/3/ii" vs engine="vii°7/ii" ([G2, Bb2, E3, G3, C#4]) |
| 50 | `R14m` | `preset_beethoven` | `4.1.1` | Bar 4 downbeat label mismatch: checker="bII6" vs engine="N6" ([F#2, F#3, A3, D4, F#4]) |
| 51 | `R14m` | `preset_beethoven` | `10.1.1` | Bar 10 downbeat label mismatch: checker="VII6/5" vs engine="V6/5/III" ([Eb2, Eb3, A3, B3, F#4]) |
| 52 | `R14m` | `preset_beethoven` | `12.1.1` | Bar 12 downbeat label mismatch: checker="biii" vs engine="iii" ([E2, E3, G3, B3, E4]) |
| 53 | `R14m` | `preset_beethoven` | `13.1.1` | Bar 13 downbeat label mismatch: checker="VII" vs engine="bVI/III" ([C2, C3, G3, C4, E4]) |
| 54 | `R14m` | `preset_beethoven` | `14.1.1` | Bar 14 downbeat label mismatch: checker="VII7" vs engine="V7/iii" ([B1, B2, A3, Eb4, F#4]) |
| 55 | `R14m` | `preset_tristan` | `1.1.1` | Bar 1 downbeat label mismatch: checker="VImaj6/5" vs engine="i(sigh)" ([A2, F3, A3, E4]) |
| 56 | `R14m` | `preset_tristan` | `2.1.1` | Bar 2 downbeat label mismatch: checker="bviø7" vs engine="TRISTAN" ([F3, B3, Eb4, Ab4]) |
| 57 | `R14m` | `preset_tristan` | `4.1.1` | Bar 4 downbeat label mismatch: checker="V7" vs engine="V7(sus)" ([E2, E3, Ab3, D4, E4]) |
| 58 | `R14m` | `preset_tristan` | `5.1.1` | Bar 5 downbeat label mismatch: checker="vii°6" vs engine="ii°(m3)" ([B2, Ab3, D4, Ab4]) |
| 59 | `R14m` | `preset_tristan` | `6.1.1` | Bar 6 downbeat label mismatch: checker="viiø7" vs engine="TRIST+3" ([Ab3, D4, F#4, B4]) |
| 60 | `R14m` | `preset_tristan` | `7.1.1` | Bar 7 downbeat label mismatch: checker="VII7" vs engine="V7/III" ([G2, G3, B3, F4, B4]) |
| 61 | `R14m` | `preset_tristan` | `8.1.1` | Bar 8 downbeat label mismatch: checker="VII7" vs engine="G7(sus)" ([G2, G3, B3, F4, G4]) |
| 62 | `R14m` | `preset_tristan` | `9.1.1` | Bar 9 downbeat label mismatch: checker="ii6" vs engine="iv(m3)" ([D3, B3, D4, B4]) |
| 63 | `R14m` | `preset_tristan` | `10.1.1` | Bar 10 downbeat label mismatch: checker="iiø7" vs engine="TRIST+6" ([B3, F4, A4, D5]) |
| 64 | `R14m` | `preset_tristan` | `12.1.1` | Bar 12 downbeat label mismatch: checker="bviø7" vs engine="TRIST*" ([F3, B3, Eb4, Ab4, Eb5]) |
| 65 | `R14m` | `preset_tristan` | `14.1.1` | Bar 14 downbeat label mismatch: checker="V9" vs engine="V7b9" ([E2, E3, Ab3, D4, F4]) |
| 66 | `R14u` | `preset_arabesque` | `6.1.1` | Unidentified pitch-class set [1, 4, 9, 11]: ?{1,4,9,11} ([A2, E3, A3, B3, C#4]) |
| 67 | `R14u` | `preset_arabesque` | `13.1.1` | Unidentified pitch-class set [1, 4, 6, 8]: ?{1,4,6,8} ([F#2, C#3, E3, Ab3, C#4]) |
| 68 | `R14u` | `preset_arabesque` | `16.1.1` | Unidentified pitch-class set [4, 6, 8, 11]: ?{4,6,8,11} ([E2, B2, F#3, Ab3, E4]) |
| 69 | `R14m` | `preset_arabesque` | `6.1.1` | Bar 6 downbeat label mismatch: checker="?{1,4,9,11}" vs engine="IVadd9" ([A2, E3, A3, B3, C#4]) |
| 70 | `R14m` | `preset_arabesque` | `13.1.1` | Bar 13 downbeat label mismatch: checker="?{1,4,6,8}" vs engine="ii9" ([F#2, C#3, E3, Ab3, C#4]) |
| 71 | `R14m` | `preset_arabesque` | `16.1.1` | Bar 16 downbeat label mismatch: checker="?{4,6,8,11}" vs engine="Imaj9" ([E2, B2, F#3, Ab3, E4]) |
| 72 | `R14u` | `preset_voiles` | `8.1.1` | Unidentified pitch-class set [4, 10]: ?{4,10} ([Bb1, E3, Bb3, E4, Bb4]) |
| 73 | `R14u` | `preset_voiles` | `12.1.1` | Unidentified pitch-class set [3, 6, 8, 10]: ?{3,6,8,10} ([Ab2, F#3, Bb3, Eb4, Ab4]) |
| 74 | `R14u` | `preset_voiles` | `13.1.1` | Unidentified pitch-class set [1, 6, 8]: ?{1,6,8} ([C#2, C#3, Ab3, C#4, F#4]) |
| 75 | `R14m` | `preset_voiles` | `1.1.1` | Bar 1 downbeat label mismatch: checker="#IV9" vs engine="WT0(M3)" ([E4, Ab4, D5, F#5]) |
| 76 | `R14m` | `preset_voiles` | `2.1.1` | Bar 2 downbeat label mismatch: checker="V9/IV" vs engine="WT0(M3)" ([Bb3, D4, Ab4, C5]) |
| 77 | `R14m` | `preset_voiles` | `3.1.1` | Bar 3 downbeat label mismatch: checker="V11/IV" vs engine="WT0/Bb" ([Bb1, Bb3, E4, Ab4, D5]) |
| 78 | `R14m` | `preset_voiles` | `4.1.1` | Bar 4 downbeat label mismatch: checker="V4/2(13)/V" vs engine="WT0(aug)" ([Bb1, Ab3, C4, E4, Bb4]) |
| 79 | `R14m` | `preset_voiles` | `5.1.1` | Bar 5 downbeat label mismatch: checker="V4/2(13)/V" vs engine="WT0(full)" ([Bb1, E3, Ab3, C4, F#4]) |
| 80 | `R14m` | `preset_voiles` | `6.1.1` | Bar 6 downbeat label mismatch: checker="bVI6/5(13)" vs engine="WT0(d2)" ([Bb1, D3, F#3, Bb3, E4]) |
| 81 | `R14m` | `preset_voiles` | `7.1.1` | Bar 7 downbeat label mismatch: checker="V11/IV" vs engine="WT0(hi)" ([Bb1, C4, E4, Ab4, D5]) |
| 82 | `R14m` | `preset_voiles` | `8.1.1` | Bar 8 downbeat label mismatch: checker="?{4,10}" vs engine="WT0(tr)" ([Bb1, E3, Bb3, E4, Bb4]) |
| 83 | `R14m` | `preset_voiles` | `9.1.1` | Bar 9 downbeat label mismatch: checker="V13/IV" vs engine="WT0(aug)" ([Bb1, F#3, Bb3, D4, Ab4]) |
| 84 | `R14m` | `preset_voiles` | `10.1.1` | Bar 10 downbeat label mismatch: checker="V13/IV" vs engine="WT0->P5" ([Bb1, Ab3, D4, F#4, Bb4]) |
| 85 | `R14m` | `preset_voiles` | `11.1.1` | Bar 11 downbeat label mismatch: checker="iv7" vs engine="PENT(Eb)" ([Eb2, Eb3, Bb3, C#4, F#4]) |
| 86 | `R14m` | `preset_voiles` | `12.1.1` | Bar 12 downbeat label mismatch: checker="?{3,6,8,10}" vs engine="PENT(Ab)" ([Ab2, F#3, Bb3, Eb4, Ab4]) |
| 87 | `R14m` | `preset_voiles` | `13.1.1` | Bar 13 downbeat label mismatch: checker="?{1,6,8}" vs engine="PENT(Db)" ([C#2, C#3, Ab3, C#4, F#4]) |
| 88 | `R14m` | `preset_voiles` | `14.1.1` | Bar 14 downbeat label mismatch: checker="V13/IV" vs engine="WT0(ret)" ([Bb1, E3, Ab3, D4, F#4]) |
| 89 | `R14m` | `preset_voiles` | `15.1.1` | Bar 15 downbeat label mismatch: checker="V11/IV" vs engine="WT0(M3)" ([Bb1, D3, Ab3, C4, E4]) |
| 90 | `R14m` | `preset_voiles` | `16.1.1` | Bar 16 downbeat label mismatch: checker="V4/2/V" vs engine="WT0(C-E)" ([Bb1, C3, E3, C4, E4]) |
| 91 | `R14v` | `scenario_crossbar` | `14.1.1` | Diminished/half-diminished 7th with added extension (9) is non-standard common-practice vocabulary: vii°9 ([B2, Ab3, D4, F4, C#5]) |
| 92 | `R14m` | `scenario_crossbar` | `3.1.1` | Bar 3 downbeat label mismatch: checker="REST" vs engine="V7" ([silence]) |
| 93 | `R14m` | `scenario_crossbar` | `4.1.1` | Bar 4 downbeat label mismatch: checker="V7" vs engine="i" ([G2, F3, B3, D4]) |
| 94 | `R14v` | `scenario_partial` | `14.1.1` | Diminished/half-diminished 7th with added extension (9) is non-standard common-practice vocabulary: vii°9 ([B2, Ab3, D4, F4, C#5]) |

### 6.1 SMF Track 1 vs Tracks 2–5 SATB Stem Mismatches (`2` bars)
| # | Piece | Pos | Detail |
| ---: | :--- | :--- | :--- |
| 1 | `scenario_crossbar` | `3.1.1` | Bar 3 SMF Track 1 vs Tracks 2–5 mismatch at downbeat: Track 1=[] vs SATB tracks=[G2, F3, B3, D4] |
| 2 | `scenario_crossbar` | `4.1.1` | Bar 4 SMF Track 1 vs Tracks 2–5 mismatch at downbeat: Track 1=[G2, F3, B3, D4] vs SATB tracks=[C3, Eb3, G3, C4] |

## 7. Engine Bugs & Conservatory Findings (Plain-Language Summary)

1. **Unaudited Extension-Voice Parallels (`R1` = `39` total; `0` in `COMPOSE_AUTO`, `39` in planing/romantic presets):** The voicing solver sorts first, then audits parallels on `notes[0..3]` only — extension voices 5/6 are never checked, and the fallback extension placement can land inside the SATB span so voice indices shift after sorting (e.g. `auto_04_E_minor_2` `[T, V5]: C4/G5 -> B3/F#5`, `auto_08_Ab_major_2` `[A, S]: Bb4/F5 -> C5/G5`). The repo test helper also checks only 4 voices, and `parallelClean` is reported but not enforced.
2. **Unlabeled Altered/Cluster Pitch Sets & Displaced 7ths (`R14m` = `38`, `R14u` = `6`):** High dissonance modulation injects chromatic alteration/extension tones into non-dominant chords without updating the Roman numeral — producing split-3rd clusters like `[C3, Eb3, E3, E4]` labeled plain `"I"` (`auto_00_C_major_3` Bar 5) and `[F3, G3, A3, F4]` (no 5th) labeled `"IV"` (Bar 6), or dropping the chordal 7th `F` for `A` on `[G3, A3, D4, B4]` while still labeling the bar `"V7"` (`auto_00_C_major_1` Bar 3).
3. **Doubled Chordal 7ths (`R11:V` = `11`) & Non-Dominant 7th / `vii°` Resolution Leaks (`R7` = `385`, `R6` = `15`, `R9` = `0` in `AUTO`):** Non-dominant 7ths (`IVmaj7`, `iv7`, `Imaj7`) occasionally omit the 5th and double the 7th (`[Bb2, D4, A4, A5]` in `auto_05_F_major_1`), and do not enforce downward-step 7th resolution (`R7`). On `vii° -> V` (`auto_01_Db_minor_1` Bar 15), Soprano leaps an augmented 2nd `A5 -> C6` (`R9`) because the aug-2nd guard only checked `V7` exits, and Bass `^7` on `vii°7 -> I7` drops an octave `B2 -> C2` instead of `+1` (`R6`).
4. **Unchecked Counterpoint Rules in Voicing Solver (`R2` = `24`, `R3` = `14`, `R4` = `103`, `R5` = `42`):** The solver has no cost terms for adjacent-voice overlap (`R4`), contrary 5ths/8ves (`R2`, e.g. `G2/D4 -> C2/G4`), outer-voice hidden 5ths/8ves (`R3`), or upper-voice `<= 12 st` chorale spacing (`R5`, triggered when default `spread = 0.60` targets wide ~22-semitone piano voicings).
5. **Roman Numeral Spelling & `vii°79` Vocabulary (`R14s` = `298`, `R14v` = `50`):** Engine labels major-7th chords as `I7`/`IV7` instead of `Imaj7`/`IVmaj7`, minor half-diminished `iiø7` as `ii°7`, ninth chords as `V79`/`I79` instead of `V9`/`Imaj9`, and generates non-standard `vii°79` (`vii°7`/`viiø7` + added 9th).
6. **Mid-Bar Pre-Chord Silence Gap (`R13`) & Tonic Camping (`R12`):** In `scenario_crossbar`, placing `V7` at `3.4` marks Bar 3 as written so `COMPOSE_AUTO` leaves `3.1–3.3` completely silent (`[27, 44)` = `17` sixteenths after Bar 2's `11/16` gate). Across `72` `AUTO` runs, tonic appears on `39.8%` of downbeats (up to `62.5%`, `5/8` bars) with `35` consecutive identical downbeats.
7. **SMF Track 2–5 SATB Stem Desync (`INFO:export-mismatch` = `2`):** Tracks 2–5 write one bar-aligned chord from `voicingMidi` and ignore sub-bar/cross-bar `noteEvents`, playing `V7` on `3.1` (while Track 1 is silent until `3.4`) and `i` on `4.1` (while Track 1 is still sustaining `V7` until `4.2`).
