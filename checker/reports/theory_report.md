# INESSA — Independent Common-Practice Theory Report

> **Corpus:** `80` exported SMF Format-1 files (`1280` sonorities, `1199` evaluated transitions) • **Track Analyzed:** Track 1 (`Inessa Full Harmony`, Ch 1, 480 PPQ) • **Shared Engine Code:** `0` bytes

## 1. Per-Rule Summary Table

| Rule | Sev | Description | Count | Rate / 100 Trans | Worst 5 Pieces |
| :--- | :---: | :--- | ---: | ---: | :--- |
| **R1** | `V` | Parallel perfect 5ths / 8ves | 45 | 3.75 | `preset_arabesque` (23), `preset_beethoven` (16), `preset_tristan` (2), `auto_04_E_minor_2` (1), `auto_05_F_minor_2` (1) |
| **R1b** | `W` | Unequal 5ths (d5 -> P5 w/ Bass) | 16 | 1.33 | `auto_00_C_minor_1` (1), `auto_02_D_major_1` (1), `auto_05_F_major_1` (1), `auto_05_F_minor_1` (1), `auto_06_Gb_major_1` (1) |
| **R2** | `V` | Contrary perfect 5ths / 8ves | 28 | 2.34 | `auto_00_C_minor_2` (2), `auto_01_Db_minor_2` (2), `auto_02_D_minor_2` (2), `auto_03_Eb_minor_2` (2), `auto_04_E_minor_2` (2) |
| **R3** | `V` | Hidden (direct) outer-voice 5th / 8ve | 11 | 0.92 | `preset_tristan` (3), `preset_arabesque` (2), `auto_00_C_minor_1` (1), `auto_01_Db_major_1` (1), `auto_01_Db_minor_1` (1) |
| **R4** | `V` | Adjacent voice overlap | 125 | 10.43 | `preset_arabesque` (12), `auto_01_Db_major_3` (8), `auto_02_D_major_3` (8), `auto_02_D_minor_3` (8), `preset_voiles` (7) |
| **R5** | `V` | Upper-voice spacing > octave (S-A / A-T) | 76 | 6.34 | `auto_01_Db_major_1` (4), `auto_01_Db_minor_1` (4), `auto_00_C_minor_1` (3), `auto_00_C_minor_2` (3), `auto_01_Db_minor_2` (3) |
| **R5b** | `W` | SATB vocal range excursion | 510 | 42.54 | `preset_bach` (28), `preset_arabesque` (26), `preset_beethoven` (23), `preset_inessa` (21), `preset_voiles` (18) |
| **R6** | `V` | Unresolved leading tone (^7 -> ^1) | 39 | 3.25 | `auto_00_C_major_2` (1), `auto_00_C_minor_1` (1), `auto_00_C_minor_2` (1), `auto_01_Db_major_1` (1), `auto_01_Db_major_2` (1) |
| **R7** | `V` | Unresolved chordal 7th (step down) | 312 | 26.02 | `preset_voiles` (11), `preset_tristan` (9), `auto_07_G_major_1` (8), `auto_05_F_major_1` (7), `auto_06_Gb_major_1` (7) |
| **R8** | `V` | Doubled leading tone on Dominant | 4 | 0.33 | `preset_tristan` (2), `preset_bach` (1), `preset_beethoven` (1) |
| **R9** | `V` | Melodic augmented 2nd (minor) | 3 | 0.25 | `preset_beethoven` (2), `auto_01_Db_minor_1` (1) |
| **R9b** | `W` | Melodic tritone (6 semitones) | 103 | 8.59 | `preset_tristan` (13), `scenario_partial` (7), `auto_11_B_minor_2` (6), `auto_05_F_minor_3` (5), `preset_voiles` (5) |
| **R10:V** | `V` | Voice leap > octave (> 12 st) | 4 | 0.33 | `preset_tristan` (2), `auto_11_B_major_2` (1), `preset_voiles` (1) |
| **R10:W** | `W` | Inner-voice leap > P5 (> 7 st) | 49 | 4.09 | `preset_arabesque` (5), `preset_voiles` (4), `auto_02_D_major_1` (2), `auto_02_D_minor_1` (2), `auto_03_Eb_major_1` (2) |
| **R11:V** | `V` | Missing 3rd or doubled chordal 7th | 18 | 1.50 | `auto_07_G_major_1` (2), `auto_08_Ab_minor_1` (2), `auto_05_F_major_1` (1), `auto_05_F_major_3` (1), `auto_05_F_minor_1` (1) |
| **R11:I** | `I` | Root-position triad doubling non-root | 146 | 12.18 | `auto_00_C_major_3` (4), `auto_00_C_minor_3` (4), `auto_01_Db_minor_3` (4), `auto_05_F_major_1` (4), `auto_05_F_minor_1` (4) |
| **R13** | `V` | Interior Ch 1 silence gap | 1198 | 99.92 | `auto_00_C_major_1` (15), `auto_00_C_major_2` (15), `auto_00_C_major_3` (15), `auto_00_C_minor_1` (15), `auto_00_C_minor_2` (15) |
| **R14** | `W` | Label mismatch or non-standard vocab | 634 | 52.88 | `preset_voiles` (19), `auto_01_Db_major_3` (18), `auto_02_D_major_3` (18), `auto_02_D_minor_3` (18), `auto_03_Eb_major_3` (17) |
| **R15** | `V` | Same-pitch Ch 1 note overlap | 0 | 0.00 | — |
| **INFO:frustrated-LT** | `I` | Frustrated inner-voice LT (^7 -> ^5) | 83 | 6.92 | `auto_00_C_major_1` (3), `auto_11_B_major_1` (3), `auto_00_C_major_3` (2), `auto_03_Eb_major_1` (2), `auto_03_Eb_minor_1` (2) |
| **INFO:texture-change** | `I` | Voice-count texture change (4 <-> 5/6) | 186 | 15.51 | `auto_00_C_major_3` (6), `auto_00_C_minor_3` (6), `auto_01_Db_minor_3` (6), `auto_05_F_major_3` (6), `auto_10_Bb_major_3` (6) |
| **INFO:export-mismatch** | `I` | SMF Track 1 vs Tracks 2–5 SATB stem mismatch | 2 | 0.17 | `scenario_crossbar` (2) |

## 2. Per-Key Breakdown (72 `COMPOSE_AUTO` Pieces Across All 24 Keys)

| Key | Pieces | Trans | Non-Gap V | R1 //5/8 | R2 Contr | R3 Hid | R4 Ovlp | R5 Spac | R6 LT | R7 7th | R8 2xLT | R9 Aug2 | R10 >8ve | R11 Inc | R13 Gaps |
| :--- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| **C major** | 3 | 45 | **19** | 0 | 2 | 0 | 2 | 3 | 1 | 11 | 0 | 0 | 0 | 0 | 45 |
| **C minor** | 3 | 45 | **25** | 0 | 3 | 1 | 3 | 6 | 2 | 10 | 0 | 0 | 0 | 0 | 45 |
| **Db major** | 3 | 45 | **26** | 0 | 1 | 1 | 8 | 6 | 2 | 8 | 0 | 0 | 0 | 0 | 45 |
| **Db minor** | 3 | 45 | **27** | 0 | 3 | 1 | 3 | 7 | 2 | 10 | 0 | 1 | 0 | 0 | 45 |
| **D major** | 3 | 45 | **24** | 0 | 1 | 0 | 8 | 5 | 2 | 8 | 0 | 0 | 0 | 0 | 45 |
| **D minor** | 3 | 45 | **25** | 0 | 3 | 0 | 9 | 5 | 2 | 6 | 0 | 0 | 0 | 0 | 45 |
| **Eb major** | 3 | 45 | **18** | 0 | 0 | 0 | 5 | 3 | 2 | 8 | 0 | 0 | 0 | 0 | 45 |
| **Eb minor** | 3 | 45 | **20** | 0 | 2 | 0 | 5 | 5 | 2 | 6 | 0 | 0 | 0 | 0 | 45 |
| **E major** | 3 | 45 | **17** | 0 | 0 | 0 | 2 | 2 | 1 | 12 | 0 | 0 | 0 | 0 | 45 |
| **E minor** | 3 | 45 | **24** | 1 | 2 | 0 | 3 | 5 | 2 | 11 | 0 | 0 | 0 | 0 | 45 |
| **F major** | 3 | 45 | **26** | 0 | 0 | 0 | 3 | 2 | 2 | 17 | 0 | 0 | 0 | 2 | 45 |
| **F minor** | 3 | 45 | **22** | 1 | 0 | 0 | 3 | 1 | 2 | 14 | 0 | 0 | 0 | 1 | 45 |
| **Gb major** | 3 | 45 | **22** | 0 | 1 | 0 | 4 | 0 | 2 | 14 | 0 | 0 | 0 | 1 | 45 |
| **Gb minor** | 3 | 45 | **18** | 1 | 1 | 0 | 0 | 0 | 1 | 14 | 0 | 0 | 0 | 1 | 45 |
| **G major** | 3 | 45 | **27** | 0 | 1 | 0 | 4 | 1 | 2 | 16 | 0 | 0 | 0 | 3 | 45 |
| **G minor** | 3 | 45 | **19** | 0 | 1 | 0 | 0 | 1 | 1 | 15 | 0 | 0 | 0 | 1 | 45 |
| **Ab major** | 3 | 45 | **24** | 1 | 1 | 0 | 3 | 2 | 2 | 14 | 0 | 0 | 0 | 1 | 45 |
| **Ab minor** | 3 | 45 | **23** | 0 | 1 | 0 | 0 | 2 | 1 | 16 | 0 | 0 | 0 | 3 | 45 |
| **A major** | 3 | 45 | **25** | 0 | 1 | 0 | 8 | 1 | 2 | 12 | 0 | 0 | 0 | 1 | 45 |
| **A minor** | 3 | 45 | **18** | 0 | 1 | 0 | 5 | 4 | 1 | 7 | 0 | 0 | 0 | 0 | 45 |
| **Bb major** | 3 | 45 | **20** | 0 | 1 | 1 | 5 | 2 | 0 | 11 | 0 | 0 | 0 | 0 | 45 |
| **Bb minor** | 3 | 45 | **18** | 0 | 0 | 0 | 4 | 4 | 0 | 10 | 0 | 0 | 0 | 0 | 45 |
| **B major** | 3 | 45 | **19** | 0 | 1 | 0 | 1 | 1 | 0 | 15 | 0 | 0 | 1 | 0 | 45 |
| **B minor** | 3 | 45 | **22** | 0 | 0 | 0 | 2 | 4 | 2 | 13 | 0 | 0 | 0 | 1 | 45 |

