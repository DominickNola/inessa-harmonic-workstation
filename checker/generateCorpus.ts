import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { buildStandardMidiFile } from '../src/audio/midiExport';
import { REPERTOIRE_ORDER } from '../src/engine/repertoirePresets';
import { InessaStore } from '../src/engine/stateMachine';
import type { CorpusManifestEntry } from './types';

const KEY_SLUG = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'] as const;

const corpusDir = resolve(process.cwd(), 'checker/corpus');
rmSync(corpusDir, { recursive: true, force: true });
mkdirSync(corpusDir, { recursive: true });

const manifest: CorpusManifestEntry[] = [];

function savePiece(file: string, scenario: string, store: InessaStore): void {
  const snap = store.getSnapshot();
  const midiBytes = buildStandardMidiFile(snap);
  writeFileSync(resolve(corpusDir, file), midiBytes);

  const engineRomanPerBar = snap.chords.bars.map((b) =>
    b.voicingMidi.length > 0 || (b.noteEvents && b.noteEvents.length > 0) ? b.roman : 'REST'
  );

  manifest.push({
    file,
    scenario,
    tonicPc: snap.key.tonicPc,
    mode: snap.key.mode,
    minorVariant: snap.key.minorVariant,
    engineRomanPerBar,
  });
}

// 1. 24 keys (12 major + 12 harmonic minor) x 3 consecutive COMPOSE_AUTO pieces = 72 pieces
for (let tonicPc = 0; tonicPc < 12; tonicPc++) {
  for (const mode of ['major', 'minor'] as const) {
    const store = new InessaStore();
    store.dispatch({ type: 'TOGGLE_STEP_ARM', armed: true });
    store.dispatch({ type: 'SET_KEY', tonicPc, mode, minorVariant: 'harmonic' });
    store.dispatch({ type: 'COMPOSE_FRESH' });

    for (let take = 1; take <= 3; take++) {
      store.dispatch({ type: 'COMPOSE_AUTO' });
      const file = `auto_${String(tonicPc).padStart(2, '0')}_${KEY_SLUG[tonicPc]}_${mode}_${take}.mid`;
      savePiece(file, 'auto-24keys', store);
    }
  }
}

// 2. All 6 repertoire presets
for (const repId of REPERTOIRE_ORDER) {
  const store = new InessaStore();
  store.dispatch({ type: 'LOAD_REPERTOIRE', id: repId });
  savePiece(`preset_${repId.toLowerCase()}.mid`, `preset:${repId}`, store);
}

// 3. Scenario crossbar: C minor, COMPOSE_FRESH, V7 at 3.4 with duration 0.5, then COMPOSE_AUTO
{
  const store = new InessaStore();
  store.dispatch({ type: 'TOGGLE_STEP_ARM', armed: true });
  store.dispatch({ type: 'SET_KEY', tonicPc: 0, mode: 'minor', minorVariant: 'harmonic' });
  store.dispatch({ type: 'COMPOSE_FRESH' });
  store.dispatch({ type: 'SET_WRITE_CURSOR', barIdx: 2, subdiv: 12 });
  store.dispatch({ type: 'SET_MOD_BASE', dest: 'duration', value: 0.5 });
  store.dispatch({ type: 'TRIGGER_PAD', degreeIdx: 4, registerRow: 'C3' });
  store.dispatch({ type: 'COMPOSE_AUTO' });
  savePiece('scenario_crossbar.mid', 'crossbar', store);
}

// 4. Scenario partial: C minor, user writes i, iv, ii°, V7 on Bars 1-4, then COMPOSE_AUTO
{
  const store = new InessaStore();
  store.dispatch({ type: 'TOGGLE_STEP_ARM', armed: true });
  store.dispatch({ type: 'SET_KEY', tonicPc: 0, mode: 'minor', minorVariant: 'harmonic' });
  store.dispatch({ type: 'COMPOSE_FRESH' });
  const degs = [0, 3, 1, 4];
  for (let b = 0; b < 4; b++) {
    store.dispatch({ type: 'SET_WRITE_CURSOR', barIdx: b, subdiv: 0 });
    store.dispatch({ type: 'TRIGGER_PAD', degreeIdx: degs[b], registerRow: 'C3' });
  }
  store.dispatch({ type: 'COMPOSE_AUTO' });
  savePiece('scenario_partial.mid', 'partial', store);
}

writeFileSync(resolve(corpusDir, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n', 'utf8');
console.log(`Generated ${manifest.length} MIDI corpus files in checker/corpus/`);
