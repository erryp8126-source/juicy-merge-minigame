import { AD_CONFIG, type RewardedAdScene } from '../config/adConfig';
import { MiniGameAudioPool } from './MiniGameAudioPool';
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

/* eslint-disable @typescript-eslint/no-explicit-any */
declare const tt: any;

function isPlaceholderId(adUnitId: string): boolean {
  return !adUnitId || adUnitId.includes('replace-me');
}

/**
 * 抖音小游戏适配层（tt API）
 * 完整封装：Canvas、离屏画布、触摸、存储、震动、音效池、激励视频单例与发奖校验、Banner 安全区定位、插屏广告
 */
export class DouyinPlatformAdapter implements IPlatformAdapter {
  public readonly platform = 'douyin' as const;
  private canvas: HTMLCanvasElement;
  private readonly audioPool: MiniGameAudioPool;
  private destroyed = false;

  private rewardedAd: any = null;
  private rewardedCloseHandler: ((res: { isEnded?: boolean }) => void) | null = null;
  private rewardedErrorHandler: ((err: any) => void) | null = null;
  private pendingRewardResolve: ((res: RewardedAdResult) => void) | null = null;
  private activeRewardScene: RewardedAdScene | null = null;

  private bannerAd: any = null;
  private bannerResizeHandler: ((size: { width: number; height: number }) => void) | null = null;
  private bannerErrorHandler: (() => void) | null = null;

  private interstitialAd: any = null;
  private interstitialErrorHandler: (() => void) | null = null;

  constructor() {
    this.canvas = tt.createCanvas();
    this.audioPool = new MiniGameAudioPool(tt);
    if (typeof tt.showShareMenu === 'function') {
      tt.showShareMenu({ withShareTicket: false });
    }
    this.initRewardedVideoSingleton();
  }

  public getCanvas(): HTMLCanvasElement {
    return this.canvas;
  }

  public getViewport(): ViewportInfo {
    const info = tt.getSystemInfoSync();
    const safeArea = info.safeArea || { top: 0, bottom: info.windowHeight };
    return {
      width: info.windowWidth,
      height: info.windowHeight,
      pixelRatio: Math.min(info.pixelRatio || 2, 3),
      safeAreaTop: Math.max(0, safeArea.top || 0),
      safeAreaBottom: Math.max(0, info.windowHeight - (safeArea.bottom || info.windowHeight)),
    };
  }

  public getSafeAreaInsets(): SafeAreaInsets {
    try {
      const info = tt.getSystemInfoSync();
      const windowHeight = Number(info?.windowHeight) || 0;
      const safeArea = info?.safeArea;
      const safeTop = Math.max(0, Number(safeArea?.top) || 0);
      const safeBottom =
        windowHeight > 0 && safeArea?.bottom
          ? Math.max(0, windowHeight - Number(safeArea.bottom))
          : 0;

      let capsuleBottom = 0;
      if (typeof tt.getMenuButtonBoundingClientRect === 'function') {
        const rect = tt.getMenuButtonBoundingClientRect();
        if (rect && Number.isFinite(rect.bottom) && rect.bottom > 0) {
          capsuleBottom = rect.bottom + 6;
        }
      }

      const rawTop = Math.max(safeTop, capsuleBottom);
      const maxTop = windowHeight > 0 ? Math.round(windowHeight * 0.25) : rawTop;
      const maxBottom = windowHeight > 0 ? Math.round(windowHeight * 0.15) : safeBottom;
      return {
        top: Math.min(rawTop, maxTop),
        bottom: Math.min(safeBottom, maxBottom),
      };
    } catch {
      return { top: 0, bottom: 0 };
    }
  }

  public bindPointerEvents(handlers: PointerHandlers): () => void {
    const onTouchStart = (e: any) => {
      const t = e.changedTouches?.[0] || e.touches?.[0];
      if (t) handlers.onDown(t.clientX, t.clientY);
    };
    const onTouchMove = (e: any) => {
      const t = e.changedTouches?.[0] || e.touches?.[0];
      if (t) handlers.onMove(t.clientX, t.clientY);
    };
    const onTouchEnd = (e: any) => {
      const t = e.changedTouches?.[0];
      if (t) handlers.onUp(t.clientX, t.clientY);
    };
    const onTouchCancel = () => {
      handlers.onCancel?.();
    };

    tt.onTouchStart(onTouchStart);
    tt.onTouchMove(onTouchMove);
    tt.onTouchEnd(onTouchEnd);
    tt.onTouchCancel(onTouchCancel);

    return () => {
      tt.offTouchStart?.(onTouchStart);
      tt.offTouchMove?.(onTouchMove);
      tt.offTouchEnd?.(onTouchEnd);
      tt.offTouchCancel?.(onTouchCancel);
    };
  }