## 3. First 50 Part-Writing & Spacing Violations (Excl. R13 Gate Gaps — See Section 4)

| # | Piece | Pos | Rule | Voices | Notes (B→S) | Checker ID | Engine Bar Label | Detail |
| ---: | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| 1 | `auto_00_C_major_1` | `16.1.1` | **R5** | `A,S` | `C2 G3 E4 C6` | `I` | `I` | Spacing S–A = 20 semitones (> 12): E4–C6 |
| 2 | `auto_00_C_major_1` | `10.1.1` | **R7** | `A` | `D3 A3 F4 C5` | `IVmaj7 -> ii7` | `ii7` | Unresolved chordal 7th in A on IVmaj7 -> ii7: E4 -> F4 (delta +1) |
| 3 | `auto_00_C_major_1` | `11.1.1` | **R7** | `S` | `G2 B3 F4 D5` | `ii7 -> V7` | `V7` | Unresolved chordal 7th in S on ii7 -> V7: C5 -> D5 (delta +2) |
| 4 | `auto_00_C_major_1` | `13.1.1` | **R7** | `S` | `G2 F3 D4 B4 A5` | `Imaj7 -> V9` | `V79` | Unresolved chordal 7th in S on Imaj7 -> V9: B4 -> B4 (delta +0) |
| 5 | `auto_00_C_major_1` | `14.1.1` | **R7** | `T` | `B2 A3 F4 D5 C#6` | `V9 -> viiø9` | `vii°79` | Unresolved chordal 7th in T on V9 -> viiø9: F3 -> A3 (delta +4) |
| 6 | `auto_00_C_major_1` | `15.1.1` | **R7** | `T` | `G2 B3 F4 D5 A5` | `viiø9 -> V9` | `V79` | Unresolved chordal 7th in T on viiø9 -> V9: A3 -> B3 (delta +2) |
| 7 | `auto_00_C_major_2` | `4.1.1` | **R5** | `A,S` | `C3 G3 E4 B5 D6` | `Imaj9` | `I79` | Spacing S–A = 19 semitones (> 12): E4–B5 |
| 8 | `auto_00_C_major_2` | `16.1.1` | **R5** | `T,A` | `C2 E3 G4 C5` | `I` | `I` | Spacing A–T = 15 semitones (> 12): E3–G4 |
| 9 | `auto_00_C_major_2` | `5.1.1` | **R7** | `S` | `D3 C4 A4 F5` | `Imaj9 -> ii7` | `ii7` | Unresolved chordal 7th in S on Imaj9 -> ii7: B5 -> F5 (delta -6) |
| 10 | `auto_00_C_major_2` | `6.1.1` | **R7** | `T` | `G2 D4 B4 F5` | `ii7 -> V7` | `V7` | Unresolved chordal 7th in T on ii7 -> V7: C4 -> D4 (delta +2) |
| 11 | `auto_00_C_major_2` | `7.1.1` | **R7** | `S` | `B2 F4 A4 D5` | `V7 -> viiø7` | `vii°7` | Unresolved chordal 7th in S on V7 -> viiø7: F5 -> D5 (delta -3) |
| 12 | `auto_00_C_major_2` | `8.1.1` | **R6** | `B` | `C2 B3 G4 E5` | `viiø7 -> Imaj7` | `I7` | Unresolved leading tone (^7) in B on viiø7 -> Imaj7: B2 -> C2 |
| 13 | `auto_00_C_major_2` | `9.1.1` | **R7** | `T` | `F2 C4 A4 C5` | `Imaj7 -> IV` | `IV` | Unresolved chordal 7th in T on Imaj7 -> IV: B3 -> C4 (delta +1) |
| 14 | `auto_00_C_major_2` | `16.1.1` | **R2** | `B,A` | `C2 E3 G4 C5` | `V7 -> I` | `I` | Contrary P5 in [B, A]: G2/D4 -> C2/G4 |
| 15 | `auto_00_C_major_3` | `6.1.1` | **R4** | `B,T` | `F3 G3 A3 F4` | `?{0,3,4} -> ?{5,7,9}` | `IV` | Voice overlap [B, T]: B moves to F3 above previous T Eb3 |
| 16 | `auto_00_C_major_3` | `6.1.1` | **R4** | `T,A` | `F3 G3 A3 F4` | `?{0,3,4} -> ?{5,7,9}` | `IV` | Voice overlap [T, A]: T moves to G3 above previous A E3 |
| 17 | `auto_00_C_major_3` | `9.1.1` | **R7** | `B` | `C3 G3 E4 E5` | `V4/2(11)/V -> I` | `I` | Unresolved chordal 7th in B on V4/2(11)/V -> I: C3 -> C3 (delta +0) |
| 18 | `auto_00_C_major_3` | `13.1.1` | **R7** | `S` | `C3 G3 E4 E5` | `Imaj9 -> I` | `I` | Unresolved chordal 7th in S on Imaj9 -> I: B4 -> E5 (delta +5) |
| 19 | `auto_00_C_major_3` | `14.1.1` | **R2** | `B,T` | `F2 C4 A4 F5` | `I -> IV` | `IV` | Contrary P5 in [B, T]: C3/G3 -> F2/C4 |
| 20 | `auto_00_C_minor_1` | `12.1.1` | **R5** | `A,S` | `C2 Eb3 Bb3 C5` | `i7` | `i7` | Spacing S–A = 14 semitones (> 12): Bb3–C5 |
| 21 | `auto_00_C_minor_1` | `15.1.1` | **R5** | `A,S` | `G2 F3 D4 B5 E6` | `V13` | `V79` | Spacing S–A = 21 semitones (> 12): D4–B5 |
| 22 | `auto_00_C_minor_1` | `16.1.1` | **R5** | `A,S` | `C2 Eb3 Eb4 G5` | `i` | `i` | Spacing S–A = 16 semitones (> 12): Eb4–G5 |
| 23 | `auto_00_C_minor_1` | `10.1.1` | **R7** | `A` | `D3 Ab3 F4 C5` | `iv7 -> iiø7` | `ii°7` | Unresolved chordal 7th in A on iv7 -> iiø7: Eb4 -> F4 (delta +2) |
| 24 | `auto_00_C_minor_1` | `13.1.1` | **R7** | `A` | `G2 F3 D4 B4 Ab5` | `i7 -> V9` | `V79` | Unresolved chordal 7th in A on i7 -> V9: Bb3 -> D4 (delta +4) |
| 25 | `auto_00_C_minor_1` | `14.1.1` | **R7** | `T` | `B2 Ab3 F4 D5 C#6` | `V9 -> vii°9` | `vii°79` | Unresolved chordal 7th in T on V9 -> vii°9: F3 -> Ab3 (delta +3) |
| 26 | `auto_00_C_minor_1` | `15.1.1` | **R7** | `T` | `G2 F3 D4 B5 E6` | `vii°9 -> V13` | `V79` | Unresolved chordal 7th in T on vii°9 -> V13: Ab3 -> F3 (delta -3) |
| 27 | `auto_00_C_minor_1` | `16.1.1` | **R3** | `B,S` | `C2 Eb3 Eb4 G5` | `V13 -> i` | `i` | Hidden (direct) 5th in outer voices [B, S]: G2/E6 -> C2/G5 (S leaps -9) |
| 28 | `auto_00_C_minor_1` | `16.1.1` | **R6** | `S` | `C2 Eb3 Eb4 G5` | `V13 -> i` | `i` | Unresolved leading tone (^7) in S on V13 -> i: B5 -> G5 |
| 29 | `auto_00_C_minor_2` | `3.1.1` | **R5** | `A,S` | `B2 F3 D4 Ab5 C#6` | `vii°9` | `vii°79` | Spacing S–A = 18 semitones (> 12): D4–Ab5 |
| 30 | `auto_00_C_minor_2` | `12.1.1` | **R5** | `T,A` | `C2 Eb3 G4 C5` | `i` | `i` | Spacing A–T = 16 semitones (> 12): Eb3–G4 |
| 31 | `auto_00_C_minor_2` | `16.1.1` | **R5** | `T,A` | `C2 Eb3 G4 C5` | `i` | `i` | Spacing A–T = 16 semitones (> 12): Eb3–G4 |
| 32 | `auto_00_C_minor_2` | `3.1.1` | **R4** | `B,T` | `B2 F3 D4 Ab5 C#6` | `?{2,7,8,9,11} -> vii°9` | `vii°79` | Voice overlap [B, T]: T moves to F3 below previous B G3 |
| 33 | `auto_00_C_minor_2` | `4.1.1` | **R7** | `S` | `C3 Bb3 G4 Eb5 D6` | `vii°9 -> i9` | `i79` | Unresolved chordal 7th in S on vii°9 -> i9: Ab5 -> Eb5 (delta -5) |
| 34 | `auto_00_C_minor_2` | `5.1.1` | **R7** | `T` | `D3 C4 Ab4 F5` | `i9 -> iiø7` | `ii°7` | Unresolved chordal 7th in T on i9 -> iiø7: Bb3 -> C4 (delta +2) |
| 35 | `auto_00_C_minor_2` | `6.1.1` | **R7** | `T` | `G2 F4 D5 B5` | `iiø7 -> V7` | `V7` | Unresolved chordal 7th in T on iiø7 -> V7: C4 -> F4 (delta +5) |
| 36 | `auto_00_C_minor_2` | `7.1.1` | **R7** | `T` | `B2 D4 Ab4 F5` | `V7 -> vii°7` | `vii°7` | Unresolved chordal 7th in T on V7 -> vii°7: F4 -> D4 (delta -3) |
| 37 | `auto_00_C_minor_2` | `8.1.1` | **R6** | `B` | `C2 Bb3 G4 Eb5` | `vii°7 -> i7` | `i7` | Unresolved leading tone (^7) in B on vii°7 -> i7: B2 -> C2 |
| 38 | `auto_00_C_minor_2` | `12.1.1` | **R2** | `B,A` | `C2 Eb3 G4 C5` | `V7 -> i` | `i` | Contrary P5 in [B, A]: G2/D4 -> C2/G4 |
| 39 | `auto_00_C_minor_2` | `16.1.1` | **R2** | `B,A` | `C2 Eb3 G4 C5` | `V7 -> i` | `i` | Contrary P5 in [B, A]: G2/D4 -> C2/G4 |
| 40 | `auto_00_C_minor_3` | `6.1.1` | **R4** | `B,T` | `F3 G3 A3 F4` | `?{0,3,4} -> ?{5,7,9}` | `iv` | Voice overlap [B, T]: B moves to F3 above previous T Eb3 |
| 41 | `auto_00_C_minor_3` | `6.1.1` | **R4** | `T,A` | `F3 G3 A3 F4` | `?{0,3,4} -> ?{5,7,9}` | `iv` | Voice overlap [T, A]: T moves to G3 above previous A E3 |
| 42 | `auto_00_C_minor_3` | `9.1.1` | **R7** | `B` | `C3 G3 Eb4 Eb5` | `V4/2(11)/V -> i` | `i` | Unresolved chordal 7th in B on V4/2(11)/V -> i: C3 -> C3 (delta +0) |
| 43 | `auto_00_C_minor_3` | `13.1.1` | **R7** | `T` | `C3 G3 Eb4 Eb5` | `i9 -> i` | `i` | Unresolved chordal 7th in T on i9 -> i: Bb3 -> G3 (delta -3) |
| 44 | `auto_00_C_minor_3` | `14.1.1` | **R2** | `B,T` | `F2 C4 Ab4 F5` | `i -> iv` | `iv` | Contrary P5 in [B, T]: C3/G3 -> F2/C4 |
| 45 | `auto_01_Db_major_1` | `12.1.1` | **R5** | `A,S` | `C#2 F3 C4 C#5` | `Imaj7` | `I7` | Spacing S–A = 13 semitones (> 12): C4–C#5 |
| 46 | `auto_01_Db_major_1` | `14.1.1` | **R5** | `A,S` | `C2 F#3 Eb4 Bb5 D6` | `viiø9` | `vii°79` | Spacing S–A = 19 semitones (> 12): Eb4–Bb5 |
| 47 | `auto_01_Db_major_1` | `15.1.1` | **R5** | `A,S` | `Ab2 F#3 Eb4 C6 E6` | `V13` | `V79` | Spacing S–A = 21 semitones (> 12): Eb4–C6 |
| 48 | `auto_01_Db_major_1` | `16.1.1` | **R5** | `A,S` | `C#2 F3 C#4 Ab5` | `I` | `I` | Spacing S–A = 19 semitones (> 12): C#4–Ab5 |
| 49 | `auto_01_Db_major_1` | `10.1.1` | **R7** | `A` | `Eb2 Bb3 F#4 C#5` | `IVmaj7 -> ii7` | `ii7` | Unresolved chordal 7th in A on IVmaj7 -> ii7: F4 -> F#4 (delta +1) |
| 50 | `auto_01_Db_major_1` | `13.1.1` | **R7** | `A` | `Ab2 F#3 Eb4 C5 Bb5` | `Imaj7 -> V9` | `V79` | Unresolved chordal 7th in A on Imaj7 -> V9: C4 -> Eb4 (delta +3) |

