import type {
  AltoPattern,
  BassPattern,
  DoubleBassMode,
  SopranoPattern,
  TenorPattern,
} from '../types/state';

export const BASS_PATTERN_ORDER: readonly BassPattern[] = Object.freeze([
  'PEDAL',
  'OCTAVE',
  'HABANERA',
  'OSTINATO',
  'WALK',
  'OFF',
]);

export const TENOR_PATTERN_ORDER: readonly TenorPattern[] = Object.freeze([
  'SUSTAIN',
  'STRIDE',
  'PULSE',
  'ALBERTI',
  'OFF',
]);

export const ALTO_PATTERN_ORDER: readonly AltoPattern[] = Object.freeze([
  'SUSTAIN',
  'OFFBEAT',
  'COUNTER',
  'TREMOLO',
  'OFF',
]);

export const SOPRANO_PATTERN_ORDER: readonly SopranoPattern[] = Object.freeze([
  'HOLD',
  'CONTOUR',
  'MOZART',
  'BEETHOVEN',
  'DEBUSSY',
  'WAGNER',
  'BERLIOZ',
  'OFF',
]);

export interface OrchestrationCombo {
  readonly num: number; // 1..10
  readonly shortName: string;
  readonly description: string;
  readonly bass: BassPattern;
  readonly tenor: TenorPattern;
  readonly alto: AltoPattern;
  readonly soprano: SopranoPattern;
  readonly doubleBass: DoubleBassMode;
  readonly pianoTone: 'grand' | 'felt';
  readonly arpGlyphId?: number;
}

/** 10 Curated Conservatory & Film-Scoring SATB Combos (Strictly O(1) static lookup) */
export const ORCHESTRATION_COMBOS: readonly OrchestrationCombo[] = Object.freeze([
  {
    num: 1,
    shortName: 'CHORALE',
    description: 'Pure 4-Part Burstein & Straus SATB Chorale (Grand)',
    bass: 'PEDAL',
    tenor: 'SUSTAIN',
    alto: 'SUSTAIN',
    soprano: 'HOLD',
    doubleBass: 'OFF',
    pianoTone: 'grand',
  },
  {
    num: 2,
    shortName: 'BAROQUE',
    description: 'Walking 8vb Bass + Stride Tenor + Offbeat Alto + Mozart Galant',
    bass: 'WALK',
    tenor: 'STRIDE',
    alto: 'OFFBEAT',
    soprano: 'MOZART',
    doubleBass: '8VB',
    pianoTone: 'grand',
  },
  {
    num: 3,
    shortName: 'MOONLIGHT',
    description: 'Nocturnal Beethoven Storm over 8vb Pedal & Felt Grand',
    bass: 'PEDAL',
    tenor: 'SUSTAIN',
    alto: 'OFFBEAT',
    soprano: 'BEETHOVEN',
    doubleBass: '8VB',
    pianoTone: 'felt',
  },
  {
    num: 4,
    shortName: 'IMPRESSN',
    description: 'Debussy Arabesque Wash + Arco Habanera Bass + Counter Alto (Felt)',
    bass: 'HABANERA',
    tenor: 'SUSTAIN',
    alto: 'COUNTER',
    soprano: 'DEBUSSY',
    doubleBass: 'ARCO',
    pianoTone: 'felt',
  },
  {
    num: 5,
    shortName: 'TRISTAN',
    description: 'Operatic Wagner Chromatic Surge + Arco Contrabass + Alto Tremolo',
    bass: 'PEDAL',
    tenor: 'PULSE',
    alto: 'TREMOLO',
    soprano: 'WAGNER',
    doubleBass: 'ARCO',
    pianoTone: 'grand',
  },
  {
    num: 6,
    shortName: 'GALLOP',
    description: 'Berlioz Idée Fixe Gallop + Driving Octave 8vb Bass + Stride',
    bass: 'OCTAVE',
    tenor: 'STRIDE',
    alto: 'OFFBEAT',
    soprano: 'BERLIOZ',
    doubleBass: '8VB',
    pianoTone: 'grand',
  },
  {
    num: 7,
    shortName: 'CINEMA',
    description: 'IMAX Thriller Ostinato + Arco Contrabass + Sawtooth Contour Arp',
    bass: 'OSTINATO',
    tenor: 'PULSE',
    alto: 'TREMOLO',
    soprano: 'CONTOUR',
    doubleBass: 'ARCO',
    pianoTone: 'grand',
    arpGlyphId: 9,
  },
  {
    num: 8,
    shortName: '2-PART',
    description: 'Outer-Voice Counterpoint X-Ray (Walking Bass + Mozart Soprano only)',
    bass: 'WALK',
    tenor: 'OFF',
    alto: 'OFF',
    soprano: 'MOZART',
    doubleBass: '8VB',
    pianoTone: 'grand',
  },
  {
    num: 9,
    shortName: 'NOCTURNE',
    description: 'Intimate Chopin Felt Stride (Octave 8vb + Stride + Counter Alto)',
    bass: 'OCTAVE',
    tenor: 'STRIDE',
    alto: 'COUNTER',
    soprano: 'HOLD',
    doubleBass: '8VB',
    pianoTone: 'felt',
  },
  {
    num: 10,
    shortName: 'CHAMBER',
    description: 'Interlocking Quartet Weave (Arco Habanera + Alberti + Tremolo + Debussy)',
    bass: 'HABANERA',
    tenor: 'ALBERTI',
    alto: 'TREMOLO',
    soprano: 'DEBUSSY',
    doubleBass: 'ARCO',
    pianoTone: 'grand',
  },
]);

