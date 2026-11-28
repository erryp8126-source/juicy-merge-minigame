import type { SoundEffectName } from './types';

/**
 * 小游戏端自定义音频资源路径映射（相对于 minigame/<platform>/ 根目录）
 * 若开发者在 minigame/<platform>/assets/sfx/*.mp3 放入真实音效文件，运行时会优先加载；
 * 若未提供外部音频文件，则自动在本地用户目录合成超轻量 8kHz 单声道 WAV 兜底，保持零资源依赖。
 */
export const MINIGAME_SFX_MAP: Record<SoundEffectName, string> = {
  drop: 'assets/sfx/drop.mp3',
  merge: 'assets/sfx/merge.mp3',
  megaMerge: 'assets/sfx/megaMerge.mp3',
  hammer: 'assets/sfx/hammer.mp3',
  shake: 'assets/sfx/shake.mp3',
  undo: 'assets/sfx/undo.mp3',
  revive: 'assets/sfx/revive.mp3',
  coin: 'assets/sfx/coin.mp3',
  button: 'assets/sfx/button.mp3',
  warning: 'assets/sfx/warning.mp3',
  gameover: 'assets/sfx/gameover.mp3',
  unlock: 'assets/sfx/unlock.mp3',
};

interface MiniGameAudioContext {
  src: string;
  volume: number;
  autoplay?: boolean;
  play?: () => void;
  stop?: () => void;
  seek?: (position: number) => void;
  destroy?: () => void;
  onError?: (cb: () => void) => void;
  offError?: (cb: () => void) => void;
}

interface MiniGameFileSystem {
  accessSync?: (path: string) => void;
  writeFileSync?: (path: string, data: ArrayBuffer | string) => void;
}

export interface MiniGameAudioHost {
  createInnerAudioContext?: () => MiniGameAudioContext;
  getFileSystemManager?: () => MiniGameFileSystem;
  env?: { USER_DATA_PATH?: string };
}

interface PoolSlot {
  ctx: MiniGameAudioContext;
  currentKey: string;
  currentSrc: string;
  playGen: number;
  armedGen: number;
  onError: () => void;
}

const SAMPLE_RATE = 8000;
const MAX_POOL_SIZE = 6;
const PENTATONIC_HZ = [523.25, 587.33, 659.25, 783.99, 880.0, 1046.5, 1174.66, 1318.51, 1567.98];

interface ToneSegment {
  startSec: number;
  durSec: number;
  startFreq: number;
  endFreq: number;
  wave: 'sine' | 'triangle' | 'square';
  gain: number;
}

function getSegmentsForSound(name: SoundEffectName, pitchStep = 0): ToneSegment[] {
  switch (name) {
    case 'drop':
      return [{ startSec: 0, durSec: 0.09, startFreq: 340, endFreq: 190, wave: 'sine', gain: 0.45 }];
    case 'merge': {
      const idx = Math.max(0, Math.min(PENTATONIC_HZ.length - 1, Math.floor(pitchStep)));
      const freq = PENTATONIC_HZ[idx];
      return [
        { startSec: 0, durSec: 0.13, startFreq: freq * 0.85, endFreq: freq * 1.15, wave: 'triangle', gain: 0.55 },
        { startSec: 0.04, durSec: 0.1, startFreq: freq * 1.5, endFreq: freq * 1.5, wave: 'sine', gain: 0.3 },
      ];
    }
    case 'megaMerge':
      return [523.25, 659.25, 783.99, 1046.5, 1318.5].map((f, i) => ({
        startSec: i * 0.055,
        durSec: 0.22,
        startFreq: f,
        endFreq: f * 1.02,
        wave: 'triangle' as const,
        gain: 0.45,
      }));
    case 'hammer':
      return [
        { startSec: 0, durSec: 0.14, startFreq: 180, endFreq: 65, wave: 'square', gain: 0.5 },
        { startSec: 0.02, durSec: 0.09, startFreq: 520, endFreq: 140, wave: 'square', gain: 0.3 },
      ];
    case 'shake':
      return [0, 1, 2, 3].map((i) => ({
        startSec: i * 0.05,
        durSec: 0.055,
        startFreq: 150 + i * 35,
        endFreq: 110 + i * 20,
        wave: 'triangle' as const,
        gain: 0.42,
      }));
    case 'undo':
      return [
        { startSec: 0, durSec: 0.11, startFreq: 520, endFreq: 320, wave: 'sine', gain: 0.45 },
        { startSec: 0.06, durSec: 0.09, startFreq: 390, endFreq: 260, wave: 'sine', gain: 0.35 },
      ];
    case 'revive':
      return [440, 554.37, 659.25, 880].map((f, i) => ({
        startSec: i * 0.06,
        durSec: 0.2,
        startFreq: f,
        endFreq: f * 1.01,
        wave: 'sine' as const,
        gain: 0.42,
      }));
    case 'coin':
      return [
        { startSec: 0, durSec: 0.08, startFreq: 987.77, endFreq: 987.77, wave: 'sine', gain: 0.45 },
        { startSec: 0.07, durSec: 0.14, startFreq: 1318.51, endFreq: 1318.51, wave: 'sine', gain: 0.48 },
      ];
    case 'button':
      return [{ startSec: 0, durSec: 0.055, startFreq: 620, endFreq: 740, wave: 'sine', gain: 0.36 }];
    case 'warning': {
      const step = Math.max(0, Math.min(2, Math.floor(pitchStep)));
      return [
        {
          startSec: 0,
          durSec: 0.09,
          startFreq: 440 + step * 110,
          endFreq: 380 + step * 100,
          wave: 'square',
          gain: 0.25 + step * 0.06,
        },
      ];
    }
    case 'gameover':
      return [
        { startSec: 0, durSec: 0.16, startFreq: 392, endFreq: 311, wave: 'triangle', gain: 0.48 },
        { startSec: 0.15, durSec: 0.22, startFreq: 311, endFreq: 233, wave: 'triangle', gain: 0.48 },
      ];
    case 'unlock':
      return [587.33, 739.99, 880, 1174.66].map((f, i) => ({
        startSec: i * 0.055,
        durSec: 0.18,
        startFreq: f,
        endFreq: f,
        wave: 'triangle' as const,
        gain: 0.44,
      }));
  }
}