*(Showing 50 of 665 non-gap V-level violations; full list in `theory_report.json`.)*

## 4. R13 Interior Silence Gaps

- **Total R13 spans detected:** `1198` (`1197` bar-end articulation breaths caused by default `DURATION = 0.70` = `11/16` gate + `5/16` breath, or preset gates; `1` structural multi-beat silent gap).

### 4.1 Structural / Non-Gate Silence Gaps
| Piece | Scenario | Pos | Span [from, to) (16ths) | Duration (16ths) |
| :--- | :--- | :--- | :--- | ---: |
| `scenario_crossbar` | `crossbar` | `2.3.4` | `[27, 44)` | 17 |

### 4.2 Complete R13 Gap Ledger by Piece
| Piece | Scenario | Gap Count | Spans [from, to) in Sixteenths |
| :--- | :--- | ---: | :--- |
| `auto_00_C_major_1` | `auto-24keys` | 15 | `[11,16) [27,32) [43,48) [59,64) [75,80) [91,96) [107,112) [123,128) [139,144) [155,160) [171,176) [187,192) [203,208) [219,224) [235,240)` |
| `auto_00_C_major_2` | `auto-24keys` | 15 | `[11,16) [27,32) [43,48) [59,64) [75,80) [91,96) [107,112) [123,128) [139,144) [155,160) [171,176) [187,192) [203,208) [219,224) [235,240)` |
| `auto_00_C_major_3` | `auto-24keys` | 15 | `[11,16) [27,32) [43,48) [59,64) [75,80) [91,96) [107,112) [123,128) [139,144) [155,160) [171,176) [187,192) [203,208) [219,224) [235,240)` |
| `auto_00_C_minor_1` | `auto-24keys` | 15 | `[11,16) [27,32) [43,48) [59,64) [75,80) [91,96) [107,112) [123,128) [139,144) [155,160) [171,176) [187,192) [203,208) [219,224) [235,240)` |
| `auto_00_C_minor_2` | `auto-24keys` | 15 | `[11,16) [27,32) [43,48) [59,64) [75,80) [91,96) [107,112) [123,128) [139,144) [155,160) [171,176) [187,192) [203,208) [219,224) [235,240)` |
| `auto_00_C_minor_3` | `auto-24keys` | 15 | `[11,16) [27,32) [43,48) [59,64) [75,80) [91,96) [107,112) [123,128) [139,144) [155,160) [171,176) [187,192) [203,208) [219,224) [235,240)` |
| `auto_01_Db_major_1` | `auto-24keys` | 15 | `[11,16) [27,32) [43,48) [59,64) [75,80) [91,96) [107,112) [123,128) [139,144) [155,160) [171,176) [187,192) [203,208) [219,224) [235,240)` |
| `auto_01_Db_major_2` | `auto-24keys` | 15 | `[11,16) [27,32) [43,48) [59,64) [75,80) [91,96) [107,112) [123,128) [139,144) [155,160) [171,176) [187,192) [203,208) [219,224) [235,240)` |
| `auto_01_Db_major_3` | `auto-24keys` | 15 | `[11,16) [27,32) [43,48) [59,64) [75,80) [91,96) [107,112) [123,128) [139,144) [155,160) [171,176) [187,192) [203,208) [219,224) [235,240)` |
| `auto_01_Db_minor_1` | `auto-24keys` | 15 | `[11,16) [27,32) [43,48) [59,64) [75,80) [91,96) [107,112) [123,128) [139,144) [155,160) [171,176) [187,192) [203,208) [219,224) [235,240)` |
| `auto_01_Db_minor_2` | `auto-24keys` | 15 | `[11,16) [27,32) [43,48) [59,64) [75,80) [91,96) [107,112) [123,128) [139,144) [155,160) [171,176) [187,192) [203,208) [219,224) [235,240)` |
| `auto_01_Db_minor_3` | `auto-24keys` | 15 | `[11,16) [27,32) [43,48) [59,64) [75,80) [91,96) [107,112) [123,128) [139,144) [155,160) [171,176) [187,192) [203,208) [219,224) [235,240)` |
| `auto_02_D_major_1` | `auto-24keys` | 15 | `[11,16) [27,32) [43,48) [59,64) [75,80) [91,96) [107,112) [123,128) [139,144) [155,160) [171,176) [187,192) [203,208) [219,224) [235,240)` |
| `auto_02_D_major_2` | `auto-24keys` | 15 | `[11,16) [27,32) [43,48) [59,64) [75,80) [91,96) [107,112) [123,128) [139,144) [155,160) [171,176) [187,192) [203,208) [219,224) [235,240)` |
| `auto_02_D_major_3` | `auto-24keys` | 15 | `[11,16) [27,32) [43,48) [59,64) [75,80) [91,96) [107,112) [123,128) [139,144) [155,160) [171,176) [187,192) [203,208) [219,224) [235,240)` |
| `auto_02_D_minor_1` | `auto-24keys` | 15 | `[11,16) [27,32) [43,48) [59,64) [75,80) [91,96) [107,112) [123,128) [139,144) [155,160) [171,176) [187,192) [203,208) [219,224) [235,240)` |
| `auto_02_D_minor_2` | `auto-24keys` | 15 | `[11,16) [27,32) [43,48) [59,64) [75,80) [91,96) [107,112) [123,128) [139,144) [155,160) [171,176) [187,192) [203,208) [219,224) [235,240)` |
| `auto_02_D_minor_3` | `auto-24keys` | 15 | `[11,16) [27,32) [43,48) [59,64) [75,80) [91,96) [107,112) [123,128) [139,144) [155,160) [171,176) [187,192) [203,208) [219,224) [235,240)` |
| `auto_03_Eb_major_1` | `auto-24keys` | 15 | `[11,16) [27,32) [43,48) [59,64) [75,80) [91,96) [107,112) [123,128) [139,144) [155,160) [171,176) [187,192) [203,208) [219,224) [235,240)` |
| `auto_03_Eb_major_2` | `auto-24keys` | 15 | `[11,16) [27,32) [43,48) [59,64) [75,80) [91,96) [107,112) [123,128) [139,144) [155,160) [171,176) [187,192) [203,208) [219,224) [235,240)` |
| `auto_03_Eb_major_3` | `auto-24keys` | 15 | `[11,16) [27,32) [43,48) [59,64) [75,80) [91,96) [107,112) [123,128) [139,144) [155,160) [171,176) [187,192) [203,208) [219,224) [235,240)` |
| `auto_03_Eb_minor_1` | `auto-24keys` | 15 | `[11,16) [27,32) [43,48) [59,64) [75,80) [91,96) [107,112) [123,128) [139,144) [155,160) [171,176) [187,192) [203,208) [219,224) [235,240)` |
| `auto_03_Eb_minor_2` | `auto-24keys` | 15 | `[11,16) [27,32) [43,48) [59,64) [75,80) [91,96) [107,112) [123,128) [139,144) [155,160) [171,176) [187,192) [203,208) [219,224) [235,240)` |
| `auto_03_Eb_minor_3` | `auto-24keys` | 15 | `[11,16) [27,32) [43,48) [59,64) [75,80) [91,96) [107,112) [123,128) [139,144) [155,160) [171,176) [187,192) [203,208) [219,224) [235,240)` |
| `auto_04_E_major_1` | `auto-24keys` | 15 | `[11,16) [27,32) [43,48) [59,64) [75,80) [91,96) [107,112) [123,128) [139,144) [155,160) [171,176) [187,192) [203,208) [219,224) [235,240)` |
| `auto_04_E_major_2` | `auto-24keys` | 15 | `[11,16) [27,32) [43,48) [59,64) [75,80) [91,96) [107,112) [123,128) [139,144) [155,160) [171,176) [187,192) [203,208) [219,224) [235,240)` |
| `auto_04_E_major_3` | `auto-24keys` | 15 | `[11,16) [27,32) [43,48) [59,64) [75,80) [91,96) [107,112) [123,128) [139,144) [155,160) [171,176) [187,192) [203,208) [219,224) [235,240)` |
| `auto_04_E_minor_1` | `auto-24keys` | 15 | `[11,16) [27,32) [43,48) [59,64) [75,80) [91,96) [107,112) [123,128) [139,144) [155,160) [171,176) [187,192) [203,208) [219,224) [235,240)` |
| `auto_04_E_minor_2` | `auto-24keys` | 15 | `[11,16) [27,32) [43,48) [59,64) [75,80) [91,96) [107,112) [123,128) [139,144) [155,160) [171,176) [187,192) [203,208) [219,224) [235,240)` |
| `auto_04_E_minor_3` | `auto-24keys` | 15 | `[11,16) [27,32) [43,48) [59,64) [75,80) [91,96) [107,112) [123,128) [139,144) [155,160) [171,176) [187,192) [203,208) [219,224) [235,240)` |
| `auto_05_F_major_1` | `auto-24keys` | 15 | `[11,16) [27,32) [43,48) [59,64) [75,80) [91,96) [107,112) [123,128) [139,144) [155,160) [171,176) [187,192) [203,208) [219,224) [235,240)` |
| `auto_05_F_major_2` | `auto-24keys` | 15 | `[11,16) [27,32) [43,48) [59,64) [75,80) [91,96) [107,112) [123,128) [139,144) [155,160) [171,176) [187,192) [203,208) [219,224) [235,240)` |
| `auto_05_F_major_3` | `auto-24keys` | 15 | `[11,16) [27,32) [43,48) [59,64) [75,80) [91,96) [107,112) [123,128) [139,144) [155,160) [171,176) [187,192) [203,208) [219,224) [235,240)` |
| `auto_05_F_minor_1` | `auto-24keys` | 15 | `[11,16) [27,32) [43,48) [59,64) [75,80) [91,96) [107,112) [123,128) [139,144) [155,160) [171,176) [187,192) [203,208) [219,224) [235,240)` |
| `auto_05_F_minor_2` | `auto-24keys` | 15 | `[11,16) [27,32) [43,48) [59,64) [75,80) [91,96) [107,112) [123,128) [139,144) [155,160) [171,176) [187,192) [203,208) [219,224) [235,240)` |
| `auto_05_F_minor_3` | `auto-24keys` | 15 | `[11,16) [27,32) [43,48) [59,64) [75,80) [91,96) [107,112) [123,128) [139,144) [155,160) [171,176) [187,192) [203,208) [219,224) [235,240)` |
| `auto_06_Gb_major_1` | `auto-24keys` | 15 | `[11,16) [27,32) [43,48) [59,64) [75,80) [91,96) [107,112) [123,128) [139,144) [155,160) [171,176) [187,192) [203,208) [219,224) [235,240)` |
| `auto_06_Gb_major_2` | `auto-24keys` | 15 | `[11,16) [27,32) [43,48) [59,64) [75,80) [91,96) [107,112) [123,128) [139,144) [155,160) [171,176) [187,192) [203,208) [219,224) [235,240)` |
| `auto_06_Gb_major_3` | `auto-24keys` | 15 | `[11,16) [27,32) [43,48) [59,64) [75,80) [91,96) [107,112) [123,128) [139,144) [155,160) [171,176) [187,192) [203,208) [219,224) [235,240)` |
| `auto_06_Gb_minor_1` | `auto-24keys` | 15 | `[11,16) [27,32) [43,48) [59,64) [75,80) [91,96) [107,112) [123,128) [139,144) [155,160) [171,176) [187,192) [203,208) [219,224) [235,240)` |
| `auto_06_Gb_minor_2` | `auto-24keys` | 15 | `[11,16) [27,32) [43,48) [59,64) [75,80) [91,96) [107,112) [123,128) [139,144) [155,160) [171,176) [187,192) [203,208) [219,224) [235,240)` |
| `auto_06_Gb_minor_3` | `auto-24keys` | 15 | `[11,16) [27,32) [43,48) [59,64) [75,80) [91,96) [107,112) [123,128) [139,144) [155,160) [171,176) [187,192) [203,208) [219,224) [235,240)` |
| `auto_07_G_major_1` | `auto-24keys` | 15 | `[11,16) [27,32) [43,48) [59,64) [75,80) [91,96) [107,112) [123,128) [139,144) [155,160) [171,176) [187,192) [203,208) [219,224) [235,240)` |
| `auto_07_G_major_2` | `auto-24keys` | 15 | `[11,16) [27,32) [43,48) [59,64) [75,80) [91,96) [107,112) [123,128) [139,144) [155,160) [171,176) [187,192) [203,208) [219,224) [235,240)` |
| `auto_07_G_major_3` | `auto-24keys` | 15 | `[11,16) [27,32) [43,48) [59,64) [75,80) [91,96) [107,112) [123,128) [139,144) [155,160) [171,176) [187,192) [203,208) [219,224) [235,240)` |
| `auto_07_G_minor_1` | `auto-24keys` | 15 | `[11,16) [27,32) [43,48) [59,64) [75,80) [91,96) [107,112) [123,128) [139,144) [155,160) [171,176) [187,192) [203,208) [219,224) [235,240)` |
| `auto_07_G_minor_2` | `auto-24keys` | 15 | `[11,16) [27,32) [43,48) [59,64) [75,80) [91,96) [107,112) [123,128) [139,144) [155,160) [171,176) [187,192) [203,208) [219,224) [235,240)` |
| `auto_07_G_minor_3` | `auto-24keys` | 15 | `[11,16) [27,32) [43,48) [59,64) [75,80) [91,96) [107,112) [123,128) [139,144) [155,160) [171,176) [187,192) [203,208) [219,224) [235,240)` |
| `auto_08_Ab_major_1` | `auto-24keys` | 15 | `[11,16) [27,32) [43,48) [59,64) [75,80) [91,96) [107,112) [123,128) [139,144) [155,160) [171,176) [187,192) [203,208) [219,224) [235,240)` |
| `auto_08_Ab_major_2` | `auto-24keys` | 15 | `[11,16) [27,32) [43,48) [59,64) [75,80) [91,96) [107,112) [123,128) [139,144) [155,160) [171,176) [187,192) [203,208) [219,224) [235,240)` |
| `auto_08_Ab_major_3` | `auto-24keys` | 15 | `[11,16) [27,32) [43,48) [59,64) [75,80) [91,96) [107,112) [123,128) [139,144) [155,160) [171,176) [187,192) [203,208) [219,224) [235,240)` |
| `auto_08_Ab_minor_1` | `auto-24keys` | 15 | `[11,16) [27,32) [43,48) [59,64) [75,80) [91,96) [107,112) [123,128) [139,144) [155,160) [171,176) [187,192) [203,208) [219,224) [235,240)` |
| `auto_08_Ab_minor_2` | `auto-24keys` | 15 | `[11,16) [27,32) [43,48) [59,64) [75,80) [91,96) [107,112) [123,128) [139,144) [155,160) [171,176) [187,192) [203,208) [219,224) [235,240)` |
| `auto_08_Ab_minor_3` | `auto-24keys` | 15 | `[11,16) [27,32) [43,48) [59,64) [75,80) [91,96) [107,112) [123,128) [139,144) [155,160) [171,176) [187,192) [203,208) [219,224) [235,240)` |
| `auto_09_A_major_1` | `auto-24keys` | 15 | `[11,16) [27,32) [43,48) [59,64) [75,80) [91,96) [107,112) [123,128) [139,144) [155,160) [171,176) [187,192) [203,208) [219,224) [235,240)` |
| `auto_09_A_major_2` | `auto-24keys` | 15 | `[11,16) [27,32) [43,48) [59,64) [75,80) [91,96) [107,112) [123,128) [139,144) [155,160) [171,176) [187,192) [203,208) [219,224) [235,240)` |
| `auto_09_A_major_3` | `auto-24keys` | 15 | `[11,16) [27,32) [43,48) [59,64) [75,80) [91,96) [107,112) [123,128) [139,144) [155,160) [171,176) [187,192) [203,208) [219,224) [235,240)` |
| `auto_09_A_minor_1` | `auto-24keys` | 15 | `[11,16) [27,32) [43,48) [59,64) [75,80) [91,96) [107,112) [123,128) [139,144) [155,160) [171,176) [187,192) [203,208) [219,224) [235,240)` |
| `auto_09_A_minor_2` | `auto-24keys` | 15 | `[11,16) [27,32) [43,48) [59,64) [75,80) [91,96) [107,112) [123,128) [139,144) [155,160) [171,176) [187,192) [203,208) [219,224) [235,240)` |
| `auto_09_A_minor_3` | `auto-24keys` | 15 | `[11,16) [27,32) [43,48) [59,64) [75,80) [91,96) [107,112) [123,128) [139,144) [155,160) [171,176) [187,192) [203,208) [219,224) [235,240)` |
| `auto_10_Bb_major_1` | `auto-24keys` | 15 | `[11,16) [27,32) [43,48) [59,64) [75,80) [91,96) [107,112) [123,128) [139,144) [155,160) [171,176) [187,192) [203,208) [219,224) [235,240)` |
| `auto_10_Bb_major_2` | `auto-24keys` | 15 | `[11,16) [27,32) [43,48) [59,64) [75,80) [91,96) [107,112) [123,128) [139,144) [155,160) [171,176) [187,192) [203,208) [219,224) [235,240)` |
| `auto_10_Bb_major_3` | `auto-24keys` | 15 | `[11,16) [27,32) [43,48) [59,64) [75,80) [91,96) [107,112) [123,128) [139,144) [155,160) [171,176) [187,192) [203,208) [219,224) [235,240)` |
| `auto_10_Bb_minor_1` | `auto-24keys` | 15 | `[11,16) [27,32) [43,48) [59,64) [75,80) [91,96) [107,112) [123,128) [139,144) [155,160) [171,176) [187,192) [203,208) [219,224) [235,240)` |
| `auto_10_Bb_minor_2` | `auto-24keys` | 15 | `[11,16) [27,32) [43,48) [59,64) [75,80) [91,96) [107,112) [123,128) [139,144) [155,160) [171,176) [187,192) [203,208) [219,224) [235,240)` |
| `auto_10_Bb_minor_3` | `auto-24keys` | 15 | `[11,16) [27,32) [43,48) [59,64) [75,80) [91,96) [107,112) [123,128) [139,144) [155,160) [171,176) [187,192) [203,208) [219,224) [235,240)` |
| `auto_11_B_major_1` | `auto-24keys` | 15 | `[11,16) [27,32) [43,48) [59,64) [75,80) [91,96) [107,112) [123,128) [139,144) [155,160) [171,176) [187,192) [203,208) [219,224) [235,240)` |
| `auto_11_B_major_2` | `auto-24keys` | 15 | `[11,16) [27,32) [43,48) [59,64) [75,80) [91,96) [107,112) [123,128) [139,144) [155,160) [171,176) [187,192) [203,208) [219,224) [235,240)` |
| `auto_11_B_major_3` | `auto-24keys` | 15 | `[11,16) [27,32) [43,48) [59,64) [75,80) [91,96) [107,112) [123,128) [139,144) [155,160) [171,176) [187,192) [203,208) [219,224) [235,240)` |
| `auto_11_B_minor_1` | `auto-24keys` | 15 | `[11,16) [27,32) [43,48) [59,64) [75,80) [91,96) [107,112) [123,128) [139,144) [155,160) [171,176) [187,192) [203,208) [219,224) [235,240)` |
| `auto_11_B_minor_2` | `auto-24keys` | 15 | `[11,16) [27,32) [43,48) [59,64) [75,80) [91,96) [107,112) [123,128) [139,144) [155,160) [171,176) [187,192) [203,208) [219,224) [235,240)` |
| `auto_11_B_minor_3` | `auto-24keys` | 15 | `[11,16) [27,32) [43,48) [59,64) [75,80) [91,96) [107,112) [123,128) [139,144) [155,160) [171,176) [187,192) [203,208) [219,224) [235,240)` |
| `preset_inessa` | `preset:INESSA` | 15 | `[11,16) [27,32) [43,48) [59,64) [75,80) [91,96) [107,112) [123,128) [139,144) [155,160) [171,176) [187,192) [203,208) [219,224) [235,240)` |
| `preset_bach` | `preset:BACH` | 15 | `[14,16) [30,32) [46,48) [62,64) [78,80) [94,96) [110,112) [126,128) [142,144) [158,160) [174,176) [190,192) [206,208) [222,224) [238,240)` |
| `preset_beethoven` | `preset:BEETHOVEN` | 15 | `[15,16) [31,32) [47,48) [63,64) [79,80) [95,96) [111,112) [127,128) [143,144) [159,160) [175,176) [191,192) [207,208) [223,224) [239,240)` |
| `preset_tristan` | `preset:TRISTAN` | 15 | `[15,16) [31,32) [47,48) [63,64) [79,80) [95,96) [111,112) [127,128) [143,144) [159,160) [175,176) [191,192) [207,208) [223,224) [239,240)` |
| `preset_arabesque` | `preset:ARABESQUE` | 15 | `[15,16) [31,32) [47,48) [63,64) [79,80) [95,96) [111,112) [127,128) [143,144) [159,160) [175,176) [191,192) [207,208) [223,224) [239,240)` |
| `preset_voiles` | `preset:VOILES` | 15 | `[15,16) [31,32) [47,48) [63,64) [79,80) [95,96) [111,112) [127,128) [143,144) [159,160) [175,176) [191,192) [207,208) [223,224) [239,240)` |
| `scenario_crossbar` | `crossbar` | 13 | `[11,16) [27,44) [75,80) [91,96) [107,112) [123,128) [139,144) [155,160) [171,176) [187,192) [203,208) [219,224) [235,240)` |
| `scenario_partial` | `partial` | 15 | `[11,16) [27,32) [43,48) [59,64) [75,80) [91,96) [107,112) [123,128) [139,144) [155,160) [171,176) [187,192) [203,208) [219,224) [235,240)` |

