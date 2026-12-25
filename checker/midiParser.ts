import type { Finding, TimedNote } from './types';

export interface ParsedSmf {
  readonly format: number;
  readonly numTracks: number;
  readonly ppq: number;
  readonly trackNames: readonly string[];
  readonly ch1Notes: readonly TimedNote[];
  readonly satbVoiceNotes: readonly (readonly TimedNote[])[]; // [Bass, Tenor, Alto, Soprano] from Tracks 2..5
  readonly r15Overlaps: readonly Finding[];
}

export function sixteenthsToBarBeatSix(six: number): string {
  const s = Math.max(0, Math.round(six * 100) / 100);
  const whole = Math.floor(s + 1e-6);
  const bar = Math.floor(whole / 16) + 1;
  const inBar = whole % 16;
  const beat = Math.floor(inBar / 4) + 1;
  const sub = (inBar % 4) + 1;
  return `${bar}.${beat}.${sub}`;
}

const NOTE_NAMES_SHARP = ['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'] as const;

export function midiToName(midi: number): string {
  const pc = ((midi % 12) + 12) % 12;
  const oct = Math.floor(midi / 12) - 1;
  return `${NOTE_NAMES_SHARP[pc]}${oct}`;
}

function readUint16BE(buf: Uint8Array, offset: number): number {
  return (buf[offset] << 8) | buf[offset + 1];
}

function readUint32BE(buf: Uint8Array, offset: number): number {
  return ((buf[offset] << 24) >>> 0) + ((buf[offset + 1] << 16) | (buf[offset + 2] << 8) | buf[offset + 3]);
}

function readVarLen(buf: Uint8Array, start: number, limit: number): { value: number; next: number } {
  let value = 0;
  let pos = start;
  while (pos < limit) {
    const b = buf[pos++];
    value = (value << 7) | (b & 0x7f);
    if ((b & 0x80) === 0) break;
  }
  return { value, next: pos };
}

/**
 * Zero-dependency Standard MIDI File parser (Format 0/1, arbitrary PPQ, running status, meta & sysex).
 * Converts ticks -> sixteenths (ppq / 4 ticks = 1 sixteenth) and flags R15 same-pitch overlaps on Ch 1.
 */