function buildWavBuffer(segments: ToneSegment[]): ArrayBuffer {
  let maxEndSec = 0.06;
  for (const s of segments) {
    maxEndSec = Math.max(maxEndSec, s.startSec + s.durSec);
  }
  const numSamples = Math.max(1, Math.ceil(maxEndSec * SAMPLE_RATE));
  const buffer = new ArrayBuffer(44 + numSamples);
  const view = new DataView(buffer);
  const bytes = new Uint8Array(buffer);

  // RIFF/WAVE header (8kHz, 8-bit unsigned mono PCM)
  const writeAscii = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i++) {
      bytes[offset + i] = str.charCodeAt(i);
    }
  };
  writeAscii(0, 'RIFF');
  view.setUint32(4, 36 + numSamples, true);
  writeAscii(8, 'WAVE');
  writeAscii(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, SAMPLE_RATE, true);
  view.setUint32(28, SAMPLE_RATE, true);
  view.setUint16(32, 1, true);
  view.setUint16(34, 8, true);
  writeAscii(36, 'data');
  view.setUint32(40, numSamples, true);

  const mix = new Float32Array(numSamples);
  for (const seg of segments) {
    const startIdx = Math.floor(seg.startSec * SAMPLE_RATE);
    const totalIdx = Math.max(1, Math.floor(seg.durSec * SAMPLE_RATE));
    let phase = 0;
    for (let i = 0; i < totalIdx && startIdx + i < numSamples; i++) {
      const progress = i / totalIdx;
      const freq = seg.startFreq + (seg.endFreq - seg.startFreq) * progress;
      phase += (2 * Math.PI * freq) / SAMPLE_RATE;

      const attack = Math.min(1, progress / 0.12);
      const decay = Math.pow(1 - progress, 1.35);
      const env = attack * decay * seg.gain;

      let waveVal = 0;
      if (seg.wave === 'sine') {
        waveVal = Math.sin(phase);
      } else if (seg.wave === 'square') {
        waveVal = Math.sin(phase) >= 0 ? 0.75 : -0.75;
      } else {
        const norm = (phase / (2 * Math.PI)) % 1;
        waveVal = 1 - 4 * Math.abs(norm - 0.5);
      }
      mix[startIdx + i] += waveVal * env;
    }
  }

  for (let i = 0; i < numSamples; i++) {
    const clamped = Math.max(-1, Math.min(1, mix[i]));
    bytes[44 + i] = Math.max(0, Math.min(255, Math.round(128 + clamped * 120)));
  }

  return buffer;
}

/**
 * 微信 / 抖音小游戏轻量音效池
 * - 优先使用 MINIGAME_SFX_MAP 配置的本地资源
 * - 缺省时自动生成极简 WAV 缓存至用户数据目录，失败则安全静音降级
 * - 严格复用有限数量的 InnerAudioContext 实例并在 destroy() 时统一销毁
 */
export class MiniGameAudioPool {
  private readonly host: MiniGameAudioHost;
  private readonly pool: PoolSlot[] = [];
  private readonly srcCache = new Map<string, string>();
  private readonly brokenKeys = new Set<string>();
  private nextSlot = 0;
  private muted = false;
  private destroyed = false;

