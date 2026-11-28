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
declare const wx: any;

function isPlaceholderId(adUnitId: string): boolean {
  return !adUnitId || adUnitId.includes('replace-me');
}

/**
 * 微信小游戏适配层（wx API）
 * 完整封装：Canvas、离屏画布、触摸、存储、震动、音效池、激励视频单例与发奖校验、Banner 安全区定位、插屏广告
 */
export class WeChatPlatformAdapter implements IPlatformAdapter {
  public readonly platform = 'wechat' as const;
  private canvas: HTMLCanvasElement;
  private readonly audioPool: MiniGameAudioPool;
  private destroyed = false;

  private rewardedAd: any = null;
  private rewardedCloseHandler: ((res: { isEnded?: boolean } | undefined) => void) | null = null;
  private rewardedErrorHandler: ((err: any) => void) | null = null;
  private pendingRewardResolve: ((res: RewardedAdResult) => void) | null = null;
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
  private interstitialErrorHandler: (() => void) | null = null;

  constructor() {
    this.canvas = wx.createCanvas();
    this.audioPool = new MiniGameAudioPool(wx);
    if (typeof wx.showShareMenu === 'function') {
      wx.showShareMenu({ withShareTicket: true, menus: ['shareAppMessage', 'shareTimeline'] });
    }
    this.initRewardedVideoSingleton();
  }

  public getCanvas(): HTMLCanvasElement {
    return this.canvas;
  }

