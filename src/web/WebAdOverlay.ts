import { AD_CONFIG, type RewardedAdScene } from '../config/adConfig';
import type { InterstitialResult, RewardedAdResult } from '../platform/types';
import type { WebAdOverlayBridge } from '../platform/WebPlatformAdapter';

export const SCENE_TITLES: Record<RewardedAdScene, string> = {
  revive: '失败复活续命',
  blitz_overtime: '90秒冲刺加时 +20秒',
  prop_hammer: '领取道具：小锤子',
  prop_rainbow: '领取道具：万能彩球',
  prop_shake: '领取道具：摇一摇',
  prop_undo: '领取道具：撤回一步',
  double_coins: '结算金币双倍翻倍',
  unlock_skin: '解锁限定主题皮肤',
};

export function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * Web 预览环境下的模拟商业化广告 UI 与分享兜底弹窗
 * - 完整仿真微信/抖音激励视频倒计时、提前退出挽留确认、发奖校验、开发态 Banner 与插屏广告
 * - 打包小游戏（npm run build:minigame）时不会被引入，确保零冗余体积
 */
export class WebAdOverlay implements WebAdOverlayBridge {
  private readonly modalEl: HTMLElement;
  private readonly shareModalEl: HTMLElement;
  private readonly ownsShareModalEl: boolean;
  private readonly bannerEl: HTMLElement;

  private mockTargetPlatform: 'wechat' | 'douyin' = 'wechat';
  private mockDurationSec: number = AD_CONFIG.webMockVideoSeconds;
  private simulateLoadFail = false;
  private bannerShown = false;
  private activeRewardedCancel: (() => void) | null = null;
  private activeInterstitialCancel: (() => void) | null = null;
  private activeShareCancel: (() => void) | null = null;
  private readonly cleanupCallbacks = new Set<() => void>();

  constructor() {
    const modalEl = document.getElementById('web-ad-modal');
    const bannerEl = document.getElementById('web-banner-slot');

    if (!modalEl || !bannerEl) {
      throw new Error('缺少 Web 广告容器 DOM 节点');
    }

    this.modalEl = modalEl;
    const existingShareEl = document.getElementById('web-share-modal');
    if (existingShareEl) {
      this.shareModalEl = existingShareEl;
      this.ownsShareModalEl = false;
    } else {
      const shareEl = document.createElement('div');
      shareEl.id = 'web-share-modal';
      shareEl.className = 'web-share-modal hidden';
      (modalEl.parentElement ?? document.body).appendChild(shareEl);
      this.shareModalEl = shareEl;
      this.ownsShareModalEl = true;
    }
    this.bannerEl = bannerEl;
    if (import.meta.env.DEV) {
      this.renderBannerContent();
    }
  }

  public registerCleanup(fn: () => void): void {
    this.cleanupCallbacks.add(fn);
  }

  public destroy(): void {
    this.activeRewardedCancel?.();
    this.activeRewardedCancel = null;
    this.activeInterstitialCancel?.();
    this.activeInterstitialCancel = null;
    this.activeShareCancel?.();
    this.activeShareCancel = null;

    for (const cleanup of this.cleanupCallbacks) {
      try {
        cleanup();
      } catch {
        // ignore cleanup errors
      }
    }
    this.cleanupCallbacks.clear();

    this.bannerShown = false;
    this.bannerEl.innerHTML = '';
    this.bannerEl.classList.add('hidden');
    this.modalEl.innerHTML = '';
    this.modalEl.classList.add('hidden');
    this.shareModalEl.innerHTML = '';
    this.shareModalEl.classList.add('hidden');
    if (this.ownsShareModalEl) {
      this.shareModalEl.remove();
    }
  }

  public getMockTargetPlatform(): 'wechat' | 'douyin' {
    return this.mockTargetPlatform;
  }

  public setMockTargetPlatform(platform: 'wechat' | 'douyin'): void {
    this.mockTargetPlatform = platform;
    if (import.meta.env.DEV) {
      this.renderBannerContent();
    }
  }

  public getMockDurationSec(): number {
    return this.mockDurationSec;
  }

  public setMockDurationSec(sec: number): void {
    this.mockDurationSec = sec;
  }

  public getSimulateLoadFail(): boolean {
    return this.simulateLoadFail;
  }

  public setSimulateLoadFail(fail: boolean): void {
    this.simulateLoadFail = fail;
  }