## 5. R12 Harmonic Rhythm & Phrase Variety Metrics

| Scenario | Pieces | 8-Bar Phrases | Avg Tonic Downbeat Share | Max Tonic Share | Consecutive Identical Downbeats | Top Chord Histogram |
| :--- | ---: | ---: | ---: | ---: | ---: | :--- |
| `auto-24keys` | 72 | 144 | 39.8% | 62.5% | 35 | `V7:202, i:182, I:174, IV:66, iv:66, V9:60, Imaj9:27, Imaj7:25` |
| `preset:INESSA` | 1 | 2 | 31.3% | 37.5% | 0 | `i:5, ii°:2, V7:2, VI:2, iv:2, ?{0,5,7,8}:1, ?{1,2,7,11}:1, vii°7:1` |
| `preset:BACH` | 1 | 2 | 25.0% | 37.5% | 0 | `I:2, ii4/2:1, V6/5:1, vi6:1, V4/2/V:1, V6:1, Imaj4/2:1, vi7:1` |
| `preset:BEETHOVEN` | 1 | 2 | 31.3% | 50.0% | 0 | `i:4, V7:2, III:2, i4/2:1, VI:1, bII6:1, V6/5:1, VII6/5:1` |
| `preset:TRISTAN` | 1 | 2 | 0.0% | 0.0% | 3 | `V7:3, bviø7:2, VII7:2, VImaj6/5:1, vii°6:1, viiø7:1, ii6:1, iiø7:1` |
| `preset:ARABESQUE` | 1 | 2 | 12.5% | 12.5% | 0 | `IV6:2, iii6:1, ii6:1, I6:1, vi6:1, ?{1,4,9,11}:1, ii7:1, V9:1` |
| `preset:VOILES` | 1 | 2 | 0.0% | 0.0% | 4 | `V11/IV:3, V13/IV:3, V4/2(13)/V:2, #IV9:1, V9/IV:1, bVI6/5(13):1, ?{4,10}:1, iv7:1` |
| `crossbar` | 1 | 2 | 37.5% | 50.0% | 1 | `i:6, V7:3, ?{5,7,8,9}:1, iv7:1, iiø7:1, i7:1, V9:1, vii°9:1` |
| `partial` | 1 | 2 | 18.8% | 25.0% | 0 | `V7:3, i:2, ?{0,2,3,7}:2, iv:1, ii°:1, ?{5,7,9}:1, iv7:1, iiø7:1` |

