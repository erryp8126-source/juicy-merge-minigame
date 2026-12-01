import type { RewardedAdScene } from '../config/adConfig';
import { WebSoundSynth } from './SoundSynth';
import {
  getMonotonicNow,
  type AnalyticsEvent,
  type IPlatformAdapter,
  type InterstitialResult,
  type PointerHandlers,
  type RewardedAdResult,
  type SafeAreaInsets,
  type SoundEffectName,
  type ViewportInfo,
} from './types';

export interface WebAdOverlayBridge {
  showRewardedVideo(scene: RewardedAdScene, rewardDesc: string): Promise<RewardedAdResult>;
  showInterstitial(scene: string): Promise<InterstitialResult>;
  setBannerVisible(visible: boolean): void;
  setBannerRect?(rect: { left: number; top: number; width: number; height: number }): void;
  isBannerVisible?(): boolean;
  showShareFallback(shareText: string): Promise<boolean>;
  destroy?(): void;
}

/**
 * H5 / Web 预览适配层
 * 负责将指针事件、HiDPI Canvas、LocalStorage、Web Audio 合成器、
 * 以及 Web 模拟激励视频/Banner/插屏层桥接到统一平台接口。
 */
export class WebPlatformAdapter implements IPlatformAdapter {
  public readonly platform = 'web' as const;
  private readonly canvas: HTMLCanvasElement;
  private readonly adBridge: WebAdOverlayBridge;
  private readonly synth = new WebSoundSynth();

  constructor(canvas: HTMLCanvasElement, adBridge: WebAdOverlayBridge) {
    this.canvas = canvas;
    this.adBridge = adBridge;
  }

  public getCanvas(): HTMLCanvasElement {
    return this.canvas;
  }

  public getViewport(): ViewportInfo {
    const parent = this.canvas.parentElement;
    const width = parent ? parent.clientWidth : window.innerWidth;
    const height = parent ? parent.clientHeight : window.innerHeight;
    return {
      width: Math.max(300, width),
      height: Math.max(520, height),
      pixelRatio: Math.min(window.devicePixelRatio || 1, 2.5),
      safeAreaTop: 0,
      safeAreaBottom: 0,
    };
  }

  public getSafeAreaInsets(): SafeAreaInsets {
    return { top: 0, bottom: 0 };
  }

  public bindPointerEvents(handlers: PointerHandlers): () => void {
    let activePointerId: number | null = null;

    const toLocal = (e: PointerEvent) => {
      const rect = this.canvas.getBoundingClientRect();
      return {
        x: e.clientX - rect.left,
        y: e.clientY - rect.top,
      };
    };

    const onPointerDown = (e: PointerEvent) => {
      if (e.button !== 0 && e.pointerType === 'mouse') return;
      if (activePointerId !== null) return;
      activePointerId = e.pointerId;
      try {
        this.canvas.setPointerCapture(e.pointerId);
      } catch {
        // ignore if pointer capture fails
      }
      const p = toLocal(e);
      handlers.onDown(p.x, p.y);
    };

    const onPointerMove = (e: PointerEvent) => {
      if (activePointerId !== null && e.pointerId !== activePointerId) return;
      const p = toLocal(e);
      // 鼠标悬停也允许平滑预瞄准，按下拖动则同步更新
      handlers.onMove(p.x, p.y);
    };

    const releaseCapture = (pointerId: number) => {
      try {
        if (this.canvas.hasPointerCapture?.(pointerId)) {
          this.canvas.releasePointerCapture(pointerId);
        }
      } catch {
        // ignore release pointer capture failures
      }
    };

    const cancelActivePointer = () => {
      if (activePointerId === null) return;
      const prevId = activePointerId;
      activePointerId = null;
      releaseCapture(prevId);
      handlers.onCancel?.();
    };

    const onPointerUp = (e: PointerEvent) => {
      if (activePointerId === null || e.pointerId !== activePointerId) return;
      activePointerId = null;
      releaseCapture(e.pointerId);
      const p = toLocal(e);
      handlers.onUp(p.x, p.y);
    };

    const onPointerCancel = (e: PointerEvent) => {
      if (activePointerId === null || e.pointerId !== activePointerId) return;
      activePointerId = null;
      releaseCapture(e.pointerId);
      handlers.onCancel?.();
    };

    const onVisibilityChange = () => {
      if (document.hidden) {
        cancelActivePointer();
      }
    };

    this.canvas.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
    window.addEventListener('pointercancel', onPointerCancel);
    window.addEventListener('blur', cancelActivePointer);
    document.addEventListener('visibilitychange', onVisibilityChange);

    return () => {
      this.canvas.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('pointercancel', onPointerCancel);
      window.removeEventListener('blur', cancelActivePointer);
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }

  public onResize(callback: () => void): () => void {
    window.addEventListener('resize', callback);
    return () => window.removeEventListener('resize', callback);
  }

  public onShow(callback: () => void): () => void {
    const visible = () => {
      if (document.visibilityState === 'visible') callback();
    };
    document.addEventListener('visibilitychange', visible);
    window.addEventListener('pageshow', visible);
    return () => {
      document.removeEventListener('visibilitychange', visible);
      window.removeEventListener('pageshow', visible);
    };
  }

  public onHide(callback: () => void): () => void {
    const onVisChange = () => {
      if (document.visibilityState === 'hidden') {
        callback();
      }
    };
    document.addEventListener('visibilitychange', onVisChange);
    window.addEventListener('pagehide', callback);
    return () => {
      document.removeEventListener('visibilitychange', onVisChange);
      window.removeEventListener('pagehide', callback);
    };
  }

  public requestFrame(callback: (timestamp: number) => void): number {
    if (typeof window.requestAnimationFrame === 'function') {
      return window.requestAnimationFrame(callback);
    }
    return window.setTimeout(() => callback(getMonotonicNow()), 16);
  }

  public cancelFrame(id: number): void {
    if (typeof window.cancelAnimationFrame === 'function') {
      window.cancelAnimationFrame(id);
    } else {
      window.clearTimeout(id);
    }
  }

  public createOffscreenCanvas(width: number, height: number): HTMLCanvasElement | null {
    try {
      const off = document.createElement('canvas');
      off.width = Math.max(1, Math.round(width));
      off.height = Math.max(1, Math.round(height));
      return off;
    } catch {
      return null;
    }
  }

  public getStorageItem(key: string): string | null {
    try {
      return window.localStorage.getItem(key);
    } catch {
      return null;
    }
  }

  public setStorageItem(key: string, value: string): void {
    window.localStorage.setItem(key, value);
  }

  public removeStorageItem(key: string): void {
    try {
      window.localStorage.removeItem(key);
    } catch {
      // ignore storage errors
    }
  }

  public vibrate(style: 'light' | 'medium' | 'heavy'): void {
    try {
      if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
        if (style === 'heavy') {
          navigator.vibrate([45, 30, 65]);
        } else {
          navigator.vibrate(style === 'light' ? 12 : 24);
        }
      }
    } catch {
      // ignore vibrate errors
    }
  }