  private renderBannerContent(): void {
    if (!import.meta.env.DEV) return;
    const platformLabel = escapeHtml(
      this.mockTargetPlatform === 'wechat' ? '微信流量主' : '抖音流量主',
    );
    this.bannerEl.innerHTML = `
      <span class="banner-badge">广告</span>
      <div class="banner-copy">
        <span class="banner-title">${platformLabel} Banner 预留位预览</span>
        <span class="banner-sub">严格避让道具栏，防误触过审布局</span>
      </div>
      <span class="banner-cta">查看详情</span>
      <button type="button" class="banner-close" title="关闭 Banner">✕</button>
    `;
    const closeBtn = this.bannerEl.querySelector('.banner-close');
    closeBtn?.addEventListener('click', () => {
      this.bannerShown = false;
      this.bannerEl.classList.add('hidden');
    });
  }

  public isBannerVisible(): boolean {
    return this.bannerShown;
  }

  public setBannerRect(rect: { left: number; top: number; width: number; height: number }): void {
    this.bannerEl.style.setProperty('--banner-left', `${rect.left}px`);
    this.bannerEl.style.setProperty('--banner-top', `${rect.top}px`);
    this.bannerEl.style.setProperty('--banner-width', `${rect.width}px`);
    this.bannerEl.style.setProperty('--banner-height', `${rect.height}px`);
  }

  public setBannerVisible(visible: boolean): void {
    if (!import.meta.env.DEV) {
      this.bannerShown = false;
      this.bannerEl.classList.add('hidden');
      return;
    }
    this.bannerShown = visible;
    this.renderBannerContent();
    this.bannerEl.classList.toggle('hidden', !visible);
  }

