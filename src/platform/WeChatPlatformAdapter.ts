import { AD_CONFIG, type RewardedAdScene } from '../config/adConfig';
import type {
  AnalyticsEvent,
  IPlatformAdapter,
  InterstitialResult,
  PointerHandlers,
  RewardedAdResult,
  SoundEffectName,
  ViewportInfo,
} from './types';

/* eslint-disable @typescript-eslint/no-explicit-any */
declare const wx: any;

function isPlaceholderId(adUnitId: string): boolean {
  return !adUnitId || adUnitId.includes('replace-me');
}

/**
 * 微信小游戏适配层（wx API）
 * 完整封装：Canvas、触摸、存储、震动、激励视频单例与发奖校验、Banner 安全区定位、插屏广告
 */
export class WeChatPlatformAdapter implements IPlatformAdapter {
  public readonly platform = 'wechat' as const;
  private canvas: HTMLCanvasElement;
  private muted = false;

  private rewardedAd: any = null;
  private pendingRewardResolve: ((res: RewardedAdResult) => void) | null = null;
  private activeRewardScene: RewardedAdScene | null = null;

  private bannerAd: any = null;
  private interstitialAd: any = null;

  constructor() {
    this.canvas = wx.createCanvas();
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
    if (typeof wx.onWindowResize !== 'function') return () => {};
    wx.onWindowResize(callback);
    return () => wx.offWindowResize?.(callback);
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

  public vibrate(style: 'light' | 'medium' | 'heavy'): void {
    if (typeof wx.vibrateShort === 'function') {
      wx.vibrateShort({ type: style });
    }
  }

  public playSound(_name: SoundEffectName, _pitchStep?: number): void {
    // 微信小游戏如需音频文件，可在 assets/sfx/*.mp3 放入后通过 wx.createInnerAudioContext 播放
    if (this.muted) return;
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public async shareGame(title: string, score: number): Promise<boolean> {
    if (typeof wx.shareAppMessage !== 'function') return false;
    wx.shareAppMessage({
      title: `${title} 我合成了 ${score} 分，快来挑战！`,
    });
    return true;
  }

  private initRewardedVideoSingleton(): void {
    const adUnitId = AD_CONFIG.wechat.rewardedVideo;
    if (isPlaceholderId(adUnitId) || typeof wx.createRewardedVideoAd !== 'function') {
      return;
    }
    this.rewardedAd = wx.createRewardedVideoAd({ adUnitId });
    this.rewardedAd.onClose((res: { isEnded?: boolean } | undefined) => {
      const resolver = this.pendingRewardResolve;
      const scene = this.activeRewardScene || 'revive';
      this.pendingRewardResolve = null;
      this.activeRewardScene = null;
      if (!resolver) return;

      const completed = !res || Boolean(res.isEnded);
      resolver({
        rewarded: completed,
        reason: completed ? 'completed' : 'abandoned',
        scene,
        message: completed ? '奖励已发放' : '完整观看视频才能领取奖励哦',
      });
    });

    this.rewardedAd.onError((err: any) => {
      const resolver = this.pendingRewardResolve;
      const scene = this.activeRewardScene || 'revive';
      this.pendingRewardResolve = null;
      this.activeRewardScene = null;
      if (resolver) {
        resolver({
          rewarded: false,
          reason: 'load_failed',
          scene,
          message: `暂无可用广告（${err?.errCode ?? 'ERR'}），请稍后再试`,
        });
      }
    });
  }

  public showRewardedVideoRaw(
    scene: RewardedAdScene,
    _rewardDesc: string,
  ): Promise<RewardedAdResult> {
    if (!this.rewardedAd) {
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

      this.rewardedAd
        .show()
        .catch(() => this.rewardedAd.load().then(() => this.rewardedAd.show()))
        .catch(() => {
          if (this.pendingRewardResolve) {
            const cb = this.pendingRewardResolve;
            this.pendingRewardResolve = null;
            this.activeRewardScene = null;
            cb({
              rewarded: false,
              reason: 'load_failed',
              scene,
              message: '广告加载失败，请稍后重试',
            });
          }
        });
    });
  }

  public showBannerRaw(): void {
    const adUnitId = AD_CONFIG.wechat.banner;
    if (isPlaceholderId(adUnitId) || typeof wx.createBannerAd !== 'function') return;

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
      this.bannerAd.onResize((size: { width: number; height: number }) => {
        this.bannerAd.style.left = (vp.width - size.width) / 2;
        this.bannerAd.style.top = vp.height - vp.safeAreaBottom - size.height;
      });
      this.bannerAd.onError(() => {});
    }
    this.bannerAd.show?.().catch(() => {});
  }

  public hideBannerRaw(): void {
    this.bannerAd?.hide?.();
  }

  public showInterstitialRaw(_scene: string): Promise<InterstitialResult> {
    const adUnitId = AD_CONFIG.wechat.interstitial;
    if (isPlaceholderId(adUnitId) || typeof wx.createInterstitialAd !== 'function') {
      return Promise.resolve({ shown: false, reason: 'unsupported' });
    }

    if (!this.interstitialAd) {
      this.interstitialAd = wx.createInterstitialAd({ adUnitId });
      this.interstitialAd.onError(() => {});
    }

    return this.interstitialAd
      .show()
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
}