  public playSound(name: SoundEffectName, pitchStep?: number): void {
    this.synth.play(name, pitchStep);
  }

  public setMuted(muted: boolean): void {
    this.synth.setMuted(muted);
  }

  public isMuted(): boolean {
    return this.synth.isMuted();
  }

  public async shareGame(title: string, score: number, modeLabel?: string): Promise<boolean> {
    const shareText = modeLabel
      ? `${title}：我在【${modeLabel}】中砍下 ${score} 分！快来挑战吧！`
      : `${title}：我在本局合成获得了 ${score} 分！快来挑战吧！`;
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      try {
        await navigator.clipboard.writeText(shareText);
        return true;
      } catch {
        // fallback to execCommand copy
      }
    }

    if (typeof document !== 'undefined') {
      const textarea = document.createElement('textarea');
      textarea.value = shareText;
      textarea.setAttribute('readonly', '');
      textarea.style.position = 'fixed';
      textarea.style.left = '-9999px';
      textarea.style.top = '0';
      textarea.style.opacity = '0';
      document.body.appendChild(textarea);
      try {
        textarea.focus();
        textarea.select();
        textarea.setSelectionRange(0, shareText.length);
        if (typeof document.execCommand === 'function' && document.execCommand('copy')) {
          return true;
        }
      } catch {
        // fallback to lightweight share modal
      } finally {
        document.body.removeChild(textarea);
      }
    }

    return this.adBridge.showShareFallback(shareText);
  }

  public showRewardedVideoRaw(
    scene: RewardedAdScene,
    rewardDesc: string,
  ): Promise<RewardedAdResult> {
    return this.adBridge.showRewardedVideo(scene, rewardDesc);
  }

  public showBannerRaw(): void {
    this.adBridge.setBannerVisible(true);
  }

  public hideBannerRaw(): void {
    this.adBridge.setBannerVisible(false);
  }

  public setBannerSafeRect(rect: {
    left: number;
    top: number;
    width: number;
    height: number;
  }): void {
    this.adBridge.setBannerRect?.(rect);
  }

  public isBannerOverlayVisible(): boolean {
    return this.adBridge.isBannerVisible?.() ?? false;
  }

  public showInterstitialRaw(scene: string): Promise<InterstitialResult> {
    return this.adBridge.showInterstitial(scene);
  }

  public trackEventRaw(_event: AnalyticsEvent): void {
    // Web 模式下由 AdManager 订阅并展示在 IAA 调试台中
  }

  public destroy(): void {
    this.adBridge.setBannerVisible(false);
    this.adBridge.destroy?.();
    this.synth.close();
  }
}
