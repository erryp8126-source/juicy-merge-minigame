import type { RewardedAdScene } from '../config/adConfig';
import type { GameEngine } from '../game/GameEngine';
import type { AdManager } from '../platform/AdManager';
import type { AdMetricsSnapshot } from '../platform/types';
import { escapeHtml, SCENE_TITLES, type WebAdOverlay } from './WebAdOverlay';

/**
 * Web 本地开发 IAA 调试抽屉（仅在 import.meta.env.DEV 为真时按需动态挂载，生产构建自动剥离）
 */
export function mountWebDebugPanel(
  adOverlay: WebAdOverlay,
  adManager: AdManager,
  engine: GameEngine,
): () => void {
  const appEl = document.getElementById('app');
  if (!appEl || document.getElementById('debug-toggle-btn')) {
    return () => {};
  }

  const toggleBtn = document.createElement('button');
  toggleBtn.id = 'debug-toggle-btn';
  toggleBtn.type = 'button';
  toggleBtn.title = '打开 IAA 商业化调试台';
  toggleBtn.textContent = '📊 IAA 调试台';

  const drawerEl = document.createElement('aside');
  drawerEl.id = 'debug-drawer';
  drawerEl.className = 'hidden';

  appEl.appendChild(toggleBtn);
  appEl.appendChild(drawerEl);

  let destroyed = false;
  let drawerOpen = false;
  let latestMetrics: AdMetricsSnapshot | null = null;

  const renderDebugDrawer = (): void => {
    if (destroyed) return;
    const m = latestMetrics;
    const req = m?.rewardedRequests ?? 0;
    const ok = m?.rewardedCompleted ?? 0;
    const rate = req > 0 ? `${Math.round((ok / req) * 100)}%` : '0%';
    // 参考国内休闲小游戏激励视频均值 eCPM ≈ ¥45 / 千次完播展示
    const estRevenue = ((ok * 45) / 1000 + ((m?.interstitialShown ?? 0) * 18) / 1000).toFixed(3);

    const mockTargetPlatform = adOverlay.getMockTargetPlatform();
    const mockDurationSec = adOverlay.getMockDurationSec();
    const simulateLoadFail = adOverlay.getSimulateLoadFail();

    const sceneEntries = Object.entries(m?.byScene ?? {});
    const sceneHtml =
      sceneEntries.length === 0
        ? '<div class="dbg-log-item">尚无激励视频触发记录</div>'
        : sceneEntries
            .map(([k, v]) => {
              const title = escapeHtml(SCENE_TITLES[k as RewardedAdScene] || k);
              return `<div class="dbg-log-item">${title}: 请求 ${v.requests} / 发奖 ${v.completed}</div>`;
            })
            .join('');

    const logsHtml =
      !m || m.recentEvents.length === 0
        ? '<div class="dbg-log-item">暂无埋点事件</div>'
        : m.recentEvents
            .slice(0, 8)
            .map((e) => {
              const t = escapeHtml(
                new Date(e.timestamp).toLocaleTimeString('zh-CN', { hour12: false }),
              );
              const name = escapeHtml(e.name);
              const params = e.params ? escapeHtml(JSON.stringify(e.params)) : '';
              return `<div class="dbg-log-item">[${t}] ${name} ${params}</div>`;
            })
            .join('');

    drawerEl.innerHTML = `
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
          <button type="button" class="dbg-btn ${mockTargetPlatform === 'wechat' ? 'active' : ''}" id="dbg-plat-wx">微信小游戏 (wx)</button>
          <button type="button" class="dbg-btn ${mockTargetPlatform === 'douyin' ? 'active' : ''}" id="dbg-plat-tt">抖音小游戏 (tt)</button>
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
                  `<button type="button" class="dbg-btn ${mockDurationSec === sec ? 'active' : ''}" data-sec="${sec}" style="padding:4px 8px;">${sec}s</button>`,
              )
              .join('')}
          </div>
        </div>
        <div class="dbg-row">
          <span>模拟广告拉取失败 (onError)</span>
          <input type="checkbox" id="dbg-fail-toggle" ${simulateLoadFail ? 'checked' : ''} />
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

    drawerEl.querySelector('#dbg-close-x')?.addEventListener('click', () => {
      drawerOpen = false;
      drawerEl.classList.add('hidden');
    });

    drawerEl.querySelector('#dbg-plat-wx')?.addEventListener('click', () => {
      adOverlay.setMockTargetPlatform('wechat');
      renderDebugDrawer();
    });
    drawerEl.querySelector('#dbg-plat-tt')?.addEventListener('click', () => {
      adOverlay.setMockTargetPlatform('douyin');
      renderDebugDrawer();
    });

    drawerEl.querySelectorAll('[data-sec]').forEach((el) => {
      el.addEventListener('click', () => {
        adOverlay.setMockDurationSec(Number((el as HTMLElement).dataset.sec) || 5);
        renderDebugDrawer();
      });
    });

    drawerEl.querySelector('#dbg-fail-toggle')?.addEventListener('change', (e) => {
      adOverlay.setSimulateLoadFail((e.target as HTMLInputElement).checked);
    });

    drawerEl.querySelector('#dbg-act-danger')?.addEventListener('click', () => {
      engine.debugFillDanger();
    });
    drawerEl.querySelector('#dbg-act-over')?.addEventListener('click', () => {
      engine.debugTriggerGameOver();
    });
    drawerEl.querySelector('#dbg-act-interstitial')?.addEventListener('click', () => {
      void adManager.forceShowInterstitialForDebug();
    });
    drawerEl.querySelector('#dbg-act-coins')?.addEventListener('click', () => {
      engine.debugAddCoins(500);
    });
  };

  const onToggleClick = (): void => {
    if (destroyed) return;
    drawerOpen = !drawerOpen;
    drawerEl.classList.toggle('hidden', !drawerOpen);
    if (drawerOpen) renderDebugDrawer();
  };
  toggleBtn.addEventListener('click', onToggleClick);

  const unsubscribe = adManager.subscribe((metrics) => {
    if (destroyed) return;
    latestMetrics = metrics;
    if (drawerOpen) {
      renderDebugDrawer();
    }
  });

  const destroy = (): void => {
    if (destroyed) return;
    destroyed = true;
    unsubscribe();
    toggleBtn.removeEventListener('click', onToggleClick);
    drawerOpen = false;
    drawerEl.innerHTML = '';
    toggleBtn.remove();
    drawerEl.remove();
  };

  adOverlay.registerCleanup(destroy);
  return destroy;
}