  public showRewardedVideo(
    scene: RewardedAdScene,
    rewardDesc: string,
  ): Promise<RewardedAdResult> {
    if (this.simulateLoadFail) {
      return Promise.resolve({
        rewarded: false,
        reason: 'load_failed',
        scene,
        message: '【调试模式】模拟广告无填充 / 拉取失败',
      });
    }

    this.activeRewardedCancel?.();
    this.activeInterstitialCancel?.();

    return new Promise((resolve) => {
      const totalSec = this.mockDurationSec;
      let remain = totalSec;
      let finished = false;
      let resolved = false;
      let timerId = 0;

      const platformText = escapeHtml(
        this.mockTargetPlatform === 'wechat'
          ? '微信小游戏 · wx.createRewardedVideoAd 模拟'
          : '抖音小游戏 · tt.createRewardedVideoAd 模拟',
      );
      const safeSceneTitle = escapeHtml(SCENE_TITLES[scene] || scene);
      const safeRewardDesc = escapeHtml(rewardDesc);

      const cleanupAndResolve = (res: RewardedAdResult) => {
        if (resolved) return;
        resolved = true;
        window.clearInterval(timerId);
        if (this.activeRewardedCancel === cancel) {
          this.activeRewardedCancel = null;
        }
        this.modalEl.innerHTML = '';
        this.modalEl.classList.add('hidden');
        resolve(res);
      };

      const cancel = () => {
        cleanupAndResolve({
          rewarded: false,
          reason: 'abandoned',
          scene,
          message: '未完整观看视频，无法领取奖励',
        });
      };
      this.activeRewardedCancel = cancel;

      this.modalEl.classList.remove('hidden');
      this.modalEl.innerHTML = `
        <div class="ad-video-stage">
          <div class="ad-top-bar">
            <div class="ad-timer-pill" id="mock-ad-timer">🎬 <span>${remain} 秒后可领取奖励</span></div>
            <button type="button" class="ad-close-btn" id="mock-ad-close">关闭</button>
          </div>
          <div class="ad-creative">
            <span class="ad-platform-tag">${platformText}</span>
            <div class="ad-hero-icon">🍉</div>
            <h3>激励视频广告预览</h3>
            <p>触发场景：<strong>${safeSceneTitle}</strong><br/>完整观看倒计时结束后自动校验发奖。</p>
            <div class="ad-reward-chip">🎁 完播奖励：${safeRewardDesc}</div>
            <div class="ad-progress-track">
              <div class="ad-progress-fill" id="mock-ad-progress"></div>
            </div>
          </div>
          <div style="text-align:center;font-size:11px;color:#64748b;">
            提示：提前点击右上角「关闭」可测试未完播拦截逻辑
          </div>
        </div>
        <div class="ad-footer-card">
          <div class="ad-footer-text">
            <strong>小游戏商业化变现示范广告</strong>
            打包微信/抖音后自动切换为原生流量主广告
          </div>
          <button type="button" class="ad-fake-cta" id="mock-ad-cta">了解更多</button>
        </div>
        <div class="ad-confirm-overlay hidden" id="mock-ad-confirm">
          <div class="ad-confirm-box">
            <h4>确定放弃奖励吗？</h4>
            <p>再看 <strong id="mock-confirm-sec">${remain}</strong> 秒即可获得「${safeRewardDesc}」，现在关闭将无法领取奖励！</p>
            <div class="ad-confirm-actions">
              <button type="button" class="btn-abandon" id="mock-btn-abandon">坚持退出</button>
              <button type="button" class="btn-continue" id="mock-btn-continue">继续观看</button>
            </div>
          </div>
        </div>
      `;

      const timerEl = this.modalEl.querySelector('#mock-ad-timer') as HTMLElement;
      const progressEl = this.modalEl.querySelector('#mock-ad-progress') as HTMLElement;
      const closeBtn = this.modalEl.querySelector('#mock-ad-close') as HTMLButtonElement;
      const confirmOverlay = this.modalEl.querySelector('#mock-ad-confirm') as HTMLElement;
      const confirmSecEl = this.modalEl.querySelector('#mock-confirm-sec') as HTMLElement;
      const abandonBtn = this.modalEl.querySelector('#mock-btn-abandon') as HTMLButtonElement;
      const continueBtn = this.modalEl.querySelector('#mock-btn-continue') as HTMLButtonElement;

      let paused = false;

      const updateTimerUi = () => {
        const pct = Math.min(100, ((totalSec - remain) / Math.max(1, totalSec)) * 100);
        progressEl.style.width = `${pct}%`;
        if (remain <= 0) {
          finished = true;
          timerEl.classList.add('done');
          timerEl.innerHTML = '✅ 已获得奖励，可关闭领取';
          closeBtn.textContent = '领取并关闭 ✕';
        } else {
          timerEl.innerHTML = `🎬 <span>${remain} 秒后可领取奖励</span>`;
          confirmSecEl.textContent = String(remain);
        }
      };

      updateTimerUi();
      timerId = window.setInterval(() => {
        if (paused || finished) return;
        remain = Math.max(0, remain - 1);
        updateTimerUi();
      }, 1000);

      closeBtn.addEventListener('click', () => {
        if (finished) {
          cleanupAndResolve({
            rewarded: true,
            reason: 'completed',
            scene,
            message: '完整观看视频，奖励已发放',
          });
        } else {
          paused = true;
          confirmSecEl.textContent = String(remain);
          confirmOverlay.classList.remove('hidden');
        }
      });

      continueBtn.addEventListener('click', () => {
        paused = false;
        confirmOverlay.classList.add('hidden');
      });

      abandonBtn.addEventListener('click', () => {
        cleanupAndResolve({
          rewarded: false,
          reason: 'abandoned',
          scene,
          message: '未完整观看视频，无法领取奖励',
        });
      });
    });
  }

  public showInterstitial(_scene: string): Promise<InterstitialResult> {
    if (this.simulateLoadFail) {
      return Promise.resolve({ shown: false, reason: 'load_failed' });
    }

    this.activeInterstitialCancel?.();
    this.activeRewardedCancel?.();

    return new Promise((resolve) => {
      let resolved = false;
      const platformLabel = escapeHtml(
        this.mockTargetPlatform === 'wechat'
          ? '微信插屏广告（wx.createInterstitialAd）'
          : '抖音插屏广告（tt.createInterstitialAd）',
      );

      this.modalEl.classList.remove('hidden');
      this.modalEl.innerHTML = `
        <div class="interstitial-wrap">
          <div class="interstitial-card">
            <div class="interstitial-header">
              <span>广告 · ${platformLabel}</span>
              <button type="button" class="ad-close-btn" id="interstitial-close">✕ 关闭</button>
            </div>
            <div class="ad-hero-icon" style="margin: 8px auto 14px; width: 68px; height: 68px; font-size: 32px;">🎮</div>
            <h3 style="font-size:17px;margin-bottom:8px;">局间插屏广告位预览</h3>
            <p style="font-size:12px;color:#94a3b8;line-height:1.5;margin-bottom:16px;">
              已内置审核友好频控：首局不弹、至少每 2 局弹一次、90 秒冷却、看完激励视频后 30 秒免打扰。
            </p>
            <button type="button" class="btn-continue" id="interstitial-ok" style="width:100%;padding:10px;border:none;border-radius:999px;font-weight:700;cursor:pointer;">
              我知道了（关闭插屏）
            </button>
          </div>
        </div>
      `;

      const closeWith = (res: InterstitialResult) => {
        if (resolved) return;
        resolved = true;
        if (this.activeInterstitialCancel === cancel) {
          this.activeInterstitialCancel = null;
        }
        this.modalEl.innerHTML = '';
        this.modalEl.classList.add('hidden');
        resolve(res);
      };

      const cancel = () => closeWith({ shown: false, reason: 'load_failed' });
      this.activeInterstitialCancel = cancel;

      const onUserClose = () => closeWith({ shown: true, reason: 'shown' });
      this.modalEl.querySelector('#interstitial-close')?.addEventListener('click', onUserClose);
      this.modalEl.querySelector('#interstitial-ok')?.addEventListener('click', onUserClose);
    });
  }

