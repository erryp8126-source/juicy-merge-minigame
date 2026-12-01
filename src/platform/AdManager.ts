import { AD_CONFIG, type RewardedAdScene } from '../config/adConfig';
import { getMonotonicNow } from './types';
import type {
  AdMetricsSnapshot,
  AnalyticsEvent,
  IPlatformAdapter,
  InterstitialResult,
  RewardedAdResult,
} from './types';

type MetricsListener = (snapshot: AdMetricsSnapshot) => void;

const AD_STATE_STORAGE_KEY = 'juicy_merge_ad_state_v1';

/**
 * 统一商业化广告调度中心（IAA Manager）
 * 负责：防连点互斥锁、插屏频控保护、激励结果校验、漏斗埋点统计
 */
export class AdManager {
  private readonly adapter: IPlatformAdapter;
  private isShowingModalAd = false;
  private modalAdEndedAt = 0;
  private loadingRewardedAd = false;
  private lastRewardRequestAt = 0;
  private lastRewardCompletedAt = 0;
  private lastInterstitialAt = 0;
  private completedGamesCount = 0;
  private bannerVisible = false;

  private rewardedRequests = 0;
  private rewardedCompleted = 0;
  private rewardedAbandoned = 0;
  private rewardedFailed = 0;
  private interstitialShown = 0;
  private interstitialThrottled = 0;
  private byScene: Record<string, { requests: number; completed: number }> = {};
  private recentEvents: AnalyticsEvent[] = [];
  private listeners = new Set<MetricsListener>();

  constructor(adapter: IPlatformAdapter) {
    this.adapter = adapter;
    this.completedGamesCount = this.loadCompletedGamesCount();
  }

  private loadCompletedGamesCount(): number {
    try {
      const raw = this.adapter.getStorageItem(AD_STATE_STORAGE_KEY);
      if (!raw) return 0;
      const parsed = JSON.parse(raw) as { completedGamesCount?: unknown };
      const count = Number(parsed?.completedGamesCount);
      return Number.isFinite(count) && count >= 0 ? Math.floor(count) : 0;
    } catch {
      return 0;
    }
  }

  private saveCompletedGamesCount(): void {
    try {
      this.adapter.setStorageItem(
        AD_STATE_STORAGE_KEY,
        JSON.stringify({ completedGamesCount: this.completedGamesCount }),
      );
    } catch {
      // ignore storage errors
    }
  }

  public getLastModalAdEndTime(): number {
    return this.modalAdEndedAt;
  }

  private finishModalAd(): void {
    this.modalAdEndedAt = getMonotonicNow();
    this.isShowingModalAd = false;
  }

  public isBusy(): boolean {
    return this.isShowingModalAd;
  }

  public isLoadingAd(): boolean {
    return this.loadingRewardedAd;
  }

  public subscribe(listener: MetricsListener): () => void {
    this.listeners.add(listener);
    listener(this.getMetrics());
    return () => {
      this.listeners.delete(listener);
    };
  }

  public getMetrics(): AdMetricsSnapshot {
    const clonedByScene: Record<string, { requests: number; completed: number }> = {};
    for (const [k, v] of Object.entries(this.byScene)) {
      clonedByScene[k] = { ...v };
    }
    return {
      platform: this.adapter.platform,
      rewardedRequests: this.rewardedRequests,
      rewardedCompleted: this.rewardedCompleted,
      rewardedAbandoned: this.rewardedAbandoned,
      rewardedFailed: this.rewardedFailed,
      interstitialShown: this.interstitialShown,
      interstitialThrottled: this.interstitialThrottled,
      bannerVisible: this.bannerVisible,
      byScene: clonedByScene,
      recentEvents: [...this.recentEvents],
    };
  }

  public track(name: string, params?: Record<string, string | number | boolean>): void {
    const event: AnalyticsEvent = {
      name,
      timestamp: Date.now(),
      params,
    };
    this.recentEvents.unshift(event);
    if (this.recentEvents.length > 40) {
      this.recentEvents.length = 40;
    }
    this.adapter.trackEventRaw(event);
    this.emitMetrics();
  }