export function parseStandardMidiFile(bytes: Uint8Array): ParsedSmf {
  if (
    bytes.length < 14 ||
    bytes[0] !== 0x4d ||
    bytes[1] !== 0x54 ||
    bytes[2] !== 0x68 ||
    bytes[3] !== 0x64
  ) {
    throw new Error('Invalid SMF header: missing MThd');
  }

  const hdrLen = readUint32BE(bytes, 4);
  const format = readUint16BE(bytes, 8);
  const numTracks = readUint16BE(bytes, 10);
  const ppq = readUint16BE(bytes, 12);
  if (ppq <= 0 || (ppq & 0x8000) !== 0) {
    throw new Error(`Unsupported SMF time division: ${ppq}`);
  }
  const ticksPerSixteenth = ppq / 4;

  let offset = 8 + hdrLen;
  const trackNames: string[] = [];
  const ch1Notes: TimedNote[] = [];
  const satbVoiceNotes: TimedNote[][] = [[], [], [], []];
  const r15Overlaps: Finding[] = [];

  for (let tIdx = 0; tIdx < numTracks && offset + 8 <= bytes.length; tIdx++) {
    if (
      bytes[offset] !== 0x4d ||
      bytes[offset + 1] !== 0x54 ||
      bytes[offset + 2] !== 0x72 ||
      bytes[offset + 3] !== 0x6b
    ) {
      throw new Error(`Invalid SMF track chunk at byte ${offset}: missing MTrk`);
    }
    const trkLen = readUint32BE(bytes, offset + 4);
    const trkStart = offset + 8;
    const trkEnd = Math.min(bytes.length, trkStart + trkLen);
    offset = trkEnd;

    let pos = trkStart;
    let absTick = 0;
    let runningStatus = 0;
    let trackName = `Track ${tIdx}`;

    // Active note-on stacks per (channel, pitch): array of start ticks
    const activeStarts = new Map<number, number[]>();

    while (pos < trkEnd) {
      const deltaRes = readVarLen(bytes, pos, trkEnd);
      absTick += deltaRes.value;
      pos = deltaRes.next;
      if (pos >= trkEnd) break;

      let status = bytes[pos];
      if (status < 0x80) {
        if (runningStatus === 0) {
          throw new Error(`Running status used before initial status byte at ${pos}`);
        }
        status = runningStatus;
      } else {
        pos++;
        if (status < 0xf0) {
          runningStatus = status;
        } else if (status === 0xf0 || status === 0xf7) {
          runningStatus = 0;
        }
      }

      if (status === 0xff) {
        // Meta event
        if (pos >= trkEnd) break;
        const metaType = bytes[pos++];
        const lenRes = readVarLen(bytes, pos, trkEnd);
        const dataStart = lenRes.next;
        const dataEnd = Math.min(trkEnd, dataStart + lenRes.value);
        if (metaType === 0x03) {
          trackName = new TextDecoder().decode(bytes.subarray(dataStart, dataEnd));
        }
        pos = dataEnd;
        continue;
      }

      if (status === 0xf0 || status === 0xf7) {
        // SysEx event
        const lenRes = readVarLen(bytes, pos, trkEnd);
        pos = Math.min(trkEnd, lenRes.next + lenRes.value);
        continue;
      }

      const highNibble = status & 0xf0;
      const ch = status & 0x0f;

      if (highNibble === 0xc0 || highNibble === 0xd0) {
        // 1 data byte
        pos = Math.min(trkEnd, pos + 1);
        continue;
      }

      // 2 data bytes (0x80, 0x90, 0xa0, 0xb0, 0xe0)
      if (pos + 1 >= trkEnd) break;
      const d1 = bytes[pos++];
      const d2 = bytes[pos++];

      const isNoteOn = highNibble === 0x90 && d2 > 0;
      const isNoteOff = highNibble === 0x80 || (highNibble === 0x90 && d2 === 0);

      if (!isNoteOn && !isNoteOff) continue;

      const key = (ch << 7) | (d1 & 0x7f);
      let stack = activeStarts.get(key);

      if (isNoteOn) {
        if (!stack) {
          stack = [];
          activeStarts.set(key, stack);
        }
        // R15: Two Ch 1 note-ons of the same pitch overlapping in time (re-struck before note-off)
        if (tIdx === 1 && ch === 0 && stack.length > 0) {
          const prevOnSix = stack[stack.length - 1] / ticksPerSixteenth;
          const curOnSix = absTick / ticksPerSixteenth;
          r15Overlaps.push({
            rule: 'R15',
            severity: 'V',
            from: prevOnSix,
            to: curOnSix,
            barBeatSix: sixteenthsToBarBeatSix(curOnSix),
            detail: `Same-pitch overlap on Ch 1 pitch ${midiToName(d1)} (${d1}): re-struck at ${sixteenthsToBarBeatSix(curOnSix)} while active since ${sixteenthsToBarBeatSix(prevOnSix)}`,
          });
        }
        stack.push(absTick);
      } else if (isNoteOff && stack && stack.length > 0) {
        const startTick = stack.shift()!;
        const startSix = startTick / ticksPerSixteenth;
        const endSix = absTick / ticksPerSixteenth;
        if (endSix > startSix) {
          const noteObj: TimedNote = {
            midi: d1 & 0x7f,
            startSix,
            endSix,
            channel: ch,
            trackIdx: tIdx,
          };
          // Track 1 (or Format 0 Ch 1) = Full Harmony
          if ((numTracks > 1 ? tIdx === 1 : true) && ch === 0) {
            ch1Notes.push(noteObj);
          } else if (tIdx >= 2 && tIdx <= 5) {
            satbVoiceNotes[tIdx - 2].push(noteObj);
          }
        }
      }
    }

    trackNames.push(trackName);
  }

  ch1Notes.sort((a, b) => (a.startSix !== b.startSix ? a.startSix - b.startSix : a.midi - b.midi));
  for (const vArr of satbVoiceNotes) {
    vArr.sort((a, b) => (a.startSix !== b.startSix ? a.startSix - b.startSix : a.midi - b.midi));
  }

  return {
    format,
    numTracks,
    ppq,
    trackNames,
    ch1Notes,
    satbVoiceNotes,
    r15Overlaps,
  };
}
