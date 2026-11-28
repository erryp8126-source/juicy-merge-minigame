import { AD_CONFIG, type RewardedAdScene } from '../config/adConfig';
import type { GameEngine } from '../game/GameEngine';
import type { AdManager } from '../platform/AdManager';
import type { AdMetricsSnapshot, InterstitialResult, RewardedAdResult } from '../platform/types';
import type { WebAdOverlayBridge } from '../platform/WebPlatformAdapter';

const SCENE_TITLES: Record<RewardedAdScene, string> = {
  revive: '失败复活续命',
  blitz_overtime: '90秒冲刺加时 +20秒',
  prop_hammer: '领取道具：小锤子',
  prop_rainbow: '领取道具：万能彩球',
  prop_shake: '领取道具：摇一摇',
  prop_undo: '领取道具：撤回一步',
  double_coins: '结算金币双倍翻倍',
  unlock_skin: '解锁限定主题皮肤',
};

/**
 * Web 预览环境下的模拟商业化广告 UI 与 IAA 调试面板
 * - 完整仿真微信/抖音激励视频倒计时、提前退出挽留确认、发奖校验、Banner 广告与插屏广告
 * - 打包小游戏（npm run build:minigame）时不会被引入，确保零冗余体积
 */
export class WebAdOverlay implements WebAdOverlayBridge {
  private readonly modalEl: HTMLElement;
  private readonly bannerEl: HTMLElement;
  private readonly debugToggleEl: HTMLElement;
  private readonly debugDrawerEl: HTMLElement;

  private mockTargetPlatform: 'wechat' | 'douyin' = 'wechat';
  private mockDurationSec: number = AD_CONFIG.webMockVideoSeconds;
  private simulateLoadFail = false;

  private adManager: AdManager | null = null;
  private gameEngine: GameEngine | null = null;
  private latestMetrics: AdMetricsSnapshot | null = null;
  private drawerOpen = false;

  constructor() {
    const modalEl = document.getElementById('web-ad-modal');
    const bannerEl = document.getElementById('web-banner-slot');
    const debugToggleEl = document.getElementById('debug-toggle-btn');
    const debugDrawerEl = document.getElementById('debug-drawer');

    if (!modalEl || !bannerEl || !debugToggleEl || !debugDrawerEl) {
      throw new Error('缺少 Web 广告容器 DOM 节点');
    }

    this.modalEl = modalEl;
    this.bannerEl = bannerEl;
    this.debugToggleEl = debugToggleEl;
    this.debugDrawerEl = debugDrawerEl;

    this.renderBannerContent();
    this.debugToggleEl.addEventListener('click', () => {
      this.drawerOpen = !this.drawerOpen;
      this.debugDrawerEl.classList.toggle('hidden', !this.drawerOpen);
      if (this.drawerOpen) this.renderDebugDrawer();
    });
  }

  public bindRuntime(adManager: AdManager, engine: GameEngine): void {
    this.adManager = adManager;
    this.gameEngine = engine;
    adManager.subscribe((metrics) => {
      this.latestMetrics = metrics;
      if (this.drawerOpen) {
        this.renderDebugDrawer();
      }
    });
  }

