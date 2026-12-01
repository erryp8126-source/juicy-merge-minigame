import { createTouchHandlers } from './touchHandlers';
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

const REWARDED_AD_LOAD_TIMEOUT_MS = 18_000;
const INTERSTITIAL_LOAD_TIMEOUT_MS = 10_000;
const AD_ONSHOW_CLOSE_FALLBACK_MS = 2500;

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
  private pendingRewardFinish: ((res: RewardedAdResult) => void) | null = null;
  private activeRewardScene: RewardedAdScene | null = null;
  private isRetryingRewarded = false;
  private lastRewardErrorCode: string | number | null = null;

  private bannerAd: any = null;
  private bannerResizeHandler: ((size: { width: number; height: number }) => void) | null = null;
  private bannerErrorHandler: (() => void) | null = null;
  private bannerHeight = 0;
  private bannerVisible = false;
  private readonly resizeListeners = new Set<() => void>();

  private interstitialAd: any = null;
  private interstitialCloseHandler: (() => void) | null = null;
  private interstitialErrorHandler: (() => void) | null = null;
  private pendingInterstitialFinish: ((res: InterstitialResult) => void) | null = null;
  private isRetryingInterstitial = false;
  private rewardedAdShown = false;
  private interstitialAdShown = false;
  private adCloseFallbackTimer: ReturnType<typeof setTimeout> | null = null;
  private adLifecycleShowHandler: (() => void) | null = null;
  private adLifecycleHideHandler: (() => void) | null = null;

  constructor() {
    this.canvas = tt.createCanvas();
    this.audioPool = new MiniGameAudioPool(tt);
    if (typeof tt.showShareMenu === 'function') {
      tt.showShareMenu({ withShareTicket: false });
    }
    this.initRewardedVideoSingleton();
    this.bindAdLifecycleWatchers();
  }

  private clearAdCloseFallbackTimer(): void {
    if (this.adCloseFallbackTimer !== null) {
      clearTimeout(this.adCloseFallbackTimer);
      this.adCloseFallbackTimer = null;
    }
  }

  private bindAdLifecycleWatchers(): void {
    this.adLifecycleHideHandler = () => {
      this.clearAdCloseFallbackTimer();
    };
    this.adLifecycleShowHandler = () => {
      if (this.destroyed) return;
      const hasPendingReward = this.rewardedAdShown && Boolean(this.pendingRewardFinish);
      const hasPendingInterstitial =
        this.interstitialAdShown && Boolean(this.pendingInterstitialFinish);
      if (!hasPendingReward && !hasPendingInterstitial) return;
      this.clearAdCloseFallbackTimer();
      this.adCloseFallbackTimer = setTimeout(() => {
        this.adCloseFallbackTimer = null;
        if (this.destroyed) return;
        if (this.interstitialAdShown && this.pendingInterstitialFinish) {
          this.pendingInterstitialFinish({ shown: true, reason: 'shown' });
        }
        if (this.rewardedAdShown && this.pendingRewardFinish) {
          const scene = this.activeRewardScene || 'revive';
          this.pendingRewardFinish({
            rewarded: false,
            reason: 'abandoned',
            scene,
            message: '广告状态异常，请稍后重试',
          });
        }
      }, AD_ONSHOW_CLOSE_FALLBACK_MS);
    };
    tt.onHide?.(this.adLifecycleHideHandler);
    tt.onShow?.(this.adLifecycleShowHandler);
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
      const bannerInset = this.bannerVisible && this.bannerHeight > 0 ? this.bannerHeight : 0;
      const rawBottom = bannerInset > 0 ? safeBottom + bannerInset : safeBottom;
      const maxBottom =
        windowHeight > 0 ? Math.round(windowHeight * (bannerInset > 0 ? 0.28 : 0.15)) : rawBottom;
      return {
        top: Math.min(rawTop, maxTop),
        bottom: Math.min(rawBottom, maxBottom),
      };
    } catch {
      return { top: 0, bottom: 0 };
    }
  }

  public bindPointerEvents(handlers: PointerHandlers): () => void {
    const { onTouchStart, onTouchMove, onTouchEnd, onTouchCancel, reset } =
      createTouchHandlers(handlers);

    tt.onTouchStart(onTouchStart);
    tt.onTouchMove(onTouchMove);
    tt.onTouchEnd(onTouchEnd);
    tt.onTouchCancel(onTouchCancel);
    tt.onHide?.(reset);

    return () => {
      tt.offTouchStart?.(onTouchStart);
      tt.offTouchMove?.(onTouchMove);
      tt.offTouchEnd?.(onTouchEnd);
      tt.offTouchCancel?.(onTouchCancel);
      tt.offHide?.(reset);
    };
  }

  public onResize(callback: () => void): () => void {
    this.resizeListeners.add(callback);
    const hasNative = typeof tt.onWindowResize === 'function';
    if (hasNative) {
      tt.onWindowResize(callback);
    }
    return () => {
      this.resizeListeners.delete(callback);
      if (hasNative) {
        tt.offWindowResize?.(callback);
      }
    };
  }

  private notifyResize(): void {
    if (this.destroyed) return;
    for (const listener of this.resizeListeners) {
      try {
        listener();
      } catch {
        // ignore resize callback errors
      }
    }
  }

  public onShow(callback: () => void): () => void {
    tt.onShow?.(callback);
    return () => tt.offShow?.(callback);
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
    tt.setStorageSync(key, value);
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
    if (!this.rewardedAd) return;

    this.rewardedCloseHandler = (res: { isEnded?: boolean }) => {
      const finish = this.pendingRewardFinish;
      if (!finish) return;
      const scene = this.activeRewardScene || 'revive';
      const completed = Boolean(res?.isEnded);
      finish({
        rewarded: completed,
        reason: completed ? 'completed' : 'abandoned',
        scene,
        message: completed ? '奖励已发放' : '未完整观看视频，无法领取奖励',
      });
    };

    this.rewardedErrorHandler = (err: any) => {
      this.lastRewardErrorCode = err?.errCode ?? null;
      // 首次 show() 失败后会自动触发 load().then(() => show()) 重试，重试期间忽略首次 onError
      if (this.isRetryingRewarded) {
        return;
      }
      const finish = this.pendingRewardFinish;
      if (!finish) return;
      const scene = this.activeRewardScene || 'revive';
      finish({
        rewarded: false,
        reason: 'load_failed',
        scene,
        message: `暂无可用广告（${err?.errCode ?? 'ERR'}），请稍后重试`,
      });
    };

    this.rewardedAd.onClose?.(this.rewardedCloseHandler);
    this.rewardedAd.onError?.(this.rewardedErrorHandler);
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

    if (this.pendingRewardFinish) {
      const prevFinish = this.pendingRewardFinish;
      const prevScene = this.activeRewardScene || scene;
      prevFinish({ rewarded: false, reason: 'abandoned', scene: prevScene });
    }

    return new Promise((resolve) => {
      let settled = false;
      let loadTimer: ReturnType<typeof setTimeout> | null = null;

      const clearLoadTimer = () => {
        if (loadTimer !== null) {
          clearTimeout(loadTimer);
          loadTimer = null;
        }
      };

      const finish = (res: RewardedAdResult) => {
        if (settled) return;
        settled = true;
        clearLoadTimer();
        this.clearAdCloseFallbackTimer();
        if (this.pendingRewardFinish === finish) {
          this.pendingRewardFinish = null;
          this.activeRewardScene = null;
          this.isRetryingRewarded = false;
          this.rewardedAdShown = false;
          this.lastRewardErrorCode = null;
        }
        resolve(res);
      };

      this.pendingRewardFinish = finish;
      this.activeRewardScene = scene;
      this.isRetryingRewarded = true;
      this.rewardedAdShown = false;
      this.lastRewardErrorCode = null;

      loadTimer = setTimeout(() => {
        finish({
          rewarded: false,
          reason: 'load_failed',
          scene,
          message: '广告加载超时，请稍后重试',
        });
      }, REWARDED_AD_LOAD_TIMEOUT_MS);

      Promise.resolve()
        .then(() => {
          if (
            settled ||
            this.destroyed ||
            !this.rewardedAd ||
            this.pendingRewardFinish !== finish
          ) {
            return Promise.reject(new Error('rewarded_ad_unavailable'));
          }
          return this.rewardedAd.show();
        })
        .catch(() => {
          if (
            settled ||
            this.destroyed ||
            !this.rewardedAd ||
            this.pendingRewardFinish !== finish
          ) {
            return Promise.reject(new Error('rewarded_ad_unavailable'));
          }
          return Promise.resolve(this.rewardedAd.load()).then(() => {
            if (
              settled ||
              this.destroyed ||
              !this.rewardedAd ||
              this.pendingRewardFinish !== finish
            ) {
              return Promise.reject(new Error('rewarded_ad_unavailable'));
            }
            return this.rewardedAd.show();
          });
        })
        .then(() => {
          if (settled || this.pendingRewardFinish !== finish) return;
          clearLoadTimer();
          this.isRetryingRewarded = false;
          this.rewardedAdShown = true;
        })
        .catch((err: any) => {
          const code = err?.errCode ?? this.lastRewardErrorCode ?? 'ERR';
          finish({
            rewarded: false,
            reason: 'load_failed',
            scene,
            message: `广告拉取失败（${code}），请稍后重试`,
          });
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
      if (!this.bannerAd) return;
      this.bannerResizeHandler = (size: { width: number; height: number }) => {
        if (!this.bannerAd) return;
        const latestVp = this.getViewport();
        const bannerW =
          Number.isFinite(size?.width) && size.width > 0 ? size.width : targetWidth;
        const bannerH =
          Number.isFinite(size?.height) && size.height > 0 ? Math.ceil(size.height) : 0;
        this.bannerAd.style.left = (latestVp.width - bannerW) / 2;
        this.bannerAd.style.top = latestVp.height - latestVp.safeAreaBottom - bannerH;
        if (bannerH !== this.bannerHeight) {
          this.bannerHeight = bannerH;
          this.notifyResize();
        }
      };
      this.bannerErrorHandler = () => {
        if (this.bannerVisible || this.bannerHeight > 0) {
          this.bannerVisible = false;
          this.bannerHeight = 0;
          this.notifyResize();
        }
      };
      this.bannerAd.onResize(this.bannerResizeHandler);
      this.bannerAd.onError(this.bannerErrorHandler);
    }
    const wasVisible = this.bannerVisible;
    this.bannerVisible = true;
    if (!wasVisible && this.bannerHeight > 0) {
      this.notifyResize();
    }
    Promise.resolve(this.bannerAd.show?.()).catch(() => {
      if (this.bannerVisible) {
        this.bannerVisible = false;
        this.notifyResize();
      }
    });
  }

  public hideBannerRaw(): void {
    this.bannerAd?.hide?.();
    if (this.bannerVisible) {
      this.bannerVisible = false;
      this.notifyResize();
    }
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
      if (!this.interstitialAd) {
        return Promise.resolve({ shown: false, reason: 'unsupported' });
      }
      this.interstitialCloseHandler = () => {
        this.pendingInterstitialFinish?.({ shown: true, reason: 'shown' });
      };
      this.interstitialErrorHandler = () => {
        if (this.isRetryingInterstitial) return;
        this.pendingInterstitialFinish?.({ shown: false, reason: 'load_failed' });
      };
      this.interstitialAd.onClose?.(this.interstitialCloseHandler);
      this.interstitialAd.onError?.(this.interstitialErrorHandler);
    }

    if (this.pendingInterstitialFinish) {
      this.pendingInterstitialFinish({ shown: false, reason: 'load_failed' });
    }

    return new Promise((resolve) => {
      let settled = false;
      let loadTimer: ReturnType<typeof setTimeout> | null = null;

      const clearLoadTimer = () => {
        if (loadTimer !== null) {
          clearTimeout(loadTimer);
          loadTimer = null;
        }
      };

      const finish = (res: InterstitialResult) => {
        if (settled) return;
        settled = true;
        clearLoadTimer();
        this.clearAdCloseFallbackTimer();
        if (this.pendingInterstitialFinish === finish) {
          this.pendingInterstitialFinish = null;
          this.isRetryingInterstitial = false;
          this.interstitialAdShown = false;
        }
        resolve(res);
      };

      this.pendingInterstitialFinish = finish;
      this.isRetryingInterstitial = true;
      this.interstitialAdShown = false;

      loadTimer = setTimeout(() => {
        finish({ shown: false, reason: 'load_failed' });
      }, INTERSTITIAL_LOAD_TIMEOUT_MS);

      Promise.resolve()
        .then(() => {
          if (
            settled ||
            this.destroyed ||
            !this.interstitialAd ||
            this.pendingInterstitialFinish !== finish
          ) {
            return Promise.reject(new Error('interstitial_unavailable'));
          }
          return this.interstitialAd.show();
        })
        .catch(() => {
          if (
            settled ||
            this.destroyed ||
            !this.interstitialAd ||
            this.pendingInterstitialFinish !== finish
          ) {
            return Promise.reject(new Error('interstitial_unavailable'));
          }
          return Promise.resolve(this.interstitialAd.load?.()).then(() => {
            if (
              settled ||
              this.destroyed ||
              !this.interstitialAd ||
              this.pendingInterstitialFinish !== finish
            ) {
              return Promise.reject(new Error('interstitial_unavailable'));
            }
            return this.interstitialAd.show();
          });
        })
        .then(() => {
          if (settled || this.pendingInterstitialFinish !== finish) return;
          clearLoadTimer();
          this.isRetryingInterstitial = false;
          if (typeof this.interstitialAd?.onClose !== 'function') {
            finish({ shown: true, reason: 'shown' });
          } else {
            this.interstitialAdShown = true;
          }
        })
        .catch(() => {
          finish({ shown: false, reason: 'load_failed' });
        });
    });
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

    if (this.pendingRewardFinish) {
      const finish = this.pendingRewardFinish;
      const scene = this.activeRewardScene || 'revive';
      finish({ rewarded: false, reason: 'abandoned', scene });
    }
    if (this.pendingInterstitialFinish) {
      this.pendingInterstitialFinish({ shown: false, reason: 'load_failed' });
    }
    this.clearAdCloseFallbackTimer();
    if (this.adLifecycleShowHandler) {
      tt.offShow?.(this.adLifecycleShowHandler);
      this.adLifecycleShowHandler = null;
    }
    if (this.adLifecycleHideHandler) {
      tt.offHide?.(this.adLifecycleHideHandler);
      this.adLifecycleHideHandler = null;
    }
    this.isRetryingRewarded = false;
    this.isRetryingInterstitial = false;
    this.rewardedAdShown = false;
    this.interstitialAdShown = false;
    this.lastRewardErrorCode = null;
    this.bannerHeight = 0;
    this.bannerVisible = false;
    this.resizeListeners.clear();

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
      if (this.interstitialCloseHandler) this.interstitialAd.offClose?.(this.interstitialCloseHandler);
      if (this.interstitialErrorHandler) this.interstitialAd.offError?.(this.interstitialErrorHandler);
      this.interstitialAd.destroy?.();
      this.interstitialCloseHandler = null;
      this.interstitialErrorHandler = null;
      this.interstitialAd = null;
    }

    this.audioPool.destroy();
  }
}
