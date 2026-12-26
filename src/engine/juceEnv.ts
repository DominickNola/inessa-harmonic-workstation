interface JuceBackendApi {
  emitEvent?: (eventId: string, payload: unknown) => void;
  addEventListener?: (eventId: string, fn: (payload: unknown) => void) => unknown;
}

interface WindowWithJuce extends Window {
  __JUCE__?: {
    backend?: JuceBackendApi;
  };
}

/** True ONLY when running inside the JUCE 8 WebBrowserComponent plugin host (false in browsers / GitHub Pages). */
export function isJucePluginHost(): boolean {
  if (typeof window === 'undefined') return false;
  const juce = (window as WindowWithJuce).__JUCE__;
  return Boolean(juce && juce.backend && typeof juce.backend.emitEvent === 'function');
}

export function getJuceBackend(): JuceBackendApi | null {
  if (!isJucePluginHost()) return null;
  return (window as WindowWithJuce).__JUCE__?.backend ?? null;
}

export function emitJuceEvent(eventId: string, payload: unknown = {}): void {
  getJuceBackend()?.emitEvent?.(eventId, payload);
}

/** Send a live chord/note audition directly to JUCE C++ processBlock (MIDI Ch 1 into DAW Synth). */
export function sendJuceAuditionChord(
  notes: readonly number[],
  velocity: number,
  durMs: number
): void {
  if (!isJucePluginHost() || notes.length === 0) return;
  const clamped: number[] = [];
  for (let i = 0; i < notes.length && clamped.length < 6; i++) {
    const n = Math.max(0, Math.min(127, Math.round(notes[i])));
    if (!clamped.includes(n)) clamped.push(n);
  }
  if (clamped.length === 0) return;
  emitJuceEvent('auditionChord', {
    notes: clamped,
    velocity: Math.max(1, Math.min(127, Math.round(velocity))),
    durMs: Math.max(60, Math.min(4000, Math.round(durMs))),
  });
}
