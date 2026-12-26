import { unifiedScheduler } from '../audio/scheduler';
import type { BarSlot } from '../types/state';
import { emitJuceEvent, getJuceBackend } from './juceEnv';
import { deserializeProject, serializeProjectToJson } from './projectSerializer';
import { atomicSchedule } from './scheduleBuffer';
import { inessaStore } from './stateMachine';

export { emitJuceEvent, isJucePluginHost, sendJuceAuditionChord } from './juceEnv';

const MAX_FLAT_GRID_EVENTS = 4096;

let jucePerformModeState = false;
const performModeListeners = new Set<(enabled: boolean) => void>();

function notifyPerformMode(enabled: boolean): void {
  if (enabled === jucePerformModeState) return;
  jucePerformModeState = enabled;
  for (const fn of performModeListeners) {
    fn(enabled);
  }
}

export function getJucePerformMode(): boolean {
  return jucePerformModeState;
}

export function subscribeJucePerformMode(listener: (enabled: boolean) => void): () => void {
  performModeListeners.add(listener);
  return () => {
    performModeListeners.delete(listener);
  };
}

export function setJucePerformMode(enabled: boolean): void {
  notifyPerformMode(enabled);
  emitJuceEvent('setParam', { id: 'performMode', value: enabled ? 1 : 0 });
}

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
  let dispatchingHostTransport = false;
  let lastSyncedVersion = -1;
  let lastSpreadSent = -1;
  let lastDisSent = -1;
  let lastGlyphSent = -1;
  let lastHostPlaying = false;
  let lastHostBar = -1;
  let lastHostBeat = -1;
  let lastHostArpStep = -1;
  let lastHostArpMidi = -2;
  let lastHostMelMidi = -2;
  let lastNoteGridBarsRef: readonly BarSlot[] | null = null;
  let hadNonEmptyNoteGrids = false;
  let projectSaveTimer: number | null = null;
  let disposed = false;

  const pushNoteGridsIfChanged = (bars: readonly BarSlot[], force = false) => {
    if (disposed) return;
    if (!force && bars === lastNoteGridBarsRef) return;
    lastNoteGridBarsRef = bars;

    const imported: [number, number, number, number, number][] = [];
    const customMelody: [number, number, number, number, number][] = [];
    const barLimit = Math.min(256, bars.length);

    for (let b = 0; b < barLimit; b++) {
      const slot = bars[b];
      const base = b * 16;
      if (slot.noteEvents && slot.noteEvents.length > 0 && imported.length < MAX_FLAT_GRID_EVENTS) {
        const evs = slot.noteEvents;
        for (let i = 0; i < evs.length && imported.length < MAX_FLAT_GRID_EVENTS; i++) {
          const ev = evs[i];
          imported.push([
            base + (ev.startSubdiv & 15),
            ev.midi & 0x7f,
            Math.max(1, Math.min(127, Math.round(ev.velocity))),
            typeof ev.subFrac === 'number' ? ev.subFrac : 0,
            ev.durSixteenths,
          ]);
        }
      }
      if (
        slot.melodyEvents &&
        slot.melodyEvents.length > 0 &&
        customMelody.length < MAX_FLAT_GRID_EVENTS
      ) {
        const evs = slot.melodyEvents;
        for (let i = 0; i < evs.length && customMelody.length < MAX_FLAT_GRID_EVENTS; i++) {
          const ev = evs[i];
          customMelody.push([
            base + (ev.startSubdiv & 15),
            ev.midi & 0x7f,
            Math.max(1, Math.min(127, Math.round(ev.velocity))),
            typeof ev.subFrac === 'number' ? ev.subFrac : 0,
            ev.durSixteenths,
          ]);
        }
      }
    }

    const hasAnyNow = imported.length > 0 || customMelody.length > 0;
    if (hasAnyNow || hadNonEmptyNoteGrids || force) {
      hadNonEmptyNoteGrids = hasAnyNow;
      emitJuceEvent('syncNoteGrids', { imported, customMelody });
    }
  };

  const pushBinaryScheduleNow = (forceGrids = false) => {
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
    pushNoteGridsIfChanged(snap.chords.bars, forceGrids);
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

  const syncSnapshotToHost = (force = false, skipProjectSave = false) => {
    const snap = inessaStore.getSnapshot();
    if (!force && snap.version === lastSyncedVersion) return;
    lastSyncedVersion = snap.version;

    // 1. Always push the exact 3,064-byte L1 schedule slot (+ flattened note grids) immediately
    pushBinaryScheduleNow(force);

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
    if (!skipProjectSave) {
      scheduleProjectJsonSave();
    }
  };

  // Subscribe to musical edits (filtering out visual-only playhead/arpStep/lastNoteMidi ticks!)
  const initSnap = inessaStore.getSnapshot();
  let prevBarsRef = initSnap.chords.bars;
  let prevModRef = initSnap.modMatrix;
  let prevChordsRef = initSnap.chords;
  let prevKeyRef = initSnap.key;
  let prevLoopStart = initSnap.transport.loopStart;
  let prevLoopEnd = initSnap.transport.loopEnd;
  let prevLoopEnabled = initSnap.transport.loopEnabled;
  let prevBpm = initSnap.transport.bpm;
  let prevVlRef = initSnap.voiceLeading;
  let prevSatbRef = initSnap.satbPatterns;
  let prevArpActive = initSnap.arp.active;
  let prevArpComposer = initSnap.arp.composer;
  let prevArpGlyph = initSnap.arp.glyphId;
  let prevArpRate = initSnap.arp.rate;
  let prevArpGate = initSnap.arp.gate;
  let prevArpSwing = initSnap.arp.swing;
  let prevMelActive = initSnap.melody.active;
  let prevMelComposer = initSnap.melody.composer;
  let prevMelMotion = initSnap.melody.motion;
  let prevMelArc = initSnap.melody.arcBars;

  const unsubStore = inessaStore.subscribe((snap) => {
    const arpConfigChanged =
      snap.arp.active !== prevArpActive ||
      snap.arp.composer !== prevArpComposer ||
      snap.arp.glyphId !== prevArpGlyph ||
      snap.arp.rate !== prevArpRate ||
      snap.arp.gate !== prevArpGate ||
      snap.arp.swing !== prevArpSwing;

    const melConfigChanged =
      snap.melody.active !== prevMelActive ||
      snap.melody.composer !== prevMelComposer ||
      snap.melody.motion !== prevMelMotion ||
      snap.melody.arcBars !== prevMelArc;

    const musicalChanged =
      snap.chords.bars !== prevBarsRef ||
      snap.modMatrix !== prevModRef ||
      snap.chords !== prevChordsRef ||
      snap.key !== prevKeyRef ||
      snap.transport.loopStart !== prevLoopStart ||
      snap.transport.loopEnd !== prevLoopEnd ||
      snap.transport.loopEnabled !== prevLoopEnabled ||
      snap.transport.bpm !== prevBpm ||
      snap.voiceLeading !== prevVlRef ||
      snap.satbPatterns !== prevSatbRef ||
      arpConfigChanged ||
      melConfigChanged;

    if (!musicalChanged) return;

    const onlyLfoBarStep =
      dispatchingHostTransport &&
      snap.chords.bars === prevBarsRef &&
      snap.chords === prevChordsRef &&
      snap.key === prevKeyRef &&
      snap.satbPatterns === prevSatbRef &&
      !arpConfigChanged &&
      !melConfigChanged;

    prevBarsRef = snap.chords.bars;
    prevModRef = snap.modMatrix;
    prevChordsRef = snap.chords;
    prevKeyRef = snap.key;
    prevLoopStart = snap.transport.loopStart;
    prevLoopEnd = snap.transport.loopEnd;
    prevLoopEnabled = snap.transport.loopEnabled;
    prevBpm = snap.transport.bpm;
    prevVlRef = snap.voiceLeading;
    prevSatbRef = snap.satbPatterns;
    prevArpActive = snap.arp.active;
    prevArpComposer = snap.arp.composer;
    prevArpGlyph = snap.arp.glyphId;
    prevArpRate = snap.arp.rate;
    prevArpGate = snap.arp.gate;
    prevArpSwing = snap.arp.swing;
    prevMelActive = snap.melody.active;
    prevMelComposer = snap.melody.composer;
    prevMelMotion = snap.melody.motion;
    prevMelArc = snap.melody.arcBars;

    syncSnapshotToHost(false, onlyLfoBarStep);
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
        pushBinaryScheduleNow(true);
      }
    } catch {
      applyingFromHost = false;
    }
  });

  // C++ -> JS: Ableton Live DAW automation updates SPREAD / DISSONANCE / CHORDS GLYPH / PERFORM in full UI
  backend.addEventListener?.('hostParam', (raw: unknown) => {
    if (disposed || !raw || typeof raw !== 'object') return;
    const p = raw as {
      spread?: number;
      dissonance?: number;
      chordsGlyph?: number;
      performMode?: boolean;
    };
    if (typeof p.performMode === 'boolean') {
      notifyPerformMode(p.performMode);
    }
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
    pushBinaryScheduleNow(false);
  });

  // C++ -> JS: Ableton Live host transport + Arp/Melody/Perform playhead sync (60 FPS!)
  backend.addEventListener?.('hostTransport', (raw: unknown) => {
    if (disposed || !raw || typeof raw !== 'object') return;
    const t = raw as {
      playing?: boolean;
      barPos?: number;
      bar?: number;
      beat?: number;
      subTick?: number;
      bpm?: number;
      hasArp?: boolean;
      arpStep?: number;
      arpMidi?: number;
      melMidi?: number;
      performMode?: boolean;
    };
    if (typeof t.performMode === 'boolean') {
      notifyPerformMode(t.performMode);
    }
    const playing = Boolean(t.playing);
    if (playing && typeof t.barPos === 'number') {
      unifiedScheduler.setExternalHostPlayhead(t.barPos);
    } else {
      unifiedScheduler.setExternalHostPlayhead(null);
    }

    if (playing !== lastHostPlaying) {
      lastHostPlaying = playing;
      if (!playing) {
        lastHostBar = -1;
        lastHostBeat = -1;
        lastHostArpStep = -1;
        lastHostArpMidi = -2;
        lastHostMelMidi = -2;
      }
      dispatchingHostTransport = true;
      try {
        inessaStore.dispatch({ type: playing ? 'PLAY' : 'STOP' });
      } finally {
        dispatchingHostTransport = false;
      }
    }

    if (!playing && typeof t.bar === 'number' && t.bar !== lastHostBar) {
      lastHostBar = t.bar;
      dispatchingHostTransport = true;
      try {
        inessaStore.dispatch({ type: 'JAM_TRIGGER_BAR', barIdx: t.bar });
      } finally {
        dispatchingHostTransport = false;
      }
      return;
    }

    if (playing && typeof t.bar === 'number' && typeof t.beat === 'number') {
      const subTick = typeof t.subTick === 'number' ? t.subTick : 0;
      const hasArp = Boolean(t.hasArp);
      const arpStep = typeof t.arpStep === 'number' ? t.arpStep : 0;
      const arpMidi = typeof t.arpMidi === 'number' ? t.arpMidi : -1;
      const melMidi = typeof t.melMidi === 'number' ? t.melMidi : -1;

      const barChanged = t.bar !== lastHostBar;
      const beatChanged = t.beat !== lastHostBeat;
      const arpChanged = hasArp && (arpStep !== lastHostArpStep || arpMidi !== lastHostArpMidi);
      const melChanged = melMidi !== lastHostMelMidi;

      if (barChanged || beatChanged || arpChanged || melChanged) {
        lastHostBar = t.bar;
        lastHostBeat = t.beat;
        if (hasArp) {
          lastHostArpStep = arpStep;
          lastHostArpMidi = arpMidi;
        }
        lastHostMelMidi = melMidi;

        dispatchingHostTransport = true;
        try {
          inessaStore.dispatch({
            type: 'STEP_PLAYHEAD_TICK',
            barIdx: t.bar,
            beat: t.beat,
            subTick,
            isBarDownbeat: barChanged,
            arpStepIdx: hasArp ? arpStep : undefined,
            arpNoteMidi: hasArp ? (arpMidi >= 0 ? arpMidi : null) : undefined,
            melodyNoteMidi: melChanged ? (melMidi >= 0 ? melMidi : null) : undefined,
          });
        } finally {
          dispatchingHostTransport = false;
        }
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
