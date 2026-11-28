import type { SoundEffectName } from './types';

// 五声音阶（C 大调 Pentatonic），连击合成时逐级升调，清脆解压
const PENTATONIC_HZ = [523.25, 587.33, 659.25, 783.99, 880.0, 1046.5, 1174.66, 1318.51, 1567.98];

/**
 * 零音频资源依赖的程序化 Web Audio 音效合成器
 * 在浏览器端直接发声，无需加载外部 MP3 文件
 */
export class WebSoundSynth {
  private ctx: AudioContext | null = null;
  private muted = false;

  public setMuted(muted: boolean): void {
    this.muted = muted;
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public close(): void {
    if (!this.ctx) return;
    const ctx = this.ctx;
    this.ctx = null;
    try {
      void ctx.close().catch(() => {});
    } catch {
      // ignore AudioContext close errors
    }
  }

  private ensureContext(): AudioContext | null {
    if (this.muted) return null;
    if (typeof window === 'undefined') return null;
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return null;

    try {
      if (this.ctx && this.ctx.state === 'closed') {
        this.ctx = null;
      }
      if (!this.ctx) {
        this.ctx = new AudioCtx();
      }
      if (this.ctx.state === 'suspended') {
        void this.ctx.resume().catch(() => {});
      }
      return this.ctx;
    } catch {
      this.ctx = null;
      return null;
    }
  }

  public play(name: SoundEffectName, pitchStep = 0): void {
    const ctx = this.ensureContext();
    if (!ctx) return;

    const normalizedStep = Number.isFinite(pitchStep) ? Math.floor(pitchStep) : 0;
    try {
      const now = ctx.currentTime;
      switch (name) {
        case 'drop': {
          this.tone(ctx, 'sine', 340, 190, now, 0.09, 0.16);
          break;
        }
        case 'merge': {
          const idx = Math.max(0, Math.min(PENTATONIC_HZ.length - 1, normalizedStep));
          const freq = PENTATONIC_HZ[idx];
          this.tone(ctx, 'triangle', freq * 0.85, freq * 1.15, now, 0.14, 0.22);
          this.tone(ctx, 'sine', freq * 1.5, freq * 1.5, now + 0.04, 0.12, 0.12);
          break;
        }
        case 'megaMerge': {
          // 合成大西瓜/满级庆祝和弦
          const notes = [523.25, 659.25, 783.99, 1046.5, 1318.5];
          notes.forEach((n, i) => {
            this.tone(ctx, 'triangle', n, n * 1.02, now + i * 0.055, 0.35, 0.22);
          });
          break;
        }
        case 'hammer': {
          this.tone(ctx, 'sawtooth', 180, 62, now, 0.15, 0.24);
          this.tone(ctx, 'square', 520, 140, now + 0.02, 0.1, 0.14);
          break;
        }
        case 'shake': {
          for (let i = 0; i < 4; i++) {
            this.tone(ctx, 'triangle', 150 + i * 35, 110 + i * 20, now + i * 0.055, 0.06, 0.16);
          }
          break;
        }
        case 'undo': {
          this.tone(ctx, 'sine', 520, 320, now, 0.12, 0.16);
          this.tone(ctx, 'sine', 390, 260, now + 0.06, 0.1, 0.12);
          break;
        }
        case 'revive': {
          const chord = [440, 554.37, 659.25, 880];
          chord.forEach((n, i) => {
            this.tone(ctx, 'sine', n, n * 1.01, now + i * 0.07, 0.32, 0.2);
          });
          break;
        }
        case 'coin': {
          this.tone(ctx, 'sine', 987.77, 987.77, now, 0.08, 0.16);
          this.tone(ctx, 'sine', 1318.51, 1318.51, now + 0.07, 0.18, 0.18);
          break;
        }
        case 'button': {
          this.tone(ctx, 'sine', 620, 740, now, 0.055, 0.12);
          break;
        }
        case 'warning': {
          const step = Math.max(0, Math.min(2, normalizedStep));
          this.tone(ctx, 'square', 440 + step * 110, 380 + step * 100, now, 0.09, 0.07 + step * 0.02);
          break;
        }
        case 'gameover': {
          this.tone(ctx, 'triangle', 392, 311, now, 0.18, 0.18);
          this.tone(ctx, 'triangle', 311, 233, now + 0.16, 0.28, 0.18);
          break;
        }
        case 'unlock': {
          const fanfare = [587.33, 739.99, 880, 1174.66];
          fanfare.forEach((n, i) => {
            this.tone(ctx, 'triangle', n, n, now + i * 0.06, 0.25, 0.2);
          });
          break;
        }
      }
    } catch {
      // ignore Web Audio runtime errors
    }
  }

  private tone(
    ctx: AudioContext,
    type: OscillatorType,
    startFreq: number,
    endFreq: number,
    startTime: number,
    duration: number,
    peakGain: number,
  ): void {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(startFreq, startTime);
    if (startFreq !== endFreq) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), startTime + duration);
    }

    gain.gain.setValueAtTime(0.0001, startTime);
    gain.gain.linearRampToValueAtTime(peakGain, startTime + Math.min(0.015, duration * 0.3));
    gain.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(startTime);
    osc.stop(startTime + duration + 0.01);
  }
}
