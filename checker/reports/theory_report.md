# INESSA — Independent Common-Practice Theory Report

> **Corpus:** `80` exported SMF Format-1 files (`1280` sonorities, `1199` evaluated transitions) • **Track Analyzed:** Track 1 (`Inessa Full Harmony`, Ch 1, 480 PPQ) • **Shared Engine Code:** `0` bytes

## 1. Per-Rule Summary Table

| Rule | Sev | Description | Count | Rate / 100 Trans | Worst 5 Pieces |
| :--- | :---: | :--- | ---: | ---: | :--- |
| **R1** | `V` | Parallel perfect 5ths / 8ves | 39 | 3.25 | `preset_arabesque` (23), `preset_beethoven` (14), `preset_tristan` (2) |
| **R1b** | `W` | Unequal 5ths (d5 -> P5 w/ Bass) | 9 | 0.75 | `auto_00_C_major_3` (1), `auto_02_D_major_1` (1), `auto_03_Eb_minor_2` (1), `auto_05_F_major_1` (1), `auto_06_Gb_major_1` (1) |
| **R2** | `V` | Contrary perfect 5ths / 8ves | 20 | 1.67 | `auto_00_C_minor_3` (1), `auto_01_Db_minor_3` (1), `auto_02_D_minor_1` (1), `auto_03_Eb_minor_2` (1), `auto_04_E_major_3` (1) |
| **R3** | `V` | Hidden (direct) outer-voice 5th / 8ve | 13 | 1.08 | `preset_tristan` (3), `preset_arabesque` (2), `auto_00_C_major_1` (1), `auto_00_C_minor_1` (1), `auto_01_Db_minor_1` (1) |
| **R4** | `V` | Adjacent voice overlap | 137 | 11.43 | `preset_arabesque` (12), `auto_01_Db_major_3` (8), `auto_02_D_major_3` (8), `auto_02_D_minor_3` (8), `preset_voiles` (7) |
| **R5** | `V` | Upper-voice spacing > octave (S-A / A-T) | 35 | 2.92 | `auto_00_C_minor_1` (2), `auto_01_Db_minor_1` (2), `auto_02_D_minor_1` (2), `auto_03_Eb_minor_1` (2), `auto_04_E_major_3` (2) |
| **R5b** | `W` | SATB vocal range excursion | 426 | 35.53 | `preset_bach` (28), `preset_arabesque` (26), `preset_beethoven` (21), `preset_inessa` (21), `preset_voiles` (18) |
| **R6** | `V` | Unresolved leading tone (^7 -> ^1) | 14 | 1.17 | `auto_00_C_major_2` (1), `auto_00_C_minor_2` (1), `auto_01_Db_major_2` (1), `auto_01_Db_minor_2` (1), `auto_02_D_major_2` (1) |
| **R7** | `V` | Unresolved chordal 7th (step down) | 306 | 25.52 | `preset_voiles` (11), `preset_tristan` (9), `auto_05_F_major_1` (8), `auto_06_Gb_major_1` (8), `auto_07_G_major_1` (8) |
| **R8** | `V` | Doubled leading tone on Dominant | 4 | 0.33 | `preset_tristan` (2), `preset_bach` (1), `preset_beethoven` (1) |
| **R9** | `V` | Melodic augmented 2nd (minor) | 0 | 0.00 | — |
| **R9b** | `W` | Melodic tritone (6 semitones) | 119 | 9.92 | `preset_tristan` (13), `auto_03_Eb_minor_2` (5), `auto_05_F_minor_3` (5), `preset_voiles` (5), `auto_02_D_minor_2` (4) |
| **R10:V** | `V` | Voice leap > octave (> 12 st) | 3 | 0.25 | `preset_tristan` (2), `preset_voiles` (1) |
| **R10:W** | `W` | Inner-voice leap > P5 (> 7 st) | 21 | 1.75 | `preset_arabesque` (5), `preset_voiles` (4), `auto_03_Eb_minor_3` (2), `auto_07_G_minor_3` (2), `preset_beethoven` (2) |
| **R11:V** | `V` | Missing 3rd or doubled chordal 7th | 12 | 1.00 | `auto_05_F_major_1` (1), `auto_05_F_minor_1` (1), `auto_06_Gb_major_1` (1), `auto_06_Gb_minor_1` (1), `auto_07_G_major_1` (1) |
| **R11:I** | `I` | Root-position triad doubling non-root | 81 | 6.76 | `auto_07_G_minor_2` (4), `auto_08_Ab_minor_2` (4), `auto_04_E_major_1` (3), `auto_05_F_major_1` (3), `auto_05_F_minor_1` (3) |
| **R13** | `V` | Structural Ch 1 silence gap | 1 | 0.08 | `scenario_crossbar` (1) |
| **R13a** | `I` | Gate breath (< half bar, ends on barline) | 1197 | 99.83 | `auto_00_C_major_1` (15), `auto_00_C_major_2` (15), `auto_00_C_major_3` (15), `auto_00_C_minor_1` (15), `auto_00_C_minor_2` (15) |
| **R14m** | `W` | Engine label ≠ sounding chord | 225 | 18.77 | `preset_voiles` (16), `auto_00_C_major_3` (11), `auto_00_C_minor_3` (11), `auto_01_Db_minor_3` (11), `preset_tristan` (11) |
| **R14u** | `W` | Unidentified pitch-class set | 160 | 13.34 | `auto_01_Db_major_3` (8), `auto_02_D_major_3` (8), `auto_02_D_minor_3` (8), `auto_03_Eb_major_3` (8), `auto_03_Eb_minor_3` (8) |
| **R14v** | `W` | Non-standard vocabulary (e.g. dim7 + 9) | 44 | 3.67 | `auto_00_C_major_1` (1), `auto_00_C_major_2` (1), `auto_00_C_minor_1` (1), `auto_00_C_minor_2` (1), `auto_01_Db_major_1` (1) |
| **R14s** | `I` | Label spelling only (maj7 / ø7 / 79) | 237 | 19.77 | `auto_00_C_major_1` (5), `auto_01_Db_major_1` (5), `auto_02_D_major_1` (5), `auto_03_Eb_major_1` (5), `auto_03_Eb_major_2` (5) |
| **R15** | `V` | Same-pitch Ch 1 note overlap | 0 | 0.00 | — |
| **INFO:frustrated-LT** | `I` | Frustrated inner-voice LT (^7 -> ^5) | 99 | 8.26 | `auto_03_Eb_major_1` (3), `auto_09_A_major_1` (3), `auto_00_C_major_1` (2), `auto_01_Db_major_1` (2), `auto_02_D_major_1` (2) |
| **INFO:texture-change** | `I` | Voice-count texture change (4 <-> 5/6) | 190 | 15.85 | `auto_00_C_major_3` (6), `auto_00_C_minor_3` (6), `auto_01_Db_minor_3` (6), `auto_05_F_major_3` (6), `auto_07_G_minor_3` (6) |
| **INFO:export-mismatch** | `I` | SMF Track 1 vs Tracks 2–5 SATB stem mismatch | 2 | 0.17 | `scenario_crossbar` (2) |

## 2. Per-Key Breakdown (72 `COMPOSE_AUTO` Pieces Across All 24 Keys)