  private renderBannerContent(): void {
    const platformLabel = this.mockTargetPlatform === 'wechat' ? '微信流量主' : '抖音流量主';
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
      this.bannerEl.classList.add('hidden');
    });
  }

  public setBannerVisible(visible: boolean): void {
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

    return new Promise((resolve) => {
      const totalSec = this.mockDurationSec;
      let remain = totalSec;
      let finished = false;
      let resolved = false;
      let timerId = 0;

      const platformText =
        this.mockTargetPlatform === 'wechat'
          ? '微信小游戏 · wx.createRewardedVideoAd 模拟'
          : '抖音小游戏 · tt.createRewardedVideoAd 模拟';

      const cleanupAndResolve = (res: RewardedAdResult) => {
        if (resolved) return;
        resolved = true;
        window.clearInterval(timerId);
        this.modalEl.innerHTML = '';
        this.modalEl.classList.add('hidden');
        resolve(res);
      };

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
            <p>触发场景：<strong>${SCENE_TITLES[scene]}</strong><br/>完整观看倒计时结束后自动校验发奖。</p>
            <div class="ad-reward-chip">🎁 完播奖励：${rewardDesc}</div>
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
            <p>再看 <strong id="mock-confirm-sec">${remain}</strong> 秒即可获得「${rewardDesc}」，现在关闭将无法领取奖励！</p>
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

    return new Promise((resolve) => {
      const platformLabel =
        this.mockTargetPlatform === 'wechat'
          ? '微信插屏广告（wx.createInterstitialAd）'
          : '抖音插屏广告（tt.createInterstitialAd）';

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

      const close = () => {
        this.modalEl.innerHTML = '';
        this.modalEl.classList.add('hidden');
        resolve({ shown: true, reason: 'shown' });
      };

      this.modalEl.querySelector('#interstitial-close')?.addEventListener('click', close);
      this.modalEl.querySelector('#interstitial-ok')?.addEventListener('click', close);
    });
  }

  public showShareFallback(shareText: string): Promise<boolean> {
    return new Promise((resolve) => {
      let copied = false;
      let resolved = false;

      this.modalEl.classList.remove('hidden');
      this.modalEl.innerHTML = `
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

      const textarea = this.modalEl.querySelector('#share-fallback-text') as HTMLTextAreaElement;
      const statusEl = this.modalEl.querySelector('#share-fallback-status') as HTMLElement;
      const copyBtn = this.modalEl.querySelector('#share-fallback-copy') as HTMLButtonElement;
      const closeBtn = this.modalEl.querySelector('#share-fallback-close') as HTMLButtonElement;
      const closeTopBtn = this.modalEl.querySelector('#share-fallback-close-top') as HTMLButtonElement;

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
        this.modalEl.innerHTML = '';
        this.modalEl.classList.add('hidden');
        resolve(copied);
      };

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

  private renderDebugDrawer(): void {
    const m = this.latestMetrics;
    const req = m?.rewardedRequests ?? 0;
    const ok = m?.rewardedCompleted ?? 0;
    const rate = req > 0 ? `${Math.round((ok / req) * 100)}%` : '0%';
    // 参考国内休闲小游戏激励视频均值 eCPM ≈ ¥45 / 千次完播展示
    const estRevenue = ((ok * 45) / 1000 + ((m?.interstitialShown ?? 0) * 18) / 1000).toFixed(3);

    const sceneEntries = Object.entries(m?.byScene ?? {});
    const sceneHtml =
      sceneEntries.length === 0
        ? '<div class="dbg-log-item">尚无激励视频触发记录</div>'
        : sceneEntries
            .map(
              ([k, v]) =>
                `<div class="dbg-log-item">${SCENE_TITLES[k as RewardedAdScene] || k}: 请求 ${v.requests} / 发奖 ${v.completed}</div>`,
            )
            .join('');

    const logsHtml =
      !m || m.recentEvents.length === 0
        ? '<div class="dbg-log-item">暂无埋点事件</div>'
        : m.recentEvents
            .slice(0, 8)
            .map((e) => {
              const t = new Date(e.timestamp).toLocaleTimeString('zh-CN', { hour12: false });
              return `<div class="dbg-log-item">[${t}] ${e.name} ${e.params ? JSON.stringify(e.params) : ''}</div>`;
            })
            .join('');

    this.debugDrawerEl.innerHTML = `
      <div class="dbg-title">
        <span>📊 IAA 商业化调试台</span>
        <button type="button" class="banner-close" id="dbg-close-x">✕</button>
      </div>

      <div class="dbg-stats">
        <div class="dbg-stat-card"><span class="num">${ok}/${req}</span><span class="lbl">完播/请求</span></div>
        <div class="dbg-stat-card"><span class="num">${rate}</span><span class="lbl">激励完播率</span></div>
        <div class="dbg-stat-card"><span class="num">¥${estRevenue}</span><span class="lbl">模拟预估收益</span></div>
      </div>

      <div class="dbg-section">
        <h5>模拟目标平台</h5>
        <div class="dbg-btn-grid">
          <button type="button" class="dbg-btn ${this.mockTargetPlatform === 'wechat' ? 'active' : ''}" id="dbg-plat-wx">微信小游戏 (wx)</button>
          <button type="button" class="dbg-btn ${this.mockTargetPlatform === 'douyin' ? 'active' : ''}" id="dbg-plat-tt">抖音小游戏 (tt)</button>
        </div>
      </div>

      <div class="dbg-section">
        <h5>激励视频模拟参数</h5>
        <div class="dbg-row">
          <span>倒计时长</span>
          <div style="display:flex;gap:4px;">
            ${[3, 5, 10]
              .map(
                (sec) =>
                  `<button type="button" class="dbg-btn ${this.mockDurationSec === sec ? 'active' : ''}" data-sec="${sec}" style="padding:4px 8px;">${sec}s</button>`,
              )
              .join('')}
          </div>
        </div>
        <div class="dbg-row">
          <span>模拟广告拉取失败 (onError)</span>
          <input type="checkbox" id="dbg-fail-toggle" ${this.simulateLoadFail ? 'checked' : ''} />
        </div>
      </div>

      <div class="dbg-section">
        <h5>一键触发变现场景测试</h5>
        <div class="dbg-btn-grid">
          <button type="button" class="dbg-btn" id="dbg-act-danger">⚠️ 模拟满屏复活</button>
          <button type="button" class="dbg-btn" id="dbg-act-over">🏁 触发双倍结算</button>
          <button type="button" class="dbg-btn" id="dbg-act-interstitial">🪟 预览插屏广告</button>
          <button type="button" class="dbg-btn" id="dbg-act-coins">🪙 发放 +500 金币</button>
        </div>
      </div>

      <div class="dbg-section">
        <h5>分场景激励转化</h5>
        <div class="dbg-log-list">${sceneHtml}</div>
      </div>

      <div class="dbg-section">
        <h5>实时商业化埋点流</h5>
        <div class="dbg-log-list">${logsHtml}</div>
      </div>
    `;

    this.debugDrawerEl.querySelector('#dbg-close-x')?.addEventListener('click', () => {
      this.drawerOpen = false;
      this.debugDrawerEl.classList.add('hidden');
    });

    this.debugDrawerEl.querySelector('#dbg-plat-wx')?.addEventListener('click', () => {
      this.mockTargetPlatform = 'wechat';
      this.renderBannerContent();
      this.renderDebugDrawer();
    });
    this.debugDrawerEl.querySelector('#dbg-plat-tt')?.addEventListener('click', () => {
      this.mockTargetPlatform = 'douyin';
      this.renderBannerContent();
      this.renderDebugDrawer();
    });

    this.debugDrawerEl.querySelectorAll('[data-sec]').forEach((el) => {
      el.addEventListener('click', () => {
        this.mockDurationSec = Number((el as HTMLElement).dataset.sec) || 5;
        this.renderDebugDrawer();
      });
    });

    this.debugDrawerEl.querySelector('#dbg-fail-toggle')?.addEventListener('change', (e) => {
      this.simulateLoadFail = (e.target as HTMLInputElement).checked;
    });

    this.debugDrawerEl.querySelector('#dbg-act-danger')?.addEventListener('click', () => {
      this.gameEngine?.debugFillDanger();
    });
    this.debugDrawerEl.querySelector('#dbg-act-over')?.addEventListener('click', () => {
      this.gameEngine?.debugTriggerGameOver();
    });
    this.debugDrawerEl.querySelector('#dbg-act-interstitial')?.addEventListener('click', () => {
      void this.adManager?.forceShowInterstitialForDebug();
    });
    this.debugDrawerEl.querySelector('#dbg-act-coins')?.addEventListener('click', () => {
      this.gameEngine?.debugAddCoins(500);
    });
  }
}
