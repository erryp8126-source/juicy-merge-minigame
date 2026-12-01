import { AD_CONFIG, type PropType } from '../config/adConfig';
import { THEMES, THEME_LIST, type ItemTierDef, type ThemeDef, type ThemeId } from '../config/themes';
import {
  BANNER_SAFE_RECT,
  DANGER_LIMIT_SEC,
  DANGER_Y,
  DROPPER_Y,
  GAME_MODES,
  GAME_MODE_LIST,
  JAR_RECT,
  VIRTUAL_H,
  VIRTUAL_W,
  type GameRenderState,
  type UIButtonRect,
} from './types';

const FONT_FAMILY =
  "'PingFang SC', 'Hiragino Sans GB', 'Microsoft YaHei', 'Helvetica Neue', sans-serif";

const PROP_ORDER: readonly PropType[] = ['hammer', 'rainbow', 'shake', 'undo'];
const SKIN_SHOP_SAMPLE_LEVELS: readonly number[] = [1, 4, 7, 10];
const EYE_SIGNS: readonly number[] = [-1, 1];

const DASH_AIM = [6, 6];
const DASH_DANGER = [8, 6];
const DASH_HAMMER = [5, 4];
const DASH_BANNER = [4, 4];
const DASH_NONE: number[] = [];

const AMBIENT_SPOTS: ReadonlyArray<{ x: number; y: number; r: number }> = [
  { x: 52, y: 120, r: 62 },
  { x: 375, y: 210, r: 78 },
  { x: 40, y: 490, r: 70 },
  { x: 380, y: 580, r: 58 },
];

const PLANET_STARS: ReadonlyArray<{ x: number; y: number; r: number; phase: number }> = Array.from(
  { length: 28 },
  (_, i) => ({
    x: ((i * 97 + 23) % (VIRTUAL_W - 20)) + 10,
    y: ((i * 151 + 41) % (VIRTUAL_H - 80)) + 10,
    r: i % 4 === 0 ? 2.1 : 1.2,
    phase: i * 1.7,
  }),
);

const CAPYBARA_STEAM: ReadonlyArray<{
  x: number;
  y: number;
  r: number;
  speed: number;
  phase: number;
}> = Array.from({ length: 12 }, (_, i) => ({
  x: 24 + ((i * 37) % (VIRTUAL_W - 48)),
  y: ((i * 67) % VIRTUAL_H),
  r: 18 + (i % 4) * 11,
  speed: 14 + (i % 3) * 6,
  phase: i * 1.35,
}));

const CATS_SPARKS: ReadonlyArray<{
  x: number;
  y: number;
  r: number;
  phase: number;
  isGold: boolean;
}> = Array.from({ length: 16 }, (_, i) => ({
  x: 18 + ((i * 83 + 19) % (VIRTUAL_W - 36)),
  y: 26 + ((i * 127 + 31) % (VIRTUAL_H - 90)),
  r: 3.2 + (i % 3) * 1.4,
  phase: i * 1.4,
  isGold: i % 3 !== 1,
}));

const COOKIE_CHIPS: ReadonlyArray<readonly [number, number]> = [
  [-0.35, -0.2],
  [0.32, -0.25],
  [-0.15, 0.38],
  [0.35, 0.3],
  [0.05, -0.48],
];

const DONUT_SPRINKLE_COLORS: readonly string[] = [
  '#FDE047',
  '#38BDF8',
  '#FFFFFF',
  '#4ADE80',
  '#C084FC',
];

const DONUT_SPRINKLE_VECTORS: ReadonlyArray<{
  x: number;
  y: number;
  dx: number;
  dy: number;
}> = Array.from({ length: 10 }, (_, i) => {
  const a = (i * Math.PI * 2) / 10;
  return {
    x: Math.cos(a) * 0.62,
    y: Math.sin(a) * 0.62,
    dx: Math.cos(a) * 0.08,
    dy: Math.sin(a) * 0.08,
  };
});

const SPRITE_DPR = 2;
const SPRITE_PAD_RATIO = 1.35;
const LAYER_CACHE_DPR = 2;
const EVO_CACHE_Y = 604;
const EVO_CACHE_H = 28;

export interface ViewportTransform {
  scale: number;
  offsetX: number;
  offsetY: number;
  width: number;
  height: number;
}

export type OffscreenCanvasFactory = (
  width: number,
  height: number,
) => HTMLCanvasElement | null;

interface SpriteCacheEntry {
  canvas: HTMLCanvasElement;
  baseRadius: number;
  logicalSize: number;
}

export class GameRenderer {
  private readonly buttonPool: UIButtonRect[] = [];
  private readonly buttons: UIButtonRect[] = [];
  private readonly createOffscreenCanvas?: OffscreenCanvasFactory;

  private readonly spriteCache = new Map<string, SpriteCacheEntry>();
  private cachedSpriteTheme: ThemeId | null = null;
  private bgGradTheme: ThemeId | null = null;
  private bgGradHeight = -1;
  private bgGradValue: CanvasGradient | null = null;

  private jarBackTheme: ThemeId | null = null;
  private jarBackCanvas: HTMLCanvasElement | null = null;

  private evoTheme: ThemeId | null = null;
  private evoMaxLevel = -1;
  private evoCanvas: HTMLCanvasElement | null = null;

  private dangerVignetteGrad: CanvasGradient | null = null;

  private cachedSavedAt = -1;
  private cachedSavedAgoBucket = -1;
  private cachedSavedAgoText = '刚刚';

  constructor(createOffscreenCanvas?: OffscreenCanvasFactory) {
    this.createOffscreenCanvas = createOffscreenCanvas;
  }

  public getButtons(): readonly UIButtonRect[] {
    return this.buttons;
  }

  public resetLayerCaches(activeThemeId?: ThemeId): void {
    this.bgGradTheme = null;
    this.bgGradHeight = -1;
    this.bgGradValue = null;
    this.jarBackTheme = null;
    this.jarBackCanvas = null;
    this.evoTheme = null;
    this.evoMaxLevel = -1;
    this.evoCanvas = null;
    if (activeThemeId) {
      this.pruneSpriteCache(activeThemeId);
    }
  }

  public pruneSpriteCache(activeThemeId: ThemeId): void {
    const keepPrefix = `${activeThemeId}_`;
    for (const [key, entry] of this.spriteCache.entries()) {
      if (!key.startsWith(keepPrefix)) {
        entry.canvas.width = 0;
        entry.canvas.height = 0;
        this.spriteCache.delete(key);
      }
    }
    this.cachedSpriteTheme = activeThemeId;
  }

  public computeTransform(
    viewWidth: number,
    viewHeight: number,
    insets?: { top: number; bottom: number },
  ): ViewportTransform {
    const safeTop = Math.max(0, insets?.top ?? 0);
    const safeBottom = Math.max(0, insets?.bottom ?? 0);
    const usableHeight = Math.max(320, viewHeight - safeTop - safeBottom);
    const scale = Math.min(viewWidth / VIRTUAL_W, usableHeight / VIRTUAL_H);
    const offsetX = (viewWidth - VIRTUAL_W * scale) * 0.5;
    const offsetY = safeTop + (usableHeight - VIRTUAL_H * scale) * 0.5;
    return { scale, offsetX, offsetY, width: viewWidth, height: viewHeight };
  }

  public render(
    ctx: CanvasRenderingContext2D,
    transform: ViewportTransform,
    state: GameRenderState,
  ): void {
    this.buttons.length = 0;
    const theme = THEMES[state.themeId];
    if (this.cachedSpriteTheme !== state.themeId) {
      this.pruneSpriteCache(state.themeId);
    }

    // 1. 全屏主题底色（按 themeId + height 缓存渐变对象）
    if (
      !this.bgGradValue ||
      this.bgGradTheme !== state.themeId ||
      this.bgGradHeight !== transform.height
    ) {
      const grad = ctx.createLinearGradient(0, 0, 0, transform.height);
      grad.addColorStop(0, theme.bgTop);
      grad.addColorStop(1, theme.bgBottom);
      this.bgGradValue = grad;
      this.bgGradTheme = state.themeId;
      this.bgGradHeight = transform.height;
    }
    ctx.fillStyle = this.bgGradValue;
    ctx.fillRect(0, 0, transform.width, transform.height);

    ctx.save();
    ctx.translate(transform.offsetX, transform.offsetY);
    ctx.scale(transform.scale, transform.scale);

    // 2. 主题氛围背景装饰（星星 / 光斑）
    this.drawAmbientBackground(ctx, theme, state.elapsed);

    // 3. 顶部 HUD
    this.drawTopHud(ctx, theme, state);

    // 4. 投放区（下一个预览 + 虚线辅助线 + 待投放水果 + 状态徽章）
    this.drawDropperZone(ctx, theme, state);

    // 5. 玻璃容器 + 水果 + 警戒线 + 粒子（支持摇一摇容器视觉抖动）
    ctx.save();
    if (state.shakeVisualTimer > 0) {
      const mag = Math.min(1, state.shakeVisualTimer / 0.45) * 7;
      const sx = Math.sin(state.elapsed * 65) * mag;
      const sy = Math.cos(state.elapsed * 52) * mag * 0.55;
      ctx.translate(sx, sy);
    }
    this.drawJarBack(ctx, theme);
    this.drawAimGuideAndPreview(ctx, theme, state);
    this.drawDangerLine(ctx, theme, state);
    this.drawFruits(ctx, theme, state);
    this.drawJarFront(ctx, theme, state.shakeVisualTimer);
    this.drawDangerOverlay(ctx, state);
    this.drawParticlesAndTexts(ctx, state);
    ctx.restore();

    // 6. 首次合成大西瓜 / 新图鉴解锁排队祝贺横幅
    if (state.bannerTimer > 0 && state.bannerText && state.phase === 'playing') {
      this.drawCelebrationBanner(ctx, state);
    }

    // 7. 合成进化链预览条（离屏底图 + 当前投放/最高阶高亮）
    this.drawEvolutionChain(ctx, theme, state.maxLevelReached, state.currentLevel, state.currentIsRainbow, state.elapsed);

    // 8. 底部 4 大商业化道具栏
    this.drawPropBar(ctx, theme, state);

    // 9. 非阻断式 4 步新手引导（置于容器与道具栏之上，仅跳过按钮接收点击）
    if (state.tutorialStep < 4 && state.phase === 'playing' && !state.cancelDropHover) {
      this.drawTutorialHint(ctx, theme, state);
    }

    // 10. 底部 Banner 广告安全预留区（Web 模拟层已覆盖或真机/生产环境下不绘制 Canvas 占位文案）
    this.drawBannerSafeArea(ctx, theme, state.platformName, state.bannerOverlayVisible);

    // 11. 锤子模式 / 重开切模式二次确认 / 撤回确认浮条
    if (state.phase === 'hammer_target') {
      this.drawHammerSpotlight(ctx);
      this.drawHammerBanner(ctx);
    } else if (state.actionConfirmActive && state.phase === 'playing') {
      this.drawActionConfirmBanner(ctx, state);
    } else if (state.undoConfirmPending && state.phase === 'playing') {
      this.drawUndoConfirmBanner(ctx, state);
    }

    // 12. 复活/爆瓜全屏闪光特效
    if (state.flashAlpha > 0.01) {
      ctx.globalAlpha = state.flashAlpha;
      ctx.fillStyle = state.flashColor;
      ctx.fillRect(0, 0, VIRTUAL_W, VIRTUAL_H);
      ctx.globalAlpha = 1;
    }

    // 13. 模态弹窗（断点续局 / 复活 / 道具获取 / 结算双倍 / 皮肤商店）
    if (state.phase === 'resume_prompt') {
      this.drawResumeModal(ctx, theme, state);
    } else if (state.phase === 'revive_prompt') {
      this.drawReviveModal(ctx, theme, state);
    } else if (state.phase === 'prop_modal' && state.pendingPropModal) {
      this.drawPropModal(ctx, theme, state, state.pendingPropModal);
    } else if (state.phase === 'game_over') {
      this.drawGameOverModal(ctx, theme, state);
    } else if (state.phase === 'skin_shop') {
      this.drawSkinShopModal(ctx, theme, state);
    }

    // 14. 新皮肤解锁与切换预览横幅（置于商店等弹窗之上，2.2秒自动淡出）
    if (state.skinUnlockBannerTimer > 0 && state.skinUnlockBannerName) {
      this.drawSkinUnlockBanner(ctx, state.skinUnlockBannerName, state.skinUnlockBannerTimer);
    }

    // 15. 激励视频拉起加载遮罩
    if (state.adLoading) {
      this.drawAdLoadingOverlay(ctx, state.elapsed);
    }

    // 15. 顶部轻提示 Toast
    if (state.toastTimer > 0 && state.toastText) {
      this.drawToast(ctx, state.toastText, Math.min(1, state.toastTimer * 2.5));
    }

    ctx.restore();
  }

  private registerButton(
    id: string,
    x: number,
    y: number,
    w: number,
    h: number,
    disabled = false,
  ): void {
    const idx = this.buttons.length;
    let btn = this.buttonPool[idx];
    if (!btn) {
      btn = { id, x, y, w, h, disabled };
      this.buttonPool[idx] = btn;
    } else {
      btn.id = id;
      btn.x = x;
      btn.y = y;
      btn.w = w;
      btn.h = h;
      btn.disabled = disabled;
    }
    this.buttons.push(btn);
  }

  private drawRoundRect(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    w: number,
    h: number,
    r: number,
  ): void {
    const radius = Math.min(r, w * 0.5, h * 0.5);
    ctx.beginPath();
    ctx.moveTo(x + radius, y);
    ctx.arcTo(x + w, y, x + w, y + h, radius);
    ctx.arcTo(x + w, y + h, x, y + h, radius);
    ctx.arcTo(x, y + h, x, y, radius);
    ctx.arcTo(x, y, x + w, y, radius);
    ctx.closePath();
  }