  public showShareFallback(shareText: string): Promise<boolean> {
    this.activeShareCancel?.();

    return new Promise((resolve) => {
      let copied = false;
      let resolved = false;

      this.shareModalEl.classList.remove('hidden');
      this.shareModalEl.innerHTML = `
        <div class="interstitial-wrap">
          <div class="interstitial-card share-fallback-card">
            <div class="interstitial-header">
              <span>📤 分享本局战绩</span>
              <button type="button" class="ad-close-btn" id="share-fallback-close-top">✕</button>
            </div>
            <p class="share-fallback-tip">自动复制未成功，可点击下方按钮全选复制或手动长按复制战绩文案：</p>
            <textarea class="share-fallback-textarea" id="share-fallback-text" readonly rows="3"></textarea>
            <div class="share-fallback-status" id="share-fallback-status"></div>
            <div class="share-fallback-actions">
              <button type="button" class="btn-abandon" id="share-fallback-close">关闭</button>
              <button type="button" class="btn-continue" id="share-fallback-copy">📋 重新复制</button>
            </div>
          </div>
        </div>
      `;

      const textarea = this.shareModalEl.querySelector('#share-fallback-text') as HTMLTextAreaElement;
      const statusEl = this.shareModalEl.querySelector('#share-fallback-status') as HTMLElement;
      const copyBtn = this.shareModalEl.querySelector('#share-fallback-copy') as HTMLButtonElement;
      const closeBtn = this.shareModalEl.querySelector('#share-fallback-close') as HTMLButtonElement;
      const closeTopBtn = this.shareModalEl.querySelector(
        '#share-fallback-close-top',
      ) as HTMLButtonElement;

      let selectTimerId: number | null = null;
      textarea.value = shareText;
      const selectAllText = () => {
        textarea.focus();
        textarea.select();
        textarea.setSelectionRange(0, shareText.length);
      };

      const finish = () => {
        if (resolved) return;
        resolved = true;
        if (selectTimerId !== null) {
          window.clearTimeout(selectTimerId);
          selectTimerId = null;
        }
        if (this.activeShareCancel === finish) {
          this.activeShareCancel = null;
        }
        this.shareModalEl.innerHTML = '';
        this.shareModalEl.classList.add('hidden');
        resolve(copied);
      };
      this.activeShareCancel = finish;

      textarea.addEventListener('click', selectAllText);
      textarea.addEventListener('focus', selectAllText);

      copyBtn.addEventListener('click', async () => {
        selectAllText();
        let success = false;
        if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
          try {
            await navigator.clipboard.writeText(shareText);
            success = true;
          } catch {
            // fallback to execCommand below
          }
        }
        if (!success && typeof document !== 'undefined') {
          try {
            success =
              typeof document.execCommand === 'function' && document.execCommand('copy');
          } catch {
            success = false;
          }
        }
        if (success) {
          copied = true;
          statusEl.textContent = '✅ 已复制到剪贴板，快发给好友吧！';
          statusEl.className = 'share-fallback-status ok';
        } else {
          statusEl.textContent = '请按 Ctrl+C / 长按上方已选中文本进行复制';
          statusEl.className = 'share-fallback-status';
        }
      });

      closeBtn.addEventListener('click', finish);
      closeTopBtn.addEventListener('click', finish);
      selectTimerId = window.setTimeout(() => {
        selectTimerId = null;
        if (!resolved) {
          selectAllText();
        }
      }, 20);
    });
  }
}