| Key | Pieces | Trans | Non-Gap V | R1 //5/8 | R2 Contr | R3 Hid | R4 Ovlp | R5 Spac | R6 LT | R7 7th | R8 2xLT | R9 Aug2 | R10 >8ve | R11 Inc | R13 Gaps |
| :--- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| **C major** | 3 | 45 | **17** | 0 | 0 | 1 | 4 | 1 | 1 | 10 | 0 | 0 | 0 | 0 | 0 |
| **C minor** | 3 | 45 | **19** | 0 | 1 | 1 | 5 | 2 | 1 | 9 | 0 | 0 | 0 | 0 | 0 |
| **Db major** | 3 | 45 | **17** | 0 | 0 | 0 | 8 | 1 | 1 | 7 | 0 | 0 | 0 | 0 | 0 |
| **Db minor** | 3 | 45 | **19** | 0 | 1 | 1 | 5 | 2 | 1 | 9 | 0 | 0 | 0 | 0 | 0 |
| **D major** | 3 | 45 | **18** | 0 | 0 | 0 | 8 | 1 | 1 | 8 | 0 | 0 | 0 | 0 | 0 |
| **D minor** | 3 | 45 | **21** | 0 | 1 | 1 | 9 | 2 | 1 | 7 | 0 | 0 | 0 | 0 | 0 |
| **Eb major** | 3 | 45 | **15** | 0 | 0 | 0 | 5 | 1 | 1 | 8 | 0 | 0 | 0 | 0 | 0 |
| **Eb minor** | 3 | 45 | **18** | 0 | 1 | 1 | 7 | 2 | 0 | 7 | 0 | 0 | 0 | 0 | 0 |
| **E major** | 3 | 45 | **19** | 0 | 1 | 0 | 2 | 3 | 1 | 12 | 0 | 0 | 0 | 0 | 0 |
| **E minor** | 3 | 45 | **23** | 0 | 2 | 1 | 5 | 3 | 0 | 12 | 0 | 0 | 0 | 0 | 0 |
| **F major** | 3 | 45 | **23** | 0 | 0 | 0 | 2 | 1 | 1 | 18 | 0 | 0 | 0 | 1 | 0 |
| **F minor** | 3 | 45 | **18** | 0 | 0 | 0 | 4 | 0 | 0 | 13 | 0 | 0 | 0 | 1 | 0 |
| **Gb major** | 3 | 45 | **21** | 0 | 1 | 0 | 3 | 0 | 1 | 15 | 0 | 0 | 0 | 1 | 0 |
| **Gb minor** | 3 | 45 | **17** | 0 | 2 | 0 | 0 | 0 | 0 | 14 | 0 | 0 | 0 | 1 | 0 |
| **G major** | 3 | 45 | **23** | 0 | 1 | 0 | 4 | 1 | 1 | 15 | 0 | 0 | 0 | 1 | 0 |
| **G minor** | 3 | 45 | **17** | 0 | 1 | 0 | 0 | 1 | 0 | 14 | 0 | 0 | 0 | 1 | 0 |
| **Ab major** | 3 | 45 | **22** | 0 | 1 | 0 | 3 | 2 | 1 | 14 | 0 | 0 | 0 | 1 | 0 |
| **Ab minor** | 3 | 45 | **17** | 0 | 1 | 0 | 0 | 2 | 0 | 13 | 0 | 0 | 0 | 1 | 0 |
| **A major** | 3 | 45 | **24** | 0 | 1 | 0 | 8 | 1 | 1 | 12 | 0 | 0 | 0 | 1 | 0 |
| **A minor** | 3 | 45 | **17** | 0 | 1 | 0 | 5 | 1 | 0 | 10 | 0 | 0 | 0 | 0 | 0 |
| **Bb major** | 3 | 45 | **18** | 0 | 1 | 0 | 5 | 1 | 0 | 11 | 0 | 0 | 0 | 0 | 0 |
| **Bb minor** | 3 | 45 | **20** | 0 | 1 | 0 | 6 | 2 | 0 | 11 | 0 | 0 | 0 | 0 | 0 |
| **B major** | 3 | 45 | **14** | 0 | 1 | 0 | 0 | 1 | 0 | 12 | 0 | 0 | 0 | 0 | 0 |
| **B minor** | 3 | 45 | **17** | 0 | 0 | 0 | 3 | 2 | 0 | 12 | 0 | 0 | 0 | 0 | 0 |

## 3. First 50 Part-Writing & Spacing Violations (Excl. R13 Gate Gaps — See Section 4)

