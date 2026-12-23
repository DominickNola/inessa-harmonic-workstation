import type { CameraPreset, InessaSnapshot } from '../types/state';

const CHANNEL_NAME = 'inessa-state';

export type BroadcastPayload =
  | { kind: 'SNAPSHOT'; snapshot: InessaSnapshot }
  | { kind: 'REQUEST_STATE' }
  | { kind: 'POPOUT_CLOSED' }
  | { kind: 'POPOUT_CAMERA'; preset: CameraPreset }
  | { kind: 'POPOUT_ORBIT'; yaw: number; pitch: number };

/**
 * 60 FPS BroadcastChannel('inessa-state') publisher for Desktop Pop-Out (EXT VIEW).
 * Coalesces bursts inside requestAnimationFrame so the external 3D corridor window
 * renders smoothly without flooding message queues.
 */
export class BroadcastPublisher {
  private channel: BroadcastChannel | null = null;
  private pending: InessaSnapshot | null = null;
  private rafId: number | null = null;

  constructor(private readonly onPopoutMessage: (msg: BroadcastPayload) => void) {
    if (typeof BroadcastChannel !== 'undefined') {
      this.channel = new BroadcastChannel(CHANNEL_NAME);
      this.channel.onmessage = (ev: MessageEvent<BroadcastPayload>) => {
        if (ev.data) this.onPopoutMessage(ev.data);
      };
    }
  }

  publishSnapshot(snapshot: InessaSnapshot, immediate = false): void {
    if (!this.channel) return;
    if (immediate) {
      this.pending = null;
      this.channel.postMessage({ kind: 'SNAPSHOT', snapshot } satisfies BroadcastPayload);
      return;
    }
    this.pending = snapshot;
    if (this.rafId === null && typeof requestAnimationFrame !== 'undefined') {
      this.rafId = requestAnimationFrame(() => {
        this.rafId = null;
        if (this.pending && this.channel) {
          this.channel.postMessage({ kind: 'SNAPSHOT', snapshot: this.pending } satisfies BroadcastPayload);
          this.pending = null;
        }
      });
    }
  }

  destroy(): void {
    if (this.rafId !== null && typeof cancelAnimationFrame !== 'undefined') {
      cancelAnimationFrame(this.rafId);
    }
    this.channel?.close();
    this.channel = null;
  }
}

export class BroadcastReceiver {
  private channel: BroadcastChannel | null = null;

  constructor(private readonly onSnapshot: (snap: InessaSnapshot) => void) {
    if (typeof BroadcastChannel !== 'undefined') {
      this.channel = new BroadcastChannel(CHANNEL_NAME);
      this.channel.onmessage = (ev: MessageEvent<BroadcastPayload>) => {
        if (ev.data?.kind === 'SNAPSHOT') {
          this.onSnapshot(ev.data.snapshot);
        }
      };
      this.channel.postMessage({ kind: 'REQUEST_STATE' } satisfies BroadcastPayload);
    }
  }

  sendCameraPreset(preset: CameraPreset): void {
    this.channel?.postMessage({ kind: 'POPOUT_CAMERA', preset } satisfies BroadcastPayload);
  }

  sendOrbit(yaw: number, pitch: number): void {
    this.channel?.postMessage({ kind: 'POPOUT_ORBIT', yaw, pitch } satisfies BroadcastPayload);
  }

  notifyClosed(): void {
    this.channel?.postMessage({ kind: 'POPOUT_CLOSED' } satisfies BroadcastPayload);
  }

  destroy(): void {
    this.channel?.close();
    this.channel = null;
  }
}