  /**
   * 展示激励视频广告（唯一发奖入口）
   * 严格确保：互斥防连点 + 仅在平台返回 completed 时发奖
   */
  public async showRewardedVideo(
    scene: RewardedAdScene,
    rewardDesc: string,
  ): Promise<RewardedAdResult> {
    const now = Date.now();
    if (this.isShowingModalAd || now - this.lastRewardRequestAt < AD_CONFIG.rewardedClickLockMs) {
      return {
        rewarded: false,
        reason: 'busy',
        scene,
        message: '广告正在加载中，请稍候',
      };
    }

    this.isShowingModalAd = true;
    this.loadingRewardedAd = true;
    this.lastRewardRequestAt = now;
    this.rewardedRequests += 1;
    if (!this.byScene[scene]) {
      this.byScene[scene] = { requests: 0, completed: 0 };
    }
    this.byScene[scene].requests += 1;
    this.track('ad_reward_request', { scene, platform: this.adapter.platform });

    try {
      const result = await this.adapter.showRewardedVideoRaw(scene, rewardDesc);
      if (result.rewarded) {
        this.rewardedCompleted += 1;
        this.byScene[scene].completed += 1;
        this.lastRewardCompletedAt = Date.now();
        this.track('ad_reward_granted', { scene });
      } else if (result.reason === 'abandoned') {
        this.rewardedAbandoned += 1;
        this.track('ad_reward_abandoned', { scene });
      } else {
        this.rewardedFailed += 1;
        this.track('ad_reward_failed', { scene, reason: result.reason });
      }
      this.emitMetrics();
      return result;
    } catch {
      this.rewardedFailed += 1;
      this.track('ad_reward_error', { scene });
      this.emitMetrics();
      return {
        rewarded: false,
        reason: 'load_failed',
        scene,
        message: '广告暂未准备好，请稍后再试',
      };
    } finally {
      this.loadingRewardedAd = false;
      this.finishModalAd();
    }
  }

  public showBanner(): void {
    if (this.bannerVisible) return;
    this.bannerVisible = true;
    this.adapter.showBannerRaw();
    this.track('ad_banner_show', { platform: this.adapter.platform });
  }

  public hideBanner(): void {
    if (!this.bannerVisible) return;
    this.bannerVisible = false;
    this.adapter.hideBannerRaw();
    this.track('ad_banner_hide', { platform: this.adapter.platform });
  }

  /**
   * 在单局结束后按审核友好策略尝试展示插屏广告
   */
  public async maybeShowGameOverInterstitial(): Promise<InterstitialResult> {
    this.completedGamesCount += 1;
    this.saveCompletedGamesCount();
    const now = Date.now();
    const cfg = AD_CONFIG.interstitial;

    // 新人保护期直接跳过，不计入节流拦截统计
    const tooEarlyForNewUser = this.completedGamesCount < cfg.minGamesBeforeFirst;
    if (tooEarlyForNewUser) {
      this.track('ad_interstitial_new_user_skip', { games: this.completedGamesCount });
      this.emitMetrics();
      return { shown: false, reason: 'throttled' };
    }

    const notFrequencyMatch =
      (this.completedGamesCount - cfg.minGamesBeforeFirst) % cfg.everyNGames !== 0;
    const inCooldown = now - this.lastInterstitialAt < cfg.cooldownMs;
    const justWatchedRewarded = now - this.lastRewardCompletedAt < cfg.afterRewardCooldownMs;

    if (
      this.isShowingModalAd ||
      notFrequencyMatch ||
      inCooldown ||
      justWatchedRewarded
    ) {
      this.interstitialThrottled += 1;
      this.track('ad_interstitial_throttled', {
        games: this.completedGamesCount,
        notFrequencyMatch,
        inCooldown,
        justWatchedRewarded,
      });
      return { shown: false, reason: 'throttled' };
    }

    this.isShowingModalAd = true;
    try {
      const res = await this.adapter.showInterstitialRaw('game_over');
      if (res.shown) {
        this.interstitialShown += 1;
        this.lastInterstitialAt = Date.now();
        this.track('ad_interstitial_shown', { games: this.completedGamesCount });
      } else {
        this.track('ad_interstitial_skipped', { reason: res.reason });
      }
      this.emitMetrics();
      return res;
    } catch {
      this.track('ad_interstitial_skipped', { reason: 'load_failed' });
      this.emitMetrics();
      return { shown: false, reason: 'load_failed' };
    } finally {
      this.finishModalAd();
    }
  }

  /** 仅供 Web 商业化调试面板手动测试插屏广告 */
  public async forceShowInterstitialForDebug(): Promise<InterstitialResult> {
    if (this.isShowingModalAd) {
      return { shown: false, reason: 'throttled' };
    }
    this.isShowingModalAd = true;
    try {
      const res = await this.adapter.showInterstitialRaw('debug_preview');
      if (res.shown) {
        this.interstitialShown += 1;
        this.lastInterstitialAt = Date.now();
        this.track('ad_interstitial_shown', { scene: 'debug_preview' });
      }
      this.emitMetrics();
      return res;
    } catch {
      this.emitMetrics();
      return { shown: false, reason: 'load_failed' };
    } finally {
      this.finishModalAd();
    }
  }

  private emitMetrics(): void {
    const snap = this.getMetrics();
    for (const listener of this.listeners) {
      listener(snap);
    }
  }
}