| # | Piece | Pos | Rule | Voices | Notes (B→S) | Checker ID | Engine Bar Label | Detail |
| ---: | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| 1 | `auto_00_C_major_1` | `16.1.1` | **R5** | `T,A` | `C2 E3 G4 C5` | `I` | `I` | Spacing A–T = 15 semitones (> 12): E3–G4 |
| 2 | `auto_00_C_major_1` | `10.1.1` | **R7** | `A` | `D3 A3 F4 C5` | `IVmaj7 -> ii7` | `ii7` | Unresolved chordal 7th in A on IVmaj7 -> ii7: E4 -> F4 (delta +1) |
| 3 | `auto_00_C_major_1` | `11.1.1` | **R7** | `S` | `G2 B3 F4 D5` | `ii7 -> V7` | `V7` | Unresolved chordal 7th in S on ii7 -> V7: C5 -> D5 (delta +2) |
| 4 | `auto_00_C_major_1` | `13.1.1` | **R7** | `S` | `G2 F3 D4 B4 A5` | `Imaj7 -> V9` | `V79` | Unresolved chordal 7th in S on Imaj7 -> V9: B4 -> B4 (delta +0) |
| 5 | `auto_00_C_major_1` | `14.1.1` | **R7** | `T` | `B2 F3 D4 A4 C#5` | `V9 -> viiø9` | `vii°79` | Unresolved chordal 7th in T on V9 -> viiø9: F3 -> F3 (delta +0) |
| 6 | `auto_00_C_major_1` | `15.1.1` | **R7** | `S` | `G2 F3 D4 B4 A5` | `viiø9 -> V9` | `V79` | Unresolved chordal 7th in S on viiø9 -> V9: A4 -> B4 (delta +2) |
| 7 | `auto_00_C_major_1` | `16.1.1` | **R3** | `B,S` | `C2 E3 G4 C5` | `V9 -> I` | `I` | Hidden (direct) 8ve in outer voices [B, S]: G2/A5 -> C2/C5 (S leaps -9) |
| 8 | `auto_00_C_major_2` | `6.1.1` | **R7** | `T` | `G2 D4 F4 B4` | `ii7 -> V7` | `V7` | Unresolved chordal 7th in T on ii7 -> V7: C4 -> D4 (delta +2) |
| 9 | `auto_00_C_major_2` | `7.1.1` | **R7** | `A` | `B2 D4 F4 A4` | `V7 -> viiø7` | `vii°7` | Unresolved chordal 7th in A on V7 -> viiø7: F4 -> F4 (delta +0) |
| 10 | `auto_00_C_major_2` | `8.1.1` | **R6** | `B` | `C2 B3 E4 G4` | `viiø7 -> Imaj7` | `I7` | Unresolved leading tone (^7) in B on viiø7 -> Imaj7: B2 -> C2 |
| 11 | `auto_00_C_major_2` | `16.1.1` | **R7** | `A` | `C2 E3 G3 C4` | `V7 -> I` | `I` | Unresolved chordal 7th in A on V7 -> I: F3 -> G3 (delta +2) |
| 12 | `auto_00_C_major_3` | `6.1.1` | **R4** | `B,T` | `F3 G3 A3 A4` | `?{0,3,4} -> ?{5,7,9}` | `IV` | Voice overlap [B, T]: B moves to F3 above previous T Eb3 |
| 13 | `auto_00_C_major_3` | `6.1.1` | **R4** | `T,A` | `F3 G3 A3 A4` | `?{0,3,4} -> ?{5,7,9}` | `IV` | Voice overlap [T, A]: T moves to G3 above previous A E3 |
| 14 | `auto_00_C_major_3` | `9.1.1` | **R7** | `B` | `C3 F#3 G3 E4` | `V4/2(11)/V -> ?{0,4,6,7}` | `I` | Unresolved chordal 7th in B on V4/2(11)/V -> ?{0,4,6,7}: C3 -> C3 (delta +0) |
| 15 | `auto_00_C_major_3` | `11.1.1` | **R4** | `B,T` | `G3 A3 B3 F4` | `?{0,4,6,7} -> V9` | `V7` | Voice overlap [B, T]: B moves to G3 above previous T F#3 |
| 16 | `auto_00_C_major_3` | `11.1.1` | **R4** | `T,A` | `G3 A3 B3 F4` | `?{0,4,6,7} -> V9` | `V7` | Voice overlap [T, A]: T moves to A3 above previous A G3 |
| 17 | `auto_00_C_major_3` | `13.1.1` | **R7** | `B` | `C3 F#3 G3 E4` | `V4/2(11)/V -> ?{0,4,6,7}` | `I` | Unresolved chordal 7th in B on V4/2(11)/V -> ?{0,4,6,7}: C3 -> C3 (delta +0) |
| 18 | `auto_00_C_minor_1` | `12.1.1` | **R5** | `A,S` | `C2 Eb3 Bb3 C5` | `i7` | `i7` | Spacing S–A = 14 semitones (> 12): Bb3–C5 |
| 19 | `auto_00_C_minor_1` | `16.1.1` | **R5** | `T,A` | `C2 Eb3 G4 C5` | `i` | `i` | Spacing A–T = 16 semitones (> 12): Eb3–G4 |
| 20 | `auto_00_C_minor_1` | `10.1.1` | **R7** | `A` | `D3 Ab3 F4 C5` | `iv7 -> iiø7` | `ii°7` | Unresolved chordal 7th in A on iv7 -> iiø7: Eb4 -> F4 (delta +2) |
| 21 | `auto_00_C_minor_1` | `13.1.1` | **R7** | `A` | `G2 F3 D4 B4 Ab5` | `i7 -> V9` | `V79` | Unresolved chordal 7th in A on i7 -> V9: Bb3 -> D4 (delta +4) |
| 22 | `auto_00_C_minor_1` | `14.1.1` | **R7** | `T` | `B2 Ab3 D4 F4 C#5` | `V9 -> vii°9` | `vii°79` | Unresolved chordal 7th in T on V9 -> vii°9: F3 -> Ab3 (delta +3) |
| 23 | `auto_00_C_minor_1` | `15.1.1` | **R7** | `T` | `G2 F3 D4 B4 Ab5` | `vii°9 -> V9` | `V79` | Unresolved chordal 7th in T on vii°9 -> V9: Ab3 -> F3 (delta -3) |
| 24 | `auto_00_C_minor_1` | `16.1.1` | **R3** | `B,S` | `C2 Eb3 G4 C5` | `V9 -> i` | `i` | Hidden (direct) 8ve in outer voices [B, S]: G2/Ab5 -> C2/C5 (S leaps -8) |
| 25 | `auto_00_C_minor_2` | `6.1.1` | **R7** | `A` | `G2 B3 F4 D5` | `iiø7 -> V7` | `V7` | Unresolved chordal 7th in A on iiø7 -> V7: C4 -> F4 (delta +5) |
| 26 | `auto_00_C_minor_2` | `7.1.1` | **R7** | `A` | `B2 D4 F4 Ab4` | `V7 -> vii°7` | `vii°7` | Unresolved chordal 7th in A on V7 -> vii°7: F4 -> F4 (delta +0) |
| 27 | `auto_00_C_minor_2` | `8.1.1` | **R6** | `B` | `C2 Bb3 Eb4 G4` | `vii°7 -> i7` | `i7` | Unresolved leading tone (^7) in B on vii°7 -> i7: B2 -> C2 |
| 28 | `auto_00_C_minor_2` | `16.1.1` | **R7** | `A` | `C2 Eb3 G3 C4` | `V7 -> i` | `i` | Unresolved chordal 7th in A on V7 -> i: F3 -> G3 (delta +2) |
| 29 | `auto_00_C_minor_3` | `6.1.1` | **R4** | `B,T` | `F3 G3 A3 Ab4` | `?{0,3,4} -> ?{5,7,8,9}` | `iv` | Voice overlap [B, T]: B moves to F3 above previous T Eb3 |
| 30 | `auto_00_C_minor_3` | `6.1.1` | **R4** | `T,A` | `F3 G3 A3 Ab4` | `?{0,3,4} -> ?{5,7,8,9}` | `iv` | Voice overlap [T, A]: T moves to G3 above previous A E3 |
| 31 | `auto_00_C_minor_3` | `9.1.1` | **R7** | `B` | `C3 F#3 G3 Eb4` | `V4/2(11)/V -> ?{0,3,6,7}` | `i` | Unresolved chordal 7th in B on V4/2(11)/V -> ?{0,3,6,7}: C3 -> C3 (delta +0) |
| 32 | `auto_00_C_minor_3` | `11.1.1` | **R4** | `B,T` | `G3 A3 B3 F4` | `?{0,3,6,7} -> V9` | `V7` | Voice overlap [B, T]: B moves to G3 above previous T F#3 |
| 33 | `auto_00_C_minor_3` | `11.1.1` | **R4** | `T,A` | `G3 A3 B3 F4` | `?{0,3,6,7} -> V9` | `V7` | Voice overlap [T, A]: T moves to A3 above previous A G3 |
| 34 | `auto_00_C_minor_3` | `13.1.1` | **R7** | `B` | `C3 F#3 G3 Eb4` | `V4/2(11)/V -> ?{0,3,6,7}` | `i` | Unresolved chordal 7th in B on V4/2(11)/V -> ?{0,3,6,7}: C3 -> C3 (delta +0) |
| 35 | `auto_00_C_minor_3` | `14.1.1` | **R2** | `B,A` | `F2 Ab3 C4 F4` | `?{0,3,6,7} -> iv` | `iv` | Contrary P5 in [B, A]: C3/G3 -> F2/C4 |
| 36 | `auto_00_C_minor_3` | `14.1.1` | **R4** | `T,A` | `F2 Ab3 C4 F4` | `?{0,3,6,7} -> iv` | `iv` | Voice overlap [T, A]: T moves to Ab3 above previous A G3 |
| 37 | `auto_01_Db_major_1` | `12.1.1` | **R5** | `A,S` | `C#2 F3 C4 C#5` | `Imaj7` | `I7` | Spacing S–A = 13 semitones (> 12): C4–C#5 |
| 38 | `auto_01_Db_major_1` | `10.1.1` | **R7** | `A` | `Eb2 Bb3 F#4 C#5` | `IVmaj7 -> ii7` | `ii7` | Unresolved chordal 7th in A on IVmaj7 -> ii7: F4 -> F#4 (delta +1) |
| 39 | `auto_01_Db_major_1` | `13.1.1` | **R7** | `A` | `Ab2 F#3 Eb4 C5 Bb5` | `Imaj7 -> V9` | `V79` | Unresolved chordal 7th in A on Imaj7 -> V9: C4 -> Eb4 (delta +3) |
| 40 | `auto_01_Db_major_1` | `14.1.1` | **R7** | `T` | `C2 Bb3 F#4 Eb5 D6` | `V9 -> viiø9` | `vii°79` | Unresolved chordal 7th in T on V9 -> viiø9: F#3 -> Bb3 (delta +4) |
| 41 | `auto_01_Db_major_1` | `15.1.1` | **R7** | `T` | `Ab2 C4 F#4 Eb5 Bb5` | `viiø9 -> V9` | `V79` | Unresolved chordal 7th in T on viiø9 -> V9: Bb3 -> C4 (delta +2) |
| 42 | `auto_01_Db_major_2` | `6.1.1` | **R7** | `T` | `Ab2 Eb4 F#4 C5` | `ii7 -> V7` | `V7` | Unresolved chordal 7th in T on ii7 -> V7: C#4 -> Eb4 (delta +2) |
| 43 | `auto_01_Db_major_2` | `7.1.1` | **R7** | `A` | `C3 Eb4 F#4 Bb4` | `V7 -> viiø7` | `vii°7` | Unresolved chordal 7th in A on V7 -> viiø7: F#4 -> F#4 (delta +0) |
| 44 | `auto_01_Db_major_2` | `8.1.1` | **R6** | `B` | `C#2 C4 F4 Ab4` | `viiø7 -> Imaj7` | `I7` | Unresolved leading tone (^7) in B on viiø7 -> Imaj7: C3 -> C#2 |
| 45 | `auto_01_Db_major_2` | `16.1.1` | **R7** | `A` | `C#2 F3 Ab3 C#4` | `V7 -> I` | `I` | Unresolved chordal 7th in A on V7 -> I: F#3 -> Ab3 (delta +2) |
| 46 | `auto_01_Db_major_3` | `6.1.1` | **R4** | `B,T` | `F#3 Ab3 Bb3 Bb4` | `?{1,4,5} -> ?{6,8,10}` | `IV` | Voice overlap [B, T]: B moves to F#3 above previous T E3 |
| 47 | `auto_01_Db_major_3` | `6.1.1` | **R4** | `T,A` | `F#3 Ab3 Bb3 Bb4` | `?{1,4,5} -> ?{6,8,10}` | `IV` | Voice overlap [T, A]: T moves to Ab3 above previous A F3 |
| 48 | `auto_01_Db_major_3` | `8.1.1` | **R4** | `B,T` | `C#3 Eb3 Ab3 F4` | `V9 -> ?{1,3,5,8}` | `I79` | Voice overlap [B, T]: T moves to Eb3 below previous B Ab3 |
| 49 | `auto_01_Db_major_3` | `8.1.1` | **R4** | `T,A` | `C#3 Eb3 Ab3 F4` | `V9 -> ?{1,3,5,8}` | `I79` | Voice overlap [T, A]: A moves to Ab3 below previous T Bb3 |
| 50 | `auto_01_Db_major_3` | `11.1.1` | **R4** | `B,T` | `Ab3 Bb3 C4 F#4` | `?{1,3,5,8} -> V9` | `V7` | Voice overlap [B, T]: B moves to Ab3 above previous T Eb3 |

