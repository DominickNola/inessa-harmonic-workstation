import { unifiedScheduler } from '../audio/scheduler';
import { emitJuceEvent, getJuceBackend } from './juceEnv';
import { deserializeProject, serializeProjectToJson } from './projectSerializer';
import { atomicSchedule } from './scheduleBuffer';
import { inessaStore } from './stateMachine';

export { emitJuceEvent, isJucePluginHost, sendJuceAuditionChord } from './juceEnv';

function uint8ToBase64(bytes: Uint8Array): string {
  let binary = '';
  const len = bytes.byteLength;
  for (let i = 0; i < len; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

/**
 * Initializes bidirectional JUCE 8 WebView <-> C++ AudioProcessor synchronization.
 * Completely inert outside JUCE (zero overhead on GitHub Pages / standalone web).
 */
export function initJucePluginBridge(): () => void {
  const backend = getJuceBackend();
  if (!backend) {
    return () => {};
  }
  let applyingFromHost = false;
  let lastSyncedVersion = -1;
  let lastSpreadSent = -1;
  let lastDisSent = -1;
  let lastGlyphSent = -1;
  let lastHostPlaying = false;
  let lastHostBar = -1;
  let lastHostBeat = -1;
  let projectSaveTimer: number | null = null;
  let disposed = false;

  const pushBinaryScheduleNow = () => {
    if (disposed) return;
    const snap = inessaStore.getSnapshot();
    atomicSchedule.publishFromSnapshot(snap);
    const slot = atomicSchedule.acquireReadSlot();
    const rawView = new Uint8Array(slot.rawBuffer, 0, 3064);
    emitJuceEvent('syncBinarySlot', {
      b64: uint8ToBase64(rawView),
      totalBars: slot.totalBars,
      loopStartBar: slot.loopStartBar,
      loopEndBar: slot.loopEndBar,
      version: slot.version,
    });
  };

  const scheduleProjectJsonSave = () => {
    if (disposed) return;
    if (projectSaveTimer !== null) {
      window.clearTimeout(projectSaveTimer);
    }
    projectSaveTimer = window.setTimeout(() => {
      projectSaveTimer = null;
      if (disposed) return;
      try {
        const json = serializeProjectToJson(inessaStore.getSnapshot());
        emitJuceEvent('syncProjectJson', { json });
      } catch {
        // Ignore transient serialization failure
      }
    }, 180);
  };

  const syncSnapshotToHost = (force = false) => {
    const snap = inessaStore.getSnapshot();
    if (!force && snap.version === lastSyncedVersion) return;
    lastSyncedVersion = snap.version;

    // 1. Always push the exact 3,064-byte L1 schedule slot immediately so Ableton plays edits with 0 lag
    pushBinaryScheduleNow();

    // 2. Keep the 3 Ableton APVTS automation parameters synced when user turns knobs in the React UI
    if (!applyingFromHost) {
      const sp = snap.modMatrix.spread.base;
      const dis = snap.modMatrix.dissonance.base;
      const gl = snap.chords.glyphId;
      if (Math.abs(sp - lastSpreadSent) > 0.004) {
        lastSpreadSent = sp;
        emitJuceEvent('setParam', { id: 'spread', value: sp });
      }
      if (Math.abs(dis - lastDisSent) > 0.004) {
        lastDisSent = dis;
        emitJuceEvent('setParam', { id: 'dissonance', value: dis });
      }
      if (gl !== lastGlyphSent) {
        lastGlyphSent = gl;
        emitJuceEvent('setParam', { id: 'chordsGlyph', value: gl });
      }
    }

    // 3. Debounced full project JSON snapshot for Ableton .als save/restore
    scheduleProjectJsonSave();
  };

  // Subscribe to all user / preset / matrix / piano-roll edits
  let prevBarsRef = inessaStore.getSnapshot().chords.bars;
  let prevModRef = inessaStore.getSnapshot().modMatrix;
  let prevChordsRef = inessaStore.getSnapshot().chords;
  let prevKeyRef = inessaStore.getSnapshot().key;
  let prevLoopStart = inessaStore.getSnapshot().transport.loopStart;
  let prevLoopEnd = inessaStore.getSnapshot().transport.loopEnd;
  let prevLoopEnabled = inessaStore.getSnapshot().transport.loopEnabled;
  let prevVlRef = inessaStore.getSnapshot().voiceLeading;
  let prevSatbRef = inessaStore.getSnapshot().satbPatterns;
  let prevArpRef = inessaStore.getSnapshot().arp;
  let prevMelRef = inessaStore.getSnapshot().melody;

  const unsubStore = inessaStore.subscribe((snap) => {
    const musicalChanged =
      snap.chords.bars !== prevBarsRef ||
      snap.modMatrix !== prevModRef ||
      snap.chords !== prevChordsRef ||
      snap.key !== prevKeyRef ||
      snap.transport.loopStart !== prevLoopStart ||
      snap.transport.loopEnd !== prevLoopEnd ||
      snap.transport.loopEnabled !== prevLoopEnabled ||
      snap.voiceLeading !== prevVlRef ||
      snap.satbPatterns !== prevSatbRef ||
      snap.arp !== prevArpRef ||
      snap.melody !== prevMelRef;

    if (!musicalChanged) return;

    prevBarsRef = snap.chords.bars;
    prevModRef = snap.modMatrix;
    prevChordsRef = snap.chords;
    prevKeyRef = snap.key;
    prevLoopStart = snap.transport.loopStart;
    prevLoopEnd = snap.transport.loopEnd;
    prevLoopEnabled = snap.transport.loopEnabled;
    prevVlRef = snap.voiceLeading;
    prevSatbRef = snap.satbPatterns;
    prevArpRef = snap.arp;
    prevMelRef = snap.melody;

    syncSnapshotToHost(false);
  });

  // C++ -> JS: Restore full INESSA workstation state from Ableton .als project
  backend.addEventListener?.('restoreProject', (raw: unknown) => {
    if (disposed || !raw || typeof raw !== 'object') return;
    const json = (raw as { json?: unknown }).json;
    if (typeof json !== 'string' || json.length < 10) return;
    try {
      const parsed = deserializeProject(json);
      if (parsed.ok) {
        applyingFromHost = true;
        inessaStore.dispatch({ type: 'LOAD_PROJECT_STATE', project: parsed.project });
        const restored = inessaStore.getSnapshot();
        lastSpreadSent = restored.modMatrix.spread.base;
        lastDisSent = restored.modMatrix.dissonance.base;
        lastGlyphSent = restored.chords.glyphId;
        applyingFromHost = false;
        pushBinaryScheduleNow();
      }
    } catch {
      applyingFromHost = false;
    }
  });

  // C++ -> JS: Ableton Live DAW automation updates SPREAD / DISSONANCE / CHORDS GLYPH in full UI
  backend.addEventListener?.('hostParam', (raw: unknown) => {
    if (disposed || !raw || typeof raw !== 'object') return;
    const p = raw as { spread?: number; dissonance?: number; chordsGlyph?: number };
    const snap = inessaStore.getSnapshot();
    applyingFromHost = true;
    try {
      if (typeof p.spread === 'number' && Math.abs(p.spread - snap.modMatrix.spread.base) > 0.005) {
        lastSpreadSent = p.spread;
        inessaStore.dispatch({ type: 'SET_MOD_BASE', dest: 'spread', value: p.spread });
      }
      if (
        typeof p.dissonance === 'number' &&
        Math.abs(p.dissonance - snap.modMatrix.dissonance.base) > 0.005
      ) {
        lastDisSent = p.dissonance;
        inessaStore.dispatch({ type: 'SET_MOD_BASE', dest: 'dissonance', value: p.dissonance });
      }
      if (typeof p.chordsGlyph === 'number') {
        const g = Math.max(1, Math.min(16, Math.round(p.chordsGlyph)));
        if (g !== snap.chords.glyphId) {
          lastGlyphSent = g;
          inessaStore.dispatch({ type: 'ASSIGN_MOD_GLYPH', dest: 'chords', glyphId: g });
        }
      }
    } finally {
      applyingFromHost = false;
    }
    pushBinaryScheduleNow();
  });

  // C++ -> JS: Ableton Live host transport playhead sync (drives Piano Roll & 3D Corridor smoothly!)
  backend.addEventListener?.('hostTransport', (raw: unknown) => {
    if (disposed || !raw || typeof raw !== 'object') return;
    const t = raw as {
      playing?: boolean;
      barPos?: number;
      bar?: number;
      beat?: number;
      subTick?: number;
      bpm?: number;
    };
    const playing = Boolean(t.playing);
    if (playing && typeof t.barPos === 'number') {
      unifiedScheduler.setExternalHostPlayhead(t.barPos);
    } else {
      unifiedScheduler.setExternalHostPlayhead(null);
    }

    if (playing !== lastHostPlaying) {
      lastHostPlaying = playing;
      inessaStore.dispatch({ type: playing ? 'PLAY' : 'STOP' });
    }
    if (playing && typeof t.bar === 'number' && typeof t.beat === 'number') {
      const subTick = typeof t.subTick === 'number' ? t.subTick : 0;
      if (t.bar !== lastHostBar || t.beat !== lastHostBeat) {
        const isBarDownbeat = t.bar !== lastHostBar;
        lastHostBar = t.bar;
        lastHostBeat = t.beat;
        inessaStore.dispatch({
          type: 'STEP_PLAYHEAD_TICK',
          barIdx: t.bar,
          beat: t.beat,
          subTick,
          isBarDownbeat,
        });
      }
    }
  });

  // Signal C++ backend that WebView is ready to receive any saved .als state, then sync initial schedule
  emitJuceEvent('uiReady', {});
  syncSnapshotToHost(true);

  return () => {
    disposed = true;
    unsubStore();
    if (projectSaveTimer !== null) {
      window.clearTimeout(projectSaveTimer);
      projectSaveTimer = null;
    }
    unifiedScheduler.setExternalHostPlayhead(null);
  };
}