  constructor(host: MiniGameAudioHost) {
    this.host = host;
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
    if (muted) {
      for (const slot of this.pool) {
        try {
          slot.ctx.stop?.();
        } catch {
          // ignore audio stop errors
        }
      }
    }
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public play(name: SoundEffectName, pitchStep = 0): void {
    if (this.muted || this.destroyed) return;
    if (typeof this.host.createInnerAudioContext !== 'function') return;

    const normalizedPitch =
      name === 'merge'
        ? Math.max(0, Math.min(PENTATONIC_HZ.length - 1, Math.floor(pitchStep)))
        : name === 'warning'
          ? Math.max(0, Math.min(2, Math.floor(pitchStep)))
          : 0;
    const cacheKey =
      name === 'merge' || name === 'warning' ? `${name}_${normalizedPitch}` : name;
    if (this.brokenKeys.has(cacheKey)) return;

    const src = this.resolveAudioSrc(name, normalizedPitch, cacheKey);
    if (!src) {
      this.brokenKeys.add(cacheKey);
      return;
    }

    const slot = this.acquireSlot();
    if (!slot) return;

    try {
      // 先解除上一轮 error 标记与回调，防止 stop()/切源触发延迟 onError 误杀新音效
      slot.armedGen = 0;
      slot.ctx.offError?.(slot.onError);
      slot.ctx.stop?.();

      const expectedGen = ++slot.playGen;
      slot.currentKey = cacheKey;
      slot.armedGen = expectedGen;

      if (typeof slot.ctx.offError === 'function') {
        const handleError = () => {
          if (this.destroyed || slot.playGen !== expectedGen || slot.armedGen !== expectedGen) {
            return;
          }
          this.brokenKeys.add(cacheKey);
        };
        slot.onError = handleError;
        slot.ctx.onError?.(handleError);
      }

      if (slot.currentSrc !== src) {
        slot.ctx.src = src;
        slot.currentSrc = src;
      } else {
        slot.ctx.seek?.(0);
      }
      slot.ctx.volume = 0.65;
      slot.ctx.play?.();
    } catch {
      this.brokenKeys.add(cacheKey);
    }
  }

  public destroy(): void {
    this.destroyed = true;
    for (const slot of this.pool) {
      try {
        slot.playGen += 1;
        slot.armedGen = 0;
        slot.ctx.stop?.();
        slot.ctx.offError?.(slot.onError);
        slot.ctx.destroy?.();
      } catch {
        // ignore audio teardown errors
      }
    }
    this.pool.length = 0;
    this.nextSlot = 0;
    this.srcCache.clear();
    this.brokenKeys.clear();
  }

  private acquireSlot(): PoolSlot | null {
    if (this.pool.length < MAX_POOL_SIZE) {
      try {
        const ctx = this.host.createInnerAudioContext?.();
        if (ctx) {
          const slot: PoolSlot = {
            ctx,
            currentKey: '',
            currentSrc: '',
            playGen: 0,
            armedGen: 0,
            onError: () => {
              if (this.destroyed || slot.armedGen === 0 || slot.playGen !== slot.armedGen) {
                return;
              }
              if (slot.currentKey) {
                this.brokenKeys.add(slot.currentKey);
              }
            },
          };
          if (typeof ctx.offError !== 'function') {
            ctx.onError?.(slot.onError);
          }
          this.pool.push(slot);
          return slot;
        }
      } catch {
        // fallback to reusing existing slots if device hits lower audio limit
      }
    }

    if (this.pool.length === 0) return null;
    const slot = this.pool[this.nextSlot % this.pool.length];
    this.nextSlot = (this.nextSlot + 1) % this.pool.length;
    return slot;
  }

  private resolveAudioSrc(
    name: SoundEffectName,
    pitchStep: number,
    cacheKey: string,
  ): string | null {
    const cached = this.srcCache.get(cacheKey);
    if (cached) return cached;

    const fs = this.host.getFileSystemManager?.();
    if (!fs) return null;

    // 1. 若打包目录下存在自定义音频文件（如 assets/sfx/merge.mp3），优先采用
    const customPath = MINIGAME_SFX_MAP[name];
    if (customPath && typeof fs.accessSync === 'function') {
      try {
        fs.accessSync(customPath);
        this.srcCache.set(cacheKey, customPath);
        return customPath;
      } catch {
        // 未内置外部音频文件，继续走程序化 WAV 合成兜底
      }
    }

    // 2. 写入极简短 WAV 至小游戏用户数据目录，先检查磁盘是否已有缓存避免冷启动重复写盘
    const userDir = this.host.env?.USER_DATA_PATH;
    if (!userDir) {
      return null;
    }

    const targetPath = `${userDir}/jm_sfx_${cacheKey}.wav`;
    if (typeof fs.accessSync === 'function') {
      try {
        fs.accessSync(targetPath);
        this.srcCache.set(cacheKey, targetPath);
        return targetPath;
      } catch {
        // 缓存尚未生成，继续合成写入
      }
    }

    if (typeof fs.writeFileSync !== 'function') {
      return null;
    }

    try {
      const wavData = buildWavBuffer(getSegmentsForSound(name, pitchStep));
      fs.writeFileSync(targetPath, wavData);
      this.srcCache.set(cacheKey, targetPath);
      return targetPath;
    } catch {
      return null;
    }
  }
}