*(Showing 50 of 583 non-gap V-level violations; full list in `theory_report.json`.)*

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
| `auto-24keys` | 72 | 144 | 39.0% | 62.5% | 32 | `V7:196, i:176, I:171, V9:74, IV:66, iv:66, Imaj9:28, i9:26` |
| `preset:INESSA` | 1 | 2 | 31.3% | 37.5% | 0 | `i:5, ii°:2, V7:2, VI:2, iv:2, ?{0,5,7,8}:1, ?{1,2,7,11}:1, vii°7:1` |
| `preset:BACH` | 1 | 2 | 25.0% | 37.5% | 0 | `I:2, ii4/2:1, V6/5:1, vi6:1, V4/2/V:1, V6:1, Imaj4/2:1, vi7:1` |
| `preset:BEETHOVEN` | 1 | 2 | 31.3% | 50.0% | 0 | `i:4, V7:2, III:2, i4/2:1, VI:1, bII6:1, V6/5:1, VII6/5:1` |
| `preset:TRISTAN` | 1 | 2 | 0.0% | 0.0% | 3 | `V7:3, bviø7:2, VII7:2, VImaj6/5:1, vii°6:1, viiø7:1, ii6:1, iiø7:1` |
| `preset:ARABESQUE` | 1 | 2 | 12.5% | 12.5% | 0 | `IV6:2, iii6:1, ii6:1, I6:1, vi6:1, ?{1,4,9,11}:1, ii7:1, V9:1` |
| `preset:VOILES` | 1 | 2 | 0.0% | 0.0% | 4 | `V11/IV:3, V13/IV:3, V4/2(13)/V:2, #IV9:1, V9/IV:1, bVI6/5(13):1, ?{4,10}:1, iv7:1` |
| `crossbar` | 1 | 2 | 37.5% | 50.0% | 1 | `i:6, V7:3, V9:2, ?{5,7,8,9}:1, iv7:1, iiø7:1, i7:1, vii°9:1` |
| `partial` | 1 | 2 | 18.8% | 25.0% | 0 | `V7:3, i:2, ?{0,2,3,7}:2, iv:1, ii°:1, ?{5,7,9}:1, iv7:1, iiø7:1` |

## 6. R14 Label & Vocabulary Findings

- `R14m` label ≠ chord: **225** • `R14u` unidentified: **160** • `R14v` non-standard: **44** • `R14s` spelling only (not listed): 237

