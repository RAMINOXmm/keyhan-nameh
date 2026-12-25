/**
 * Zero-asset Web Audio API Cosmic Soundscape & Optional Haptic Feedback.
 * Ambient soundscape defaults to OFF so autoplay stays respectful and quiet.
 */

const SOUND_KEY = 'keyhan-nameh-sound-v1';
const HAPTIC_KEY = 'keyhan-nameh-haptic-v1';
const FPS_KEY = 'keyhan-nameh-fps-v1';

export function getStoredSoundEnabled(): boolean {
  try {
    return localStorage.getItem(SOUND_KEY) === '1';
  } catch {
    return false;
  }
}

export function setStoredSoundEnabled(enabled: boolean): void {
  try {
    localStorage.setItem(SOUND_KEY, enabled ? '1' : '0');
  } catch {
    // ignore storage errors
  }
  try {
    window.dispatchEvent(new CustomEvent('kn-prefs-change'));
  } catch {
    // ignore event errors
  }
}

export function getStoredHapticsEnabled(): boolean {
  try {
    const val = localStorage.getItem(HAPTIC_KEY);
    if (val === '0') return false;
    return true;
  } catch {
    return true;
  }
}

export function setStoredHapticsEnabled(enabled: boolean): void {
  try {
    localStorage.setItem(HAPTIC_KEY, enabled ? '1' : '0');
  } catch {
    // ignore storage errors
  }
  try {
    window.dispatchEvent(new CustomEvent('kn-prefs-change'));
  } catch {
    // ignore event errors
  }
}

export function getStoredShowFps(): boolean {
  try {
    return localStorage.getItem(FPS_KEY) === '1';
  } catch {
    return false;
  }
}

export function setStoredShowFps(enabled: boolean): void {
  try {
    localStorage.setItem(FPS_KEY, enabled ? '1' : '0');
  } catch {
    // ignore storage errors
  }
  try {
    window.dispatchEvent(new CustomEvent('kn-prefs-change'));
  } catch {
    // ignore event errors
  }
}

export function triggerHaptic(pattern: number | number[] = 10): void {
  if (!getStoredHapticsEnabled()) return;
  try {
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      navigator.vibrate(pattern);
    }
  } catch {
    // ignore unsupported vibration errors
  }
}

class CosmicAudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private ambientGain: GainNode | null = null;
  private ambientNodes: AudioNode[] = [];
  private ambientRunning = false;

  private ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    const AudioCtx =
      window.AudioContext ||
      (window as Window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return null;

    if (!this.ctx) {
      try {
        this.ctx = new AudioCtx();
        this.masterGain = this.ctx.createGain();
        this.masterGain.gain.value = 0.72;
        this.masterGain.connect(this.ctx.destination);
      } catch {
        return null;
      }
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => undefined);
    }
    return this.ctx;
  }

  public startAmbient(): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain || this.ambientRunning) return;

    try {
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 195;
      filter.Q.value = 1.2;

      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.0001, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.055, ctx.currentTime + 1.8);

      // Gentle slow harmonic pad (A1, E2, A2) modulated by 0.065 Hz LFO
      const freqs = [55, 82.41, 110];
      const oscs: OscillatorNode[] = freqs.map((f, i) => {
        const osc = ctx.createOscillator();
        osc.type = i === 1 ? 'triangle' : 'sine';
        osc.frequency.value = f;
        const g = ctx.createGain();
        g.gain.value = i === 0 ? 0.55 : i === 1 ? 0.25 : 0.18;
        osc.connect(g);
        g.connect(filter);
        osc.start();
        this.ambientNodes.push(osc, g);
        return osc;
      });

      const lfo = ctx.createOscillator();
      lfo.type = 'sine';
      lfo.frequency.value = 0.065;
      const lfoGain = ctx.createGain();
      lfoGain.gain.value = 65;
      lfo.connect(lfoGain);
      lfoGain.connect(filter.frequency);
      lfo.start();

      filter.connect(gain);
      gain.connect(this.masterGain);

      this.ambientGain = gain;
      this.ambientNodes.push(filter, gain, lfo, lfoGain, ...oscs);
      this.ambientRunning = true;
    } catch {
      this.ambientRunning = false;
    }
  }

  public stopAmbient(): void {
    if (!this.ambientRunning || !this.ctx || !this.ambientGain) return;
    const now = this.ctx.currentTime;
    try {
      this.ambientGain.gain.cancelScheduledValues(now);
      this.ambientGain.gain.setValueAtTime(Math.max(0.0001, this.ambientGain.gain.value), now);
      this.ambientGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.45);
    } catch {
      // ignore gain errors
    }

    const nodes = this.ambientNodes.splice(0, this.ambientNodes.length);
    this.ambientRunning = false;
    this.ambientGain = null;

    window.setTimeout(() => {
      for (const n of nodes) {
        try {
          if (n instanceof OscillatorNode) n.stop();
          n.disconnect();
        } catch {
          // ignore already-stopped nodes
        }
      }
    }, 520);
  }

  public playSelectChime(): void {
    if (!getStoredSoundEnabled()) return;
    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain) return;
    const now = ctx.currentTime;
    try {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(523.25, now);
      osc.frequency.exponentialRampToValueAtTime(659.25, now + 0.08);
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.exponentialRampToValueAtTime(0.045, now + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.19);
      osc.connect(gain);
      gain.connect(this.masterGain);
      osc.start(now);
      osc.stop(now + 0.21);
    } catch {
      // ignore audio errors
    }
  }

  public playHopTone(): void {
    if (!getStoredSoundEnabled()) return;
    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain) return;
    const now = ctx.currentTime;
    try {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(196, now);
      osc.frequency.exponentialRampToValueAtTime(329.63, now + 0.18);
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.exponentialRampToValueAtTime(0.038, now + 0.03);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.26);
      osc.connect(gain);
      gain.connect(this.masterGain);
      osc.start(now);
      osc.stop(now + 0.28);
    } catch {
      // ignore audio errors
    }
  }

  public dispose(): void {
    this.stopAmbient();
    if (this.ctx) {
      const ctx = this.ctx;
      this.ctx = null;
      this.masterGain = null;
      window.setTimeout(() => {
        void ctx.close().catch(() => undefined);
      }, 600);
    }
  }
}

export const cosmicAudio = new CosmicAudioEngine();