  public onResize(callback: () => void): () => void {
    if (typeof tt.onWindowResize !== 'function') return () => {};
    tt.onWindowResize(callback);
    return () => tt.offWindowResize?.(callback);
  }

  public onHide(callback: () => void): () => void {
    if (typeof tt.onHide !== 'function') return () => {};
    tt.onHide(callback);
    return () => tt.offHide?.(callback);
  }

  public requestFrame(callback: (timestamp: number) => void): number {
    if (typeof requestAnimationFrame === 'function') {
      return requestAnimationFrame(callback);
    }
    return setTimeout(() => callback(getMonotonicNow()), 16) as unknown as number;
  }

  public cancelFrame(id: number): void {
    if (typeof cancelAnimationFrame === 'function') {
      cancelAnimationFrame(id);
    } else {
      clearTimeout(id);
    }
  }

  public createOffscreenCanvas(width: number, height: number): HTMLCanvasElement | null {
    try {
      if (typeof tt.createCanvas !== 'function') return null;
      const off = tt.createCanvas() as HTMLCanvasElement;
      off.width = Math.max(1, Math.round(width));
      off.height = Math.max(1, Math.round(height));
      return off;
    } catch {
      return null;
    }
  }

  public getStorageItem(key: string): string | null {
    try {
      const val = tt.getStorageSync(key);
      return val === '' || val === undefined || val === null ? null : String(val);
    } catch {
      return null;
    }
  }

  public setStorageItem(key: string, value: string): void {
    try {
      tt.setStorageSync(key, value);
    } catch {
      // ignore storage errors
    }
  }

  public removeStorageItem(key: string): void {
    try {
      tt.removeStorageSync?.(key);
    } catch {
      // ignore storage errors
    }
  }

  public vibrate(style: 'light' | 'medium' | 'heavy'): void {
    try {
      if (style === 'heavy' && typeof tt.vibrateLong === 'function') {
        tt.vibrateLong();
        return;
      }
      if (typeof tt.vibrateShort === 'function') {
        tt.vibrateShort({ type: style });
      }
    } catch {
      // ignore vibrate failures
    }
  }

  public playSound(name: SoundEffectName, pitchStep?: number): void {
    this.audioPool.play(name, pitchStep);
  }

  public setMuted(muted: boolean): void {
    this.audioPool.setMuted(muted);
  }

  public isMuted(): boolean {
    return this.audioPool.isMuted();
  }

  public async shareGame(title: string, score: number, modeLabel?: string): Promise<boolean> {
    if (typeof tt.shareAppMessage !== 'function') return false;
    const shareTitle = modeLabel
      ? `${title} 我在【${modeLabel}】中砍下 ${score} 分，敢来挑战吗？`
      : `${title} 我合成了 ${score} 分，敢来挑战吗？`;
    return new Promise((resolve) => {
      let settled = false;
      let timerId: ReturnType<typeof setTimeout> | null = null;

      const finish = (ok: boolean) => {
        if (settled) return;
        settled = true;
        if (timerId !== null) {
          clearTimeout(timerId);
          timerId = null;
        }
        resolve(ok);
      };

      // 超时兜底防止部分客户端用户取消分享时不触发回调导致永久挂起
      timerId = setTimeout(() => finish(false), 15_000);

      try {
        tt.shareAppMessage({
          title: shareTitle,
          success: () => finish(true),
          fail: () => finish(false),
          complete: () => finish(false),
        });
      } catch {
        finish(false);
      }
    });
  }

  private initRewardedVideoSingleton(): void {
    const adUnitId = AD_CONFIG.douyin.rewardedVideo;
    if (isPlaceholderId(adUnitId) || typeof tt.createRewardedVideoAd !== 'function') {
      return;
    }
    this.rewardedAd = tt.createRewardedVideoAd({ adUnitId });

    this.rewardedCloseHandler = (res: { isEnded?: boolean }) => {
      const resolver = this.pendingRewardResolve;
      const scene = this.activeRewardScene || 'revive';
      this.pendingRewardResolve = null;
      this.activeRewardScene = null;
      if (!resolver) return;

      const completed = Boolean(res?.isEnded);
      resolver({
        rewarded: completed,
        reason: completed ? 'completed' : 'abandoned',
        scene,
        message: completed ? '奖励已发放' : '未完整观看视频，无法领取奖励',
      });
    };

    this.rewardedErrorHandler = (err: any) => {
      const resolver = this.pendingRewardResolve;
      const scene = this.activeRewardScene || 'revive';
      this.pendingRewardResolve = null;
      this.activeRewardScene = null;
      if (resolver) {
        resolver({
          rewarded: false,
          reason: 'load_failed',
          scene,
          message: `暂无可用广告（${err?.errCode ?? 'ERR'}），请稍后重试`,
        });
      }
    };

    this.rewardedAd.onClose(this.rewardedCloseHandler);
    this.rewardedAd.onError(this.rewardedErrorHandler);
  }