  private drawAmbientBackground(
    ctx: CanvasRenderingContext2D,
    theme: ThemeDef,
    elapsed: number,
  ): void {
    if (theme.id === 'planet') {
      // 固定 fillStyle + 调节 globalAlpha，避免每帧 28 次 rgba() 字符串拼接
      ctx.fillStyle = '#E0E7FF';
      for (let i = 0; i < PLANET_STARS.length; i++) {
        const star = PLANET_STARS[i];
        ctx.globalAlpha = 0.25 + 0.75 * (0.5 + 0.5 * Math.sin(elapsed * 2.2 + star.phase));
        ctx.beginPath();
        ctx.arc(star.x, star.y, star.r, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
      return;
    }

    if (theme.id === 'capybara') {
      ctx.fillStyle = '#FFFBEB';
      for (let i = 0; i < CAPYBARA_STEAM.length; i++) {
        const st = CAPYBARA_STEAM[i];
        const rawY = st.y - elapsed * st.speed;
        const y = ((rawY % VIRTUAL_H) + VIRTUAL_H) % VIRTUAL_H;
        const x = st.x + Math.sin(elapsed * 1.1 + st.phase) * 10;
        ctx.globalAlpha = 0.14 + 0.12 * (0.5 + 0.5 * Math.sin(elapsed * 1.8 + st.phase));
        ctx.beginPath();
        ctx.arc(x, y, st.r, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
      return;
    }

    if (theme.id === 'cats') {
      ctx.fillStyle = '#FDE68A';
      for (let i = 0; i < CATS_SPARKS.length; i++) {
        const sp = CATS_SPARKS[i];
        if (!sp.isGold) continue;
        ctx.globalAlpha = 0.24 + 0.45 * (0.5 + 0.5 * Math.sin(elapsed * 2.2 + sp.phase));
        this.drawStarPath(ctx, sp.x, sp.y, 4, sp.r, sp.r * 0.42);
        ctx.fill();
      }
      ctx.fillStyle = '#FCA5A5';
      for (let i = 0; i < CATS_SPARKS.length; i++) {
        const sp = CATS_SPARKS[i];
        if (sp.isGold) continue;
        ctx.globalAlpha = 0.2 + 0.38 * (0.5 + 0.5 * Math.sin(elapsed * 2.4 + sp.phase));
        this.drawStarPath(ctx, sp.x, sp.y, 4, sp.r, sp.r * 0.42);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
      return;
    }

    ctx.fillStyle =
      theme.id === 'dessert' ? 'rgba(255, 255, 255, 0.32)' : 'rgba(255, 255, 255, 0.28)';
    for (let idx = 0; idx < AMBIENT_SPOTS.length; idx++) {
      const s = AMBIENT_SPOTS[idx];
      const dy = Math.sin(elapsed * 0.9 + idx * 1.5) * 8;
      ctx.beginPath();
      ctx.arc(s.x, s.y + dy, s.r, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  private drawTopHud(ctx: CanvasRenderingContext2D, theme: ThemeDef, state: GameRenderState): void {
    const isInteractive = state.phase === 'playing';

    // 分数卡（紧凑高度 y=8..54，给下方 3 模式切换留足空间）
    this.drawCard(
      ctx,
      18,
      8,
      138,
      46,
      14,
      theme.hudCardBg,
      theme.isDark ? '#6B77C7' : 'rgba(230, 159, 82, 0.35)',
    );
    ctx.fillStyle = theme.hudSubText;
    ctx.font = `600 10.5px ${FONT_FAMILY}`;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.fillText('得分', 30, 14);

    ctx.fillStyle = theme.hudText;
    ctx.font = `800 20px ${FONT_FAMILY}`;
    ctx.fillText(String(Math.floor(state.displayScore)), 30, 29);

    ctx.fillStyle = theme.hudSubText;
    ctx.font = `600 10px ${FONT_FAMILY}`;
    ctx.textAlign = 'right';
    ctx.fillText(`最高 ${state.bestScore}`, 146, 15);

    // 金币徽章
    this.drawCard(
      ctx,
      164,
      13,
      86,
      36,
      18,
      theme.hudCardBg,
      theme.isDark ? '#7C89DB' : 'rgba(245, 158, 11, 0.4)',
    );
    ctx.fillStyle = '#F59E0B';
    ctx.beginPath();
    ctx.arc(182, 31, 9.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#FEF3C7';
    ctx.font = `800 10.5px ${FONT_FAMILY}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('¥', 182, 31.5);

    ctx.fillStyle = theme.hudText;
    ctx.font = `800 13.5px ${FONT_FAMILY}`;
    ctx.textAlign = 'left';
    ctx.fillText(String(state.coins), 198, 32);

    // 皮肤商店按钮
    const skinX = 256;
    const skinY = 13;
    this.drawPillButton(ctx, skinX, skinY, 64, 36, theme.accentPrimary, '#FFFFFF', '🎨皮肤', 12);
    if (isInteractive) this.registerButton('hud_skin', skinX, skinY, 64, 36);

    // 声音开关
    const muteX = 326;
    const muteY = 13;
    this.drawCard(
      ctx,
      muteX,
      muteY,
      36,
      36,
      11,
      theme.hudCardBg,
      theme.isDark ? '#6B77C7' : 'rgba(230,159,82,0.35)',
    );
    ctx.fillStyle = theme.hudText;
    ctx.font = `15.5px ${FONT_FAMILY}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(state.muted ? '🔇' : '🔊', muteX + 18, muteY + 18.5);
    if (isInteractive) this.registerButton('hud_mute', muteX, muteY, 36, 36);

    // 重开按钮
    const restartX = 368;
    const restartY = 13;
    this.drawCard(
      ctx,
      restartX,
      restartY,
      36,
      36,
      11,
      theme.hudCardBg,
      theme.isDark ? '#6B77C7' : 'rgba(230,159,82,0.35)',
    );
    ctx.fillStyle = theme.hudText;
    ctx.font = `15.5px ${FONT_FAMILY}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('🔄', restartX + 18, restartY + 18.5);
    if (isInteractive) this.registerButton('hud_restart', restartX, restartY, 36, 36);

    // 紧贴顶栏下方的 3 种玩法模式切换胶囊（y=58..82）
    this.drawModeTabs(ctx, theme, state);
  }

  private drawModeTabs(
    ctx: CanvasRenderingContext2D,
    theme: ThemeDef,
    state: GameRenderState,
  ): void {
    const isInteractive = state.phase === 'playing';
    const py = 58;
    const ph = 24;
    const pw = 122;

    for (let i = 0; i < GAME_MODE_LIST.length; i++) {
      const modeId = GAME_MODE_LIST[i];
      const def = GAME_MODES[modeId];
      const px = 18 + i * 131;
      const isActive = state.mode === modeId;

      if (isActive) {
        this.drawRoundRect(ctx, px, py, pw, ph, 12);
        ctx.fillStyle = theme.accentPrimary;
        ctx.fill();
        this.drawRoundRect(ctx, px + 4, py + 2, pw - 8, ph * 0.4, 8);
        ctx.fillStyle = 'rgba(255, 255, 255, 0.18)';
        ctx.fill();
        ctx.fillStyle = '#FFFFFF';
        ctx.font = `800 11px ${FONT_FAMILY}`;
      } else {
        this.drawCard(
          ctx,
          px,
          py,
          pw,
          ph,
          12,
          theme.hudCardBg,
          theme.isDark ? '#6B77C7' : 'rgba(230, 159, 82, 0.3)',
        );
        ctx.fillStyle = theme.hudSubText;
        ctx.font = `700 11px ${FONT_FAMILY}`;
      }

      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(def.shortLabel, px + pw * 0.5, py + ph * 0.5 + 0.5);

      if (isInteractive) {
        this.registerButton(`mode_${modeId}`, px, py, pw, ph);
      }
    }
  }

  private drawDropperZone(
    ctx: CanvasRenderingContext2D,
    theme: ThemeDef,
    state: GameRenderState,
  ): void {
    // 顶部独立信息栏（y=86..114），与下方 y=140 投放轨完全分离，拖动到边缘零遮挡
    this.drawCard(
      ctx,
      26,
      86,
      108,
      28,
      14,
      theme.hudCardBg,
      theme.isDark ? '#6B77C7' : 'rgba(230,159,82,0.32)',
    );
    ctx.fillStyle = theme.hudSubText;
    ctx.font = `700 10.5px ${FONT_FAMILY}`;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText('下一个', 36, 100.5);

    const nextDef = theme.items[state.nextLevel];
    this.drawItemGraphic(
      ctx,
      theme.id,
      nextDef,
      106,
      100,
      Math.min(11, nextDef.radius * 0.5),
      0,
      false,
      false,
      false,
      false,
      state.elapsed,
    );

    // 右侧：取消投放警告 / 90s倒计时 / 连击 / 安全护盾 / 操作提示胶囊
    if (state.cancelDropHover) {
      const warnPulse = 1 + Math.sin(state.elapsed * 14) * 0.035;
      ctx.save();
      ctx.translate(268, 100);
      ctx.scale(warnPulse, warnPulse);
      this.drawCard(ctx, -126, -16, 252, 32, 16, 'rgba(220, 38, 38, 0.96)', '#FDE047');
      ctx.fillStyle = '#FFFFFF';
      ctx.font = `800 12.5px ${FONT_FAMILY}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('⬆️ 松手取消投放（不掉落）', 0, 0.5);
      ctx.restore();
    } else {
      if (state.mode === 'blitz') {
        const isUrgent = state.blitzTimeLeft < 15;
        if (isUrgent) {
          const tPulse = 1 + Math.sin(state.elapsed * 14) * 0.045;
          ctx.save();
          ctx.translate(187, 100);
          ctx.scale(tPulse, tPulse);
          this.drawCard(ctx, -47, -14, 94, 28, 14, 'rgba(220, 38, 38, 0.96)', '#FDE047');
          ctx.fillStyle = '#FFFFFF';
          ctx.font = `800 12px ${FONT_FAMILY}`;
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(`⏱️ ${state.blitzTimeLeft.toFixed(1)}s`, 0, 0.5);
          ctx.restore();
        } else {
          const totalSec = Math.max(0, Math.ceil(state.blitzTimeLeft));
          const mm = Math.floor(totalSec / 60);
          const ss = String(totalSec % 60).padStart(2, '0');
          this.drawCard(
            ctx,
            140,
            86,
            94,
            28,
            14,
            theme.isDark ? 'rgba(46, 59, 128, 0.96)' : '#FFFBEB',
            theme.accentPrimary,
          );
          ctx.fillStyle = theme.hudText;
          ctx.font = `800 12px ${FONT_FAMILY}`;
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(`⏱️ 0${mm}:${ss}`, 187, 100.5);
        }
      }

      const rightX = 240;
      const rightW = 154;
      const rightCenterX = rightX + rightW * 0.5;

      if (state.reviveSafeTimer > 0) {
        this.drawCard(ctx, rightX, 86, rightW, 28, 14, 'rgba(16, 185, 129, 0.94)', '#A7F3D0');
        ctx.fillStyle = '#FFFFFF';
        ctx.font = `800 11.5px ${FONT_FAMILY}`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(`🛡️ 复活保护 ${state.reviveSafeTimer.toFixed(1)}s`, rightCenterX, 100.5);
      } else if (state.comboCount >= 2 && state.comboTimer > 0) {
        const pulse = 1 + Math.sin(state.elapsed * 16) * 0.04;
        ctx.save();
        ctx.translate(rightCenterX, 100);
        ctx.scale(pulse, pulse);
        this.drawCard(ctx, -rightW * 0.5, -14, rightW, 28, 14, 'rgba(255, 107, 53, 0.95)', '#FDE68A');
        ctx.fillStyle = '#FFFFFF';
        ctx.font = `800 11.5px ${FONT_FAMILY}`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        const mul = Math.min(2, 1 + (state.comboCount - 1) * 0.15).toFixed(2);
        ctx.fillText(`🔥 ${state.comboCount}连击  x${mul}`, 0, 0.5);
        ctx.restore();
      } else if (state.currentIsRainbow && state.canDrop) {
        this.drawCard(ctx, rightX, 86, rightW, 28, 14, 'rgba(147, 51, 234, 0.94)', '#E9D5FF');
        ctx.fillStyle = '#FFFFFF';
        ctx.font = `800 11px ${FONT_FAMILY}`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('🌈 万能 · 碰谁升一级', rightCenterX, 100.5);
      } else {
        this.drawCard(
          ctx,
          rightX,
          86,
          rightW,
          28,
          14,
          theme.hudCardBg,
          theme.isDark ? '#6B77C7' : 'rgba(230,159,82,0.28)',
        );
        ctx.fillStyle = theme.hudSubText;
        ctx.font = `600 10.5px ${FONT_FAMILY}`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        const hintLabel =
          state.mode === 'blitz'
            ? '极速连投 · 90s冲分'
            : state.mode === 'bouncy'
              ? '🏀 弹跳物理 · 趣味反弹'
              : '容器内滑动 · 上滑取消';
        ctx.fillText(hintLabel, rightCenterX, 100.5);
      }
    }

    // 待投放水果（支持取消区缩隐变色 + 松手 ~160ms 弹性回弹动画）
    if (state.canDrop && (state.phase === 'playing' || state.phase === 'prop_modal')) {
      const dropRadius = state.currentIsRainbow
        ? 25
        : theme.items[state.currentLevel].radius;
      let dropY = DROPPER_Y;
      let dropScale = 1;
      let dropAlpha = 1;

      if (state.cancelDropHover) {
        dropY = DROPPER_Y - 12;
        dropScale = 0.85;
        dropAlpha = 0.42;
      } else if (state.cancelReboundTimer > 0) {
        const t = Math.max(0, Math.min(1, 1 - state.cancelReboundTimer / 0.16));
        const c1 = 1.70158;
        const c3 = c1 + 1;
        const easeOutBack = 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
        dropY = DROPPER_Y - 12 * (1 - easeOutBack);
        dropScale = 0.85 + 0.15 * easeOutBack;
        dropAlpha = 0.42 + 0.58 * Math.min(1, t * 1.4);
      }

      if (state.cancelDropHover) {
        ctx.strokeStyle = '#EF4444';
        ctx.lineWidth = 2.2;
        ctx.setLineDash(DASH_HAMMER);
        ctx.beginPath();
        ctx.arc(state.aimX, dropY, dropRadius * dropScale + 6, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash(DASH_NONE);
      } else if (state.currentIsRainbow) {
        const glowPulse = 0.5 + 0.5 * Math.sin(state.elapsed * 8);
        ctx.strokeStyle = '#E879F9';
        ctx.globalAlpha = 0.45 + glowPulse * 0.4;
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.arc(state.aimX, dropY, dropRadius + 6 + glowPulse * 3, 0, Math.PI * 2);
        ctx.stroke();

        if (state.rainbowActivateTimer > 0) {
          const p = 1 - state.rainbowActivateTimer / 0.95;
          ctx.strokeStyle = '#FDE047';
          ctx.globalAlpha = Math.max(0, (1 - p) * 0.85);
          ctx.lineWidth = 3 * (1 - p * 0.6);
          ctx.beginPath();
          ctx.arc(state.aimX, dropY, dropRadius + 8 + p * 34, 0, Math.PI * 2);
          ctx.stroke();

          ctx.strokeStyle = '#C084FC';
          ctx.globalAlpha = Math.max(0, (1 - p) * 0.65);
          ctx.beginPath();
          ctx.arc(state.aimX, dropY, dropRadius + 4 + p * 20, 0, Math.PI * 2);
          ctx.stroke();
        }
        ctx.globalAlpha = 1;
      }

      ctx.save();
      ctx.translate(state.aimX, dropY);
      ctx.scale(dropScale, dropScale);
      ctx.globalAlpha = dropAlpha;
      if (state.currentIsRainbow) {
        this.drawRainbowOrb(ctx, 0, 0, 25, state.elapsed);
      } else {
        const curDef = theme.items[state.currentLevel];
        this.drawItemGraphic(
          ctx,
          theme.id,
          curDef,
          0,
          0,
          curDef.radius,
          0,
          false,
          false,
          false,
          false,
          state.elapsed,
        );
      }
      ctx.restore();
      ctx.globalAlpha = 1;

      if (state.cancelDropHover) {
        ctx.fillStyle = 'rgba(220, 38, 38, 0.92)';
        ctx.beginPath();
        ctx.arc(state.aimX, dropY, 10, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#FFFFFF';
        ctx.font = `900 12px ${FONT_FAMILY}`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('✕', state.aimX, dropY + 0.5);
      }
    }
  }

  private drawJarBack(ctx: CanvasRenderingContext2D, theme: ThemeDef): void {
    if (this.jarBackCanvas && this.jarBackTheme === theme.id) {
      ctx.drawImage(
        this.jarBackCanvas,
        JAR_RECT.left,
        JAR_RECT.top,
        JAR_RECT.width,
        JAR_RECT.height,
      );
      return;
    }

    const off = this.createOffscreenCanvas?.(
      JAR_RECT.width * LAYER_CACHE_DPR,
      JAR_RECT.height * LAYER_CACHE_DPR,
    );
    if (off) {
      const octx = off.getContext('2d');
      if (octx) {
        octx.setTransform(LAYER_CACHE_DPR, 0, 0, LAYER_CACHE_DPR, 0, 0);
        this.paintJarBack(octx, theme, 0, 0);
        this.jarBackCanvas = off;
        this.jarBackTheme = theme.id;
        ctx.drawImage(off, JAR_RECT.left, JAR_RECT.top, JAR_RECT.width, JAR_RECT.height);
        return;
      }
    }

    this.paintJarBack(ctx, theme, JAR_RECT.left, JAR_RECT.top);
  }

  private paintJarBack(
    ctx: CanvasRenderingContext2D,
    theme: ThemeDef,
    originX: number,
    originY: number,
  ): void {
    const r = 22;
    const left = originX;
    const top = originY;
    const right = originX + JAR_RECT.width;
    const bottom = originY + JAR_RECT.height;

    ctx.beginPath();
    ctx.moveTo(left, top);
    ctx.lineTo(left, bottom - r);
    ctx.arcTo(left, bottom, left + r, bottom, r);
    ctx.lineTo(right - r, bottom);
    ctx.arcTo(right, bottom, right, bottom - r, r);
    ctx.lineTo(right, top);
    ctx.closePath();

    ctx.fillStyle = theme.jarFill;
    ctx.fill();

    // 内部微高光玻璃反光带
    ctx.fillStyle = theme.isDark ? 'rgba(199, 210, 254, 0.14)' : 'rgba(255,255,255,0.42)';
    this.drawRoundRect(ctx, left + 10, top + 14, 10, JAR_RECT.height - 46, 5);
    ctx.fill();
  }

  private drawJarFront(
    ctx: CanvasRenderingContext2D,
    theme: ThemeDef,
    shakeVisualTimer: number,
  ): void {
    ctx.save();
    const r = 22;
    const { left, right, top, bottom } = JAR_RECT;

    ctx.beginPath();
    ctx.moveTo(left - 2, top - 2);
    ctx.lineTo(left - 2, bottom - r);
    ctx.arcTo(left - 2, bottom + 2, left + r, bottom + 2, r + 2);
    ctx.lineTo(right - r, bottom + 2);
    ctx.arcTo(right + 2, bottom + 2, right + 2, bottom - r, r + 2);
    ctx.lineTo(right + 2, top - 2);

    ctx.lineWidth = 7;
    ctx.lineCap = 'round';
    ctx.strokeStyle = theme.jarBorder;
    ctx.stroke();

    ctx.lineWidth = 2;
    ctx.strokeStyle = theme.jarWallAccent;
    ctx.stroke();

    // 摇一摇期间两侧释放动感波纹线，强化物理震动预期反馈
    if (shakeVisualTimer > 0) {
      const ratio = Math.min(1, shakeVisualTimer / 0.5);
      const midY = top + JAR_RECT.height * 0.52;
      ctx.strokeStyle = '#F59E0B';
      ctx.lineWidth = 2.5;
      for (let i = 0; i < 2; i++) {
        const span = 26 + i * 16;
        const spread = 8 + i * 7 + (1 - ratio) * 10;
        ctx.globalAlpha = ratio * (0.75 - i * 0.25);
        ctx.beginPath();
        ctx.arc(left - spread, midY, span, Math.PI * 0.78, Math.PI * 1.22);
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(right + spread, midY, span, -Math.PI * 0.22, Math.PI * 0.22);
        ctx.stroke();
      }
      ctx.globalAlpha = 1;
    }

    ctx.restore();
  }

  private drawAimGuideAndPreview(
    ctx: CanvasRenderingContext2D,
    theme: ThemeDef,
    state: GameRenderState,
  ): void {
    if (!state.canDrop || state.cancelDropHover) return;
    if (state.phase !== 'playing' && state.phase !== 'prop_modal') return;

    const dropRadius = state.currentIsRainbow
      ? 25
      : theme.items[state.currentLevel].radius;
    const aimColor = state.currentIsRainbow
      ? '#C084FC'
      : theme.items[state.currentLevel].baseColor;
    const previewY = state.landingPreviewY ?? JAR_RECT.bottom - dropRadius;

    ctx.strokeStyle = state.currentIsRainbow
      ? 'rgba(168, 85, 247, 0.55)'
      : theme.isDark
        ? 'rgba(199, 210, 254, 0.48)'
        : 'rgba(180, 110, 48, 0.38)';
    ctx.lineWidth = 2;
    ctx.setLineDash(DASH_AIM);
    ctx.beginPath();
    ctx.moveTo(state.aimX, DROPPER_Y + dropRadius);
    ctx.lineTo(state.aimX, Math.max(DROPPER_Y + dropRadius, previewY - dropRadius));
    ctx.stroke();

    if (state.landingPreviewY !== null) {
      ctx.globalAlpha = 0.16;
      ctx.fillStyle = aimColor;
      ctx.beginPath();
      ctx.arc(state.aimX, previewY, dropRadius, 0, Math.PI * 2);
      ctx.fill();

      ctx.globalAlpha = 0.62;
      ctx.strokeStyle = aimColor;
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.arc(state.aimX, previewY, dropRadius, 0, Math.PI * 2);
      ctx.stroke();

      ctx.fillStyle = aimColor;
      ctx.beginPath();
      ctx.arc(state.aimX, previewY, 2.4, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 1;
    }
    ctx.setLineDash(DASH_NONE);
  }

  private drawDangerLine(
    ctx: CanvasRenderingContext2D,
    theme: ThemeDef,
    state: GameRenderState,
  ): void {
    if (state.reviveSafeTimer > 0) {
      ctx.strokeStyle = '#10B981';
      ctx.lineWidth = 2.5;
      ctx.globalAlpha = 0.72 + 0.28 * Math.sin(state.elapsed * 8);
      ctx.beginPath();
      ctx.moveTo(JAR_RECT.left + 8, DANGER_Y);
      ctx.lineTo(JAR_RECT.right - 8, DANGER_Y);
      ctx.stroke();
      ctx.globalAlpha = 1;
      return;
    }

    const isWarning = state.dangerTimer > 0;
    const isTutorialHighlight = state.tutorialStep === 2 && state.phase === 'playing';
    const progress = isWarning ? Math.max(0, Math.min(1, state.dangerTimer / DANGER_LIMIT_SEC)) : 0;
    const flashFreq = 7 + progress * 25;
    const pulse = isWarning
      ? 0.42 + 0.58 * (0.5 + 0.5 * Math.sin(state.elapsed * flashFreq))
      : isTutorialHighlight
        ? 0.6 + 0.4 * (0.5 + 0.5 * Math.sin(state.elapsed * 8))
        : 1;

    if (isWarning) {
      if (!this.dangerVignetteGrad) {
        const g = ctx.createLinearGradient(0, JAR_RECT.top, 0, DANGER_Y + 56);
        g.addColorStop(0, 'rgba(239, 68, 68, 0.58)');
        g.addColorStop(0.65, 'rgba(239, 68, 68, 0.18)');
        g.addColorStop(1, 'rgba(239, 68, 68, 0)');
        this.dangerVignetteGrad = g;
      }
      ctx.globalAlpha = (0.2 + progress * 0.72) * pulse;
      ctx.fillStyle = this.dangerVignetteGrad;
      ctx.fillRect(JAR_RECT.left + 4, JAR_RECT.top, JAR_RECT.width - 8, DANGER_Y - JAR_RECT.top + 56);
      ctx.globalAlpha = 1;
    } else if (isTutorialHighlight) {
      ctx.globalAlpha = 0.25 * pulse;
      ctx.fillStyle = '#EF4444';
      ctx.fillRect(JAR_RECT.left + 8, DANGER_Y - 5, JAR_RECT.width - 16, 10);
      ctx.globalAlpha = 1;
    }

    ctx.strokeStyle =
      isWarning || isTutorialHighlight
        ? '#EF4444'
        : theme.isDark
          ? 'rgba(199, 210, 254, 0.45)'
          : 'rgba(220, 96, 64, 0.32)';
    ctx.lineWidth = isWarning || isTutorialHighlight ? 3 : 2;
    ctx.globalAlpha = pulse;
    ctx.setLineDash(DASH_DANGER);
    ctx.beginPath();
    ctx.moveTo(JAR_RECT.left + 8, DANGER_Y);
    ctx.lineTo(JAR_RECT.right - 8, DANGER_Y);
    ctx.stroke();
    ctx.setLineDash(DASH_NONE);
    ctx.globalAlpha = 1;

    if (!isWarning) {
      ctx.fillStyle = isTutorialHighlight
        ? '#DC2626'
        : theme.isDark
          ? 'rgba(199, 210, 254, 0.72)'
          : 'rgba(180, 100, 50, 0.52)';
      ctx.font = `${isTutorialHighlight ? 800 : 600} 10px ${FONT_FAMILY}`;
      ctx.textAlign = 'right';
      ctx.textBaseline = 'bottom';
      ctx.fillText('警戒线', JAR_RECT.right - 10, DANGER_Y - 4);
    }
  }

  private drawDangerOverlay(ctx: CanvasRenderingContext2D, state: GameRenderState): void {
    // 前景提示（护盾进度条、倒计时徽章、复活扫光）置于水果与瓶框之上，防止堆积果实遮挡
    if (state.reviveSafeTimer > 0) {
      const shieldRatio = Math.max(
        0,
        Math.min(1, state.reviveSafeTimer / Math.max(0.1, state.reviveMaxSafeSeconds)),
      );
      const barW = 148;
      const barH = 22;
      const barX = VIRTUAL_W * 0.5 - barW * 0.5;
      const barY = DANGER_Y - barH * 0.5;
      this.drawRoundRect(ctx, barX, barY, barW, barH, 11);
      ctx.fillStyle = 'rgba(6, 78, 59, 0.9)';
      ctx.fill();

      if (shieldRatio > 0.02) {
        this.drawRoundRect(ctx, barX + 2, barY + 2, (barW - 4) * shieldRatio, barH - 4, 9);
        ctx.fillStyle = '#10B981';
        ctx.fill();
      }

      ctx.fillStyle = '#FFFFFF';
      ctx.font = `800 11px ${FONT_FAMILY}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(`🛡️ 护盾生效 ${state.reviveSafeTimer.toFixed(1)}s`, VIRTUAL_W * 0.5, DANGER_Y + 0.5);
    } else if (state.dangerTimer > 0) {
      const progress = Math.max(0, Math.min(1, state.dangerTimer / DANGER_LIMIT_SEC));
      const remainSec = Math.max(1, Math.ceil(DANGER_LIMIT_SEC - state.dangerTimer));
      const pillW = 136;
      const pillH = 28;
      const tickBoost =
        state.dangerTickPulse > 0 ? Math.sin((1 - state.dangerTickPulse / 0.28) * Math.PI) * 0.16 : 0;
      const badgeScale = 1 + progress * 0.12 + tickBoost;

      ctx.save();
      ctx.translate(VIRTUAL_W * 0.5, DANGER_Y);
      ctx.scale(badgeScale, badgeScale);

      this.drawRoundRect(ctx, -pillW * 0.5, -pillH * 0.5, pillW, pillH, 14);
      ctx.fillStyle = 'rgba(220, 38, 38, 0.94)';
      ctx.fill();

      const barRatio = Math.max(0, 1 - progress);
      if (barRatio > 0.02) {
        this.drawRoundRect(
          ctx,
          -pillW * 0.5 + 4,
          pillH * 0.5 - 5,
          (pillW - 8) * barRatio,
          3,
          1.5,
        );
        ctx.fillStyle = '#FEF08A';
        ctx.fill();
      }

      ctx.fillStyle = '#FFFFFF';
      ctx.font = `900 13px ${FONT_FAMILY}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(`⚠️ 危险倒计时 ${remainSec}`, 0, -1);
      ctx.restore();
    }

    if (state.reviveSweepTimer > 0) {
      const t = 1 - state.reviveSweepTimer / 0.65;
      const sweepY = JAR_RECT.top + JAR_RECT.height * 0.48 * (1 - t);
      ctx.globalAlpha = Math.max(0, (1 - t) * 0.65);
      ctx.fillStyle = '#FEF08A';
      ctx.fillRect(JAR_RECT.left + 8, Math.max(JAR_RECT.top, sweepY - 10), JAR_RECT.width - 16, 20);
      ctx.fillStyle = '#6EE7B7';
      ctx.fillRect(JAR_RECT.left + 8, Math.max(JAR_RECT.top, sweepY - 3), JAR_RECT.width - 16, 6);
      ctx.globalAlpha = 1;
    }
  }

  private drawFruits(ctx: CanvasRenderingContext2D, theme: ThemeDef, state: GameRenderState): void {
    const isHammerMode = state.phase === 'hammer_target';
    const showDanger = state.reviveSafeTimer <= 0;

    for (let i = 0; i < state.fruits.length; i++) {
      const f = state.fruits[i];
      const drawR = f.radius * f.scaleAnim;
      if (f.isRainbow) {
        this.drawRainbowOrb(ctx, f.x, f.y, drawR, state.elapsed);
      } else {
        const lvl = Math.max(0, Math.min(10, f.level));
        const def = theme.items[lvl];
        this.drawItemGraphic(
          ctx,
          theme.id,
          def,
          f.x,
          f.y,
          drawR,
          f.angle,
          f.isBlinking,
          f.happyTimer > 0,
          f.inDanger && showDanger,
          true,
          state.elapsed,
        );
      }

      if (state.shakeVisualTimer > 0 && f.vx * f.vx + f.vy * f.vy > 3600) {
        ctx.strokeStyle = '#FDE047';
        ctx.globalAlpha = Math.min(0.65, state.shakeVisualTimer * 1.4);
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.arc(f.x, f.y, drawR + 2.5, 0, Math.PI * 2);
        ctx.stroke();
        ctx.globalAlpha = 1;
      }

      if (isHammerMode) {
        const pulse = 0.55 + 0.45 * Math.sin(state.elapsed * 9 + f.id * 0.7);
        ctx.strokeStyle = '#FEF08A';
        ctx.globalAlpha = 0.35 + pulse * 0.4;
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.arc(f.x, f.y, drawR + 4.5, 0, Math.PI * 2);
        ctx.stroke();

        ctx.strokeStyle = '#FF5252';
        ctx.globalAlpha = 0.65 + pulse * 0.35;
        ctx.lineWidth = 2.2;
        ctx.setLineDash(DASH_HAMMER);
        ctx.beginPath();
        ctx.arc(f.x, f.y, drawR + 4.5, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash(DASH_NONE);
        ctx.globalAlpha = 1;
      }
    }
  }

  private drawRainbowOrb(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    r: number,
    elapsed: number,
  ): void {
    ctx.save();
    ctx.translate(x, y);

    const aura = ctx.createRadialGradient(0, 0, r * 0.4, 0, 0, r * 1.45);
    aura.addColorStop(0, 'rgba(255, 255, 255, 0.55)');
    aura.addColorStop(0.55, 'rgba(192, 132, 252, 0.35)');
    aura.addColorStop(1, 'rgba(192, 132, 252, 0)');
    ctx.fillStyle = aura;
    ctx.beginPath();
    ctx.arc(0, 0, r * 1.45, 0, Math.PI * 2);
    ctx.fill();

    const hue = (elapsed * 95) % 360;
    const grad = ctx.createRadialGradient(-r * 0.3, -r * 0.3, r * 0.1, 0, 0, r);
    grad.addColorStop(0, '#FFFFFF');
    grad.addColorStop(0.35, `hsl(${hue}, 95%, 72%)`);
    grad.addColorStop(0.75, `hsl(${(hue + 90) % 360}, 92%, 62%)`);
    grad.addColorStop(1, `hsl(${(hue + 180) % 360}, 88%, 50%)`);

    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.fill();

    ctx.lineWidth = 2.2;
    ctx.strokeStyle = 'rgba(255,255,255,0.88)';
    ctx.stroke();

    ctx.rotate(elapsed * 2.2);
    ctx.fillStyle = '#FFFFFF';
    this.drawStarPath(ctx, 0, 0, 4, r * 0.55, r * 0.22);
    ctx.fill();

    ctx.restore();
  }

  private getItemSprite(themeId: ThemeId, def: ItemTierDef): SpriteCacheEntry | null {
    if (!this.createOffscreenCanvas) return null;
    const key = `${themeId}_${def.level}`;
    const cached = this.spriteCache.get(key);
    if (cached) return cached;

    const baseR = def.radius;
    const halfLogical = Math.ceil(baseR * SPRITE_PAD_RATIO);
    const logicalSize = halfLogical * 2;
    const off = this.createOffscreenCanvas(logicalSize * SPRITE_DPR, logicalSize * SPRITE_DPR);
    if (!off) return null;

    const sctx = off.getContext('2d');
    if (!sctx) return null;

    sctx.setTransform(
      SPRITE_DPR,
      0,
      0,
      SPRITE_DPR,
      halfLogical * SPRITE_DPR,
      halfLogical * SPRITE_DPR,
    );
    this.drawItemBaseDirect(sctx, def, baseR, 0);

    const entry: SpriteCacheEntry = {
      canvas: off,
      baseRadius: baseR,
      logicalSize,
    };
    this.spriteCache.set(key, entry);
    return entry;
  }

  private drawItemBaseDirect(
    ctx: CanvasRenderingContext2D,
    def: ItemTierDef,
    r: number,
    angle: number,
  ): void {
    // 太阳与10级王者外圈光晕（旋转对称，直接烘培进离屏底图）
    if (def.pattern === 'sun' || def.pattern === 'capy_king' || def.pattern === 'cat_king') {
      const flare = ctx.createRadialGradient(0, 0, r * 0.75, 0, 0, r * 1.18);
      flare.addColorStop(
        0,
        def.pattern === 'sun' ? 'rgba(255, 224, 102, 0.55)' : 'rgba(250, 204, 21, 0.4)',
      );
      flare.addColorStop(1, 'rgba(255, 145, 0, 0)');
      ctx.fillStyle = flare;
      ctx.beginPath();
      ctx.arc(0, 0, r * 1.18, 0, Math.PI * 2);
      ctx.fill();
    }

    const hasRot = angle !== 0;
    if (hasRot) {
      ctx.save();
      ctx.rotate(angle);
    }

    // 球体主 3D 径向渐变
    const grad = ctx.createRadialGradient(-r * 0.32, -r * 0.34, r * 0.08, 0, 0, r);
    grad.addColorStop(0, def.lightColor);
    grad.addColorStop(0.55, def.baseColor);
    grad.addColorStop(1, def.darkColor);

    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.fill();

    // 内部细节纹理（裁剪在圆内）
    ctx.save();
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.clip();
    this.drawPatternDetails(ctx, def, r);
    ctx.restore();

    // 外圈柔滑轮廓
    ctx.lineWidth = Math.max(1.5, r * 0.045);
    ctx.strokeStyle = def.darkColor;
    ctx.beginPath();
    ctx.arc(0, 0, r - 0.5, 0, Math.PI * 2);
    ctx.stroke();

    // 左上角果冻高光
    ctx.fillStyle = 'rgba(255, 255, 255, 0.42)';
    ctx.beginPath();
    ctx.ellipse(-r * 0.33, -r * 0.36, r * 0.25, r * 0.13, -Math.PI / 5, 0, Math.PI * 2);
    ctx.fill();

    // 星球光环（前景弧）
    if (def.pattern === 'ringed') {
      ctx.strokeStyle = 'rgba(254, 243, 199, 0.72)';
      ctx.lineWidth = Math.max(2.5, r * 0.085);
      ctx.beginPath();
      ctx.ellipse(0, 0, r * 1.24, r * 0.32, -0.28, 0.12, Math.PI - 0.12);
      ctx.stroke();
    }

    // 顶部可爱小绿叶（水果/小橘子主题）
    if (
      def.pattern === 'cherry' ||
      def.pattern === 'orange' ||
      def.pattern === 'tomato' ||
      def.pattern === 'peach' ||
      def.pattern === 'pineapple' ||
      def.pattern === 'yuzu'
    ) {
      ctx.fillStyle = def.accentColor;
      ctx.beginPath();
      ctx.ellipse(r * 0.12, -r * 0.88, r * 0.24, r * 0.11, -0.45, 0, Math.PI * 2);
      ctx.fill();
    }

    // 铃铛顶部圆环
    if (def.pattern === 'cat_bell') {
      ctx.strokeStyle = def.darkColor;
      ctx.lineWidth = Math.max(2, r * 0.14);
      ctx.beginPath();
      ctx.arc(0, -r * 0.96, r * 0.16, 0, Math.PI * 2);
      ctx.stroke();
      ctx.strokeStyle = '#FEF08A';
      ctx.lineWidth = Math.max(1, r * 0.07);
      ctx.beginPath();
      ctx.arc(0, -r * 0.96, r * 0.16, Math.PI, Math.PI * 1.85);
      ctx.stroke();
    }

    // 卡皮巴拉小圆耳 + 头顶温泉装饰（均控制在 1.25r 内防止离屏图集裁切）
    if (
      def.pattern === 'capy_baby' ||
      def.pattern === 'capy_towel' ||
      def.pattern === 'capy_yuzu' ||
      def.pattern === 'capy_leaf' ||
      def.pattern === 'capy_king'
    ) {
      for (let i = 0; i < EYE_SIGNS.length; i++) {
        const sign = EYE_SIGNS[i];
        const ex = sign * r * 0.62;
        const ey = -r * 0.72;
        ctx.fillStyle = def.darkColor;
        ctx.beginPath();
        ctx.arc(ex, ey, r * 0.21, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = def.lightColor;
        ctx.beginPath();
        ctx.arc(ex, ey + r * 0.02, r * 0.1, 0, Math.PI * 2);
        ctx.fill();
      }

      if (def.pattern === 'capy_towel') {
        this.drawRoundRect(ctx, -r * 0.34, -r * 1.04, r * 0.68, r * 0.22, r * 0.08);
        ctx.fillStyle = '#FFFFFF';
        ctx.fill();
        ctx.lineWidth = Math.max(1.2, r * 0.04);
        ctx.strokeStyle = '#CBD5E1';
        ctx.stroke();
      } else if (def.pattern === 'capy_yuzu') {
        ctx.fillStyle = '#FB923C';
        ctx.beginPath();
        ctx.arc(0, -r * 1.0, r * 0.2, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#C2410C';
        ctx.lineWidth = Math.max(1, r * 0.035);
        ctx.stroke();
        ctx.fillStyle = '#65A30D';
        ctx.beginPath();
        ctx.ellipse(r * 0.08, -r * 1.18, r * 0.12, r * 0.06, -0.4, 0, Math.PI * 2);
        ctx.fill();
      } else if (def.pattern === 'capy_leaf') {
        ctx.fillStyle = '#65A30D';
        ctx.beginPath();
        ctx.ellipse(0, -r * 0.96, r * 0.48, r * 0.14, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#3F6212';
        ctx.lineWidth = Math.max(1.2, r * 0.04);
        ctx.stroke();
      } else if (def.pattern === 'capy_king') {
        // 头顶小橘子 + 迷你金皇冠
        ctx.fillStyle = '#FB923C';
        ctx.beginPath();
        ctx.arc(-r * 0.22, -r * 0.99, r * 0.16, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#FACC15';
        ctx.beginPath();
        ctx.moveTo(-r * 0.04, -r * 0.92);
        ctx.lineTo(-r * 0.02, -r * 1.16);
        ctx.lineTo(r * 0.12, -r * 1.04);
        ctx.lineTo(r * 0.22, -r * 1.2);
        ctx.lineTo(r * 0.34, -r * 1.04);
        ctx.lineTo(r * 0.46, -r * 1.16);
        ctx.lineTo(r * 0.44, -r * 0.92);
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = '#B45309';
        ctx.lineWidth = Math.max(1.2, r * 0.035);
        ctx.stroke();
      }
    }

    // 招财喵星人尖猫耳 + 喵王小金冠
    if (
      def.pattern === 'cat_kitten' ||
      def.pattern === 'cat_cow' ||
      def.pattern === 'cat_calico' ||
      def.pattern === 'cat_ragdoll' ||
      def.pattern === 'cat_tabby' ||
      def.pattern === 'cat_lucky' ||
      def.pattern === 'cat_king'
    ) {
      for (let i = 0; i < EYE_SIGNS.length; i++) {
        const sign = EYE_SIGNS[i];
        let outerFill = def.baseColor;
        if (def.pattern === 'cat_cow' && sign < 0) outerFill = '#334155';
        else if (def.pattern === 'cat_calico') {
          outerFill = sign < 0 ? '#F97316' : '#334155';
        } else if (def.pattern === 'cat_ragdoll') {
          outerFill = def.accentColor;
        }
        ctx.fillStyle = outerFill;
        ctx.beginPath();
        ctx.moveTo(sign * r * 0.76, -r * 0.5);
        ctx.lineTo(sign * r * 0.56, -r * 1.08);
        ctx.lineTo(sign * r * 0.26, -r * 0.84);
        ctx.closePath();
        ctx.fill();
        ctx.lineWidth = Math.max(1.2, r * 0.04);
        ctx.strokeStyle = def.darkColor;
        ctx.stroke();

        ctx.fillStyle = '#FDA4AF';
        ctx.beginPath();
        ctx.moveTo(sign * r * 0.66, -r * 0.62);
        ctx.lineTo(sign * r * 0.54, -r * 0.96);
        ctx.lineTo(sign * r * 0.36, -r * 0.8);
        ctx.closePath();
        ctx.fill();
      }

      if (def.pattern === 'cat_king') {
        this.drawRoundRect(ctx, -r * 0.16, -r * 1.08, r * 0.32, r * 0.22, r * 0.09);
        ctx.fillStyle = '#FACC15';
        ctx.fill();
        ctx.lineWidth = Math.max(1.2, r * 0.035);
        ctx.strokeStyle = '#B45309';
        ctx.stroke();
      }
    }

    if (hasRot) {
      ctx.restore();
    }
  }

  private drawItemGraphic(
    ctx: CanvasRenderingContext2D,
    themeId: ThemeId,
    def: ItemTierDef,
    x: number,
    y: number,
    r: number,
    angle: number,
    isBlinking: boolean,
    isHappy: boolean,
    isDanger: boolean,
    showFace: boolean,
    _elapsed: number,
    useSpriteCache = true,
  ): void {
    ctx.save();
    ctx.translate(x, y);

    const sprite = useSpriteCache ? this.getItemSprite(themeId, def) : null;
    if (sprite) {
      const halfDest = (sprite.logicalSize * 0.5 * r) / sprite.baseRadius;
      if (angle !== 0) {
        ctx.save();
        ctx.rotate(angle);
        ctx.drawImage(sprite.canvas, -halfDest, -halfDest, halfDest * 2, halfDest * 2);
        ctx.restore();
      } else {
        ctx.drawImage(sprite.canvas, -halfDest, -halfDest, halfDest * 2, halfDest * 2);
      }
    } else {
      this.drawItemBaseDirect(ctx, def, r, angle);
    }

    // 俏皮矢量表情（始终保持正向不随球体倒立）
    if (showFace && r >= 14) {
      this.drawKawaiiFace(ctx, r, themeId, def.pattern, isBlinking, isHappy, isDanger);
    }

    ctx.restore();
  }

  private drawPatternDetails(ctx: CanvasRenderingContext2D, def: ItemTierDef, r: number): void {
    switch (def.pattern) {
      case 'watermelon': {
        ctx.strokeStyle = def.accentColor;
        ctx.lineWidth = r * 0.12;
        ctx.lineCap = 'round';
        for (let i = -2; i <= 2; i++) {
          const ox = i * r * 0.34;
          ctx.beginPath();
          ctx.moveTo(ox, -r);
          ctx.quadraticCurveTo(ox + r * 0.16, -r * 0.3, ox - r * 0.08, 0);
          ctx.quadraticCurveTo(ox + r * 0.16, r * 0.35, ox, r);
          ctx.stroke();
        }
        break;
      }
      case 'halfmelon': {
        ctx.lineWidth = r * 0.16;
        ctx.strokeStyle = '#2FB344';
        ctx.beginPath();
        ctx.arc(0, 0, r * 0.92, 0, Math.PI * 2);
        ctx.stroke();

        ctx.lineWidth = r * 0.08;
        ctx.strokeStyle = '#E8FCE8';
        ctx.beginPath();
        ctx.arc(0, 0, r * 0.82, 0, Math.PI * 2);
        ctx.stroke();

        ctx.fillStyle = '#2D1B1E';
        for (let i = 0; i < 8; i++) {
          const a = (i * Math.PI * 2) / 8;
          ctx.beginPath();
          ctx.ellipse(
            Math.cos(a) * r * 0.56,
            Math.sin(a) * r * 0.56,
            r * 0.04,
            r * 0.07,
            a + Math.PI / 2,
            0,
            Math.PI * 2,
          );
          ctx.fill();
        }
        break;
      }
      case 'kiwi': {
        ctx.fillStyle = def.accentColor;
        ctx.beginPath();
        ctx.arc(0, 0, r * 0.38, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#2B3A1E';
        for (let i = 0; i < 10; i++) {
          const a = (i * Math.PI * 2) / 10;
          ctx.beginPath();
          ctx.arc(Math.cos(a) * r * 0.56, Math.sin(a) * r * 0.56, r * 0.045, 0, Math.PI * 2);
          ctx.fill();
        }
        break;
      }
      case 'pineapple': {
        ctx.strokeStyle = 'rgba(180, 105, 0, 0.35)';
        ctx.lineWidth = Math.max(1.5, r * 0.04);
        const step = r * 0.38;
        for (let d = -r * 2; d <= r * 2; d += step) {
          ctx.beginPath();
          ctx.moveTo(d, -r);
          ctx.lineTo(d + r, r);
          ctx.moveTo(d, -r);
          ctx.lineTo(d - r, r);
          ctx.stroke();
        }
        break;
      }
      case 'coconut': {
        ctx.fillStyle = 'rgba(255, 253, 248, 0.88)';
        ctx.beginPath();
        ctx.arc(0, 0, r * 0.72, 0, Math.PI * 2);
        ctx.fill();
        break;
      }
      case 'lemon': {
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.5)';
        ctx.lineWidth = Math.max(1.5, r * 0.05);
        for (let i = 0; i < 6; i++) {
          const a = (i * Math.PI) / 3;
          ctx.beginPath();
          ctx.moveTo(0, 0);
          ctx.lineTo(Math.cos(a) * r * 0.85, Math.sin(a) * r * 0.85);
          ctx.stroke();
        }
        break;
      }
      case 'crater': {
        ctx.fillStyle = 'rgba(15, 23, 42, 0.18)';
        ctx.beginPath();
        ctx.arc(-r * 0.3, r * 0.25, r * 0.2, 0, Math.PI * 2);
        ctx.arc(r * 0.35, -r * 0.15, r * 0.15, 0, Math.PI * 2);
        ctx.arc(r * 0.1, r * 0.45, r * 0.12, 0, Math.PI * 2);
        ctx.fill();
        break;
      }
      case 'band':
      case 'ringed': {
        ctx.fillStyle = 'rgba(255, 255, 255, 0.22)';
        ctx.fillRect(-r, -r * 0.42, r * 2, r * 0.18);
        ctx.fillRect(-r, r * 0.12, r * 2, r * 0.22);
        break;
      }
      case 'earth': {
        ctx.fillStyle = def.accentColor;
        ctx.beginPath();
        ctx.ellipse(-r * 0.32, -r * 0.18, r * 0.34, r * 0.24, 0.4, 0, Math.PI * 2);
        ctx.ellipse(r * 0.34, r * 0.22, r * 0.32, r * 0.26, -0.3, 0, Math.PI * 2);
        ctx.fill();
        break;
      }
      case 'cookie': {
        ctx.fillStyle = def.accentColor;
        for (let i = 0; i < COOKIE_CHIPS.length; i++) {
          const chip = COOKIE_CHIPS[i];
          ctx.beginPath();
          ctx.arc(chip[0] * r, chip[1] * r, r * 0.09, 0, Math.PI * 2);
          ctx.fill();
        }
        break;
      }
      case 'donut': {
        ctx.fillStyle = 'rgba(255, 255, 255, 0.72)';
        ctx.beginPath();
        ctx.arc(0, 0, r * 0.28, 0, Math.PI * 2);
        ctx.fill();
        ctx.lineWidth = Math.max(1.5, r * 0.06);
        ctx.lineCap = 'round';
        for (let i = 0; i < DONUT_SPRINKLE_VECTORS.length; i++) {
          const v = DONUT_SPRINKLE_VECTORS[i];
          ctx.strokeStyle = DONUT_SPRINKLE_COLORS[i % DONUT_SPRINKLE_COLORS.length];
          ctx.beginPath();
          ctx.moveTo((v.x - v.dx) * r, (v.y - v.dy) * r);
          ctx.lineTo((v.x + v.dx) * r, (v.y + v.dy) * r);
          ctx.stroke();
        }
        break;
      }
      case 'macaron': {
        ctx.fillStyle = def.accentColor;
        ctx.fillRect(-r, -r * 0.16, r * 2, r * 0.32);
        break;
      }
      case 'pudding': {
        ctx.fillStyle = def.accentColor;
        ctx.beginPath();
        ctx.ellipse(0, -r * 0.56, r * 0.88, r * 0.42, 0, 0, Math.PI * 2);
        ctx.fill();
        break;
      }
      case 'cupcake':
      case 'cake': {
        ctx.fillStyle = '#FFFFFF';
        ctx.beginPath();
        ctx.ellipse(0, -r * 0.42, r * 0.92, r * 0.35, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = def.accentColor;
        ctx.beginPath();
        ctx.arc(0, -r * 0.62, r * 0.16, 0, Math.PI * 2);
        ctx.fill();
        break;
      }
      case 'yuzu': {
        ctx.fillStyle = 'rgba(254, 215, 170, 0.55)';
        for (let i = 0; i < 6; i++) {
          const a = (i * Math.PI) / 3;
          ctx.beginPath();
          ctx.arc(Math.cos(a) * r * 0.52, Math.sin(a) * r * 0.48, r * 0.055, 0, Math.PI * 2);
          ctx.fill();
        }
        break;
      }
      case 'duck': {
        ctx.fillStyle = 'rgba(255, 255, 255, 0.52)';
        ctx.beginPath();
        ctx.ellipse(0, r * 0.48, r * 0.68, r * 0.36, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = def.darkColor;
        ctx.lineWidth = Math.max(1.4, r * 0.045);
        ctx.beginPath();
        ctx.arc(-r * 0.65, r * 0.12, r * 0.28, -0.5, 1.3);
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(r * 0.65, r * 0.12, r * 0.28, Math.PI - 1.3, Math.PI + 0.5);
        ctx.stroke();
        ctx.fillStyle = def.accentColor;
        ctx.beginPath();
        ctx.ellipse(0, r * 0.14, r * 0.18, r * 0.1, 0, 0, Math.PI * 2);
        ctx.fill();
        break;
      }
      case 'capy_baby':
      case 'capy_towel':
      case 'capy_yuzu':
      case 'capy_leaf':
      case 'capy_king': {
        // 暖色系小肚子/口鼻软毛质感 + 额头呆毛
        ctx.fillStyle = 'rgba(255, 244, 224, 0.52)';
        ctx.beginPath();
        ctx.ellipse(0, r * 0.5, r * 0.72, r * 0.44, 0, 0, Math.PI * 2);
        ctx.fill();

        ctx.strokeStyle = def.darkColor;
        ctx.lineWidth = Math.max(1.2, r * 0.04);
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(-r * 0.08, -r * 0.78);
        ctx.quadraticCurveTo(-r * 0.02, -r * 0.64, -r * 0.14, -r * 0.58);
        ctx.moveTo(r * 0.06, -r * 0.76);
        ctx.quadraticCurveTo(r * 0.12, -r * 0.64, r * 0.02, -r * 0.56);
        ctx.stroke();

        if (def.pattern === 'capy_king') {
          // 佛系豚王暖泉水波纹底座 + 金色挂牌
          ctx.fillStyle = 'rgba(103, 232, 249, 0.36)';
          ctx.fillRect(-r, r * 0.58, r * 2, r * 0.44);
          ctx.strokeStyle = '#BAE6FD';
          ctx.lineWidth = Math.max(1.4, r * 0.035);
          ctx.beginPath();
          ctx.moveTo(-r * 0.9, r * 0.58);
          ctx.quadraticCurveTo(-r * 0.45, r * 0.5, 0, r * 0.58);
          ctx.quadraticCurveTo(r * 0.45, r * 0.66, r * 0.9, r * 0.58);
          ctx.stroke();

          ctx.fillStyle = '#EF4444';
          ctx.fillRect(-r * 0.85, r * 0.46, r * 1.7, r * 0.12);
          ctx.fillStyle = '#FACC15';
          ctx.beginPath();
          ctx.arc(0, r * 0.54, r * 0.14, 0, Math.PI * 2);
          ctx.fill();
        }
        break;
      }
      case 'cat_bell': {
        ctx.fillStyle = def.accentColor;
        ctx.fillRect(-r, -r * 0.56, r * 2, r * 0.18);
        ctx.fillStyle = '#78350F';
        ctx.beginPath();
        ctx.arc(0, r * 0.36, r * 0.15, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillRect(-r * 0.05, r * 0.36, r * 0.1, r * 0.46);
        break;
      }
      case 'cat_kitten': {
        ctx.fillStyle = 'rgba(255, 255, 255, 0.55)';
        ctx.beginPath();
        ctx.ellipse(0, r * 0.52, r * 0.62, r * 0.36, 0, 0, Math.PI * 2);
        ctx.fill();
        break;
      }
      case 'cat_cow': {
        ctx.fillStyle = def.accentColor;
        ctx.beginPath();
        ctx.ellipse(-r * 0.46, -r * 0.48, r * 0.46, r * 0.34, -0.35, 0, Math.PI * 2);
        ctx.ellipse(r * 0.52, r * 0.36, r * 0.42, r * 0.32, 0.4, 0, Math.PI * 2);
        ctx.fill();
        break;
      }
      case 'cat_calico': {
        ctx.fillStyle = '#F97316';
        ctx.beginPath();
        ctx.ellipse(-r * 0.5, -r * 0.44, r * 0.44, r * 0.36, -0.3, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#334155';
        ctx.beginPath();
        ctx.ellipse(r * 0.52, -r * 0.36, r * 0.38, r * 0.34, 0.35, 0, Math.PI * 2);
        ctx.fill();
        break;
      }
      case 'cat_ragdoll': {
        ctx.fillStyle = def.accentColor;
        ctx.beginPath();
        ctx.ellipse(0, -r * 0.1, r * 0.72, r * 0.52, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = 'rgba(255, 253, 248, 0.88)';
        ctx.beginPath();
        ctx.moveTo(0, -r * 0.34);
        ctx.lineTo(-r * 0.34, r * 0.32);
        ctx.lineTo(r * 0.34, r * 0.32);
        ctx.closePath();
        ctx.fill();
        break;
      }
      case 'cat_tabby': {
        ctx.fillStyle = 'rgba(255, 255, 255, 0.65)';
        ctx.beginPath();
        ctx.ellipse(0, r * 0.56, r * 0.66, r * 0.36, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = def.accentColor;
        ctx.lineWidth = Math.max(1.8, r * 0.065);
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(-r * 0.22, -r * 0.74);
        ctx.lineTo(-r * 0.14, -r * 0.5);
        ctx.moveTo(0, -r * 0.78);
        ctx.lineTo(0, -r * 0.48);
        ctx.moveTo(r * 0.22, -r * 0.74);
        ctx.lineTo(r * 0.14, -r * 0.5);
        ctx.moveTo(-r * 0.88, -r * 0.06);
        ctx.lineTo(-r * 0.58, -r * 0.02);
        ctx.moveTo(-r * 0.88, r * 0.12);
        ctx.lineTo(-r * 0.58, r * 0.12);
        ctx.moveTo(r * 0.88, -r * 0.06);
        ctx.lineTo(r * 0.58, -r * 0.02);
        ctx.moveTo(r * 0.88, r * 0.12);
        ctx.lineTo(r * 0.58, r * 0.12);
        ctx.stroke();
        break;
      }
      case 'cat_lucky': {
        ctx.fillStyle = def.accentColor;
        ctx.fillRect(-r, r * 0.5, r * 2, r * 0.16);
        ctx.fillStyle = '#FACC15';
        ctx.beginPath();
        ctx.arc(0, r * 0.64, r * 0.14, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#B45309';
        ctx.lineWidth = Math.max(1, r * 0.035);
        ctx.stroke();
        break;
      }
      case 'cat_king': {
        ctx.fillStyle = 'rgba(255, 251, 235, 0.72)';
        ctx.beginPath();
        ctx.ellipse(0, r * 0.54, r * 0.68, r * 0.4, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#B45309';
        ctx.lineWidth = Math.max(2, r * 0.06);
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(-r * 0.2, -r * 0.74);
        ctx.lineTo(-r * 0.14, -r * 0.5);
        ctx.moveTo(0, -r * 0.78);
        ctx.lineTo(0, -r * 0.48);
        ctx.moveTo(r * 0.2, -r * 0.74);
        ctx.lineTo(r * 0.14, -r * 0.5);
        ctx.stroke();
        ctx.fillStyle = '#DC2626';
        ctx.fillRect(-r, r * 0.48, r * 2, r * 0.15);
        this.drawRoundRect(ctx, -r * 0.14, r * 0.56, r * 0.28, r * 0.34, r * 0.08);
        ctx.fillStyle = '#FACC15';
        ctx.fill();
        ctx.strokeStyle = '#B45309';
        ctx.lineWidth = Math.max(1.2, r * 0.03);
        ctx.stroke();
        break;
      }
      default:
        break;
    }
  }

  private drawKawaiiFace(
    ctx: CanvasRenderingContext2D,
    r: number,
    themeId: ThemeId,
    pattern: ItemTierDef['pattern'],
    isBlinking: boolean,
    isHappy: boolean,
    isDanger: boolean,
  ): void {
    const eyeOffsetX = r * 0.24;
    const eyeY = -r * 0.04;
    const eyeR = Math.max(1.8, Math.min(5.2, r * 0.095));

    // 腮红
    ctx.fillStyle = 'rgba(255, 105, 135, 0.36)';
    ctx.beginPath();
    ctx.ellipse(-eyeOffsetX * 1.38, eyeY + r * 0.15, eyeR * 1.25, eyeR * 0.72, 0, 0, Math.PI * 2);
    ctx.ellipse(eyeOffsetX * 1.38, eyeY + r * 0.15, eyeR * 1.25, eyeR * 0.72, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = '#2B1810';
    ctx.fillStyle = '#2B1810';
    ctx.lineWidth = Math.max(1.4, r * 0.045);
    ctx.lineCap = 'round';

    if (themeId === 'capybara' && pattern.startsWith('capy_') && !isDanger) {
      // 卡皮巴拉经典佛系眯眯眼 + 憨厚小圆鼻
      ctx.lineWidth = Math.max(1.6, r * 0.052);
      for (let i = 0; i < EYE_SIGNS.length; i++) {
        const sign = EYE_SIGNS[i];
        ctx.beginPath();
        if (isHappy) {
          ctx.arc(sign * eyeOffsetX, eyeY + eyeR * 0.3, eyeR * 1.05, Math.PI * 1.15, Math.PI * 1.85);
        } else {
          ctx.moveTo(sign * eyeOffsetX - eyeR * 1.05, eyeY);
          ctx.lineTo(sign * eyeOffsetX + eyeR * 1.05, eyeY);
        }
        ctx.stroke();
      }
      ctx.fillStyle = 'rgba(92, 58, 33, 0.22)';
      ctx.beginPath();
      ctx.ellipse(0, eyeY + r * 0.18, r * 0.16, r * 0.11, 0, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = '#2B1810';
      ctx.lineWidth = Math.max(1.3, r * 0.042);
      ctx.beginPath();
      ctx.moveTo(-r * 0.05, eyeY + r * 0.13);
      ctx.lineTo(0, eyeY + r * 0.18);
      ctx.lineTo(r * 0.05, eyeY + r * 0.13);
      ctx.moveTo(0, eyeY + r * 0.18);
      ctx.lineTo(0, eyeY + r * 0.24);
      ctx.stroke();
      return;
    }

    if (isHappy) {
      for (let i = 0; i < EYE_SIGNS.length; i++) {
        const sign = EYE_SIGNS[i];
        ctx.beginPath();
        ctx.arc(sign * eyeOffsetX, eyeY + eyeR * 0.3, eyeR * 1.1, Math.PI * 1.15, Math.PI * 1.85);
        ctx.stroke();
      }
    } else if (isDanger) {
      for (let i = 0; i < EYE_SIGNS.length; i++) {
        const sign = EYE_SIGNS[i];
        ctx.fillStyle = '#FFFFFF';
        ctx.beginPath();
        ctx.arc(sign * eyeOffsetX, eyeY, eyeR * 1.2, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#2B1810';
        ctx.beginPath();
        ctx.arc(sign * eyeOffsetX, eyeY, eyeR * 0.55, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.fillStyle = '#38BDF8';
      ctx.beginPath();
      ctx.moveTo(r * 0.42, -r * 0.42);
      ctx.quadraticCurveTo(r * 0.54, -r * 0.22, r * 0.42, -r * 0.18);
      ctx.quadraticCurveTo(r * 0.3, -r * 0.22, r * 0.42, -r * 0.42);
      ctx.fill();
    } else if (isBlinking) {
      for (let i = 0; i < EYE_SIGNS.length; i++) {
        const sign = EYE_SIGNS[i];
        ctx.beginPath();
        ctx.moveTo(sign * eyeOffsetX - eyeR, eyeY);
        ctx.lineTo(sign * eyeOffsetX + eyeR, eyeY);
        ctx.stroke();
      }
    } else {
      for (let i = 0; i < EYE_SIGNS.length; i++) {
        const sign = EYE_SIGNS[i];
        ctx.fillStyle = '#2B1810';
        ctx.beginPath();
        ctx.arc(sign * eyeOffsetX, eyeY, eyeR, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#FFFFFF';
        ctx.beginPath();
        ctx.arc(sign * eyeOffsetX - eyeR * 0.3, eyeY - eyeR * 0.3, eyeR * 0.35, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    if (themeId === 'cats' && pattern !== 'cat_bell') {
      // 小粉三角鼻 + ω 喵嘴 + 左右各两根俏皮胡须
      ctx.fillStyle = '#FB7185';
      ctx.beginPath();
      ctx.moveTo(-r * 0.055, eyeY + r * 0.07);
      ctx.lineTo(r * 0.055, eyeY + r * 0.07);
      ctx.lineTo(0, eyeY + r * 0.13);
      ctx.closePath();
      ctx.fill();

      ctx.strokeStyle = '#2B1810';
      ctx.lineWidth = Math.max(1.2, r * 0.04);
      if (isDanger) {
        ctx.beginPath();
        ctx.arc(0, eyeY + r * 0.22, r * 0.085, 0, Math.PI * 2);
        ctx.stroke();
      } else {
        ctx.beginPath();
        ctx.arc(-r * 0.055, eyeY + r * 0.16, r * 0.055, 0.15, Math.PI - 0.1);
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(r * 0.055, eyeY + r * 0.16, r * 0.055, 0.1, Math.PI - 0.15);
        ctx.stroke();
      }

      ctx.strokeStyle = 'rgba(71, 85, 105, 0.72)';
      ctx.lineWidth = Math.max(1, r * 0.032);
      for (let i = 0; i < EYE_SIGNS.length; i++) {
        const sign = EYE_SIGNS[i];
        ctx.beginPath();
        ctx.moveTo(sign * r * 0.38, eyeY + r * 0.08);
        ctx.lineTo(sign * r * 0.62, eyeY + r * 0.04);
        ctx.moveTo(sign * r * 0.38, eyeY + r * 0.16);
        ctx.lineTo(sign * r * 0.62, eyeY + r * 0.2);
        ctx.stroke();
      }
      return;
    }

    ctx.strokeStyle = '#2B1810';
    ctx.beginPath();
    if (isHappy) {
      ctx.arc(0, eyeY + r * 0.12, r * 0.14, 0.1, Math.PI - 0.1);
    } else if (isDanger) {
      ctx.arc(0, eyeY + r * 0.22, r * 0.085, 0, Math.PI * 2);
    } else {
      ctx.arc(0, eyeY + r * 0.1, r * 0.11, 0.2, Math.PI - 0.2);
    }
    ctx.stroke();
  }

  private drawParticlesAndTexts(ctx: CanvasRenderingContext2D, state: GameRenderState): void {
    // 普通圆点/圆环粒子免除逐颗 save/restore，仅旋转类粒子局部变换
    for (let i = 0; i < state.particles.length; i++) {
      const p = state.particles[i];
      const progress = 1 - p.life / p.maxLife;
      const alpha = Math.max(0, p.alpha * (1 - progress));
      ctx.globalAlpha = alpha;

      if (p.shape === 'ring') {
        ctx.strokeStyle = p.color;
        ctx.lineWidth = Math.max(1.5, 4 * (1 - progress));
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.radius * (0.6 + progress * 1.4), 0, Math.PI * 2);
        ctx.stroke();
      } else if (p.shape === 'circle') {
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.arc(p.x, p.y, Math.max(1, p.radius * (1 - progress * 0.45)), 0, Math.PI * 2);
        ctx.fill();
      } else if (p.shape === 'confetti') {
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rotation);
        ctx.fillStyle = p.color;
        ctx.fillRect(-p.radius, -p.radius * 0.5, p.radius * 2, p.radius);
        ctx.restore();
      } else {
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rotation);
        ctx.fillStyle = p.color;
        this.drawStarPath(ctx, 0, 0, 4, p.radius, p.radius * 0.42);
        ctx.fill();
        ctx.restore();
      }
    }

    if (state.floatingTexts.length > 0) {
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.lineWidth = 4;
      ctx.lineJoin = 'round';
      for (let i = 0; i < state.floatingTexts.length; i++) {
        const ft = state.floatingTexts[i];
        const t = 1 - ft.life / ft.maxLife;
        ctx.globalAlpha = t < 0.2 ? t / 0.2 : Math.max(0, 1 - (t - 0.2) / 0.8);
        ctx.font = `900 ${ft.fontSize}px ${FONT_FAMILY}`;
        ctx.strokeStyle = ft.strokeColor;
        ctx.strokeText(ft.text, ft.x, ft.y);
        ctx.fillStyle = ft.color;
        ctx.fillText(ft.text, ft.x, ft.y);
      }
    }

    ctx.globalAlpha = 1;
  }

  private drawHammerSpotlight(ctx: CanvasRenderingContext2D): void {
    ctx.fillStyle = 'rgba(15, 23, 42, 0.56)';
    // 压暗瓶身以外的四个矩形区域，保持瓶内水果与操作完全高亮
    ctx.fillRect(0, 0, VIRTUAL_W, JAR_RECT.top);
    ctx.fillRect(0, JAR_RECT.top, JAR_RECT.left, JAR_RECT.height);
    ctx.fillRect(JAR_RECT.right, JAR_RECT.top, VIRTUAL_W - JAR_RECT.right, JAR_RECT.height);
    ctx.fillRect(0, JAR_RECT.bottom, VIRTUAL_W, VIRTUAL_H - JAR_RECT.bottom);
  }

  private drawHammerBanner(ctx: CanvasRenderingContext2D): void {
    const bx = 22;
    const by = 118;
    const bw = VIRTUAL_W - 44;
    const bh = 44;
    this.drawCard(ctx, bx, by, bw, bh, 22, 'rgba(220, 38, 38, 0.96)', '#FECACA');
    ctx.fillStyle = '#FFFFFF';
    ctx.font = `700 12.5px ${FONT_FAMILY}`;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText('🔨 点击水果消除（取消不扣次数）', bx + 16, by + 22.5);

    const cancelX = bx + bw - 74;
    const cancelY = by + 7;
    this.drawPillButton(ctx, cancelX, cancelY, 64, 30, '#FFFFFF', '#DC2626', '取消', 12.5);
    this.registerButton('hammer_cancel', cancelX, cancelY, 64, 30);
  }

  private drawActionConfirmBanner(ctx: CanvasRenderingContext2D, state: GameRenderState): void {
    const bx = 18;
    const by = 164;
    const bw = VIRTUAL_W - 36;
    const bh = 50;
    this.drawCard(ctx, bx, by, bw, bh, 18, 'rgba(30, 41, 59, 0.94)', '#F97316');

    ctx.fillStyle = '#FFEDD5';
    ctx.font = `800 12px ${FONT_FAMILY}`;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(state.actionConfirmText, bx + 14, by + 17);

    ctx.fillStyle = '#CBD5E1';
    ctx.font = `600 10.5px ${FONT_FAMILY}`;
    ctx.fillText('再点一次对应按钮或点确认生效 · 点空白处取消', bx + 14, by + 35);

    const okX = bx + bw - 94;
    const okY = by + 10;
    this.drawPillButton(ctx, okX, okY, 54, 30, '#F97316', '#FFFFFF', '确认', 12);
    this.registerButton('action_confirm_ok', okX, okY, 54, 30);

    const cancelX = bx + bw - 34;
    const cancelY = by + 10;
    this.drawRoundRect(ctx, cancelX, cancelY, 26, 30, 12);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.16)';
    ctx.fill();
    ctx.fillStyle = '#E2E8F0';
    ctx.font = `700 12px ${FONT_FAMILY}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('✕', cancelX + 13, cancelY + 15.5);
    this.registerButton('action_confirm_cancel', cancelX, cancelY, 26, 30);
  }

  private drawUndoConfirmBanner(ctx: CanvasRenderingContext2D, state: GameRenderState): void {
    const bx = 18;
    const by = 164;
    const bw = VIRTUAL_W - 36;
    const bh = 50;
    this.drawCard(ctx, bx, by, bw, bh, 18, 'rgba(30, 41, 59, 0.94)', '#F59E0B');

    ctx.fillStyle = '#FEF3C7';
    ctx.font = `800 12px ${FONT_FAMILY}`;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    const diffPart =
      state.undoConfirmScoreDiff > 0 ? ` (-${state.undoConfirmScoreDiff}分)` : '';
    ctx.fillText(
      `↩️ 撤回【${state.undoConfirmLabel}】恢复至 ${state.undoConfirmTargetScore} 分${diffPart}`,
      bx + 14,
      by + 17,
    );

    ctx.fillStyle = '#CBD5E1';
    ctx.font = `600 10.5px ${FONT_FAMILY}`;
    ctx.fillText('再点撤回道具或点确认生效 · 点空白处取消', bx + 14, by + 35);

    const okX = bx + bw - 94;
    const okY = by + 10;
    this.drawPillButton(ctx, okX, okY, 54, 30, '#F59E0B', '#FFFFFF', '确认', 12);
    this.registerButton('undo_confirm_ok', okX, okY, 54, 30);

    const cancelX = bx + bw - 34;
    const cancelY = by + 10;
    this.drawRoundRect(ctx, cancelX, cancelY, 26, 30, 12);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.16)';
    ctx.fill();
    ctx.fillStyle = '#E2E8F0';
    ctx.font = `700 12px ${FONT_FAMILY}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('✕', cancelX + 13, cancelY + 15.5);
    this.registerButton('undo_confirm_cancel', cancelX, cancelY, 26, 30);
  }

  private drawTutorialHint(
    ctx: CanvasRenderingContext2D,
    _theme: ThemeDef,
    state: GameRenderState,
  ): void {
    const step = state.tutorialStep;
    if (step >= 4) return;

    let msg = '1/4 左右滑动瞄准，松手下落';
    let by = JAR_RECT.top + 8;
    let pointerX = -1;

    if (step === 1) {
      msg = '2/4 相同水果相撞合成更大水果';
      by = JAR_RECT.top + 8;
    } else if (step === 2) {
      msg = '3/4 堆过红线保持 3 秒会结束';
      by = DANGER_Y + 14;
    } else if (step === 3) {
      const targetProp = state.tutorialHighlightProp ?? 'rainbow';
      const label = AD_CONFIG.props[targetProp].label;
      msg = `4/4 点下方【${label}】免费试用`;
      by = 548;
      const idx = PROP_ORDER.indexOf(targetProp);
      if (idx >= 0) {
        const w = (JAR_RECT.width - 24) / 4;
        pointerX = JAR_RECT.left + idx * (w + 8) + w * 0.5;
      }
    }

    const bob = Math.sin(state.elapsed * 3.5) * 1.8;
    const bw = 312;
    const bh = 36;
    const bx = (VIRTUAL_W - bw) * 0.5;
    const drawY = by + bob;

    ctx.globalAlpha = 0.94;
    this.drawRoundRect(ctx, bx, drawY, bw, bh, 18);
    ctx.fillStyle = 'rgba(15, 23, 42, 0.88)';
    ctx.fill();
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = step === 2 ? '#FCA5A5' : step === 3 ? '#FDE047' : 'rgba(255,255,255,0.22)';
    ctx.stroke();

    if (pointerX >= 0) {
      const clampPX = Math.max(bx + 24, Math.min(bx + bw - 24, pointerX));
      ctx.fillStyle = 'rgba(15, 23, 42, 0.88)';
      ctx.beginPath();
      ctx.moveTo(clampPX - 7, drawY + bh - 1);
      ctx.lineTo(clampPX + 7, drawY + bh - 1);
      ctx.lineTo(clampPX, drawY + bh + 8);
      ctx.closePath();
      ctx.fill();
    }

    ctx.fillStyle = '#FFFFFF';
    ctx.font = `700 12px ${FONT_FAMILY}`;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(msg, bx + 14, drawY + bh * 0.5 + 0.5);

    const skipW = 48;
    const skipH = 24;
    const skipX = bx + bw - skipW - 8;
    const skipY = drawY + (bh - skipH) * 0.5;
    this.drawRoundRect(ctx, skipX, skipY, skipW, skipH, 12);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.18)';
    ctx.fill();
    ctx.fillStyle = '#E2E8F0';
    ctx.font = `700 11px ${FONT_FAMILY}`;
    ctx.textAlign = 'center';
    ctx.fillText('跳过', skipX + skipW * 0.5, skipY + skipH * 0.5 + 0.5);
    ctx.globalAlpha = 1;

    this.registerButton('tutorial_skip', skipX, skipY, skipW, skipH);
  }

  private drawCelebrationBanner(ctx: CanvasRenderingContext2D, state: GameRenderState): void {
    const duration = Math.max(0.5, state.bannerDuration);
    const timer = state.bannerTimer;
    const fadeIn = Math.min(1, (duration - timer) * 4.2);
    const fadeOut = Math.min(1, timer * 2.2);
    const alpha = Math.max(0, Math.min(fadeIn, fadeOut));
    const bw = 326;
    const bh = 40;
    const bx = (VIRTUAL_W - bw) * 0.5;
    const by = 118 - (1 - fadeIn) * 12;

    const isEmerald = state.bannerAccent === 'emerald';
    const fill = isEmerald ? 'rgba(16, 185, 129, 0.96)' : 'rgba(245, 158, 11, 0.96)';
    const stroke = isEmerald ? '#A7F3D0' : '#FEF08A';

    ctx.globalAlpha = alpha;
    this.drawCard(ctx, bx, by, bw, bh, 20, fill, stroke);
    ctx.fillStyle = '#FFFFFF';
    ctx.font = `800 13px ${FONT_FAMILY}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(state.bannerText, VIRTUAL_W * 0.5, by + bh * 0.5 + 0.5);
    ctx.globalAlpha = 1;
  }

  private drawEvolutionChain(
    ctx: CanvasRenderingContext2D,
    theme: ThemeDef,
    maxLevelReached: number,
    currentLevel: number,
    currentIsRainbow: boolean,
    elapsed: number,
  ): void {
    if (!(this.evoCanvas && this.evoTheme === theme.id && this.evoMaxLevel === maxLevelReached)) {
      const off = this.createOffscreenCanvas?.(
        VIRTUAL_W * LAYER_CACHE_DPR,
        EVO_CACHE_H * LAYER_CACHE_DPR,
      );
      if (off) {
        const octx = off.getContext('2d');
        if (octx) {
          octx.setTransform(LAYER_CACHE_DPR, 0, 0, LAYER_CACHE_DPR, 0, 0);
          this.paintEvolutionChain(octx, theme, maxLevelReached, 618 - EVO_CACHE_Y);
          this.evoCanvas = off;
          this.evoTheme = theme.id;
          this.evoMaxLevel = maxLevelReached;
        }
      }
    }

    const baseY = 618;
    if (this.evoCanvas && this.evoTheme === theme.id && this.evoMaxLevel === maxLevelReached) {
      ctx.drawImage(this.evoCanvas, 0, EVO_CACHE_Y, VIRTUAL_W, EVO_CACHE_H);
    } else {
      this.paintEvolutionChain(ctx, theme, maxLevelReached, baseY);
    }

    // 轻量动态高亮：本局最高合成等级（金色光环）与当前待投放水果（呼吸高亮环）
    const startX = 36;
    const step = (VIRTUAL_W - 72) / 10;

    if (maxLevelReached >= 0 && maxLevelReached <= 10) {
      const mx = startX + maxLevelReached * step;
      const mr = 6 + maxLevelReached * 0.32;
      ctx.strokeStyle = '#F59E0B';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(mx, baseY, mr + 2.8, 0, Math.PI * 2);
      ctx.stroke();

      ctx.fillStyle = '#F59E0B';
      ctx.beginPath();
      ctx.arc(mx + mr * 0.85, baseY - mr * 0.85, 3, 0, Math.PI * 2);
      ctx.fill();
    }

    if (!currentIsRainbow && currentLevel >= 0 && currentLevel <= 10) {
      const cx = startX + currentLevel * step;
      const cr = 6 + currentLevel * 0.32;
      const pulse = 0.72 + 0.28 * Math.sin(elapsed * 7);
      ctx.globalAlpha = pulse;
      ctx.strokeStyle = theme.accentPrimary;
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.arc(cx, baseY, cr + 2.5, 0, Math.PI * 2);
      ctx.stroke();

      // 小三角指引当前球在进化链中的位置
      ctx.fillStyle = theme.accentPrimary;
      ctx.beginPath();
      ctx.moveTo(cx, baseY - cr - 3.5);
      ctx.lineTo(cx - 3.2, baseY - cr - 7.5);
      ctx.lineTo(cx + 3.2, baseY - cr - 7.5);
      ctx.closePath();
      ctx.fill();
      ctx.globalAlpha = 1;
    }
  }

  private paintEvolutionChain(
    ctx: CanvasRenderingContext2D,
    theme: ThemeDef,
    maxLevelReached: number,
    y: number,
  ): void {
    const startX = 36;
    const step = (VIRTUAL_W - 72) / 10;

    ctx.lineWidth = 1.2;
    ctx.font = `700 9px ${FONT_FAMILY}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    for (let i = 0; i < 11; i++) {
      const cx = startX + i * step;
      const item = theme.items[i];
      const unlocked = i <= maxLevelReached;
      const r = 6 + i * 0.32;

      ctx.globalAlpha = unlocked ? 1 : 0.42;
      ctx.fillStyle = item.baseColor;
      ctx.beginPath();
      ctx.arc(cx, y, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = item.darkColor;
      ctx.stroke();

      if (i < 10) {
        ctx.fillStyle = theme.hudSubText;
        ctx.fillText('›', cx + step * 0.5, y);
      }
    }
    ctx.globalAlpha = 1;
  }

  private drawPropBar(ctx: CanvasRenderingContext2D, theme: ThemeDef, state: GameRenderState): void {
    const y = 644;
    const h = 64;
    const gap = 8;
    const w = (JAR_RECT.width - gap * 3) / 4; // 86px
    const isInteractive = state.phase === 'playing';

    for (let idx = 0; idx < PROP_ORDER.length; idx++) {
      const propId = PROP_ORDER[idx];
      const rule = AD_CONFIG.props[propId];
      const pState = state.props[propId];
      const x = JAR_RECT.left + idx * (w + gap);
      const isHammerActive = propId === 'hammer' && state.phase === 'hammer_target';
      const isUndoConfirm = propId === 'undo' && state.undoConfirmPending;
      const isRainbowEquipped = propId === 'rainbow' && state.currentIsRainbow;
      const isUnavailable =
        (propId === 'undo' && !state.canUndo) ||
        (propId === 'hammer' && state.fruits.length === 0) ||
        (propId === 'shake' && state.fruits.length === 0) ||
        isRainbowEquipped;

      ctx.globalAlpha = isUnavailable ? 0.56 : 1;

      // 立体按钮底座阴影
      this.drawRoundRect(ctx, x, y + 3, w, h, 15);
      ctx.fillStyle = isHammerActive
        ? '#B91C1C'
        : isUndoConfirm
          ? '#D97706'
          : isUnavailable
            ? theme.isDark
              ? 'rgba(18, 25, 60, 0.65)'
              : 'rgba(148, 163, 184, 0.36)'
            : theme.isDark
              ? 'rgba(16, 22, 56, 0.72)'
              : 'rgba(180, 110, 48, 0.28)';
      ctx.fill();

      // 按钮主体（不可用态置灰渲染，但保留点击触发轻 Toast 提示）
      this.drawRoundRect(ctx, x, y, w, h - 2, 15);
      ctx.fillStyle = isHammerActive
        ? '#FEE2E2'
        : isUndoConfirm
          ? '#FEF3C7'
          : isUnavailable
            ? theme.isDark
              ? '#253063'
              : '#E5E7EB'
            : theme.hudCardBg;
      ctx.fill();
      ctx.lineWidth = isHammerActive || isUndoConfirm ? 2.5 : 1.5;
      ctx.strokeStyle = isHammerActive
        ? '#EF4444'
        : isUndoConfirm
          ? '#F59E0B'
          : isUnavailable
            ? theme.isDark
              ? '#4E5C9E'
              : '#CBD5E1'
            : theme.isDark
              ? '#7382D6'
              : 'rgba(230, 159, 82, 0.5)';
      ctx.stroke();

      // 图标与名称
      ctx.font = `20px ${FONT_FAMILY}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(rule.icon, x + w * 0.5, y + 22);

      ctx.fillStyle = isUndoConfirm
        ? '#B45309'
        : isUnavailable
          ? theme.isDark
            ? '#B4C2E8'
            : '#64748B'
          : theme.hudText;
      ctx.font = `700 11px ${FONT_FAMILY}`;
      ctx.fillText(
        isRainbowEquipped ? '已装填' : isUndoConfirm ? '再点确认' : rule.label,
        x + w * 0.5,
        y + 47,
      );

      // 右上角消耗角标区分：免费次数(绿) / 看视频(蓝) / 金币价格(黄)
      let badgeText = '';
      let badgeBg = '#10B981';
      if (isUndoConfirm) {
        badgeText = '确认?';
        badgeBg = '#F59E0B';
      } else if (isUnavailable) {
        badgeBg = '#94A3B8';
        if (isRainbowEquipped) {
          badgeText = '待发射';
        } else if (pState.freeLeft > 0) {
          badgeText = `×${pState.freeLeft}`;
        } else if (pState.adUsed < rule.maxAdUsesPerRun) {
          badgeText = '🎬视频';
        } else {
          badgeText = `🪙${rule.coinCost}`;
        }
      } else if (pState.freeLeft > 0) {
        badgeText = `免费${pState.freeLeft}`;
        badgeBg = '#10B981';
      } else if (pState.adUsed < rule.maxAdUsesPerRun) {
        badgeText = '🎬视频';
        badgeBg = '#2563EB';
      } else {
        badgeText = `🪙${rule.coinCost}`;
        badgeBg = '#F59E0B';
      }

      this.drawRoundRect(ctx, x + w - 46, y - 6, 46, 18, 9);
      ctx.fillStyle = badgeBg;
      ctx.fill();
      ctx.fillStyle = '#FFFFFF';
      ctx.font = `800 10px ${FONT_FAMILY}`;
      ctx.fillText(badgeText, x + w - 23, y + 3.5);

      ctx.globalAlpha = 1;

      if (isInteractive) {
        // 保持热区可点击，以便不可用道具弹出说明原因的 Toast
        this.registerButton(`prop_${propId}`, x, y, w, h, false);
      }

      if (state.tutorialStep === 3 && state.tutorialHighlightProp === propId && state.phase === 'playing') {
        const ringPulse = 0.65 + 0.35 * Math.sin(state.elapsed * 9);
        ctx.globalAlpha = ringPulse;
        ctx.lineWidth = 3;
        ctx.strokeStyle = '#FACC15';
        this.drawRoundRect(ctx, x - 3, y - 3, w + 6, h + 4, 17);
        ctx.stroke();
        ctx.globalAlpha = 1;
      }
    }
  }

  private drawBannerSafeArea(
    ctx: CanvasRenderingContext2D,
    theme: ThemeDef,
    platformName: 'wechat' | 'douyin' | 'web',
    bannerOverlayVisible: boolean,
  ): void {
    // 仅在 Web 本地开发预览态且未叠加模拟 Banner DOM 时显示安全区示意；微信/抖音及 H5 生产态保持干净留白
    if (!(platformName === 'web' && import.meta.env.DEV) || bannerOverlayVisible) {
      return;
    }

    const { x, y, w, h } = BANNER_SAFE_RECT;
    this.drawRoundRect(ctx, x, y, w, h, 12);
    ctx.fillStyle = theme.isDark ? 'rgba(255,255,255,0.06)' : 'rgba(130, 82, 34, 0.08)';
    ctx.fill();
    ctx.strokeStyle = theme.isDark ? 'rgba(165,180,252,0.22)' : 'rgba(180,110,48,0.22)';
    ctx.lineWidth = 1;
    ctx.setLineDash(DASH_BANNER);
    ctx.stroke();
    ctx.setLineDash(DASH_NONE);

    ctx.fillStyle = theme.hudSubText;
    ctx.font = `600 11px ${FONT_FAMILY}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('底部 Banner 广告安全预留区（距道具栏 8px 防误触）', x + w * 0.5, y + h * 0.5);
  }

  private formatSavedAgo(savedAt: number): string {
    if (!savedAt || savedAt <= 0) return '刚刚';
    const diffSec = Math.max(0, Math.floor((Date.now() - savedAt) / 1000));
    const bucket = diffSec < 60 ? 0 : Math.floor(diffSec / 60);
    if (savedAt === this.cachedSavedAt && bucket === this.cachedSavedAgoBucket) {
      return this.cachedSavedAgoText;
    }
    let text = '刚刚';
    if (diffSec >= 86400) {
      text = `${Math.floor(diffSec / 86400)} 天前`;
    } else if (diffSec >= 3600) {
      text = `${Math.floor(diffSec / 3600)} 小时前`;
    } else if (diffSec >= 60) {
      text = `${Math.floor(diffSec / 60)} 分钟前`;
    }
    this.cachedSavedAt = savedAt;
    this.cachedSavedAgoBucket = bucket;
    this.cachedSavedAgoText = text;
    return text;
  }

  private drawResumeModal(
    ctx: CanvasRenderingContext2D,
    theme: ThemeDef,
    state: GameRenderState,
  ): void {
    this.drawModalBackdrop(ctx);

    const mx = 34;
    const my = 180;
    const mw = VIRTUAL_W - 68;
    const mh = 346;
    this.drawModalShell(ctx, mx, my, mw, mh, '#FFFDF9', '#10B981');

    ctx.fillStyle = '#ECFDF5';
    ctx.beginPath();
    ctx.arc(VIRTUAL_W * 0.5, my + 48, 30, 0, Math.PI * 2);
    ctx.fill();
    ctx.font = `30px ${FONT_FAMILY}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('📂', VIRTUAL_W * 0.5, my + 50);

    ctx.fillStyle = '#1E293B';
    ctx.font = `800 21px ${FONT_FAMILY}`;
    ctx.fillText('发现未完成的对局', VIRTUAL_W * 0.5, my + 98);

    const savedAgo = this.formatSavedAgo(state.resumeSnapshotSavedAt);
    ctx.fillStyle = '#64748B';
    ctx.font = `600 12px ${FONT_FAMILY}`;
    ctx.fillText(
      `保存于 ${savedAgo} · 【${GAME_MODES[state.resumeSnapshotMode].label}】`,
      VIRTUAL_W * 0.5,
      my + 123,
    );

    const maxItem = theme.items[Math.max(0, Math.min(10, state.resumeSnapshotMaxLevel))];
    this.drawCard(ctx, mx + 22, my + 142, mw - 44, 62, 14, '#F8FAFC', '#E2E8F0');
    ctx.fillStyle = '#0F172A';
    ctx.font = `800 13.5px ${FONT_FAMILY}`;
    ctx.fillText(
      `${state.resumeSnapshotScore} 分 · ${state.resumeSnapshotFruitCount} 颗水果`,
      VIRTUAL_W * 0.5,
      my + 164,
    );
    ctx.fillStyle = '#64748B';
    ctx.font = `600 11.5px ${FONT_FAMILY}`;
    ctx.fillText(`本局最高合成阶段：【${maxItem.name}】`, VIRTUAL_W * 0.5, my + 186);

    const btnW = mw - 44;
    const btnX = mx + 22;
    this.drawPillButton(
      ctx,
      btnX,
      my + 222,
      btnW,
      54,
      '#10B981',
      '#FFFFFF',
      '▶ 继续游戏',
      16,
    );
    this.registerButton('resume_continue', btnX, my + 222, btnW, 54);

    // 次要描边文字按钮：避免误触覆盖原有进度
    const resetY = my + 290;
    this.drawRoundRect(ctx, btnX, resetY, btnW, 38, 19);
    ctx.fillStyle = '#FFFFFF';
    ctx.fill();
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = '#CBD5E1';
    ctx.stroke();
    ctx.fillStyle = '#64748B';
    ctx.font = `700 13px ${FONT_FAMILY}`;
    ctx.fillText('重新开始', VIRTUAL_W * 0.5, resetY + 19.5);
    this.registerButton('resume_new_game', btnX, resetY, btnW, 38);
  }

  private drawAdLoadingOverlay(ctx: CanvasRenderingContext2D, elapsed: number): void {
    ctx.fillStyle = 'rgba(15, 23, 42, 0.45)';
    ctx.fillRect(0, 0, VIRTUAL_W, VIRTUAL_H);

    const cw = 196;
    const ch = 84;
    const cx = (VIRTUAL_W - cw) * 0.5;
    const cy = (VIRTUAL_H - ch) * 0.5 - 20;
    this.drawRoundRect(ctx, cx, cy, cw, ch, 18);
    ctx.fillStyle = 'rgba(17, 24, 39, 0.92)';
    ctx.fill();

    const spinX = VIRTUAL_W * 0.5;
    const spinY = cy + 30;
    const startA = (elapsed * 6.5) % (Math.PI * 2);
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.22)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(spinX, spinY, 12, 0, Math.PI * 2);
    ctx.stroke();

    ctx.strokeStyle = '#38BDF8';
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.arc(spinX, spinY, 12, startA, startA + Math.PI * 1.25);
    ctx.stroke();

    ctx.fillStyle = '#FFFFFF';
    ctx.font = `700 13px ${FONT_FAMILY}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('广告加载中，请稍候...', VIRTUAL_W * 0.5, cy + 62);
  }

  private drawReviveModal(
    ctx: CanvasRenderingContext2D,
    theme: ThemeDef,
    state: GameRenderState,
  ): void {
    this.drawModalBackdrop(ctx);

    const isTimeUp = state.reviveReason === 'time_up';
    const mx = 34;
    const my = 178;
    const mw = VIRTUAL_W - 68;
    const mh = 354;
    this.drawModalShell(ctx, mx, my, mw, mh, '#FFFDF9', isTimeUp ? '#0EA5E9' : '#F59E0B');

    const beat = 1 + Math.sin(state.elapsed * 9) * 0.08;
    ctx.save();
    ctx.translate(VIRTUAL_W * 0.5, my + 52);
    ctx.scale(beat, beat);
    ctx.fillStyle = isTimeUp ? '#E0F2FE' : '#FEF3C7';
    ctx.beginPath();
    ctx.arc(0, 0, 32, 0, Math.PI * 2);
    ctx.fill();
    ctx.font = `34px ${FONT_FAMILY}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(isTimeUp ? '⏱️' : '⚡', 0, 2);
    ctx.restore();

    ctx.fillStyle = '#5A3114';
    ctx.font = `900 24px ${FONT_FAMILY}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    ctx.fillText(isTimeUp ? '时间到！差一点破纪录！' : '差一点就破纪录啦！', VIRTUAL_W * 0.5, my + 96);

    const gap = state.bestScore > state.score ? state.bestScore - state.score : 0;
    ctx.fillStyle = '#9C6B3B';
    ctx.font = `600 13px ${FONT_FAMILY}`;
    const subText =
      gap > 0
        ? `当前 ${state.score} 分 · 距最高分仅差 ${gap} 分！`
        : `当前 ${state.score} 分 · 正在刷新历史新纪录！`;
    ctx.fillText(subText, VIRTUAL_W * 0.5, my + 132);

    this.drawCard(
      ctx,
      mx + 22,
      my + 162,
      mw - 44,
      58,
      14,
      isTimeUp ? '#F0F9FF' : '#FFF7ED',
      isTimeUp ? '#7DD3FC' : '#FDBA74',
    );
    ctx.fillStyle = isTimeUp ? '#0369A1' : '#C2410C';
    ctx.font = `700 12.5px ${FONT_FAMILY}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    if (isTimeUp) {
      ctx.fillText(
        `🎬 看视频加时：立即增加 +${AD_CONFIG.blitz.overtimeSeconds} 秒冲刺时间`,
        VIRTUAL_W * 0.5,
        my + 181,
      );
      ctx.fillStyle = '#0284C7';
      ctx.font = `600 11.5px ${FONT_FAMILY}`;
      ctx.fillText('✨ 保留当前场上水果与连击，继续冲刺高分', VIRTUAL_W * 0.5, my + 203);
    } else {
      const clearCount = Math.max(0, state.reviveClearCount);
      ctx.fillText(
        `🎬 看视频复活：立即清除 ${clearCount} 个危险水果 + ${state.reviveMaxSafeSeconds} 秒护盾`,
        VIRTUAL_W * 0.5,
        my + 181,
      );
      ctx.fillStyle = '#9A3412';
      ctx.font = `600 11.5px ${FONT_FAMILY}`;
      ctx.fillText('✨ 自动爆破上方堆积并结算加分，轻松续命', VIRTUAL_W * 0.5, my + 203);
    }

    const remainOvertime = Math.max(0, AD_CONFIG.blitz.maxOvertimePerRun - state.blitzOvertimeUsed);
    const remain = Math.max(0, state.maxRevives - state.revivesUsed);
    const btnX = mx + 24;
    const btnY = my + 236;
    const btnW = mw - 48;
    const btnH = 54;
    this.drawPillButton(
      ctx,
      btnX,
      btnY,
      btnW,
      btnH,
      isTimeUp ? '#0284C7' : '#16A34A',
      '#FFFFFF',
      isTimeUp
        ? `🎬 看视频加时 +${AD_CONFIG.blitz.overtimeSeconds} 秒（剩 ${remainOvertime}/${AD_CONFIG.blitz.maxOvertimePerRun} 次）`
        : `🎬 看视频立即复活（剩 ${remain}/${state.maxRevives} 次）`,
      15,
    );
    this.registerButton('revive_watch_ad', btnX, btnY, btnW, btnH);

    const giveX = VIRTUAL_W * 0.5 - 70;
    const giveY = my + 304;
    ctx.fillStyle = theme.isDark ? '#64748B' : '#9CA3AF';
    ctx.font = `600 13px ${FONT_FAMILY}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(isTimeUp ? '结束冲刺，直接结算 ›' : '放弃复活，直接结算 ›', VIRTUAL_W * 0.5, giveY + 14);
    this.registerButton('revive_give_up', giveX, giveY, 140, 30);
  }

  private drawPropModal(
    ctx: CanvasRenderingContext2D,
    _theme: ThemeDef,
    state: GameRenderState,
    propId: PropType,
  ): void {
    this.drawModalBackdrop(ctx);

    const rule = AD_CONFIG.props[propId];
    const pState = state.props[propId];
    const adRemain = Math.max(0, rule.maxAdUsesPerRun - pState.adUsed);
    const canUseAd = adRemain > 0;
    const availableCoins = propId === 'undo' ? state.undoAvailableCoins : state.coins;
    const canAfford = availableCoins >= rule.coinCost;

    const mx = 42;
    const my = 205;
    const mw = VIRTUAL_W - 84;
    const mh = 310;
    this.drawModalShell(ctx, mx, my, mw, mh, '#FFFDF9', '#FF8C42');

    this.drawCloseButton(ctx, mx + mw - 40, my + 12);
    this.registerButton('modal_close', mx + mw - 44, my + 8, 36, 36);

    ctx.font = `44px ${FONT_FAMILY}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(rule.icon, VIRTUAL_W * 0.5, my + 56);

    ctx.fillStyle = '#5A3114';
    ctx.font = `900 21px ${FONT_FAMILY}`;
    ctx.fillText(`获取【${rule.label}】`, VIRTUAL_W * 0.5, my + 102);

    ctx.fillStyle = '#9C6B3B';
    ctx.font = `600 13px ${FONT_FAMILY}`;
    ctx.fillText(rule.shortDesc, VIRTUAL_W * 0.5, my + 130);

    const btnX = mx + 24;
    const btnW = mw - 48;
    const adBtnY = my + 160;
    this.drawPillButton(
      ctx,
      btnX,
      adBtnY,
      btnW,
      50,
      canUseAd ? '#FF6B35' : '#CBD5E1',
      '#FFFFFF',
      canUseAd ? `🎬 看视频免费使用（本局剩 ${adRemain} 次）` : '本局视频免费次数已用完',
      14,
    );
    this.registerButton('prop_modal_ad', btnX, adBtnY, btnW, 50, !canUseAd);

    const coinBtnY = my + 224;
    this.drawPillButton(
      ctx,
      btnX,
      coinBtnY,
      btnW,
      46,
      canAfford ? '#F59E0B' : '#E2E8F0',
      canAfford ? '#FFFFFF' : '#94A3B8',
      `🪙 消耗 ${rule.coinCost} 金币使用（可用 ${availableCoins}）`,
      13,
    );
    this.registerButton('prop_modal_coin', btnX, coinBtnY, btnW, 46, !canAfford);
  }

  private drawGameOverModal(
    ctx: CanvasRenderingContext2D,
    theme: ThemeDef,
    state: GameRenderState,
  ): void {
    this.drawModalBackdrop(ctx);

    const mx = 30;
    const my = 128;
    const mw = VIRTUAL_W - 60;
    const mh = 452;
    this.drawModalShell(ctx, mx, my, mw, mh, '#FFFDF9', '#FF6B35');

    ctx.fillStyle = '#5A3114';
    ctx.font = `900 24px ${FONT_FAMILY}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    ctx.fillText('本局结算', VIRTUAL_W * 0.5, my + 22);

    if (state.isNewBest) {
      this.drawRoundRect(ctx, VIRTUAL_W * 0.5 - 90, my + 53, 180, 24, 12);
      ctx.fillStyle = '#EF4444';
      ctx.fill();
      ctx.fillStyle = '#FFFFFF';
      ctx.font = `800 11.5px ${FONT_FAMILY}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(`🏆 刷新最高分 · ${GAME_MODES[state.mode].label}`, VIRTUAL_W * 0.5, my + 65.5);
    } else {
      this.drawCard(ctx, VIRTUAL_W * 0.5 - 56, my + 53, 112, 24, 12, '#FFF7ED', '#FDBA74');
      ctx.fillStyle = '#C2410C';
      ctx.font = `700 11px ${FONT_FAMILY}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(GAME_MODES[state.mode].shortLabel, VIRTUAL_W * 0.5, my + 65.5);
    }

    const maxItem = theme.items[Math.max(0, Math.min(10, state.maxLevelReached))];
    this.drawItemGraphic(
      ctx,
      theme.id,
      maxItem,
      VIRTUAL_W * 0.5,
      my + 128,
      36,
      0,
      false,
      true,
      false,
      true,
      state.elapsed,
    );
    ctx.fillStyle = '#9C6B3B';
    ctx.font = `700 12px ${FONT_FAMILY}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    ctx.fillText(`最高合成：${maxItem.name}`, VIRTUAL_W * 0.5, my + 172);

    this.drawCard(ctx, mx + 20, my + 198, mw - 40, 74, 16, '#FFF7ED', '#FED7AA');
    const colW = (mw - 40) / 3;
    const col0X = mx + 20 + colW * 0.5;
    const col1X = mx + 20 + colW * 1.5;
    const col2X = mx + 20 + colW * 2.5;
    const coinsTotal = state.doubleCoinsClaimed ? state.runCoinsEarned * 2 : state.runCoinsEarned;

    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    ctx.fillStyle = '#9C6B3B';
    ctx.font = `600 11px ${FONT_FAMILY}`;
    ctx.fillText('本局得分', col0X, my + 212);
    ctx.fillText('历史最高', col1X, my + 212);
    ctx.fillText('获得金币', col2X, my + 212);

    ctx.font = `900 20px ${FONT_FAMILY}`;
    ctx.fillStyle = '#EA580C';
    ctx.fillText(String(state.score), col0X, my + 234);
    ctx.fillStyle = '#5A3114';
    ctx.fillText(String(state.bestScore), col1X, my + 234);
    ctx.fillStyle = '#D97706';
    ctx.fillText(`+${coinsTotal}`, col2X, my + 234);

    const btnX = mx + 22;
    const btnW = mw - 44;

    // 次要按钮行（缩小尺寸并排放在主按钮上方：双倍金币 / 分享战绩）
    const secY = my + 286;
    const halfW = (btnW - 10) * 0.5;
    const doubleLabel = state.doubleCoinsClaimed
      ? `✅ 已翻倍 (+${state.runCoinsEarned * 2})`
      : `🎬 双倍金币 (+${state.runCoinsEarned})`;
    this.drawPillButton(
      ctx,
      btnX,
      secY,
      halfW,
      42,
      state.doubleCoinsClaimed ? '#10B981' : '#F59E0B',
      '#FFFFFF',
      doubleLabel,
      12.5,
    );
    this.registerButton('gameover_double_coins', btnX, secY, halfW, 42, state.doubleCoinsClaimed);

    this.drawPillButton(
      ctx,
      btnX + halfW + 10,
      secY,
      halfW,
      42,
      '#3B82F6',
      '#FFFFFF',
      '📤 分享战绩',
      12.5,
    );
    this.registerButton('gameover_share', btnX + halfW + 10, secY, halfW, 42);

    // 主按钮：再来一局（最大尺寸 + 高对比度主色 + 贴近下方单手拇指热区）
    const restartY = my + 342;
    this.drawPillButton(
      ctx,
      btnX,
      restartY,
      btnW,
      56,
      '#FF6B35',
      '#FFFFFF',
      '🔄 再来一局',
      17,
    );
    this.registerButton('gameover_restart', btnX, restartY, btnW, 56);

    ctx.fillStyle = '#9C6B3B';
    ctx.font = `600 12px ${FONT_FAMILY}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('🎨 去皮肤商店兑换主题 ›', VIRTUAL_W * 0.5, my + 422);
    this.registerButton('gameover_open_shop', VIRTUAL_W * 0.5 - 86, my + 408, 172, 28);
  }

  private drawSkinShopModal(
    ctx: CanvasRenderingContext2D,
    _theme: ThemeDef,
    state: GameRenderState,
  ): void {
    this.drawModalBackdrop(ctx);

    const mx = 22;
    const my = 84;
    const mw = VIRTUAL_W - 44;
    const mh = 576;
    this.drawModalShell(ctx, mx, my, mw, mh, '#FFFDF9', '#E2E8F0');

    this.drawCloseButton(ctx, mx + mw - 40, my + 14);
    this.registerButton('modal_close', mx + mw - 44, my + 10, 36, 36);

    let totalDiscovered = 0;
    for (let i = 0; i < THEME_LIST.length; i++) {
      const tid = THEME_LIST[i].id;
      totalDiscovered += state.discoveredByTheme[tid]?.length ?? 0;
    }

    ctx.fillStyle = '#5A3114';
    ctx.font = `900 20px ${FONT_FAMILY}`;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.fillText('🎨 主题皮肤 & 图鉴', mx + 22, my + 18);

    ctx.fillStyle = '#D97706';
    ctx.font = `800 12.5px ${FONT_FAMILY}`;
    ctx.fillText(`当前金币：🪙 ${state.coins}`, mx + 22, my + 46);

    ctx.fillStyle = '#7C3AED';
    ctx.font = `800 12.5px ${FONT_FAMILY}`;
    ctx.textAlign = 'right';
    ctx.fillText(`📖 总图鉴 ${totalDiscovered}/${THEME_LIST.length * 11}`, mx + mw - 52, my + 46);

    const pageSize = 3;
    const totalPages = Math.max(1, Math.ceil(THEME_LIST.length / pageSize));
    const page = Math.max(0, Math.min(totalPages - 1, state.shopPage));
    const startIdx = page * pageSize;
    const endIdx = Math.min(THEME_LIST.length, startIdx + pageSize);

    for (let idx = startIdx; idx < endIdx; idx++) {
      const slot = idx - startIdx;
      const t = THEME_LIST[idx];
      const cardY = my + 74 + slot * 146;
      const cardX = mx + 16;
      const cardW = mw - 32;
      const cardH = 136;
      const isUnlocked = state.unlockedThemes.includes(t.id);
      const isActive = state.themeId === t.id;
      const adProg = state.themeAdProgress[t.id] || 0;
      const discCount = state.discoveredByTheme[t.id]?.length ?? 0;

      this.drawCard(
        ctx,
        cardX,
        cardY,
        cardW,
        cardH,
        18,
        isActive ? '#FEF3C7' : '#FFFFFF',
        isActive ? '#F59E0B' : '#E5E7EB',
      );

      ctx.fillStyle = '#3B200E';
      ctx.font = `800 15.5px ${FONT_FAMILY}`;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';
      ctx.fillText(t.name, cardX + 14, cardY + 12);
      const nameW = ctx.measureText(t.name).width;

      const badgeX = cardX + 20 + nameW;
      const statusLabel = isActive ? '使用中' : isUnlocked ? '已拥有' : '未解锁';
      const statusBg = isActive ? '#10B981' : isUnlocked ? '#3B82F6' : '#E2E8F0';
      const statusTextColor = isActive || isUnlocked ? '#FFFFFF' : '#64748B';
      this.drawRoundRect(ctx, badgeX, cardY + 11, 46, 18, 9);
      ctx.fillStyle = statusBg;
      ctx.fill();
      ctx.fillStyle = statusTextColor;
      ctx.font = `700 9.5px ${FONT_FAMILY}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(statusLabel, badgeX + 23, cardY + 20.5);

      ctx.fillStyle = '#8C6245';
      ctx.font = `600 10.5px ${FONT_FAMILY}`;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';
      ctx.fillText(t.subtitle, cardX + 14, cardY + 34);

      // 图鉴收集进度条
      ctx.fillStyle = '#6D28D9';
      ctx.font = `700 10.5px ${FONT_FAMILY}`;
      ctx.textBaseline = 'middle';
      ctx.fillText(`📖 图鉴 ${discCount}/11`, cardX + 14, cardY + 58);

      const barX = cardX + 86;
      const barY = cardY + 54;
      const barW = 96;
      const barH = 7;
      this.drawRoundRect(ctx, barX, barY, barW, barH, 3.5);
      ctx.fillStyle = '#EDE9FE';
      ctx.fill();
      if (discCount > 0) {
        this.drawRoundRect(ctx, barX, barY, Math.max(7, (barW * discCount) / 11), barH, 3.5);
        ctx.fillStyle = '#8B5CF6';
        ctx.fill();
      }

      const trayX = cardX + cardW - 150;
      const trayY = cardY + 16;
      const trayW = 138;
      const trayH = 44;
      this.drawCard(
        ctx,
        trayX,
        trayY,
        trayW,
        trayH,
        12,
        t.isDark ? '#1E2552' : '#FFF7ED',
        t.isDark ? 'rgba(139, 155, 255, 0.38)' : '#FED7AA',
      );

      for (let sIdx = 0; sIdx < SKIN_SHOP_SAMPLE_LEVELS.length; sIdx++) {
        const item = t.items[SKIN_SHOP_SAMPLE_LEVELS[sIdx]];
        this.drawItemGraphic(
          ctx,
          t.id,
          item,
          trayX + 20 + sIdx * 32.5,
          trayY + trayH * 0.5,
          12.5,
          0,
          false,
          false,
          false,
          false,
          state.elapsed,
          false,
        );
      }

      const actY = cardY + 80;
      if (isActive) {
        this.drawPillButton(ctx, cardX + 14, actY, cardW - 28, 40, '#10B981', '#FFFFFF', '✓ 使用中', 14);
      } else if (isUnlocked) {
        this.drawPillButton(
          ctx,
          cardX + 14,
          actY,
          cardW - 28,
          40,
          '#3B82F6',
          '#FFFFFF',
          '已拥有 · 点击切换',
          14,
        );
        this.registerButton(`skin_select_${t.id}`, cardX + 14, actY, cardW - 28, 40);
      } else {
        const adsLeft = Math.max(0, t.unlockAdsRequired - adProg);
        const coinsShort = Math.max(0, t.unlockCoins - state.coins);
        const canBuy = state.coins >= t.unlockCoins;
        const adW = (cardW - 38) * 0.52;
        const coinW = (cardW - 38) * 0.48;

        this.drawPillButton(
          ctx,
          cardX + 14,
          actY,
          adW,
          40,
          '#FF6B35',
          '#FFFFFF',
          `🎬 还差 ${adsLeft} 次广告`,
          12,
        );
        this.registerButton(`skin_ad_${t.id}`, cardX + 14, actY, adW, 40);

        this.drawPillButton(
          ctx,
          cardX + 24 + adW,
          actY,
          coinW,
          40,
          canBuy ? '#F59E0B' : '#E2E8F0',
          canBuy ? '#FFFFFF' : '#64748B',
          canBuy ? `🪙 可用 ${t.unlockCoins} 金币解锁` : `🪙 还差 ${coinsShort} 金币`,
          11.5,
        );
        // 保持可点击以便金币不足时弹出明确差额提示
        this.registerButton(`skin_buy_${t.id}`, cardX + 24 + adW, actY, coinW, 40, false);
      }
    }

    // 底部分页栏
    const footerY = my + 522;
    const prevDisabled = page <= 0;
    const nextDisabled = page >= totalPages - 1;
    this.drawPillButton(
      ctx,
      mx + 24,
      footerY,
      104,
      34,
      prevDisabled ? '#E2E8F0' : '#5A3114',
      prevDisabled ? '#94A3B8' : '#FFFFFF',
      '◀ 上一页',
      12.5,
    );
    this.registerButton('skin_shop_prev', mx + 24, footerY, 104, 34, prevDisabled);

    ctx.fillStyle = '#5A3114';
    ctx.font = `800 13px ${FONT_FAMILY}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(`第 ${page + 1} / ${totalPages} 页`, VIRTUAL_W * 0.5, footerY + 17.5);

    this.drawPillButton(
      ctx,
      mx + mw - 128,
      footerY,
      104,
      34,
      nextDisabled ? '#E2E8F0' : '#5A3114',
      nextDisabled ? '#94A3B8' : '#FFFFFF',
      '下一页 ▶',
      12.5,
    );
    this.registerButton('skin_shop_next', mx + mw - 128, footerY, 104, 34, nextDisabled);
  }

  private drawModalBackdrop(ctx: CanvasRenderingContext2D): void {
    ctx.fillStyle = 'rgba(15, 23, 42, 0.58)';
    ctx.fillRect(0, 0, VIRTUAL_W, VIRTUAL_H);
  }

  private drawModalShell(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    w: number,
    h: number,
    bg: string,
    border: string,
  ): void {
    // 使用多层轻量半透明圆角垫底替代动态 shadowBlur，消除真机 GPU 模糊掉帧
    this.drawRoundRect(ctx, x - 4, y + 6, w + 8, h + 10, 30);
    ctx.fillStyle = 'rgba(15, 23, 42, 0.08)';
    ctx.fill();

    this.drawRoundRect(ctx, x - 1, y + 4, w + 2, h + 4, 28);
    ctx.fillStyle = 'rgba(15, 23, 42, 0.16)';
    ctx.fill();

    this.drawRoundRect(ctx, x, y, w, h, 26);
    ctx.fillStyle = bg;
    ctx.fill();
    ctx.lineWidth = 3;
    ctx.strokeStyle = border;
    ctx.stroke();
  }

  private drawCloseButton(ctx: CanvasRenderingContext2D, x: number, y: number): void {
    ctx.fillStyle = '#F3F4F6';
    ctx.beginPath();
    ctx.arc(x + 14, y + 14, 14, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#6B7280';
    ctx.font = `700 14px ${FONT_FAMILY}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('✕', x + 14, y + 14.5);
  }

  private drawCard(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    w: number,
    h: number,
    r: number,
    fill: string,
    stroke: string,
  ): void {
    this.drawRoundRect(ctx, x, y, w, h, r);
    ctx.fillStyle = fill;
    ctx.fill();
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = stroke;
    ctx.stroke();
  }

  private drawPillButton(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    w: number,
    h: number,
    bg: string,
    textColor: string,
    label: string,
    fontSize: number,
  ): void {
    this.drawRoundRect(ctx, x, y + 3, w, h, h * 0.48);
    ctx.fillStyle = 'rgba(0, 0, 0, 0.14)';
    ctx.fill();

    this.drawRoundRect(ctx, x, y, w, h, h * 0.48);
    ctx.fillStyle = bg;
    ctx.fill();

    this.drawRoundRect(ctx, x + 6, y + 3, w - 12, h * 0.36, h * 0.25);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.18)';
    ctx.fill();

    ctx.fillStyle = textColor;
    ctx.font = `800 ${fontSize}px ${FONT_FAMILY}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, x + w * 0.5, y + h * 0.5 + 0.5);
  }

  private drawSkinUnlockBanner(
    ctx: CanvasRenderingContext2D,
    themeName: string,
    timer: number,
  ): void {
    const fadeIn = Math.min(1, (2.2 - timer) * 5);
    const fadeOut = Math.min(1, timer * 2.5);
    const alpha = Math.max(0, Math.min(fadeIn, fadeOut));
    const bw = 304;
    const bh = 42;
    const bx = (VIRTUAL_W - bw) * 0.5;
    const by = 48 + (1 - fadeIn) * 8;

    ctx.globalAlpha = alpha;
    this.drawCard(ctx, bx, by, bw, bh, 21, 'rgba(16, 185, 129, 0.96)', '#A7F3D0');
    ctx.fillStyle = '#FFFFFF';
    ctx.font = `800 13.5px ${FONT_FAMILY}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(`✨ 已解锁并切换【${themeName}】主题`, VIRTUAL_W * 0.5, by + bh * 0.5 + 0.5);
    ctx.globalAlpha = 1;
  }

  private drawToast(ctx: CanvasRenderingContext2D, text: string, alpha: number): void {
    ctx.globalAlpha = alpha;
    ctx.font = `700 13px ${FONT_FAMILY}`;
    const textW = ctx.measureText(text).width;
    const w = Math.min(VIRTUAL_W - 40, Math.max(150, textW + 34));
    const h = 38;
    const x = (VIRTUAL_W - w) * 0.5;
    const y = 164;

    this.drawRoundRect(ctx, x, y, w, h, 19);
    ctx.fillStyle = 'rgba(17, 24, 39, 0.9)';
    ctx.fill();
    ctx.fillStyle = '#FFFFFF';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, VIRTUAL_W * 0.5, y + h * 0.5);
    ctx.globalAlpha = 1;
  }

  private drawStarPath(
    ctx: CanvasRenderingContext2D,
    cx: number,
    cy: number,
    spikes: number,
    outerR: number,
    innerR: number,
  ): void {
    let rot = (Math.PI / 2) * 3;
    const step = Math.PI / spikes;
    ctx.beginPath();
    ctx.moveTo(cx, cy - outerR);
    for (let i = 0; i < spikes; i++) {
      ctx.lineTo(cx + Math.cos(rot) * outerR, cy + Math.sin(rot) * outerR);
      rot += step;
      ctx.lineTo(cx + Math.cos(rot) * innerR, cy + Math.sin(rot) * innerR);
      rot += step;
    }
    ctx.closePath();
  }
}