export interface SatbScheduledVoiceEvent {
  readonly voice: 'bass' | 'tenor' | 'alto' | 'soprano';
  readonly midiChannel: number; // 0-based: 1=B, 2=T, 3=A, 4=S
  readonly notes: readonly number[];
  readonly durSixteenths: number;
  readonly velocity: number;
  readonly triggerArco?: boolean;
}

/**
 * O(1) 4-Voice SATB Register Rhythm Evaluator.
 * Invoked on every 16th-note subdivision (0..15) inside the single unified scheduler.ts loop.
 * Evaluates Bass (B), Tenor (T), Alto (A), and Soprano Hold (S) in strict O(1) with zero search loops.
 */
export function evaluateSatbSubdivO1(params: {
  subdiv: number; // 0..15 within current 4/4 bar
  voicingMidi: readonly number[];
  nextBarBassMidi: number;
  bassPattern: BassPattern;
  tenorPattern: TenorPattern;
  altoPattern: AltoPattern;
  sopranoPattern: SopranoPattern;
  doubleBass: DoubleBassMode;
  durationRatio: number;
}): readonly SatbScheduledVoiceEvent[] {
  const {
    subdiv,
    voicingMidi,
    nextBarBassMidi,
    bassPattern,
    tenorPattern,
    altoPattern,
    sopranoPattern,
    doubleBass,
    durationRatio,
  } = params;

  if (voicingMidi.length === 0) return [];

  const bass = voicingMidi[0];
  const tenor = voicingMidi[Math.min(1, voicingMidi.length - 1)];
  const alto = voicingMidi[Math.min(2, voicingMidi.length - 1)];
  const sop = voicingMidi[voicingMidi.length - 1];
  const sub8vb = bass - 12 >= 24 ? bass - 12 : bass;
  const events: SatbScheduledVoiceEvent[] = [];

  const barHold16 = Math.max(3, Math.round(16 * Math.max(0.2, durationRatio)));

  // =========================================================================
  // 1. BASS REGISTER (B — MIDI Ch 2 + optional 8vb / Arco Contrabass)
  // =========================================================================
  if (bassPattern !== 'OFF') {
    const withSub = (note: number): number[] => {
      if (doubleBass === '8VB') {
        const low = note - 12 >= 24 ? note - 12 : note;
        return low !== note ? [low, note] : [note];
      }
      return [note];
    };

    if (bassPattern === 'PEDAL') {
      if (subdiv === 0) {
        events.push({
          voice: 'bass',
          midiChannel: 1,
          notes: withSub(bass),
          durSixteenths: barHold16 * 1.08,
          velocity: 92,
          triggerArco: doubleBass === 'ARCO',
        });
      }
    } else if (bassPattern === 'OCTAVE') {
      // Classic Chopin / Zimmer / Baroque 8th-note low-high octave bounce
      if (subdiv % 2 === 0) {
        const isLow = subdiv % 4 === 0;
        const note = isLow ? sub8vb : bass;
        events.push({
          voice: 'bass',
          midiChannel: 1,
          notes: [note],
          durSixteenths: isLow ? 1.85 : 1.55,
          velocity: isLow ? 96 : 80,
          triggerArco: doubleBass === 'ARCO' && subdiv === 0,
        });
      }
    } else if (bassPattern === 'HABANERA') {
      // Iconic Bizet / Debussy dotted-8th + 16th + two 8ths (subdivs 0, 6, 8, 12)
      const fifth = Math.min(tenor, bass + 7);
      if (subdiv === 0) {
        events.push({
          voice: 'bass',
          midiChannel: 1,
          notes: withSub(bass),
          durSixteenths: 5.4,
          velocity: 98,
          triggerArco: doubleBass === 'ARCO',
        });
      } else if (subdiv === 6) {
        events.push({ voice: 'bass', midiChannel: 1, notes: [fifth], durSixteenths: 1.8, velocity: 82 });
      } else if (subdiv === 8) {
        events.push({ voice: 'bass', midiChannel: 1, notes: [bass], durSixteenths: 3.4, velocity: 90 });
      } else if (subdiv === 12) {
        events.push({ voice: 'bass', midiChannel: 1, notes: [fifth], durSixteenths: 3.2, velocity: 84 });
      }
    } else if (bassPattern === 'OSTINATO') {
      // Driving cinematic 8th-note motor with accents on 0, 6, 12
      if (subdiv % 2 === 0) {
        const accented = subdiv === 0 || subdiv === 6 || subdiv === 12;
        events.push({
          voice: 'bass',
          midiChannel: 1,
          notes: accented ? withSub(bass) : [sub8vb],
          durSixteenths: accented ? 1.6 : 1.2,
          velocity: accented ? 100 : 76,
          triggerArco: doubleBass === 'ARCO' && (subdiv === 0 || subdiv === 8),
        });
      }
    } else if (bassPattern === 'WALK') {
      // O(1) Basso Continuo / Walking Bass: Beat 1 Root -> Beat 2 3rd/Tenor -> Beat 3 5th -> Beat 4 stepwise approach to next bar!
      if (subdiv === 0) {
        events.push({
          voice: 'bass',
          midiChannel: 1,
          notes: withSub(bass),
          durSixteenths: 3.7,
          velocity: 94,
          triggerArco: doubleBass === 'ARCO',
        });
      } else if (subdiv === 4) {
        const step2 = Math.max(28, tenor - 12 >= bass ? tenor - 12 : bass + 3);
        events.push({ voice: 'bass', midiChannel: 1, notes: [step2], durSixteenths: 3.6, velocity: 82 });
      } else if (subdiv === 8) {
        const step3 = Math.max(28, bass + 7);
        events.push({ voice: 'bass', midiChannel: 1, notes: [step3], durSixteenths: 3.6, velocity: 86 });
      } else if (subdiv === 12) {
        // Stepwise leading/passing approach tone directly toward nextBarBassMidi
        const dir = nextBarBassMidi >= bass ? -1 : 1;
        const approach = Math.max(26, Math.min(58, nextBarBassMidi + dir));
        events.push({ voice: 'bass', midiChannel: 1, notes: [approach], durSixteenths: 3.6, velocity: 88 });
      }
    }
  }

  // =========================================================================
  // 2. TENOR REGISTER (T — MIDI Ch 3)
  // =========================================================================
  if (tenorPattern !== 'OFF') {
    if (tenorPattern === 'SUSTAIN') {
      if (subdiv === 0) {
        events.push({ voice: 'tenor', midiChannel: 2, notes: [tenor], durSixteenths: barHold16, velocity: 78 });
      }
    } else if (tenorPattern === 'STRIDE') {
      // Classic Chopin Nocturne / Stride inner answer on Beats 2 & 4
      if (subdiv === 4 || subdiv === 12) {
        events.push({ voice: 'tenor', midiChannel: 2, notes: [tenor], durSixteenths: 3.1, velocity: 82 });
      }
    } else if (tenorPattern === 'PULSE') {
      // Warm quarter-note rhythmic inner pulse
      if (subdiv % 4 === 0) {
        events.push({
          voice: 'tenor',
          midiChannel: 2,
          notes: [tenor],
          durSixteenths: 2.8,
          velocity: subdiv === 0 || subdiv === 8 ? 82 : 70,
        });
      }
    } else if (tenorPattern === 'ALBERTI') {
      // Inner-voice 8th-note weave alternating Tenor & Alto-12/Bass+12
      if (subdiv % 2 === 0) {
        const note = subdiv % 4 === 0 ? tenor : Math.min(alto, tenor + 4);
        events.push({ voice: 'tenor', midiChannel: 2, notes: [note], durSixteenths: 1.65, velocity: 74 });
      }
    }
  }

  // =========================================================================
  // 3. ALTO REGISTER (A — MIDI Ch 4)
  // =========================================================================
  if (altoPattern !== 'OFF') {
    if (altoPattern === 'SUSTAIN') {
      if (subdiv === 0) {
        events.push({ voice: 'alto', midiChannel: 3, notes: [alto], durSixteenths: barHold16, velocity: 78 });
      }
    } else if (altoPattern === 'OFFBEAT') {
      // Syncopated "&" offbeat comping (subdivs 2, 6, 10, 14)
      if (subdiv % 4 === 2) {
        events.push({ voice: 'alto', midiChannel: 3, notes: [alto], durSixteenths: 1.8, velocity: 76 });
      }
    } else if (altoPattern === 'COUNTER') {
      // Delayed contrapuntal inner echo entering on Beat 2 and Beat 3.5
      if (subdiv === 4 || subdiv === 10) {
        events.push({ voice: 'alto', midiChannel: 3, notes: [alto], durSixteenths: 4.5, velocity: 80 });
      }
    } else if (altoPattern === 'TREMOLO') {
      // Shimmering 8th-note Romantic inner tremolo between Alto & Tenor
      if (subdiv % 2 === 0) {
        const note = subdiv % 4 === 0 ? alto : tenor;
        events.push({ voice: 'alto', midiChannel: 3, notes: [note], durSixteenths: 1.75, velocity: 72 });
      }
    }
  }

  // =========================================================================
  // 4. SOPRANO REGISTER (S — MIDI Ch 5 when HOLD; Ch 6 Arp engine handles CONTOUR/COMPOSERS)
  // =========================================================================
  if (sopranoPattern === 'HOLD' && subdiv === 0) {
    // Include 5th extension color tone cleanly if present in voicingMidi
    const topNotes = voicingMidi.length >= 5 ? [voicingMidi[3], voicingMidi[4]] : [sop];
    events.push({ voice: 'soprano', midiChannel: 4, notes: topNotes, durSixteenths: barHold16, velocity: 92 });
  }

  return events;
}
