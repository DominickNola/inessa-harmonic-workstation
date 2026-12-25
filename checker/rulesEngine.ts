import { identifyChord, normalizeChordLabel } from './chordIdentifier';
import { midiToName, sixteenthsToBarBeatSix } from './midiParser';
import type {
  ChordIdResult,
  Finding,
  KeySpec,
  PhraseVarietyMetric,
  PieceAnalysis,
  Sonority,
  TimedNote,
} from './types';

function roundSix(v: number): number {
  return Math.round(v * 1000) / 1000;
}

function pcOf(midi: number): number {
  return ((midi % 12) + 12) % 12;
}

/** R14s spelling-equivalence on normalized labels: Imaj7≡I7, iiø7≡ii°7, V79≡V9 (quality/naming conventions only). */
function spellingCanon(norm: string): string {
  return norm.replace(/\/o/g, 'o').replace(/maj/g, '').replace(/7(?=9|11|13)/g, '');
}

function voiceLabelsForCount(count: number): readonly string[] {
  if (count === 4) return ['B', 'T', 'A', 'S'];
  if (count === 5) return ['B', 'T', 'A', 'S', 'V5'];
  if (count >= 6) return ['B', 'T', 'A', 'S', 'V5', 'V6'];
  if (count === 3) return ['B', 'M', 'S'];
  if (count === 2) return ['B', 'S'];
  return ['B'];
}

function arraysEqual(a: readonly number[], b: readonly number[]): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    if (a[i] !== b[i]) return false;
  }
  return true;
}

/**
 * Section 5.4 Segmentation: maximal time spans where the set of sounding Ch 1 pitches is constant and non-empty.
 */
export function segmentSonorities(notes: readonly TimedNote[]): Sonority[] {
  if (notes.length === 0) return [];

  const rawPoints: number[] = [];
  for (let i = 0; i < notes.length; i++) {
    rawPoints.push(roundSix(notes[i].startSix), roundSix(notes[i].endSix));
  }
  rawPoints.sort((a, b) => a - b);

  const points: number[] = [];
  for (let i = 0; i < rawPoints.length; i++) {
    if (points.length === 0 || rawPoints[i] - points[points.length - 1] > 1e-4) {
      points.push(rawPoints[i]);
    }
  }

  const rawSpans: { start: number; end: number; pitches: number[] }[] = [];
  for (let i = 0; i < points.length - 1; i++) {
    const t0 = points[i];
    const t1 = points[i + 1];
    if (t1 - t0 <= 1e-4) continue;
    const mid = (t0 + t1) * 0.5;
    const pitchSet = new Set<number>();
    for (let k = 0; k < notes.length; k++) {
      const n = notes[k];
      if (n.startSix <= mid && n.endSix >= mid) {
        pitchSet.add(n.midi);
      }
    }
    if (pitchSet.size === 0) continue;
    const sorted = Array.from(pitchSet).sort((a, b) => a - b);
    const last = rawSpans[rawSpans.length - 1];
    if (last && Math.abs(last.end - t0) <= 1e-4 && arraysEqual(last.pitches, sorted)) {
      last.end = t1;
    } else {
      rawSpans.push({ start: t0, end: t1, pitches: sorted });
    }
  }

  return rawSpans.map((sp, idx) => ({
    index: idx,
    startSix: roundSix(sp.start),
    endSix: roundSix(sp.end),
    notes: sp.pitches,
  }));
}

export interface AnalyzePieceParams {
  readonly pieceId: string;
  readonly scenario: string;
  readonly key: KeySpec;
  readonly ch1Notes: readonly TimedNote[];
  readonly satbVoiceNotes?: readonly (readonly TimedNote[])[];
  readonly r15Overlaps?: readonly Finding[];
  readonly engineRomanPerBar?: readonly string[];
  readonly checkTransitions?: boolean;
  readonly totalBarsHint?: number;
}