  public getViewport(): ViewportInfo {
    const info =
      typeof wx.getWindowInfo === 'function' ? wx.getWindowInfo() : wx.getSystemInfoSync();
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
      const info =
        typeof wx.getWindowInfo === 'function' ? wx.getWindowInfo() : wx.getSystemInfoSync();
      const windowHeight = Number(info?.windowHeight) || 0;
      const safeArea = info?.safeArea;
      const safeTop = Math.max(0, Number(safeArea?.top) || 0);
      const safeBottom =
        windowHeight > 0 && safeArea?.bottom
          ? Math.max(0, windowHeight - Number(safeArea.bottom))
          : 0;

      let capsuleBottom = 0;
      if (typeof wx.getMenuButtonBoundingClientRect === 'function') {
        const rect = wx.getMenuButtonBoundingClientRect();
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

    wx.onTouchStart(onTouchStart);
    wx.onTouchMove(onTouchMove);
    wx.onTouchEnd(onTouchEnd);
    wx.onTouchCancel(onTouchCancel);

    return () => {
      wx.offTouchStart?.(onTouchStart);
      wx.offTouchMove?.(onTouchMove);
      wx.offTouchEnd?.(onTouchEnd);
      wx.offTouchCancel?.(onTouchCancel);
    };
  }

  public onResize(callback: () => void): () => void {
    this.resizeListeners.add(callback);
    const hasNative = typeof wx.onWindowResize === 'function';
    if (hasNative) {
      wx.onWindowResize(callback);
    }
    return () => {
      this.resizeListeners.delete(callback);
      if (hasNative) {
        wx.offWindowResize?.(callback);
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

  public onHide(callback: () => void): () => void {
    if (typeof wx.onHide !== 'function') return () => {};
    wx.onHide(callback);
    return () => wx.offHide?.(callback);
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
      if (typeof wx.createCanvas !== 'function') return null;
      const off = wx.createCanvas() as HTMLCanvasElement;
      off.width = Math.max(1, Math.round(width));
      off.height = Math.max(1, Math.round(height));
      return off;
    } catch {
      return null;
    }
  }

  public getStorageItem(key: string): string | null {
    try {
      const val = wx.getStorageSync(key);
      return val === '' || val === undefined || val === null ? null : String(val);
    } catch {
      return null;
    }
  }

  public setStorageItem(key: string, value: string): void {
    try {
      wx.setStorageSync(key, value);
    } catch {
      // ignore storage quota errors
    }
  }

  public removeStorageItem(key: string): void {
    try {
      wx.removeStorageSync?.(key);
    } catch {
      // ignore storage errors
    }
  }

  public vibrate(style: 'light' | 'medium' | 'heavy'): void {
    try {
      if (style === 'heavy' && typeof wx.vibrateLong === 'function') {
        wx.vibrateLong();
        return;
      }
      if (typeof wx.vibrateShort === 'function') {
        wx.vibrateShort({ type: style });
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
    if (typeof wx.shareAppMessage !== 'function') return false;
    const shareTitle = modeLabel
      ? `${title} 我在【${modeLabel}】中砍下 ${score} 分，快来挑战！`
      : `${title} 我合成了 ${score} 分，快来挑战！`;
    wx.shareAppMessage({
      title: shareTitle,
    });
    return true;
  }

  private settlePendingReward(res: RewardedAdResult): void {
    const resolver = this.pendingRewardResolve;
    this.pendingRewardResolve = null;
    this.activeRewardScene = null;
    this.isRetryingRewarded = false;
    this.lastRewardErrorCode = null;
    if (resolver) {
      resolver(res);
    }
  }

  private initRewardedVideoSingleton(): void {
    const adUnitId = AD_CONFIG.wechat.rewardedVideo;
    if (isPlaceholderId(adUnitId) || typeof wx.createRewardedVideoAd !== 'function') {
      return;
    }
    this.rewardedAd = wx.createRewardedVideoAd({ adUnitId });

    this.rewardedCloseHandler = (res: { isEnded?: boolean } | undefined) => {
      if (!this.pendingRewardResolve) return;
      const scene = this.activeRewardScene || 'revive';
      const completed = !res || Boolean(res.isEnded);
      this.settlePendingReward({
        rewarded: completed,
        reason: completed ? 'completed' : 'abandoned',
        scene,
        message: completed ? '奖励已发放' : '完整观看视频才能领取奖励哦',
      });
    };

    this.rewardedErrorHandler = (err: any) => {
      this.lastRewardErrorCode = err?.errCode ?? null;
      // 首次 show() 失败后会自动触发 load().then(() => show()) 重试，重试期间忽略首次 onError
      if (this.isRetryingRewarded) {
        return;
      }
      if (!this.pendingRewardResolve) return;
      const scene = this.activeRewardScene || 'revive';
      this.settlePendingReward({
        rewarded: false,
        reason: 'load_failed',
        scene,
        message: `暂无可用广告（${err?.errCode ?? 'ERR'}），请稍后再试`,
      });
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
        message: '请先在 src/config/adConfig.ts 配置微信激励视频 adUnitId',
      });
    }

    return new Promise((resolve) => {
      this.pendingRewardResolve = resolve;
      this.activeRewardScene = scene;
      this.isRetryingRewarded = true;
      this.lastRewardErrorCode = null;

      let initialShowPromise: Promise<unknown>;
      try {
        initialShowPromise = Promise.resolve(this.rewardedAd.show());
      } catch (err) {
        initialShowPromise = Promise.reject(err);
      }

      initialShowPromise
        .catch(() => {
          if (this.destroyed || !this.rewardedAd) {
            return Promise.reject(new Error('rewarded_ad_unavailable'));
          }
          return Promise.resolve(this.rewardedAd.load()).then(() => {
            if (this.destroyed || !this.rewardedAd) {
              return Promise.reject(new Error('rewarded_ad_unavailable'));
            }
            return this.rewardedAd.show();
          });
        })
        .then(() => {
          this.isRetryingRewarded = false;
        })
        .catch((err: any) => {
          if (!this.pendingRewardResolve) return;
          const code = err?.errCode ?? this.lastRewardErrorCode ?? 'ERR';
          this.settlePendingReward({
            rewarded: false,
            reason: 'load_failed',
            scene,
            message: `广告加载失败（${code}），请稍后重试`,
          });
        });
    });
  }

  public showBannerRaw(): void {
    const adUnitId = AD_CONFIG.wechat.banner;
    if (this.destroyed || isPlaceholderId(adUnitId) || typeof wx.createBannerAd !== 'function') return;

    const vp = this.getViewport();
    const targetWidth = Math.min(320, Math.max(300, vp.width - 24));
    if (!this.bannerAd) {
      this.bannerAd = wx.createBannerAd({
        adUnitId,
        adIntervals: 30,
        style: {
          left: (vp.width - targetWidth) / 2,
          top: vp.height - vp.safeAreaBottom - 60,
          width: targetWidth,
        },
      });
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
    const adUnitId = AD_CONFIG.wechat.interstitial;
    if (
      this.destroyed ||
      isPlaceholderId(adUnitId) ||
      typeof wx.createInterstitialAd !== 'function'
    ) {
      return Promise.resolve({ shown: false, reason: 'unsupported' });
    }

    if (!this.interstitialAd) {
      this.interstitialAd = wx.createInterstitialAd({ adUnitId });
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
    if (typeof wx.reportEvent === 'function') {
      try {
        wx.reportEvent(event.name, event.params || {});
      } catch {
        // ignore report errors
      }
    }
  }

  public destroy(): void {
    if (this.destroyed) return;
    this.destroyed = true;

    if (this.pendingRewardResolve) {
      const scene = this.activeRewardScene || 'revive';
      this.settlePendingReward({ rewarded: false, reason: 'abandoned', scene });
    }
    this.isRetryingRewarded = false;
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
      if (this.interstitialErrorHandler) this.interstitialAd.offError?.(this.interstitialErrorHandler);
      this.interstitialAd.destroy?.();
      this.interstitialErrorHandler = null;
      this.interstitialAd = null;
    }

    this.audioPool.destroy();
  }
}
