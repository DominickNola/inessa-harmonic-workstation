import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { normalizeChordLabel } from './chordIdentifier';
import { parseStandardMidiFile } from './midiParser';
import { analyzePiece, segmentSonorities } from './rulesEngine';
import type { FixtureExpectedViolation, FixtureSpec, TimedNote } from './types';

function formatExpectedViolation(v: FixtureExpectedViolation): string {
  if (v.rule === 'R13') {
    return `${v.rule}@gap[${v.from},${v.to})`;
  }
  return `${v.rule}@${v.at ?? '?'}[${(v.voices ?? []).join(',')}]`;
}

const fixturesPath = resolve(process.cwd(), 'checker/fixtures/fixtures.json');
const rawJson = JSON.parse(readFileSync(fixturesPath, 'utf8')) as { fixtures: FixtureSpec[] };

console.log(`\n═══════════════════════════════════════════════════════════════════════`);
console.log(`  INESSA — INDEPENDENT THEORY CHECKER FIXTURES (${rawJson.fixtures.length} reviewer ground-truth pieces)`);
console.log(`═══════════════════════════════════════════════════════════════════════`);

let passed = 0;
let failed = 0;

for (const fx of rawJson.fixtures) {
  const ch1Notes: TimedNote[] = [];
  for (const ch of fx.chords) {
    for (const midi of ch.notes) {
      ch1Notes.push({
        midi,
        startSix: ch.t,
        endSix: ch.t + ch.dur,
        channel: 0,
        trackIdx: 1,
      });
    }
  }

  const res = analyzePiece({
    pieceId: fx.id,
    scenario: 'fixture',
    key: fx.key,
    ch1Notes,
    checkTransitions: fx.checkTransitions,
  });

  const diffs: string[] = [];

  // 1. Verify sonority count and every chord's expectId
  if (res.sonorities.length !== fx.chords.length) {
    diffs.push(`Expected ${fx.chords.length} sonorities, got ${res.sonorities.length}`);
  } else {
    for (let i = 0; i < fx.chords.length; i++) {
      const expectedAliases = fx.chords[i].expectId.map(normalizeChordLabel);
      const actualNorm = res.chordIds[i].normalizedLabel;
      if (!expectedAliases.includes(actualNorm)) {
        diffs.push(
          `Chord #${i} (t=${fx.chords[i].t}, notes=[${fx.chords[i].notes.join(',')}]): expected ID in [${fx.chords[i].expectId.join(' | ')}], got "${res.chordIds[i].label}" (norm="${actualNorm}")`
        );
      }
    }
  }

  // 2. Verify exact V-level findings against expectViolations (W/I not compared per 5.7)
  const actualV = res.findings
    .filter((f) => f.severity === 'V')
    .map((f): FixtureExpectedViolation =>
      f.rule === 'R13'
        ? { rule: f.rule, from: f.from, to: f.to }
        : { rule: f.rule, at: f.at, voices: f.voices ? [...f.voices] : [] }
    );

  const expStrings = fx.expectViolations.map(formatExpectedViolation).sort();
  const actStrings = actualV.map(formatExpectedViolation).sort();

  const missing = expStrings.filter((e) => {
    const idx = actStrings.indexOf(e);
    return idx === -1;
  });
  // Exact multiset comparison
  const expCounts = new Map<string, number>();
  for (const s of expStrings) expCounts.set(s, (expCounts.get(s) ?? 0) + 1);
  const actCounts = new Map<string, number>();
  for (const s of actStrings) actCounts.set(s, (actCounts.get(s) ?? 0) + 1);

  const multisetMissing: string[] = [];
  const multisetExtra: string[] = [];
  for (const [k, c] of expCounts) {
    const ac = actCounts.get(k) ?? 0;
    for (let j = ac; j < c; j++) multisetMissing.push(k);
  }
  for (const [k, c] of actCounts) {
    const ec = expCounts.get(k) ?? 0;
    for (let j = ec; j < c; j++) multisetExtra.push(k);
  }
  void missing;

  if (multisetMissing.length > 0) {
    diffs.push(`Missing expected V findings: ${multisetMissing.join(', ')}`);
  }
  if (multisetExtra.length > 0) {
    diffs.push(`Unexpected extra V findings: ${multisetExtra.join(', ')}`);
  }

  if (diffs.length === 0) {
    passed++;
    console.log(
      `  ✓ PASS  [${fx.id}] ${fx.chords.length} chords (${res.chordIds.map((c) => c.label).join(' → ')}) • ${actualV.length} V matched`
    );
  } else {
    failed++;
    console.error(`  ✗ FAIL  [${fx.id}]`);
    for (const d of diffs) {
      console.error(`          ↳ ${d}`);
    }
  }
}