  public showRewardedVideoRaw(
    scene: RewardedAdScene,
    _rewardDesc: string,
  ): Promise<RewardedAdResult> {
    if (this.destroyed || !this.rewardedAd) {
      return Promise.resolve({
        rewarded: false,
        reason: 'unsupported',
        scene,
        message: '请先在 src/config/adConfig.ts 配置抖音激励视频 adUnitId',
      });
    }

    return new Promise((resolve) => {
      this.pendingRewardResolve = resolve;
      this.activeRewardScene = scene;

      this.rewardedAd
        .show()
        .catch(() => this.rewardedAd?.load().then(() => this.rewardedAd?.show()))
        .catch(() => {
          if (this.pendingRewardResolve) {
            const cb = this.pendingRewardResolve;
            this.pendingRewardResolve = null;
            this.activeRewardScene = null;
            cb({
              rewarded: false,
              reason: 'load_failed',
              scene,
              message: '广告拉取失败，请稍后重试',
            });
          }
        });
    });
  }

  public showBannerRaw(): void {
    const adUnitId = AD_CONFIG.douyin.banner;
    if (this.destroyed || isPlaceholderId(adUnitId) || typeof tt.createBannerAd !== 'function') return;

    const vp = this.getViewport();
    const targetWidth = Math.min(300, vp.width - 24);
    if (!this.bannerAd) {
      this.bannerAd = tt.createBannerAd({
        adUnitId,
        adIntervals: 30,
        style: {
          width: targetWidth,
          left: (vp.width - targetWidth) / 2,
          top: vp.height - vp.safeAreaBottom - 60,
        },
      });
      this.bannerResizeHandler = (size: { width: number; height: number }) => {
        if (!this.bannerAd) return;
        const latestVp = this.getViewport();
        this.bannerAd.style.left = (latestVp.width - size.width) / 2;
        this.bannerAd.style.top = latestVp.height - latestVp.safeAreaBottom - size.height;
      };
      this.bannerErrorHandler = () => {};
      this.bannerAd.onResize(this.bannerResizeHandler);
      this.bannerAd.onError(this.bannerErrorHandler);
    }
    this.bannerAd.show?.().catch(() => {});
  }

  public hideBannerRaw(): void {
    this.bannerAd?.hide?.();
  }

  public showInterstitialRaw(_scene: string): Promise<InterstitialResult> {
    const adUnitId = AD_CONFIG.douyin.interstitial;
    if (
      this.destroyed ||
      isPlaceholderId(adUnitId) ||
      typeof tt.createInterstitialAd !== 'function'
    ) {
      return Promise.resolve({ shown: false, reason: 'unsupported' });
    }

    if (!this.interstitialAd) {
      this.interstitialAd = tt.createInterstitialAd({ adUnitId });
      this.interstitialErrorHandler = () => {};
      this.interstitialAd.onError(this.interstitialErrorHandler);
    }

    return this.interstitialAd
      .show()
      .catch(() => this.interstitialAd?.load().then(() => this.interstitialAd?.show()))
      .then(() => ({ shown: true, reason: 'shown' as const }))
      .catch(() => ({ shown: false, reason: 'load_failed' as const }));
  }

  public trackEventRaw(event: AnalyticsEvent): void {
    if (typeof tt.reportAnalytics === 'function') {
      try {
        tt.reportAnalytics(event.name, event.params || {});
      } catch {
        // ignore report errors
      }
    }
  }

  public destroy(): void {
    if (this.destroyed) return;
    this.destroyed = true;

    if (this.pendingRewardResolve) {
      const cb = this.pendingRewardResolve;
      const scene = this.activeRewardScene || 'revive';
      this.pendingRewardResolve = null;
      this.activeRewardScene = null;
      cb({ rewarded: false, reason: 'abandoned', scene });
    }

    if (this.rewardedAd) {
      if (this.rewardedCloseHandler) this.rewardedAd.offClose?.(this.rewardedCloseHandler);
      if (this.rewardedErrorHandler) this.rewardedAd.offError?.(this.rewardedErrorHandler);
      this.rewardedCloseHandler = null;
      this.rewardedErrorHandler = null;
      this.rewardedAd = null;
    }

    if (this.bannerAd) {
      if (this.bannerResizeHandler) this.bannerAd.offResize?.(this.bannerResizeHandler);
      if (this.bannerErrorHandler) this.bannerAd.offError?.(this.bannerErrorHandler);
      this.bannerAd.destroy?.();
      this.bannerResizeHandler = null;
      this.bannerErrorHandler = null;
      this.bannerAd = null;
    }

    if (this.interstitialAd) {
      if (this.interstitialErrorHandler) this.interstitialAd.offError?.(this.interstitialErrorHandler);
      this.interstitialAd.destroy?.();
      this.interstitialErrorHandler = null;
      this.interstitialAd = null;
    }

    this.audioPool.destroy();
  }
}