export function analyzePiece(params: AnalyzePieceParams): PieceAnalysis {
  const {
    pieceId,
    scenario,
    key,
    ch1Notes,
    satbVoiceNotes,
    r15Overlaps = [],
    engineRomanPerBar,
    checkTransitions = true,
  } = params;

  const sonorities = segmentSonorities(ch1Notes);
  const chordIds: ChordIdResult[] = sonorities.map((s) => identifyChord(s.notes, key));
  const findings: Finding[] = [...r15Overlaps];

  const ltPc = (key.tonicPc + 11) % 12;
  const fifthDegPc = (key.tonicPc + 7) % 12;
  const b6Pc = (key.tonicPc + 8) % 12;

  // 1. Single-Sonority Rules (R5, R5b, R8, R11) & R14 Non-Standard Vocabulary
  for (let i = 0; i < sonorities.length; i++) {
    const son = sonorities[i];
    const cid = chordIds[i];
    const labels = voiceLabelsForCount(son.notes.length);
    const posStr = sixteenthsToBarBeatSix(son.startSix);

    // R5: Spacing (S-A > 12 or A-T > 12; B-T exempt)
    if (son.notes.length >= 4) {
      if (son.notes[2] - son.notes[1] > 12) {
        findings.push({
          rule: 'R5',
          severity: 'V',
          at: i,
          barBeatSix: posStr,
          voices: ['T', 'A'],
          checkerChord: cid.label,
          detail: `Spacing A–T = ${son.notes[2] - son.notes[1]} semitones (> 12): ${midiToName(son.notes[1])}–${midiToName(son.notes[2])}`,
        });
      }
      if (son.notes[3] - son.notes[2] > 12) {
        findings.push({
          rule: 'R5',
          severity: 'V',
          at: i,
          barBeatSix: posStr,
          voices: ['A', 'S'],
          checkerChord: cid.label,
          detail: `Spacing S–A = ${son.notes[3] - son.notes[2]} semitones (> 12): ${midiToName(son.notes[2])}–${midiToName(son.notes[3])}`,
        });
      }

      // R5b: Range (B 40-60, T 48-67, A 55-74, S 60-79)
      const ranges: readonly [string, number, number][] = [
        ['B', 40, 60],
        ['T', 48, 67],
        ['A', 55, 74],
        ['S', 60, 79],
      ];
      for (let v = 0; v < 4; v++) {
        const [vName, lo, hi] = ranges[v];
        const p = son.notes[v];
        if (p < lo || p > hi) {
          findings.push({
            rule: 'R5b',
            severity: 'W',
            at: i,
            barBeatSix: posStr,
            voices: [vName],
            checkerChord: cid.label,
            detail: `${vName} pitch ${midiToName(p)} (${p}) outside vocal range [${lo}..${hi}]`,
          });
        }
      }
    }

    // R8: Doubled leading tone (^7 in >= 2 voices of a dominant-function sonority)
    if (cid.isDominantFunction) {
      const ltHolders: string[] = [];
      for (let v = 0; v < son.notes.length; v++) {
        if (pcOf(son.notes[v]) === ltPc) {
          ltHolders.push(labels[v] ?? `V${v + 1}`);
        }
      }
      if (ltHolders.length >= 2) {
        findings.push({
          rule: 'R8',
          severity: 'V',
          at: i,
          barBeatSix: posStr,
          voices: ltHolders,
          checkerChord: cid.label,
          detail: `Doubled leading tone (^7) in [${ltHolders.join(', ')}] on ${cid.label}`,
        });
      }
    }

    // R11: Completeness & Doubling
    if (!cid.isAugSixth && cid.quality !== 'unknown') {
      const hasThird =
        !cid.missingThird &&
        (cid.thirdPc === null || son.notes.some((n) => pcOf(n) === cid.thirdPc));
      if (!hasThird) {
        findings.push({
          rule: 'R11',
          severity: 'V',
          at: i,
          barBeatSix: posStr,
          voices: [],
          checkerChord: cid.label,
          detail: `Chord ${cid.label} is missing its 3rd ([${son.notes.map(midiToName).join(', ')}])`,
        });
      }
      if (cid.seventhPc !== null) {
        const sevHolders: string[] = [];
        for (let v = 0; v < son.notes.length; v++) {
          if (pcOf(son.notes[v]) === cid.seventhPc) {
            sevHolders.push(labels[v] ?? `V${v + 1}`);
          }
        }
        if (sevHolders.length >= 2) {
          findings.push({
            rule: 'R11',
            severity: 'V',
            at: i,
            barBeatSix: posStr,
            voices: sevHolders,
            checkerChord: cid.label,
            detail: `Doubled chordal 7th in [${sevHolders.join(', ')}] on ${cid.label}`,
          });
        }
      } else if (hasThird && cid.inversion === 0 && cid.rootPc !== null && son.notes.length === 4) {
        const rootCount = son.notes.filter((n) => pcOf(n) === cid.rootPc).length;
        if (rootCount < 2) {
          findings.push({
            rule: 'R11',
            severity: 'I',
            at: i,
            barBeatSix: posStr,
            checkerChord: cid.label,
            detail: `Root-position triad ${cid.label} doubles non-root ([${son.notes.map(midiToName).join(', ')}])`,
          });
        }
      }
    }

    // R14u (unidentified pitch-class set) / R14v (identified but non-standard vocabulary), anywhere in piece
    if (cid.nonStandardVocab) {
      findings.push({
        rule: cid.label.startsWith('?') ? 'R14u' : 'R14v',
        severity: 'W',
        at: i,
        barBeatSix: posStr,
        checkerChord: cid.label,
        detail: `${cid.vocabReason ?? 'Non-standard vocabulary'}: ${cid.label} ([${son.notes.map(midiToName).join(', ')}])`,
      });
    }
  }

  // 2. R13 Silence Gaps & Transition Rules (R1, R1b, R2, R3, R4, R6, R7, R9, R9b, R10)
  let transitionsEvaluated = 0;

  for (let i = 0; i < sonorities.length - 1; i++) {
    const prev = sonorities[i];
    const next = sonorities[i + 1];
    const prevCid = chordIds[i];
    const nextCid = chordIds[i + 1];
    const gap = roundSix(next.startSix - prev.endSix);

    if (gap > 1e-4) {
      // R13a gate breath: short (< half bar) gap that ends exactly on a barline (next chord on the downbeat).
      const isGateBreath = next.startSix % 16 === 0 && gap < 8;
      findings.push({
        rule: isGateBreath ? 'R13a' : 'R13',
        severity: isGateBreath ? 'I' : 'V',
        from: prev.endSix,
        to: next.startSix,
        barBeatSix: sixteenthsToBarBeatSix(prev.endSix),
        detail: `Interior silence gap [${prev.endSix}, ${next.startSix}) (${gap} sixteenths) from ${sixteenthsToBarBeatSix(prev.endSix)} to ${sixteenthsToBarBeatSix(next.startSix)}`,
      });
    }

    // Silences >= 16 sixteenths break the voice-leading chain (Section 5.4.4)
    if (!checkTransitions || gap >= 16 - 1e-4) continue;
    transitionsEvaluated++;

    const n1 = prev.notes.length;
    const n2 = next.notes.length;
    const posStr = sixteenthsToBarBeatSix(next.startSix);

    const checkPairRules = (
      pLow: number,
      pHigh: number,
      nLow: number,
      nHigh: number,
      vLowName: string,
      vHighName: string,
      includesBass: boolean,
      isOuterPair: boolean
    ): void => {
      const dLow = nLow - pLow;
      const dHigh = nHigh - pHigh;
      const prevIc = Math.abs(pHigh - pLow) % 12;
      const nextIc = Math.abs(nHigh - nLow) % 12;
      const sameDir = dLow * dHigh > 0;
      const oppDir = dLow * dHigh < 0;

      let isR1 = false;
      // R1: Parallel perfects (7->7 or 0->0 in same direction)
      if (sameDir && ((prevIc === 7 && nextIc === 7) || (prevIc === 0 && nextIc === 0))) {
        isR1 = true;
        const kind = nextIc === 7 ? 'P5' : 'P8/P1';
        findings.push({
          rule: 'R1',
          severity: 'V',
          at: i + 1,
          barBeatSix: posStr,
          voices: [vLowName, vHighName],
          checkerChord: `${prevCid.label} -> ${nextCid.label}`,
          detail: `Parallel ${kind} in [${vLowName}, ${vHighName}]: ${midiToName(pLow)}/${midiToName(pHigh)} -> ${midiToName(nLow)}/${midiToName(nHigh)}`,
        });
      }

      // R1b: Unequal fifths (d5 class 6 -> P5 class 7 in same direction involving Bass)
      if (includesBass && sameDir && prevIc === 6 && nextIc === 7) {
        findings.push({
          rule: 'R1b',
          severity: 'W',
          at: i + 1,
          barBeatSix: posStr,
          voices: [vLowName, vHighName],
          checkerChord: `${prevCid.label} -> ${nextCid.label}`,
          detail: `Unequal 5ths (d5 -> P5) involving Bass in [${vLowName}, ${vHighName}]: ${midiToName(pLow)}/${midiToName(pHigh)} -> ${midiToName(nLow)}/${midiToName(nHigh)}`,
        });
      }

      // R2: Contrary perfects (7->7 or 0->0 in opposite directions, both move)
      if (oppDir && ((prevIc === 7 && nextIc === 7) || (prevIc === 0 && nextIc === 0))) {
        const kind = nextIc === 7 ? 'P5' : 'P8';
        findings.push({
          rule: 'R2',
          severity: 'V',
          at: i + 1,
          barBeatSix: posStr,
          voices: [vLowName, vHighName],
          checkerChord: `${prevCid.label} -> ${nextCid.label}`,
          detail: `Contrary ${kind} in [${vLowName}, ${vHighName}]: ${midiToName(pLow)}/${midiToName(pHigh)} -> ${midiToName(nLow)}/${midiToName(nHigh)}`,
        });
      }

      // R3: Hidden (direct) 5th/8ve, outer voices only: same direction into class 7 or 0, |dS| > 2, not R1
      if (isOuterPair && !isR1 && sameDir && (nextIc === 7 || nextIc === 0) && Math.abs(dHigh) > 2) {
        const kind = nextIc === 7 ? '5th' : '8ve';
        findings.push({
          rule: 'R3',
          severity: 'V',
          at: i + 1,
          barBeatSix: posStr,
          voices: ['B', 'S'],
          checkerChord: `${prevCid.label} -> ${nextCid.label}`,
          detail: `Hidden (direct) ${kind} in outer voices [B, S]: ${midiToName(pLow)}/${midiToName(pHigh)} -> ${midiToName(nLow)}/${midiToName(nHigh)} (S leaps ${dHigh > 0 ? '+' : ''}${dHigh})`,
        });
      }
    };

    const fullVoiceMatch = n1 === 4 && n2 === 4 || (n1 >= 5 && n1 <= 6 && n1 === n2);

    if (fullVoiceMatch) {
      const vLabels = voiceLabelsForCount(n1);
      for (let a = 0; a < n1; a++) {
        for (let b = a + 1; b < n1; b++) {
          checkPairRules(
            prev.notes[a],
            prev.notes[b],
            next.notes[a],
            next.notes[b],
            vLabels[a] ?? `V${a + 1}`,
            vLabels[b] ?? `V${b + 1}`,
            a === 0,
            a === 0 && b === n1 - 1
          );
        }
      }
      // R4: Overlap on adjacent pairs only
      for (let v = 0; v < n1 - 1; v++) {
        const lowOverHigh = next.notes[v] > prev.notes[v + 1];
        const highUnderLow = next.notes[v + 1] < prev.notes[v];
        if (lowOverHigh || highUnderLow) {
          const lowName = vLabels[v] ?? `V${v + 1}`;
          const highName = vLabels[v + 1] ?? `V${v + 2}`;
          findings.push({
            rule: 'R4',
            severity: 'V',
            at: i + 1,
            barBeatSix: posStr,
            voices: [lowName, highName],
            checkerChord: `${prevCid.label} -> ${nextCid.label}`,
            detail: lowOverHigh
              ? `Voice overlap [${lowName}, ${highName}]: ${lowName} moves to ${midiToName(next.notes[v])} above previous ${highName} ${midiToName(prev.notes[v + 1])}`
              : `Voice overlap [${lowName}, ${highName}]: ${highName} moves to ${midiToName(next.notes[v + 1])} below previous ${lowName} ${midiToName(prev.notes[v])}`,
          });
        }
      }
    } else {
      if ((n1 >= 5 || n2 >= 5) && n1 !== n2) {
        findings.push({
          rule: 'INFO',
          severity: 'I',
          at: i + 1,
          barBeatSix: posStr,
          tag: 'texture-change',
          checkerChord: `${prevCid.label} -> ${nextCid.label}`,
          detail: `Texture change ${n1} -> ${n2} voices at ${posStr}`,
        });
      }
      if (n1 >= 2 && n2 >= 2) {
        checkPairRules(
          prev.notes[0],
          prev.notes[n1 - 1],
          next.notes[0],
          next.notes[n2 - 1],
          'B',
          'S',
          true,
          true
        );
      }
    }

    // Tracked single-voice pairs between prev and next for R6, R7, R9, R9b, R10
    const prevLabels = voiceLabelsForCount(n1);
    const trackedVoices: { prevIdx: number; nextIdx: number; vName: string; isInner: boolean }[] = [];
    if (n1 === n2) {
      for (let v = 0; v < n1; v++) {
        trackedVoices.push({
          prevIdx: v,
          nextIdx: v,
          vName: prevLabels[v] ?? `V${v + 1}`,
          isInner: v > 0 && v < n1 - 1,
        });
      }
    } else if (n1 >= 4 && n2 >= 4) {
      const common = Math.min(n1, n2);
      for (let v = 0; v < common; v++) {
        trackedVoices.push({
          prevIdx: v,
          nextIdx: v,
          vName: prevLabels[v] ?? `V${v + 1}`,
          isInner: v === 1 || v === 2,
        });
      }
    } else if (n1 >= 2 && n2 >= 2) {
      trackedVoices.push({ prevIdx: 0, nextIdx: 0, vName: 'B', isInner: false });
      trackedVoices.push({ prevIdx: n1 - 1, nextIdx: n2 - 1, vName: 'S', isInner: false });
    }

    // R6: Leading-tone resolution on Dominant -> I/i or VI/vi
    if (prevCid.isDominantFunction && (nextCid.isTonicChord || nextCid.isSubmediantChord)) {
      for (let v = 0; v < n1; v++) {
        const pNote = prev.notes[v];
        if (pcOf(pNote) !== ltPc) continue;
        const mapped = trackedVoices.find((tv) => tv.prevIdx === v);
        const nIdx = mapped ? mapped.nextIdx : Math.min(v, n2 - 1);
        const vName = mapped ? mapped.vName : prevLabels[v] ?? `V${v + 1}`;
        const isInner = mapped ? mapped.isInner : v > 0 && v < n1 - 1;
        const nNote = next.notes[nIdx];

        if (nNote - pNote === 1) {
          // Clean ^7 -> ^1 resolution!
        } else if (nextCid.isTonicChord && isInner && pcOf(nNote) === fifthDegPc) {
          findings.push({
            rule: 'INFO',
            severity: 'I',
            at: i + 1,
            barBeatSix: posStr,
            voices: [vName],
            tag: 'frustrated-LT',
            checkerChord: `${prevCid.label} -> ${nextCid.label}`,
            detail: `Frustrated inner-voice leading tone in ${vName}: ${midiToName(pNote)} -> ${midiToName(nNote)} (^7 -> ^5)`,
          });
        } else {
          findings.push({
            rule: 'R6',
            severity: 'V',
            at: i + 1,
            barBeatSix: posStr,
            voices: [vName],
            checkerChord: `${prevCid.label} -> ${nextCid.label}`,
            detail: `Unresolved leading tone (^7) in ${vName} on ${prevCid.label} -> ${nextCid.label}: ${midiToName(pNote)} -> ${midiToName(nNote)}`,
          });
        }
      }
    }

    // R7: Chordal 7th resolution (must step down 1-2 semitones, or stay stationary only if same root)
    if (prevCid.seventhPc !== null) {
      for (let v = 0; v < n1; v++) {
        const pNote = prev.notes[v];
        if (pcOf(pNote) !== prevCid.seventhPc) continue;
        const mapped = trackedVoices.find((tv) => tv.prevIdx === v);
        const nIdx = mapped ? mapped.nextIdx : Math.min(v, n2 - 1);
        const vName = mapped ? mapped.vName : prevLabels[v] ?? `V${v + 1}`;
        const nNote = next.notes[nIdx];
        const delta = nNote - pNote;
        const sameRoot = prevCid.rootPc !== null && prevCid.rootPc === nextCid.rootPc;

        if (delta === -1 || delta === -2 || (delta === 0 && sameRoot)) {
          // Valid chordal 7th resolution or prolongation
        } else {
          findings.push({
            rule: 'R7',
            severity: 'V',
            at: i + 1,
            barBeatSix: posStr,
            voices: [vName],
            checkerChord: `${prevCid.label} -> ${nextCid.label}`,
            detail: `Unresolved chordal 7th in ${vName} on ${prevCid.label} -> ${nextCid.label}: ${midiToName(pNote)} -> ${midiToName(nNote)} (delta ${delta >= 0 ? '+' : ''}${delta})`,
          });
        }
      }
    }

    // R9 (aug 2nd in minor), R9b (melodic tritone), R10 (leaps)
    for (const tv of trackedVoices) {
      const pNote = prev.notes[tv.prevIdx];
      const nNote = next.notes[tv.nextIdx];
      const dist = Math.abs(nNote - pNote);
      const pPc = pcOf(pNote);
      const nPc = pcOf(nNote);

      if (
        key.mode === 'minor' &&
        dist === 3 &&
        ((pPc === b6Pc && nPc === ltPc) || (pPc === ltPc && nPc === b6Pc))
      ) {
        findings.push({
          rule: 'R9',
          severity: 'V',
          at: i + 1,
          barBeatSix: posStr,
          voices: [tv.vName],
          checkerChord: `${prevCid.label} -> ${nextCid.label}`,
          detail: `Melodic augmented 2nd in ${tv.vName}: ${midiToName(pNote)} -> ${midiToName(nNote)}`,
        });
      }

      if (dist === 6) {
        findings.push({
          rule: 'R9b',
          severity: 'W',
          at: i + 1,
          barBeatSix: posStr,
          voices: [tv.vName],
          checkerChord: `${prevCid.label} -> ${nextCid.label}`,
          detail: `Melodic tritone (6 semitones) in ${tv.vName}: ${midiToName(pNote)} -> ${midiToName(nNote)}`,
        });
      }

      if (dist > 12) {
        findings.push({
          rule: 'R10',
          severity: 'V',
          at: i + 1,
          barBeatSix: posStr,
          voices: [tv.vName],
          checkerChord: `${prevCid.label} -> ${nextCid.label}`,
          detail: `Voice leap > octave (${dist} semitones) in ${tv.vName}: ${midiToName(pNote)} -> ${midiToName(nNote)}`,
        });
      } else if (tv.isInner && dist > 7) {
        findings.push({
          rule: 'R10',
          severity: 'W',
          at: i + 1,
          barBeatSix: posStr,
          voices: [tv.vName],
          checkerChord: `${prevCid.label} -> ${nextCid.label}`,
          detail: `Inner-voice leap > P5 (${dist} semitones) in ${tv.vName}: ${midiToName(pNote)} -> ${midiToName(nNote)}`,
        });
      }
    }
  }

  // 3. Bar-Downbeat Metrics: R12 (Harmonic variety), R14 (Label agreement), and 5.8 (Track 2-5 export mismatch)
  const maxEndSix = sonorities.length > 0 ? sonorities[sonorities.length - 1].endSix : 0;
  const numBars =
    params.totalBarsHint ??
    (engineRomanPerBar ? engineRomanPerBar.length : Math.max(1, Math.ceil(maxEndSix / 16)));

  const chordHistogram: Record<string, number> = {};
  for (const cid of chordIds) {
    chordHistogram[cid.label] = (chordHistogram[cid.label] ?? 0) + 1;
  }

  const downbeatSons: ( { son: Sonority; cid: ChordIdResult } | null )[] = [];
  for (let b = 0; b < numBars; b++) {
    const downbeatSix = b * 16;
    let foundIdx = -1;
    for (let s = 0; s < sonorities.length; s++) {
      if (sonorities[s].startSix <= downbeatSix + 1e-4 && sonorities[s].endSix > downbeatSix + 1e-4) {
        foundIdx = s;
        break;
      }
    }
    const entry = foundIdx >= 0 ? { son: sonorities[foundIdx], cid: chordIds[foundIdx] } : null;
    downbeatSons.push(entry);

    // R14: Checker ID vs engineRomanPerBar on each bar's downbeat sonority
    if (engineRomanPerBar && b < engineRomanPerBar.length) {
      const engRaw = engineRomanPerBar[b] ?? '';
      const engNorm = normalizeChordLabel(engRaw);
      const chkRaw = entry ? entry.cid.label : 'REST';
      const chkNorm = entry ? entry.cid.normalizedLabel : 'REST';
      const engIsEmpty = engNorm === '' || engNorm === '—' || engNorm === '-' || engNorm === 'REST';

      if ((entry === null && !engIsEmpty) || (entry !== null && chkNorm !== engNorm)) {
        const pitchStr = entry ? entry.son.notes.map(midiToName).join(', ') : 'silence';
        const spellingOnly = entry !== null && spellingCanon(chkNorm) === spellingCanon(engNorm);
        findings.push({
          rule: spellingOnly ? 'R14s' : 'R14m',
          severity: spellingOnly ? 'I' : 'W',
          barBeatSix: `${b + 1}.1.1`,
          checkerChord: chkRaw,
          engineChord: engRaw || 'REST',
          detail: `Bar ${b + 1} downbeat ${spellingOnly ? 'spelling difference' : 'label mismatch'}: checker="${chkRaw}" vs engine="${engRaw || 'REST'}" ([${pitchStr}])`,
        });
      }
    }

    // Section 5.8 Known Issue: Compare Track 1 downbeat sonority against Tracks 2-5 (SATB stems)
    if (satbVoiceNotes && satbVoiceNotes.length === 4) {
      const stemPitches: number[] = [];
      for (let v = 0; v < 4; v++) {
        const vNotes = satbVoiceNotes[v];
        for (let k = 0; k < vNotes.length; k++) {
          if (vNotes[k].startSix <= downbeatSix + 1e-4 && vNotes[k].endSix > downbeatSix + 1e-4) {
            stemPitches.push(vNotes[k].midi);
          }
        }
      }
      const uniqueStem = Array.from(new Set(stemPitches)).sort((a, b2) => a - b2);
      const trk1Bottom4 = entry ? entry.son.notes.slice(0, Math.min(4, entry.son.notes.length)) : [];
      if (!arraysEqual(uniqueStem, trk1Bottom4)) {
        findings.push({
          rule: 'INFO',
          severity: 'I',
          barBeatSix: `${b + 1}.1.1`,
          tag: 'export-mismatch',
          detail: `Bar ${b + 1} SMF Track 1 vs Tracks 2–5 mismatch at downbeat: Track 1=[${trk1Bottom4.map(midiToName).join(', ')}] vs SATB tracks=[${uniqueStem.map(midiToName).join(', ')}]`,
        });
      }
    }
  }

  // R12: Per 8-bar phrase metrics
  const phraseMetrics: PhraseVarietyMetric[] = [];
  for (let pStart = 0; pStart < numBars; pStart += 8) {
    const pEnd = Math.min(numBars, pStart + 8);
    const len = pEnd - pStart;
    if (len <= 0) continue;
    let tonicCount = 0;
    let consecSame = 0;
    for (let b = pStart; b < pEnd; b++) {
      const cur = downbeatSons[b];
      if (cur?.cid.isTonicChord) tonicCount++;
      if (b > pStart) {
        const prev = downbeatSons[b - 1];
        if (
          cur &&
          prev &&
          cur.cid.rootPc !== null &&
          cur.cid.rootPc === prev.cid.rootPc &&
          cur.cid.quality === prev.cid.quality &&
          cur.cid.inversion === prev.cid.inversion
        ) {
          consecSame++;
        }
      }
    }
    phraseMetrics.push({
      phraseIdx: Math.floor(pStart / 8),
      barRange: `${pStart + 1}–${pEnd}`,
      tonicDownbeatShare: Math.round((tonicCount / len) * 1000) / 1000,
      consecutiveIdenticalDownbeats: consecSame,
    });
  }

  return {
    pieceId,
    scenario,
    key,
    sonorities,
    chordIds,
    transitionsEvaluated,
    findings,
    phraseMetrics,
    chordHistogram,
  };
}