| # | Class | Piece | Pos | Detail |
| ---: | :--- | :--- | :--- | :--- |
| 1 | `R14u` | `auto_00_C_major_1` | `3.1.1` | Unidentified pitch-class set [2, 7, 9, 11]: ?{2,7,9,11} ([G3, A3, D4, B4]) |
| 2 | `R14v` | `auto_00_C_major_1` | `14.1.1` | Diminished/half-diminished 7th with added extension (9) is non-standard common-practice vocabulary: viiø9 ([B2, F3, D4, A4, C#5]) |
| 3 | `R14m` | `auto_00_C_major_1` | `3.1.1` | Bar 3 downbeat label mismatch: checker="?{2,7,9,11}" vs engine="V7" ([G3, A3, D4, B4]) |
| 4 | `R14u` | `auto_00_C_major_2` | `2.1.1` | Unidentified pitch-class set [2, 7, 9, 11]: ?{2,7,9,11} ([G3, A3, D4, B4]) |
| 5 | `R14v` | `auto_00_C_major_2` | `3.1.1` | Diminished/half-diminished 7th with added extension (9) is non-standard common-practice vocabulary: viiø9 ([B2, A3, F4, D5, C#6]) |
| 6 | `R14m` | `auto_00_C_major_2` | `2.1.1` | Bar 2 downbeat label mismatch: checker="?{2,7,9,11}" vs engine="V79" ([G3, A3, D4, B4]) |
| 7 | `R14u` | `auto_00_C_major_3` | `3.1.1` | Unidentified pitch-class set [2, 7, 9, 11]: ?{2,7,9,11} ([G2, A2, D3, B3]) |
| 8 | `R14u` | `auto_00_C_major_3` | `4.1.1` | Unidentified pitch-class set [0, 2, 3, 4]: ?{0,2,3,4} ([C3, Eb3, E3, C4, D4]) |
| 9 | `R14u` | `auto_00_C_major_3` | `5.1.1` | Unidentified pitch-class set [0, 3, 4]: ?{0,3,4} ([C3, Eb3, E3, C4]) |
| 10 | `R14u` | `auto_00_C_major_3` | `6.1.1` | Unidentified pitch-class set [5, 7, 9]: ?{5,7,9} ([F3, G3, A3, A4]) |
| 11 | `R14u` | `auto_00_C_major_3` | `9.1.1` | Unidentified pitch-class set [0, 4, 6, 7]: ?{0,4,6,7} ([C3, F#3, G3, E4]) |
| 12 | `R14u` | `auto_00_C_major_3` | `10.1.1` | Unidentified pitch-class set [0, 4, 6, 7]: ?{0,4,6,7} ([C3, F#3, G3, E4]) |
| 13 | `R14u` | `auto_00_C_major_3` | `13.1.1` | Unidentified pitch-class set [0, 4, 6, 7]: ?{0,4,6,7} ([C3, F#3, G3, E4]) |
| 14 | `R14m` | `auto_00_C_major_3` | `3.1.1` | Bar 3 downbeat label mismatch: checker="?{2,7,9,11}" vs engine="V7" ([G2, A2, D3, B3]) |
| 15 | `R14m` | `auto_00_C_major_3` | `4.1.1` | Bar 4 downbeat label mismatch: checker="?{0,2,3,4}" vs engine="I79" ([C3, Eb3, E3, C4, D4]) |
| 16 | `R14m` | `auto_00_C_major_3` | `5.1.1` | Bar 5 downbeat label mismatch: checker="?{0,3,4}" vs engine="I" ([C3, Eb3, E3, C4]) |
| 17 | `R14m` | `auto_00_C_major_3` | `6.1.1` | Bar 6 downbeat label mismatch: checker="?{5,7,9}" vs engine="IV" ([F3, G3, A3, A4]) |
| 18 | `R14m` | `auto_00_C_major_3` | `7.1.1` | Bar 7 downbeat label mismatch: checker="V9" vs engine="V7" ([G3, A3, B3, F4]) |
| 19 | `R14m` | `auto_00_C_major_3` | `8.1.1` | Bar 8 downbeat label mismatch: checker="V4/2(11)/V" vs engine="I79" ([C3, F#3, G3, E4, D5]) |
| 20 | `R14m` | `auto_00_C_major_3` | `9.1.1` | Bar 9 downbeat label mismatch: checker="?{0,4,6,7}" vs engine="I" ([C3, F#3, G3, E4]) |
| 21 | `R14m` | `auto_00_C_major_3` | `10.1.1` | Bar 10 downbeat label mismatch: checker="?{0,4,6,7}" vs engine="I" ([C3, F#3, G3, E4]) |
| 22 | `R14m` | `auto_00_C_major_3` | `11.1.1` | Bar 11 downbeat label mismatch: checker="V9" vs engine="V7" ([G3, A3, B3, F4]) |
| 23 | `R14m` | `auto_00_C_major_3` | `12.1.1` | Bar 12 downbeat label mismatch: checker="V4/2(11)/V" vs engine="I79" ([C3, F#3, G3, E4, D5]) |
| 24 | `R14m` | `auto_00_C_major_3` | `13.1.1` | Bar 13 downbeat label mismatch: checker="?{0,4,6,7}" vs engine="I" ([C3, F#3, G3, E4]) |
| 25 | `R14u` | `auto_00_C_minor_1` | `3.1.1` | Unidentified pitch-class set [2, 7, 9, 11]: ?{2,7,9,11} ([G3, A3, D4, B4]) |
| 26 | `R14v` | `auto_00_C_minor_1` | `14.1.1` | Diminished/half-diminished 7th with added extension (9) is non-standard common-practice vocabulary: vii°9 ([B2, Ab3, D4, F4, C#5]) |
| 27 | `R14m` | `auto_00_C_minor_1` | `3.1.1` | Bar 3 downbeat label mismatch: checker="?{2,7,9,11}" vs engine="V7" ([G3, A3, D4, B4]) |
| 28 | `R14u` | `auto_00_C_minor_2` | `2.1.1` | Unidentified pitch-class set [2, 7, 8, 9, 11]: ?{2,7,8,9,11} ([G3, A3, D4, B4, Ab5]) |
| 29 | `R14v` | `auto_00_C_minor_2` | `3.1.1` | Diminished/half-diminished 7th with added extension (9) is non-standard common-practice vocabulary: vii°9 ([B2, Ab3, F4, D5, C#6]) |
| 30 | `R14m` | `auto_00_C_minor_2` | `2.1.1` | Bar 2 downbeat label mismatch: checker="?{2,7,8,9,11}" vs engine="V79" ([G3, A3, D4, B4, Ab5]) |
| 31 | `R14u` | `auto_00_C_minor_3` | `3.1.1` | Unidentified pitch-class set [2, 7, 9, 11]: ?{2,7,9,11} ([G2, A2, D3, B3]) |
| 32 | `R14u` | `auto_00_C_minor_3` | `4.1.1` | Unidentified pitch-class set [0, 2, 3, 4]: ?{0,2,3,4} ([C3, Eb3, E3, C4, D4]) |
| 33 | `R14u` | `auto_00_C_minor_3` | `5.1.1` | Unidentified pitch-class set [0, 3, 4]: ?{0,3,4} ([C3, Eb3, E3, C4]) |
| 34 | `R14u` | `auto_00_C_minor_3` | `6.1.1` | Unidentified pitch-class set [5, 7, 8, 9]: ?{5,7,8,9} ([F3, G3, A3, Ab4]) |
| 35 | `R14u` | `auto_00_C_minor_3` | `9.1.1` | Unidentified pitch-class set [0, 3, 6, 7]: ?{0,3,6,7} ([C3, F#3, G3, Eb4]) |
| 36 | `R14u` | `auto_00_C_minor_3` | `10.1.1` | Unidentified pitch-class set [0, 3, 6, 7]: ?{0,3,6,7} ([C3, F#3, G3, Eb4]) |
| 37 | `R14u` | `auto_00_C_minor_3` | `13.1.1` | Unidentified pitch-class set [0, 3, 6, 7]: ?{0,3,6,7} ([C3, F#3, G3, Eb4]) |
| 38 | `R14m` | `auto_00_C_minor_3` | `3.1.1` | Bar 3 downbeat label mismatch: checker="?{2,7,9,11}" vs engine="V7" ([G2, A2, D3, B3]) |
| 39 | `R14m` | `auto_00_C_minor_3` | `4.1.1` | Bar 4 downbeat label mismatch: checker="?{0,2,3,4}" vs engine="i79" ([C3, Eb3, E3, C4, D4]) |
| 40 | `R14m` | `auto_00_C_minor_3` | `5.1.1` | Bar 5 downbeat label mismatch: checker="?{0,3,4}" vs engine="i" ([C3, Eb3, E3, C4]) |
| 41 | `R14m` | `auto_00_C_minor_3` | `6.1.1` | Bar 6 downbeat label mismatch: checker="?{5,7,8,9}" vs engine="iv" ([F3, G3, A3, Ab4]) |
| 42 | `R14m` | `auto_00_C_minor_3` | `7.1.1` | Bar 7 downbeat label mismatch: checker="V9" vs engine="V7" ([G3, A3, B3, F4]) |
| 43 | `R14m` | `auto_00_C_minor_3` | `8.1.1` | Bar 8 downbeat label mismatch: checker="V4/2(11)/V" vs engine="i79" ([C3, F#3, G3, Eb4, D5]) |
| 44 | `R14m` | `auto_00_C_minor_3` | `9.1.1` | Bar 9 downbeat label mismatch: checker="?{0,3,6,7}" vs engine="i" ([C3, F#3, G3, Eb4]) |
| 45 | `R14m` | `auto_00_C_minor_3` | `10.1.1` | Bar 10 downbeat label mismatch: checker="?{0,3,6,7}" vs engine="i" ([C3, F#3, G3, Eb4]) |
| 46 | `R14m` | `auto_00_C_minor_3` | `11.1.1` | Bar 11 downbeat label mismatch: checker="V9" vs engine="V7" ([G3, A3, B3, F4]) |
| 47 | `R14m` | `auto_00_C_minor_3` | `12.1.1` | Bar 12 downbeat label mismatch: checker="V4/2(11)/V" vs engine="i79" ([C3, F#3, G3, Eb4, D5]) |
| 48 | `R14m` | `auto_00_C_minor_3` | `13.1.1` | Bar 13 downbeat label mismatch: checker="?{0,3,6,7}" vs engine="i" ([C3, F#3, G3, Eb4]) |
| 49 | `R14u` | `auto_01_Db_major_1` | `3.1.1` | Unidentified pitch-class set [0, 3, 8, 10]: ?{0,3,8,10} ([Ab3, Bb3, Eb4, C5]) |
| 50 | `R14v` | `auto_01_Db_major_1` | `14.1.1` | Diminished/half-diminished 7th with added extension (9) is non-standard common-practice vocabulary: viiø9 ([C2, Bb3, F#4, Eb5, D6]) |
| 51 | `R14m` | `auto_01_Db_major_1` | `3.1.1` | Bar 3 downbeat label mismatch: checker="?{0,3,8,10}" vs engine="V7" ([Ab3, Bb3, Eb4, C5]) |
| 52 | `R14u` | `auto_01_Db_major_2` | `2.1.1` | Unidentified pitch-class set [0, 3, 8, 10]: ?{0,3,8,10} ([Ab3, Bb3, Eb4, C5]) |
| 53 | `R14v` | `auto_01_Db_major_2` | `3.1.1` | Diminished/half-diminished 7th with added extension (9) is non-standard common-practice vocabulary: viiø9 ([C3, Bb3, F#4, Eb5, D6]) |
| 54 | `R14m` | `auto_01_Db_major_2` | `2.1.1` | Bar 2 downbeat label mismatch: checker="?{0,3,8,10}" vs engine="V79" ([Ab3, Bb3, Eb4, C5]) |
| 55 | `R14u` | `auto_01_Db_major_3` | `4.1.1` | Unidentified pitch-class set [1, 3, 5]: ?{1,3,5} ([C#3, Eb3, F3, C#4]) |
| 56 | `R14u` | `auto_01_Db_major_3` | `5.1.1` | Unidentified pitch-class set [1, 4, 5]: ?{1,4,5} ([C#3, E3, F3, C#4]) |
| 57 | `R14u` | `auto_01_Db_major_3` | `6.1.1` | Unidentified pitch-class set [6, 8, 10]: ?{6,8,10} ([F#3, Ab3, Bb3, Bb4]) |
| 58 | `R14u` | `auto_01_Db_major_3` | `8.1.1` | Unidentified pitch-class set [1, 3, 5, 8]: ?{1,3,5,8} ([C#3, Eb3, Ab3, F4]) |
| 59 | `R14u` | `auto_01_Db_major_3` | `9.1.1` | Unidentified pitch-class set [1, 3, 5, 8]: ?{1,3,5,8} ([C#3, Eb3, Ab3, F4]) |
| 60 | `R14u` | `auto_01_Db_major_3` | `10.1.1` | Unidentified pitch-class set [1, 3, 5, 8]: ?{1,3,5,8} ([C#3, Eb3, Ab3, F4]) |
| 61 | `R14u` | `auto_01_Db_major_3` | `12.1.1` | Unidentified pitch-class set [1, 3, 5, 8]: ?{1,3,5,8} ([C#3, Eb3, Ab3, F4]) |
| 62 | `R14u` | `auto_01_Db_major_3` | `13.1.1` | Unidentified pitch-class set [1, 3, 5, 8]: ?{1,3,5,8} ([C#3, Eb3, Ab3, F4]) |
| 63 | `R14m` | `auto_01_Db_major_3` | `4.1.1` | Bar 4 downbeat label mismatch: checker="?{1,3,5}" vs engine="I79" ([C#3, Eb3, F3, C#4]) |
| 64 | `R14m` | `auto_01_Db_major_3` | `5.1.1` | Bar 5 downbeat label mismatch: checker="?{1,4,5}" vs engine="I" ([C#3, E3, F3, C#4]) |
| 65 | `R14m` | `auto_01_Db_major_3` | `6.1.1` | Bar 6 downbeat label mismatch: checker="?{6,8,10}" vs engine="IV" ([F#3, Ab3, Bb3, Bb4]) |
| 66 | `R14m` | `auto_01_Db_major_3` | `7.1.1` | Bar 7 downbeat label mismatch: checker="V9" vs engine="V7" ([Ab3, Bb3, C4, F#4]) |
| 67 | `R14m` | `auto_01_Db_major_3` | `8.1.1` | Bar 8 downbeat label mismatch: checker="?{1,3,5,8}" vs engine="I79" ([C#3, Eb3, Ab3, F4]) |
| 68 | `R14m` | `auto_01_Db_major_3` | `9.1.1` | Bar 9 downbeat label mismatch: checker="?{1,3,5,8}" vs engine="I" ([C#3, Eb3, Ab3, F4]) |
| 69 | `R14m` | `auto_01_Db_major_3` | `10.1.1` | Bar 10 downbeat label mismatch: checker="?{1,3,5,8}" vs engine="I" ([C#3, Eb3, Ab3, F4]) |
| 70 | `R14m` | `auto_01_Db_major_3` | `11.1.1` | Bar 11 downbeat label mismatch: checker="V9" vs engine="V7" ([Ab3, Bb3, C4, F#4]) |
| 71 | `R14m` | `auto_01_Db_major_3` | `12.1.1` | Bar 12 downbeat label mismatch: checker="?{1,3,5,8}" vs engine="I79" ([C#3, Eb3, Ab3, F4]) |
| 72 | `R14m` | `auto_01_Db_major_3` | `13.1.1` | Bar 13 downbeat label mismatch: checker="?{1,3,5,8}" vs engine="I" ([C#3, Eb3, Ab3, F4]) |
| 73 | `R14u` | `auto_01_Db_minor_1` | `3.1.1` | Unidentified pitch-class set [0, 3, 8, 10]: ?{0,3,8,10} ([Ab3, Bb3, Eb4, C5]) |
| 74 | `R14v` | `auto_01_Db_minor_1` | `14.1.1` | Diminished/half-diminished 7th with added extension (9) is non-standard common-practice vocabulary: vii°9 ([C2, A3, F#4, Eb5, D6]) |
| 75 | `R14m` | `auto_01_Db_minor_1` | `3.1.1` | Bar 3 downbeat label mismatch: checker="?{0,3,8,10}" vs engine="V7" ([Ab3, Bb3, Eb4, C5]) |
| 76 | `R14u` | `auto_01_Db_minor_2` | `2.1.1` | Unidentified pitch-class set [0, 3, 8, 9, 10]: ?{0,3,8,9,10} ([Ab3, Bb3, Eb4, C5, A5]) |
| 77 | `R14v` | `auto_01_Db_minor_2` | `3.1.1` | Diminished/half-diminished 7th with added extension (9) is non-standard common-practice vocabulary: vii°9 ([C3, A3, F#4, Eb5, D6]) |
| 78 | `R14m` | `auto_01_Db_minor_2` | `2.1.1` | Bar 2 downbeat label mismatch: checker="?{0,3,8,9,10}" vs engine="V79" ([Ab3, Bb3, Eb4, C5, A5]) |
| 79 | `R14u` | `auto_01_Db_minor_3` | `3.1.1` | Unidentified pitch-class set [0, 3, 8, 10]: ?{0,3,8,10} ([Ab2, Bb2, Eb3, C4]) |
| 80 | `R14u` | `auto_01_Db_minor_3` | `4.1.1` | Unidentified pitch-class set [1, 3, 4, 5]: ?{1,3,4,5} ([C#3, E3, F3, C#4, Eb4]) |
| 81 | `R14u` | `auto_01_Db_minor_3` | `5.1.1` | Unidentified pitch-class set [1, 4, 5]: ?{1,4,5} ([C#3, E3, F3, C#4]) |
| 82 | `R14u` | `auto_01_Db_minor_3` | `6.1.1` | Unidentified pitch-class set [6, 8, 9, 10]: ?{6,8,9,10} ([F#3, Ab3, Bb3, A4]) |
| 83 | `R14u` | `auto_01_Db_minor_3` | `9.1.1` | Unidentified pitch-class set [1, 4, 7, 8]: ?{1,4,7,8} ([C#3, G3, Ab3, E4]) |
| 84 | `R14u` | `auto_01_Db_minor_3` | `10.1.1` | Unidentified pitch-class set [1, 4, 7, 8]: ?{1,4,7,8} ([C#3, G3, Ab3, E4]) |
| 85 | `R14u` | `auto_01_Db_minor_3` | `13.1.1` | Unidentified pitch-class set [1, 4, 7, 8]: ?{1,4,7,8} ([C#3, G3, Ab3, E4]) |
| 86 | `R14m` | `auto_01_Db_minor_3` | `3.1.1` | Bar 3 downbeat label mismatch: checker="?{0,3,8,10}" vs engine="V7" ([Ab2, Bb2, Eb3, C4]) |
| 87 | `R14m` | `auto_01_Db_minor_3` | `4.1.1` | Bar 4 downbeat label mismatch: checker="?{1,3,4,5}" vs engine="i79" ([C#3, E3, F3, C#4, Eb4]) |
| 88 | `R14m` | `auto_01_Db_minor_3` | `5.1.1` | Bar 5 downbeat label mismatch: checker="?{1,4,5}" vs engine="i" ([C#3, E3, F3, C#4]) |
| 89 | `R14m` | `auto_01_Db_minor_3` | `6.1.1` | Bar 6 downbeat label mismatch: checker="?{6,8,9,10}" vs engine="iv" ([F#3, Ab3, Bb3, A4]) |
| 90 | `R14m` | `auto_01_Db_minor_3` | `7.1.1` | Bar 7 downbeat label mismatch: checker="V9" vs engine="V7" ([Ab3, Bb3, C4, F#4]) |
| 91 | `R14m` | `auto_01_Db_minor_3` | `8.1.1` | Bar 8 downbeat label mismatch: checker="V4/2(11)/V" vs engine="i79" ([C#3, G3, Ab3, E4, Eb5]) |
| 92 | `R14m` | `auto_01_Db_minor_3` | `9.1.1` | Bar 9 downbeat label mismatch: checker="?{1,4,7,8}" vs engine="i" ([C#3, G3, Ab3, E4]) |
| 93 | `R14m` | `auto_01_Db_minor_3` | `10.1.1` | Bar 10 downbeat label mismatch: checker="?{1,4,7,8}" vs engine="i" ([C#3, G3, Ab3, E4]) |
| 94 | `R14m` | `auto_01_Db_minor_3` | `11.1.1` | Bar 11 downbeat label mismatch: checker="V9" vs engine="V7" ([Ab3, Bb3, C4, F#4]) |
| 95 | `R14m` | `auto_01_Db_minor_3` | `12.1.1` | Bar 12 downbeat label mismatch: checker="V4/2(11)/V" vs engine="i79" ([C#3, G3, Ab3, E4, Eb5]) |
| 96 | `R14m` | `auto_01_Db_minor_3` | `13.1.1` | Bar 13 downbeat label mismatch: checker="?{1,4,7,8}" vs engine="i" ([C#3, G3, Ab3, E4]) |
| 97 | `R14u` | `auto_02_D_major_1` | `3.1.1` | Unidentified pitch-class set [1, 3, 4, 9]: ?{1,3,4,9} ([A3, Eb4, E4, C#5]) |
| 98 | `R14v` | `auto_02_D_major_1` | `14.1.1` | Diminished/half-diminished 7th with added extension (9) is non-standard common-practice vocabulary: viiø9 ([C#2, B3, G4, E5, Eb6]) |
| 99 | `R14m` | `auto_02_D_major_1` | `3.1.1` | Bar 3 downbeat label mismatch: checker="?{1,3,4,9}" vs engine="V7" ([A3, Eb4, E4, C#5]) |
| 100 | `R14v` | `auto_02_D_major_2` | `3.1.1` | Diminished/half-diminished 7th with added extension (9) is non-standard common-practice vocabulary: viiø9 ([C#3, B3, G4, E5, Eb6]) |
| 101 | `R14m` | `auto_02_D_major_2` | `2.1.1` | Bar 2 downbeat label mismatch: checker="V4/2(11)/ii" vs engine="V79" ([A3, Eb4, E4, C#5, B5]) |
| 102 | `R14u` | `auto_02_D_major_3` | `4.1.1` | Unidentified pitch-class set [2, 4, 6]: ?{2,4,6} ([D3, E3, F#3, D4]) |
| 103 | `R14u` | `auto_02_D_major_3` | `5.1.1` | Unidentified pitch-class set [2, 5, 6]: ?{2,5,6} ([D3, F3, F#3, D4]) |
| 104 | `R14u` | `auto_02_D_major_3` | `6.1.1` | Unidentified pitch-class set [7, 9, 11]: ?{7,9,11} ([G3, A3, B3, B4]) |
| 105 | `R14u` | `auto_02_D_major_3` | `8.1.1` | Unidentified pitch-class set [2, 4, 6, 9]: ?{2,4,6,9} ([D3, E3, A3, F#4]) |
| 106 | `R14u` | `auto_02_D_major_3` | `9.1.1` | Unidentified pitch-class set [2, 4, 6, 9]: ?{2,4,6,9} ([D3, E3, A3, F#4]) |
| 107 | `R14u` | `auto_02_D_major_3` | `10.1.1` | Unidentified pitch-class set [2, 4, 6, 9]: ?{2,4,6,9} ([D3, E3, A3, F#4]) |
| 108 | `R14u` | `auto_02_D_major_3` | `12.1.1` | Unidentified pitch-class set [2, 4, 6, 9]: ?{2,4,6,9} ([D3, E3, A3, F#4]) |
| 109 | `R14u` | `auto_02_D_major_3` | `13.1.1` | Unidentified pitch-class set [2, 4, 6, 9]: ?{2,4,6,9} ([D3, E3, A3, F#4]) |
| 110 | `R14m` | `auto_02_D_major_3` | `4.1.1` | Bar 4 downbeat label mismatch: checker="?{2,4,6}" vs engine="I79" ([D3, E3, F#3, D4]) |
| 111 | `R14m` | `auto_02_D_major_3` | `5.1.1` | Bar 5 downbeat label mismatch: checker="?{2,5,6}" vs engine="I" ([D3, F3, F#3, D4]) |
| 112 | `R14m` | `auto_02_D_major_3` | `6.1.1` | Bar 6 downbeat label mismatch: checker="?{7,9,11}" vs engine="IV" ([G3, A3, B3, B4]) |
| 113 | `R14m` | `auto_02_D_major_3` | `7.1.1` | Bar 7 downbeat label mismatch: checker="V9" vs engine="V7" ([A3, B3, C#4, G4]) |
| 114 | `R14m` | `auto_02_D_major_3` | `8.1.1` | Bar 8 downbeat label mismatch: checker="?{2,4,6,9}" vs engine="I79" ([D3, E3, A3, F#4]) |
| 115 | `R14m` | `auto_02_D_major_3` | `9.1.1` | Bar 9 downbeat label mismatch: checker="?{2,4,6,9}" vs engine="I" ([D3, E3, A3, F#4]) |
| 116 | `R14m` | `auto_02_D_major_3` | `10.1.1` | Bar 10 downbeat label mismatch: checker="?{2,4,6,9}" vs engine="I" ([D3, E3, A3, F#4]) |
| 117 | `R14m` | `auto_02_D_major_3` | `11.1.1` | Bar 11 downbeat label mismatch: checker="V9" vs engine="V7" ([A3, B3, C#4, G4]) |
| 118 | `R14m` | `auto_02_D_major_3` | `12.1.1` | Bar 12 downbeat label mismatch: checker="?{2,4,6,9}" vs engine="I79" ([D3, E3, A3, F#4]) |
| 119 | `R14m` | `auto_02_D_major_3` | `13.1.1` | Bar 13 downbeat label mismatch: checker="?{2,4,6,9}" vs engine="I" ([D3, E3, A3, F#4]) |
| 120 | `R14u` | `auto_02_D_minor_1` | `3.1.1` | Unidentified pitch-class set [1, 3, 4, 9]: ?{1,3,4,9} ([A3, Eb4, E4, C#5]) |

*(Showing 120 of 429 R14m/u/v entries; full list in `theory_report.json`.)*

### 6.1 SMF Track 1 vs Tracks 2–5 SATB Stem Mismatches (`2` bars)
| # | Piece | Pos | Detail |
| ---: | :--- | :--- | :--- |
| 1 | `scenario_crossbar` | `3.1.1` | Bar 3 SMF Track 1 vs Tracks 2–5 mismatch at downbeat: Track 1=[] vs SATB tracks=[G2, F3, B3, D4] |
| 2 | `scenario_crossbar` | `4.1.1` | Bar 4 SMF Track 1 vs Tracks 2–5 mismatch at downbeat: Track 1=[G2, F3, B3, D4] vs SATB tracks=[C3, Eb3, G3, C4] |

## 7. Engine Bugs & Conservatory Findings (Plain-Language Summary)

1. **Unaudited Extension-Voice Parallels (`R1` = `39` total; `0` in `COMPOSE_AUTO`, `39` in planing/romantic presets):** The voicing solver sorts first, then audits parallels on `notes[0..3]` only — extension voices 5/6 are never checked, and the fallback extension placement can land inside the SATB span so voice indices shift after sorting (e.g. `auto_04_E_minor_2` `[T, V5]: C4/G5 -> B3/F#5`, `auto_08_Ab_major_2` `[A, S]: Bb4/F5 -> C5/G5`). The repo test helper also checks only 4 voices, and `parallelClean` is reported but not enforced.
2. **Unlabeled Altered/Cluster Pitch Sets & Displaced 7ths (`R14m` = `225`, `R14u` = `160`):** High dissonance modulation injects chromatic alteration/extension tones into non-dominant chords without updating the Roman numeral — producing split-3rd clusters like `[C3, Eb3, E3, E4]` labeled plain `"I"` (`auto_00_C_major_3` Bar 5) and `[F3, G3, A3, F4]` (no 5th) labeled `"IV"` (Bar 6), or dropping the chordal 7th `F` for `A` on `[G3, A3, D4, B4]` while still labeling the bar `"V7"` (`auto_00_C_major_1` Bar 3).
3. **Doubled Chordal 7ths (`R11:V` = `12`) & Non-Dominant 7th / `vii°` Resolution Leaks (`R7` = `306`, `R6` = `14`, `R9` = `0` in `AUTO`):** Non-dominant 7ths (`IVmaj7`, `iv7`, `Imaj7`) occasionally omit the 5th and double the 7th (`[Bb2, D4, A4, A5]` in `auto_05_F_major_1`), and do not enforce downward-step 7th resolution (`R7`). On `vii° -> V` (`auto_01_Db_minor_1` Bar 15), Soprano leaps an augmented 2nd `A5 -> C6` (`R9`) because the aug-2nd guard only checked `V7` exits, and Bass `^7` on `vii°7 -> I7` drops an octave `B2 -> C2` instead of `+1` (`R6`).
4. **Unchecked Counterpoint Rules in Voicing Solver (`R2` = `20`, `R3` = `13`, `R4` = `137`, `R5` = `35`):** The solver has no cost terms for adjacent-voice overlap (`R4`), contrary 5ths/8ves (`R2`, e.g. `G2/D4 -> C2/G4`), outer-voice hidden 5ths/8ves (`R3`), or upper-voice `<= 12 st` chorale spacing (`R5`, triggered when default `spread = 0.60` targets wide ~22-semitone piano voicings).
5. **Roman Numeral Spelling & `vii°79` Vocabulary (`R14s` = `237`, `R14v` = `44`):** Engine labels major-7th chords as `I7`/`IV7` instead of `Imaj7`/`IVmaj7`, minor half-diminished `iiø7` as `ii°7`, ninth chords as `V79`/`I79` instead of `V9`/`Imaj9`, and generates non-standard `vii°79` (`vii°7`/`viiø7` + added 9th).
6. **Mid-Bar Pre-Chord Silence Gap (`R13`) & Tonic Camping (`R12`):** In `scenario_crossbar`, placing `V7` at `3.4` marks Bar 3 as written so `COMPOSE_AUTO` leaves `3.1–3.3` completely silent (`[27, 44)` = `17` sixteenths after Bar 2's `11/16` gate). Across `72` `AUTO` runs, tonic appears on `39.8%` of downbeats (up to `62.5%`, `5/8` bars) with `35` consecutive identical downbeats.
7. **SMF Track 2–5 SATB Stem Desync (`INFO:export-mismatch` = `2`):** Tracks 2–5 write one bar-aligned chord from `voicingMidi` and ignore sub-bar/cross-bar `noteEvents`, playing `V7` on `3.1` (while Track 1 is silent until `3.4`) and `i` on `4.1` (while Track 1 is still sustaining `V7` until `4.2`).
