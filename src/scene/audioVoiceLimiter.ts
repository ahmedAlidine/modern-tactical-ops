export const MAX_CONCURRENT_VOICES = 6;

export interface ActiveVoiceEntry {
  id: number;
  stopAndDisconnect: () => void;
}

/**
 * Enforces a hard cap on concurrent transient Web Audio voices.
 * When the pool is full, the oldest active voice is immediately stopped and
 * disconnected before admitting a new voice, preventing mobile audio clipping
 * and node accumulation.
 */
export class ConcurrentVoiceLimiter {
  private readonly maxVoices: number;
  private readonly active: ActiveVoiceEntry[] = [];
  private nextId = 1;

  constructor(maxVoices = MAX_CONCURRENT_VOICES) {
    this.maxVoices = Math.max(1, Math.floor(maxVoices));
  }

  public get activeCount(): number {
    return this.active.length;
  }

  public acquire(stopAndDisconnect: () => void): number {
    while (this.active.length >= this.maxVoices) {
      const oldest = this.active.shift();
      if (oldest) {
        try {
          oldest.stopAndDisconnect();
        } catch {
          // Ignore Web Audio teardown edge cases
        }
      }
    }
    const id = this.nextId++;
    this.active.push({ id, stopAndDisconnect });
    return id;
  }

  public release(id: number): boolean {
    const idx = this.active.findIndex((entry) => entry.id === id);
    if (idx === -1) return false;
    this.active.splice(idx, 1);
    return true;
  }

  public clearAll(): void {
    while (this.active.length > 0) {
      const entry = this.active.shift();
      if (entry) {
        try {
          entry.stopAndDisconnect();
        } catch {
          // Ignore Web Audio teardown edge cases
        }
      }
    }
  }
}