// Section 5.3 SMF Parser Round-Trip Self-Test (Format 1, 480 PPQ + running status + corpus round-trip)
{
  // Build a 2-track Format-1 480-PPQ SMF with F01's first 2 chords using running status (0x90 then data pairs)
  const trk0 = [0x00, 0xff, 0x03, 0x04, 0x54, 0x65, 0x73, 0x74, 0x00, 0xff, 0x2f, 0x00];
  // Chord 0 @ tick 0..1920 ([48,55,64,72]), Chord 1 @ tick 1920..3840 ([53,57,65,72])
  // 1920 in VLQ = [0x8f, 0x00]
  const trk1 = [
    0x00, 0x90, 48, 90, 0x00, 55, 90, 0x00, 64, 90, 0x00, 72, 90, // running-status note-ons @ 0
    0x8f, 0x00, 0x80, 48, 0, 0x00, 55, 0, 0x00, 64, 0, 0x00, 72, 0, // running-status note-offs @ 1920
    0x00, 0x90, 53, 90, 0x00, 57, 90, 0x00, 65, 90, 0x00, 72, 90, // note-ons @ 1920
    0x8f, 0x00, 53, 0, 0x00, 57, 0, 0x00, 65, 0, 0x00, 72, 0, // vel=0 running-status note-offs @ 3840
    0x00, 0xff, 0x2f, 0x00,
  ];
  const smf = new Uint8Array([
    0x4d, 0x54, 0x68, 0x64, 0, 0, 0, 6, 0, 1, 0, 2, 0x01, 0xe0,
    0x4d, 0x54, 0x72, 0x6b, 0, 0, 0, trk0.length, ...trk0,
    0x4d, 0x54, 0x72, 0x6b, 0, 0, 0, trk1.length, ...trk1,
  ]);
  const parsed = parseStandardMidiFile(smf);
  const sons = segmentSonorities(parsed.ch1Notes);
  if (
    parsed.ppq !== 480 ||
    sons.length !== 2 ||
    sons[0].startSix !== 0 ||
    sons[0].endSix !== 16 ||
    sons[1].startSix !== 16 ||
    sons[1].endSix !== 32
  ) {
    console.error('  ✗ FAIL  [smf-parser-self-test] Synthetic Format-1 running-status round-trip mismatch');
    failed++;
  } else {
    const sampleCorpus = resolve(process.cwd(), 'checker/corpus/scenario_crossbar.mid');
    if (existsSync(sampleCorpus)) {
      const cParsed = parseStandardMidiFile(new Uint8Array(readFileSync(sampleCorpus)));
      const cSons = segmentSonorities(cParsed.ch1Notes);
      // Verify 3.4 -> 4.2 cross-bar chord in scenario_crossbar.mid parses as a continuous [44, 52) sonority!
      const hasCrossBar3_4 = cSons.some((s) => s.startSix === 44 && s.endSix === 52 && s.notes.length >= 4);
      if (!hasCrossBar3_4) {
        console.error('  ✗ FAIL  [smf-parser-self-test] Corpus scenario_crossbar.mid missing [44, 52) cross-bar sonority');
        failed++;
      } else {
        console.log('  ✓ PASS  [smf-parser-self-test] SMF Format-1 running-status + scenario_crossbar.mid [44,52) verified');
      }
    } else {
      console.log('  ✓ PASS  [smf-parser-self-test] SMF Format-1 running-status 480-PPQ round-trip verified');
    }
  }
}

console.log(`───────────────────────────────────────────────────────────────────────`);
console.log(`  FIXTURE RESULT: ${passed}/${rawJson.fixtures.length} PASSED (${failed} FAILED)`);
console.log(`═══════════════════════════════════════════════════════════════════════\n`);

if (failed > 0) {
  process.exit(1);
}