## 6. R14 Label Mismatches & Non-Standard Vocabulary (`634` total)

| # | Piece | Pos | Detail |
| ---: | :--- | :--- | :--- |
| 1 | `auto_00_C_major_1` | `3.1.1` | Unidentified pitch-class set [2, 7, 9, 11]: ?{2,7,9,11} ([G3, A3, D4, B4]) |
| 2 | `auto_00_C_major_1` | `14.1.1` | Diminished/half-diminished 7th with added extension (9) is non-standard common-practice vocabulary: viiø9 ([B2, A3, F4, D5, C#6]) |
| 3 | `auto_00_C_major_1` | `3.1.1` | Bar 3 downbeat label mismatch: checker="?{2,7,9,11}" vs engine="V7" ([G3, A3, D4, B4]) |
| 4 | `auto_00_C_major_1` | `9.1.1` | Bar 9 downbeat label mismatch: checker="IVmaj7" vs engine="IV7" ([F2, A3, E4, C5]) |
| 5 | `auto_00_C_major_1` | `12.1.1` | Bar 12 downbeat label mismatch: checker="Imaj7" vs engine="I7" ([C2, G3, E4, B4]) |
| 6 | `auto_00_C_major_1` | `13.1.1` | Bar 13 downbeat label mismatch: checker="V9" vs engine="V79" ([G2, F3, D4, B4, A5]) |
| 7 | `auto_00_C_major_1` | `14.1.1` | Bar 14 downbeat label mismatch: checker="viiø9" vs engine="vii°79" ([B2, A3, F4, D5, C#6]) |
| 8 | `auto_00_C_major_1` | `15.1.1` | Bar 15 downbeat label mismatch: checker="V9" vs engine="V79" ([G2, B3, F4, D5, A5]) |
| 9 | `auto_00_C_major_2` | `2.1.1` | Unidentified pitch-class set [2, 7, 9, 11]: ?{2,7,9,11} ([G3, A3, D4, B4]) |
| 10 | `auto_00_C_major_2` | `3.1.1` | Diminished/half-diminished 7th with added extension (9) is non-standard common-practice vocabulary: viiø9 ([B2, A3, F4, D5, C#6]) |
| 11 | `auto_00_C_major_2` | `2.1.1` | Bar 2 downbeat label mismatch: checker="?{2,7,9,11}" vs engine="V79" ([G3, A3, D4, B4]) |
| 12 | `auto_00_C_major_2` | `3.1.1` | Bar 3 downbeat label mismatch: checker="viiø9" vs engine="vii°79" ([B2, A3, F4, D5, C#6]) |
| 13 | `auto_00_C_major_2` | `4.1.1` | Bar 4 downbeat label mismatch: checker="Imaj9" vs engine="I79" ([C3, G3, E4, B5, D6]) |
| 14 | `auto_00_C_major_2` | `7.1.1` | Bar 7 downbeat label mismatch: checker="viiø7" vs engine="vii°7" ([B2, F4, A4, D5]) |
| 15 | `auto_00_C_major_2` | `8.1.1` | Bar 8 downbeat label mismatch: checker="Imaj7" vs engine="I7" ([C2, B3, G4, E5]) |
| 16 | `auto_00_C_major_3` | `3.1.1` | Unidentified pitch-class set [2, 7, 9, 11]: ?{2,7,9,11} ([G2, A2, D3, B3]) |
| 17 | `auto_00_C_major_3` | `4.1.1` | Unidentified pitch-class set [0, 2, 3, 4]: ?{0,2,3,4} ([C3, Eb3, E3, C4, D4]) |
| 18 | `auto_00_C_major_3` | `5.1.1` | Unidentified pitch-class set [0, 3, 4]: ?{0,3,4} ([C3, Eb3, E3, E4]) |
| 19 | `auto_00_C_major_3` | `6.1.1` | Unidentified pitch-class set [5, 7, 9]: ?{5,7,9} ([F3, G3, A3, F4]) |
| 20 | `auto_00_C_major_3` | `3.1.1` | Bar 3 downbeat label mismatch: checker="?{2,7,9,11}" vs engine="V7" ([G2, A2, D3, B3]) |
| 21 | `auto_00_C_major_3` | `4.1.1` | Bar 4 downbeat label mismatch: checker="?{0,2,3,4}" vs engine="I79" ([C3, Eb3, E3, C4, D4]) |
| 22 | `auto_00_C_major_3` | `5.1.1` | Bar 5 downbeat label mismatch: checker="?{0,3,4}" vs engine="I" ([C3, Eb3, E3, E4]) |
| 23 | `auto_00_C_major_3` | `6.1.1` | Bar 6 downbeat label mismatch: checker="?{5,7,9}" vs engine="IV" ([F3, G3, A3, F4]) |
| 24 | `auto_00_C_major_3` | `7.1.1` | Bar 7 downbeat label mismatch: checker="V9" vs engine="V7" ([G3, A3, B3, F4]) |
| 25 | `auto_00_C_major_3` | `8.1.1` | Bar 8 downbeat label mismatch: checker="V4/2(11)/V" vs engine="I79" ([C3, F#3, G3, E4, D5]) |
| 26 | `auto_00_C_major_3` | `12.1.1` | Bar 12 downbeat label mismatch: checker="Imaj9" vs engine="I79" ([C3, G3, E4, B4, D5]) |
| 27 | `auto_00_C_minor_1` | `3.1.1` | Unidentified pitch-class set [2, 7, 9, 11]: ?{2,7,9,11} ([G3, A3, D4, B4]) |
| 28 | `auto_00_C_minor_1` | `14.1.1` | Diminished/half-diminished 7th with added extension (9) is non-standard common-practice vocabulary: vii°9 ([B2, Ab3, F4, D5, C#6]) |
| 29 | `auto_00_C_minor_1` | `3.1.1` | Bar 3 downbeat label mismatch: checker="?{2,7,9,11}" vs engine="V7" ([G3, A3, D4, B4]) |
| 30 | `auto_00_C_minor_1` | `10.1.1` | Bar 10 downbeat label mismatch: checker="iiø7" vs engine="ii°7" ([D3, Ab3, F4, C5]) |
| 31 | `auto_00_C_minor_1` | `13.1.1` | Bar 13 downbeat label mismatch: checker="V9" vs engine="V79" ([G2, F3, D4, B4, Ab5]) |
| 32 | `auto_00_C_minor_1` | `14.1.1` | Bar 14 downbeat label mismatch: checker="vii°9" vs engine="vii°79" ([B2, Ab3, F4, D5, C#6]) |
| 33 | `auto_00_C_minor_1` | `15.1.1` | Bar 15 downbeat label mismatch: checker="V13" vs engine="V79" ([G2, F3, D4, B5, E6]) |
| 34 | `auto_00_C_minor_2` | `2.1.1` | Unidentified pitch-class set [2, 7, 8, 9, 11]: ?{2,7,8,9,11} ([G3, A3, D4, B4, Ab5]) |
| 35 | `auto_00_C_minor_2` | `3.1.1` | Diminished/half-diminished 7th with added extension (9) is non-standard common-practice vocabulary: vii°9 ([B2, F3, D4, Ab5, C#6]) |
| 36 | `auto_00_C_minor_2` | `2.1.1` | Bar 2 downbeat label mismatch: checker="?{2,7,8,9,11}" vs engine="V79" ([G3, A3, D4, B4, Ab5]) |
| 37 | `auto_00_C_minor_2` | `3.1.1` | Bar 3 downbeat label mismatch: checker="vii°9" vs engine="vii°79" ([B2, F3, D4, Ab5, C#6]) |
| 38 | `auto_00_C_minor_2` | `4.1.1` | Bar 4 downbeat label mismatch: checker="i9" vs engine="i79" ([C3, Bb3, G4, Eb5, D6]) |
| 39 | `auto_00_C_minor_2` | `5.1.1` | Bar 5 downbeat label mismatch: checker="iiø7" vs engine="ii°7" ([D3, C4, Ab4, F5]) |
| 40 | `auto_00_C_minor_3` | `3.1.1` | Unidentified pitch-class set [2, 7, 9, 11]: ?{2,7,9,11} ([G2, A2, D3, B3]) |
| 41 | `auto_00_C_minor_3` | `4.1.1` | Unidentified pitch-class set [0, 2, 3, 4]: ?{0,2,3,4} ([C3, Eb3, E3, C4, D4]) |
| 42 | `auto_00_C_minor_3` | `5.1.1` | Unidentified pitch-class set [0, 3, 4]: ?{0,3,4} ([C3, Eb3, E3, Eb4]) |
| 43 | `auto_00_C_minor_3` | `6.1.1` | Unidentified pitch-class set [5, 7, 9]: ?{5,7,9} ([F3, G3, A3, F4]) |
| 44 | `auto_00_C_minor_3` | `11.1.1` | Unidentified pitch-class set [2, 7, 9, 11]: ?{2,7,9,11} ([G3, A3, D4, B4]) |
| 45 | `auto_00_C_minor_3` | `3.1.1` | Bar 3 downbeat label mismatch: checker="?{2,7,9,11}" vs engine="V7" ([G2, A2, D3, B3]) |
| 46 | `auto_00_C_minor_3` | `4.1.1` | Bar 4 downbeat label mismatch: checker="?{0,2,3,4}" vs engine="i79" ([C3, Eb3, E3, C4, D4]) |
| 47 | `auto_00_C_minor_3` | `5.1.1` | Bar 5 downbeat label mismatch: checker="?{0,3,4}" vs engine="i" ([C3, Eb3, E3, Eb4]) |
| 48 | `auto_00_C_minor_3` | `6.1.1` | Bar 6 downbeat label mismatch: checker="?{5,7,9}" vs engine="iv" ([F3, G3, A3, F4]) |
| 49 | `auto_00_C_minor_3` | `7.1.1` | Bar 7 downbeat label mismatch: checker="V9" vs engine="V7" ([G3, A3, B3, F4]) |
| 50 | `auto_00_C_minor_3` | `8.1.1` | Bar 8 downbeat label mismatch: checker="V4/2(11)/V" vs engine="i79" ([C3, F#3, G3, Eb4, D5]) |
| 51 | `auto_00_C_minor_3` | `11.1.1` | Bar 11 downbeat label mismatch: checker="?{2,7,9,11}" vs engine="V7" ([G3, A3, D4, B4]) |
| 52 | `auto_00_C_minor_3` | `12.1.1` | Bar 12 downbeat label mismatch: checker="i9" vs engine="i79" ([C3, Bb3, Eb4, C5, D5]) |
| 53 | `auto_01_Db_major_1` | `3.1.1` | Unidentified pitch-class set [0, 3, 8, 10]: ?{0,3,8,10} ([Ab3, Bb3, Eb4, C5]) |
| 54 | `auto_01_Db_major_1` | `14.1.1` | Diminished/half-diminished 7th with added extension (9) is non-standard common-practice vocabulary: viiø9 ([C2, F#3, Eb4, Bb5, D6]) |
| 55 | `auto_01_Db_major_1` | `3.1.1` | Bar 3 downbeat label mismatch: checker="?{0,3,8,10}" vs engine="V7" ([Ab3, Bb3, Eb4, C5]) |
| 56 | `auto_01_Db_major_1` | `9.1.1` | Bar 9 downbeat label mismatch: checker="IVmaj7" vs engine="IV7" ([F#2, Bb3, F4, C#5]) |
| 57 | `auto_01_Db_major_1` | `12.1.1` | Bar 12 downbeat label mismatch: checker="Imaj7" vs engine="I7" ([C#2, F3, C4, C#5]) |
| 58 | `auto_01_Db_major_1` | `13.1.1` | Bar 13 downbeat label mismatch: checker="V9" vs engine="V79" ([Ab2, F#3, Eb4, C5, Bb5]) |
| 59 | `auto_01_Db_major_1` | `14.1.1` | Bar 14 downbeat label mismatch: checker="viiø9" vs engine="vii°79" ([C2, F#3, Eb4, Bb5, D6]) |
| 60 | `auto_01_Db_major_1` | `15.1.1` | Bar 15 downbeat label mismatch: checker="V13" vs engine="V79" ([Ab2, F#3, Eb4, C6, E6]) |
| 61 | `auto_01_Db_major_2` | `2.1.1` | Unidentified pitch-class set [0, 3, 8, 10]: ?{0,3,8,10} ([Ab3, Bb3, Eb4, C5]) |
| 62 | `auto_01_Db_major_2` | `3.1.1` | Diminished/half-diminished 7th with added extension (9) is non-standard common-practice vocabulary: viiø9 ([C3, Bb3, F#4, Eb5, D6]) |
| 63 | `auto_01_Db_major_2` | `2.1.1` | Bar 2 downbeat label mismatch: checker="?{0,3,8,10}" vs engine="V79" ([Ab3, Bb3, Eb4, C5]) |
| 64 | `auto_01_Db_major_2` | `3.1.1` | Bar 3 downbeat label mismatch: checker="viiø9" vs engine="vii°79" ([C3, Bb3, F#4, Eb5, D6]) |
| 65 | `auto_01_Db_major_2` | `4.1.1` | Bar 4 downbeat label mismatch: checker="Imaj9" vs engine="I79" ([C#3, Ab3, F4, C6, Eb6]) |
| 66 | `auto_01_Db_major_2` | `7.1.1` | Bar 7 downbeat label mismatch: checker="viiø7" vs engine="vii°7" ([C3, F#4, Bb4, Eb5]) |
| 67 | `auto_01_Db_major_2` | `8.1.1` | Bar 8 downbeat label mismatch: checker="Imaj7" vs engine="I7" ([C#2, C4, Ab4, F5]) |
| 68 | `auto_01_Db_major_3` | `4.1.1` | Unidentified pitch-class set [1, 3, 5]: ?{1,3,5} ([C#3, Eb3, F3, C#4]) |
| 69 | `auto_01_Db_major_3` | `5.1.1` | Unidentified pitch-class set [1, 4, 5]: ?{1,4,5} ([C#3, E3, F3, C#4]) |
| 70 | `auto_01_Db_major_3` | `6.1.1` | Unidentified pitch-class set [6, 8, 10]: ?{6,8,10} ([F#3, Ab3, Bb3, Bb4]) |
| 71 | `auto_01_Db_major_3` | `8.1.1` | Unidentified pitch-class set [1, 3, 5, 8]: ?{1,3,5,8} ([C#3, Eb3, Ab3, F4]) |
| 72 | `auto_01_Db_major_3` | `9.1.1` | Unidentified pitch-class set [1, 3, 5, 8]: ?{1,3,5,8} ([C#3, Eb3, Ab3, F4]) |
| 73 | `auto_01_Db_major_3` | `10.1.1` | Unidentified pitch-class set [1, 3, 5, 8]: ?{1,3,5,8} ([C#3, Eb3, Ab3, F4]) |
| 74 | `auto_01_Db_major_3` | `12.1.1` | Unidentified pitch-class set [1, 3, 5, 8]: ?{1,3,5,8} ([C#3, Eb3, Ab3, F4]) |
| 75 | `auto_01_Db_major_3` | `13.1.1` | Unidentified pitch-class set [1, 3, 5, 8]: ?{1,3,5,8} ([C#3, Eb3, Ab3, F4]) |
| 76 | `auto_01_Db_major_3` | `4.1.1` | Bar 4 downbeat label mismatch: checker="?{1,3,5}" vs engine="I79" ([C#3, Eb3, F3, C#4]) |
| 77 | `auto_01_Db_major_3` | `5.1.1` | Bar 5 downbeat label mismatch: checker="?{1,4,5}" vs engine="I" ([C#3, E3, F3, C#4]) |
| 78 | `auto_01_Db_major_3` | `6.1.1` | Bar 6 downbeat label mismatch: checker="?{6,8,10}" vs engine="IV" ([F#3, Ab3, Bb3, Bb4]) |
| 79 | `auto_01_Db_major_3` | `7.1.1` | Bar 7 downbeat label mismatch: checker="V9" vs engine="V7" ([Ab3, Bb3, C4, F#4]) |
| 80 | `auto_01_Db_major_3` | `8.1.1` | Bar 8 downbeat label mismatch: checker="?{1,3,5,8}" vs engine="I79" ([C#3, Eb3, Ab3, F4]) |
| 81 | `auto_01_Db_major_3` | `9.1.1` | Bar 9 downbeat label mismatch: checker="?{1,3,5,8}" vs engine="I" ([C#3, Eb3, Ab3, F4]) |
| 82 | `auto_01_Db_major_3` | `10.1.1` | Bar 10 downbeat label mismatch: checker="?{1,3,5,8}" vs engine="I" ([C#3, Eb3, Ab3, F4]) |
| 83 | `auto_01_Db_major_3` | `11.1.1` | Bar 11 downbeat label mismatch: checker="V9" vs engine="V7" ([Ab3, Bb3, C4, F#4]) |
| 84 | `auto_01_Db_major_3` | `12.1.1` | Bar 12 downbeat label mismatch: checker="?{1,3,5,8}" vs engine="I79" ([C#3, Eb3, Ab3, F4]) |
| 85 | `auto_01_Db_major_3` | `13.1.1` | Bar 13 downbeat label mismatch: checker="?{1,3,5,8}" vs engine="I" ([C#3, Eb3, Ab3, F4]) |
| 86 | `auto_01_Db_minor_1` | `3.1.1` | Unidentified pitch-class set [0, 3, 8, 10]: ?{0,3,8,10} ([Ab3, Bb3, Eb4, C5]) |
| 87 | `auto_01_Db_minor_1` | `14.1.1` | Diminished/half-diminished 7th with added extension (9) is non-standard common-practice vocabulary: vii°9 ([C2, F#3, Eb4, A5, D6]) |
| 88 | `auto_01_Db_minor_1` | `3.1.1` | Bar 3 downbeat label mismatch: checker="?{0,3,8,10}" vs engine="V7" ([Ab3, Bb3, Eb4, C5]) |
| 89 | `auto_01_Db_minor_1` | `10.1.1` | Bar 10 downbeat label mismatch: checker="iiø7" vs engine="ii°7" ([Eb2, A3, F#4, C#5]) |
| 90 | `auto_01_Db_minor_1` | `13.1.1` | Bar 13 downbeat label mismatch: checker="V9" vs engine="V79" ([Ab2, F#3, Eb4, C5, A5]) |
| 91 | `auto_01_Db_minor_1` | `14.1.1` | Bar 14 downbeat label mismatch: checker="vii°9" vs engine="vii°79" ([C2, F#3, Eb4, A5, D6]) |
| 92 | `auto_01_Db_minor_1` | `15.1.1` | Bar 15 downbeat label mismatch: checker="V13" vs engine="V79" ([Ab2, F#3, Eb4, C6, E6]) |
| 93 | `auto_01_Db_minor_2` | `2.1.1` | Unidentified pitch-class set [0, 3, 8, 9, 10]: ?{0,3,8,9,10} ([Ab3, Bb3, Eb4, C5, A5]) |
| 94 | `auto_01_Db_minor_2` | `3.1.1` | Diminished/half-diminished 7th with added extension (9) is non-standard common-practice vocabulary: vii°9 ([C3, F#3, Eb4, A5, D6]) |
| 95 | `auto_01_Db_minor_2` | `2.1.1` | Bar 2 downbeat label mismatch: checker="?{0,3,8,9,10}" vs engine="V79" ([Ab3, Bb3, Eb4, C5, A5]) |
| 96 | `auto_01_Db_minor_2` | `3.1.1` | Bar 3 downbeat label mismatch: checker="vii°9" vs engine="vii°79" ([C3, F#3, Eb4, A5, D6]) |
| 97 | `auto_01_Db_minor_2` | `4.1.1` | Bar 4 downbeat label mismatch: checker="i9" vs engine="i79" ([C#3, B3, Ab4, E5, Eb6]) |
| 98 | `auto_01_Db_minor_2` | `5.1.1` | Bar 5 downbeat label mismatch: checker="iiø7" vs engine="ii°7" ([Eb3, C#4, A4, F#5]) |
| 99 | `auto_01_Db_minor_3` | `3.1.1` | Unidentified pitch-class set [0, 3, 8, 10]: ?{0,3,8,10} ([Ab2, Bb2, Eb3, C4]) |
| 100 | `auto_01_Db_minor_3` | `4.1.1` | Unidentified pitch-class set [1, 3, 4, 5]: ?{1,3,4,5} ([C#3, E3, F3, C#4, Eb4]) |
| 101 | `auto_01_Db_minor_3` | `5.1.1` | Unidentified pitch-class set [1, 4, 5]: ?{1,4,5} ([C#3, E3, F3, E4]) |
| 102 | `auto_01_Db_minor_3` | `6.1.1` | Unidentified pitch-class set [6, 8, 10]: ?{6,8,10} ([F#3, Ab3, Bb3, F#4]) |
| 103 | `auto_01_Db_minor_3` | `11.1.1` | Unidentified pitch-class set [0, 3, 8, 10]: ?{0,3,8,10} ([Ab3, Bb3, Eb4, C5]) |
| 104 | `auto_01_Db_minor_3` | `3.1.1` | Bar 3 downbeat label mismatch: checker="?{0,3,8,10}" vs engine="V7" ([Ab2, Bb2, Eb3, C4]) |
| 105 | `auto_01_Db_minor_3` | `4.1.1` | Bar 4 downbeat label mismatch: checker="?{1,3,4,5}" vs engine="i79" ([C#3, E3, F3, C#4, Eb4]) |
| 106 | `auto_01_Db_minor_3` | `5.1.1` | Bar 5 downbeat label mismatch: checker="?{1,4,5}" vs engine="i" ([C#3, E3, F3, E4]) |
| 107 | `auto_01_Db_minor_3` | `6.1.1` | Bar 6 downbeat label mismatch: checker="?{6,8,10}" vs engine="iv" ([F#3, Ab3, Bb3, F#4]) |
| 108 | `auto_01_Db_minor_3` | `7.1.1` | Bar 7 downbeat label mismatch: checker="V9" vs engine="V7" ([Ab3, Bb3, C4, F#4]) |
| 109 | `auto_01_Db_minor_3` | `8.1.1` | Bar 8 downbeat label mismatch: checker="V4/2(11)/V" vs engine="i79" ([C#3, G3, Ab3, E4, Eb5]) |
| 110 | `auto_01_Db_minor_3` | `11.1.1` | Bar 11 downbeat label mismatch: checker="?{0,3,8,10}" vs engine="V7" ([Ab3, Bb3, Eb4, C5]) |
| 111 | `auto_01_Db_minor_3` | `12.1.1` | Bar 12 downbeat label mismatch: checker="i9" vs engine="i79" ([C#3, B3, E4, C#5, Eb5]) |
| 112 | `auto_02_D_major_1` | `3.1.1` | Unidentified pitch-class set [1, 3, 4, 9]: ?{1,3,4,9} ([A3, Eb4, E4, C#5]) |
| 113 | `auto_02_D_major_1` | `14.1.1` | Diminished/half-diminished 7th with added extension (9) is non-standard common-practice vocabulary: viiø9 ([C#2, G3, E4, B5, Eb6]) |
| 114 | `auto_02_D_major_1` | `3.1.1` | Bar 3 downbeat label mismatch: checker="?{1,3,4,9}" vs engine="V7" ([A3, Eb4, E4, C#5]) |
| 115 | `auto_02_D_major_1` | `9.1.1` | Bar 9 downbeat label mismatch: checker="IVmaj7" vs engine="IV7" ([G2, B3, F#4, D5]) |
| 116 | `auto_02_D_major_1` | `12.1.1` | Bar 12 downbeat label mismatch: checker="Imaj7" vs engine="I7" ([D2, F#3, C#4, D5]) |
| 117 | `auto_02_D_major_1` | `13.1.1` | Bar 13 downbeat label mismatch: checker="V9" vs engine="V79" ([A2, G3, E4, C#5, B5]) |
| 118 | `auto_02_D_major_1` | `14.1.1` | Bar 14 downbeat label mismatch: checker="viiø9" vs engine="vii°79" ([C#2, G3, E4, B5, Eb6]) |
| 119 | `auto_02_D_major_1` | `15.1.1` | Bar 15 downbeat label mismatch: checker="V9" vs engine="V79" ([A2, G3, E4, C#5, B5]) |
| 120 | `auto_02_D_major_2` | `3.1.1` | Diminished/half-diminished 7th with added extension (9) is non-standard common-practice vocabulary: viiø9 ([C#3, E4, G4, B5, Eb6]) |

*(Showing 120 of 634 R14 entries; full list in `theory_report.json`.)*

### 6.1 SMF Track 1 vs Tracks 2–5 SATB Stem Mismatches (`2` bars)
| # | Piece | Pos | Detail |
| ---: | :--- | :--- | :--- |
| 1 | `scenario_crossbar` | `3.1.1` | Bar 3 SMF Track 1 vs Tracks 2–5 mismatch at downbeat: Track 1=[] vs SATB tracks=[G2, F3, B3, D4] |
| 2 | `scenario_crossbar` | `4.1.1` | Bar 4 SMF Track 1 vs Tracks 2–5 mismatch at downbeat: Track 1=[G2, F3, B3, D4] vs SATB tracks=[C3, Eb3, G3, C4] |

## 7. Engine Bugs & Conservatory Findings (Plain-Language Summary)

1. **Post-Sort 5th-Voice Extension Parallels (`R1` = `45` total; `4` in `COMPOSE_AUTO`, `41` in planing/romantic presets):** The internal test helper only audited the bottom 4 voices, hiding `4` real parallel 5ths in `COMPOSE_AUTO` (e.g. `auto_04_E_minor_2` `[T, V5]: C4/G5 -> B3/F#5`, `auto_08_Ab_major_2` `[A, S]: Bb4/F5 -> C5/G5`) caused by appending the 5th extension voice and sorting `notes[0..4]` AFTER the 4-voice parallel check.
2. **Unlabeled Altered/Cluster Pitch Sets & Displaced 7ths (`R14` = `634`):** High dissonance modulation injects chromatic alteration/extension tones into non-dominant chords without updating the Roman numeral — producing split-3rd clusters like `[C3, Eb3, E3, E4]` labeled plain `"I"` (`auto_00_C_major_3` Bar 5) and `[F3, G3, A3, F4]` (no 5th) labeled `"IV"` (Bar 6), or dropping the chordal 7th `F` for `A` on `[G3, A3, D4, B4]` while still labeling the bar `"V7"` (`auto_00_C_major_1` Bar 3).
3. **Doubled Chordal 7ths (`R11:V` = `18`) & Non-Dominant 7th / `vii°` Resolution Leaks (`R7` = `312`, `R6` = `39`, `R9` = `1` in `AUTO`):** Non-dominant 7ths (`IVmaj7`, `iv7`, `Imaj7`) occasionally omit the 5th and double the 7th (`[Bb2, D4, A4, A5]` in `auto_05_F_major_1`), and do not enforce downward-step 7th resolution (`R7`). On `vii° -> V` (`auto_01_Db_minor_1` Bar 15), Soprano leaps an augmented 2nd `A5 -> C6` (`R9`) because the aug-2nd guard only checked `V7` exits, and Bass `^7` on `vii°7 -> I7` drops an octave `B2 -> C2` instead of `+1` (`R6`).
4. **Unchecked Counterpoint Rules in Voicing Solver (`R2` = `28`, `R3` = `11`, `R4` = `125`, `R5` = `76`):** The solver has no cost terms for adjacent-voice overlap (`R4`), contrary 5ths/8ves (`R2`, e.g. `G2/D4 -> C2/G4`), outer-voice hidden 5ths/8ves (`R3`), or upper-voice `<= 12 st` chorale spacing (`R5`, triggered when default `spread = 0.60` targets wide ~22-semitone piano voicings).
5. **Roman Numeral Spelling & `vii°79` Vocabulary (`R14`):** Engine labels major-7th chords as `I7`/`IV7` instead of `Imaj7`/`IVmaj7`, minor half-diminished `iiø7` as `ii°7`, ninth chords as `V79`/`I79` instead of `V9`/`Imaj9`, and generates non-standard `vii°79` (`vii°7`/`viiø7` + added 9th).
6. **Mid-Bar Pre-Chord Silence Gap (`R13`) & Tonic Camping (`R12`):** In `scenario_crossbar`, placing `V7` at `3.4` marks Bar 3 as written so `COMPOSE_AUTO` leaves `3.1–3.3` completely silent (`[27, 44)` = `17` sixteenths after Bar 2's `11/16` gate). Across `72` `AUTO` runs, tonic appears on `39.8%` of downbeats (up to `62.5%`, `5/8` bars) with `35` consecutive identical downbeats.
7. **SMF Track 2–5 SATB Stem Desync (`INFO:export-mismatch` = `2`):** Tracks 2–5 write one bar-aligned chord from `voicingMidi` and ignore sub-bar/cross-bar `noteEvents`, playing `V7` on `3.1` (while Track 1 is silent until `3.4`) and `i` on `4.1` (while Track 1 is still sustaining `V7` until `4.2`).
