import { AD_CONFIG, type PropType } from '../config/adConfig';
import { THEMES, THEME_LIST, type ItemTierDef, type ThemeDef } from '../config/themes';
import {
  BANNER_SAFE_RECT,
  DANGER_LIMIT_SEC,
  DANGER_Y,
  DROPPER_Y,
  JAR_RECT,
  VIRTUAL_H,
  VIRTUAL_W,
  type GameRenderState,
  type UIButtonRect,
} from './types';

const FONT_FAMILY =
  "'PingFang SC', 'Hiragino Sans GB', 'Microsoft YaHei', 'Helvetica Neue', sans-serif";

const PROP_ORDER: PropType[] = ['hammer', 'rainbow', 'shake', 'undo'];

export interface ViewportTransform {
  scale: number;
  offsetX: number;
  offsetY: number;
  width: number;
  height: number;
}

export class GameRenderer {
  private buttons: UIButtonRect[] = [];

  public getButtons(): UIButtonRect[] {
    return this.buttons;
  }

  public computeTransform(viewWidth: number, viewHeight: number): ViewportTransform {
    const scale = Math.min(viewWidth / VIRTUAL_W, viewHeight / VIRTUAL_H);
    const offsetX = (viewWidth - VIRTUAL_W * scale) * 0.5;
    const offsetY = (viewHeight - VIRTUAL_H * scale) * 0.5;
    return { scale, offsetX, offsetY, width: viewWidth, height: viewHeight };
  }

  public render(
    ctx: CanvasRenderingContext2D,
    transform: ViewportTransform,
    state: GameRenderState,
  ): void {
    this.buttons = [];
    const theme = THEMES[state.themeId];

    // 1. 全屏主题底色（填充可能存在的上下/左右黑边）
    const fullGrad = ctx.createLinearGradient(0, 0, 0, transform.height);
    fullGrad.addColorStop(0, theme.bgTop);
    fullGrad.addColorStop(1, theme.bgBottom);
    ctx.fillStyle = fullGrad;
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
    this.drawDangerLine(ctx, theme, state);
    this.drawFruits(ctx, theme, state);
    this.drawJarFront(ctx, theme);
    this.drawParticlesAndTexts(ctx, state);
    ctx.restore();

    // 6. 锤子选择提示横幅
    if (state.phase === 'hammer_target') {
      this.drawHammerBanner(ctx);
    }

    // 7. 合成进化链预览条
    this.drawEvolutionChain(ctx, theme, state.maxLevelReached);

    // 8. 底部 4 大商业化道具栏
    this.drawPropBar(ctx, theme, state);

    // 9. 底部 Banner 广告安全预留区
    this.drawBannerSafeArea(ctx, theme, state.platformName);

    // 10. 复活/爆瓜全屏闪光特效
    if (state.flashAlpha > 0.01) {
      ctx.save();
      ctx.globalAlpha = state.flashAlpha;
      ctx.fillStyle = state.flashColor;
      ctx.fillRect(0, 0, VIRTUAL_W, VIRTUAL_H);
      ctx.restore();
    }

    // 11. 模态弹窗（复活 / 道具获取 / 结算双倍 / 皮肤商店）
    if (state.phase === 'revive_prompt') {
      this.drawReviveModal(ctx, theme, state);
    } else if (state.phase === 'prop_modal' && state.pendingPropModal) {
      this.drawPropModal(ctx, theme, state, state.pendingPropModal);
    } else if (state.phase === 'game_over') {
      this.drawGameOverModal(ctx, theme, state);
    } else if (state.phase === 'skin_shop') {
      this.drawSkinShopModal(ctx, theme, state);
    }

    // 12. 顶部轻提示 Toast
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
    this.buttons.push({ id, x, y, w, h, disabled });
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
    ctx.save();
    if (theme.id === 'planet') {
      // 闪烁星辰
      for (let i = 0; i < 28; i++) {
        const sx = ((i * 97 + 23) % (VIRTUAL_W - 20)) + 10;
        const sy = ((i * 151 + 41) % (VIRTUAL_H - 80)) + 10;
        const twinkle = 0.25 + 0.75 * (0.5 + 0.5 * Math.sin(elapsed * 2.2 + i * 1.7));
        const r = i % 4 === 0 ? 2.1 : 1.2;
        ctx.fillStyle = `rgba(224, 231, 255, ${twinkle.toFixed(2)})`;
        ctx.beginPath();
        ctx.arc(sx, sy, r, 0, Math.PI * 2);
        ctx.fill();
      }
    } else {
      // 柔和漂浮光斑
      const spots = [
        { x: 52, y: 120, r: 62 },
        { x: 375, y: 210, r: 78 },
        { x: 40, y: 490, r: 70 },
        { x: 380, y: 580, r: 58 },
      ];
      ctx.fillStyle = theme.id === 'dessert' ? 'rgba(255, 255, 255, 0.32)' : 'rgba(255, 255, 255, 0.28)';
      spots.forEach((s, idx) => {
        const dy = Math.sin(elapsed * 0.9 + idx * 1.5) * 8;
        ctx.beginPath();
        ctx.arc(s.x, s.y + dy, s.r, 0, Math.PI * 2);
        ctx.fill();
      });
    }
    ctx.restore();
  }

  private drawTopHud(ctx: CanvasRenderingContext2D, theme: ThemeDef, state: GameRenderState): void {
    const isInteractive = state.phase === 'playing';

    // 分数卡
    this.drawCard(ctx, 18, 16, 138, 54, 16, theme.hudCardBg, theme.isDark ? '#434C8A' : 'rgba(230, 159, 82, 0.35)');
    ctx.fillStyle = theme.hudSubText;
    ctx.font = `600 11px ${FONT_FAMILY}`;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.fillText('得分', 30, 23);

    ctx.fillStyle = theme.hudText;
    ctx.font = `800 22px ${FONT_FAMILY}`;
    ctx.fillText(String(Math.floor(state.displayScore)), 30, 39);

    ctx.fillStyle = theme.hudSubText;
    ctx.font = `600 10px ${FONT_FAMILY}`;
    ctx.textAlign = 'right';
    ctx.fillText(`最高 ${state.bestScore}`, 146, 24);

    // 金币徽章
    this.drawCard(ctx, 164, 24, 86, 38, 19, theme.hudCardBg, theme.isDark ? '#545DA6' : 'rgba(245, 158, 11, 0.4)');
    ctx.fillStyle = '#F59E0B';
    ctx.beginPath();
    ctx.arc(182, 43, 10, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#FEF3C7';
    ctx.font = `800 11px ${FONT_FAMILY}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('¥', 182, 43.5);

    ctx.fillStyle = theme.hudText;
    ctx.font = `800 14px ${FONT_FAMILY}`;
    ctx.textAlign = 'left';
    ctx.fillText(String(state.coins), 198, 44);

    // 皮肤商店按钮
    const skinX = 256;
    const skinY = 24;
    this.drawPillButton(ctx, skinX, skinY, 64, 38, theme.accentPrimary, '#FFFFFF', '🎨皮肤', 12);
    if (isInteractive) this.registerButton('hud_skin', skinX, skinY, 64, 38);

    // 声音开关
    const muteX = 326;
    const muteY = 24;
    this.drawCard(ctx, muteX, muteY, 36, 38, 12, theme.hudCardBg, theme.isDark ? '#434C8A' : 'rgba(230,159,82,0.35)');
    ctx.fillStyle = theme.hudText;
    ctx.font = `16px ${FONT_FAMILY}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(state.muted ? '🔇' : '🔊', muteX + 18, muteY + 19.5);
    if (isInteractive) this.registerButton('hud_mute', muteX, muteY, 36, 38);

    // 重开按钮
    const restartX = 368;
    const restartY = 24;
    this.drawCard(ctx, restartX, restartY, 36, 38, 12, theme.hudCardBg, theme.isDark ? '#434C8A' : 'rgba(230,159,82,0.35)');
    ctx.fillStyle = theme.hudText;
    ctx.font = `16px ${FONT_FAMILY}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('🔄', restartX + 18, restartY + 19.5);
    if (isInteractive) this.registerButton('hud_restart', restartX, restartY, 36, 38);
  }

  private drawDropperZone(
    ctx: CanvasRenderingContext2D,
    theme: ThemeDef,
    state: GameRenderState,
  ): void {
    // 顶部独立信息栏（y=74..108），与下方 y=136 投放轨完全分离，拖动到边缘零遮挡
    // 左侧：下一个预览胶囊
    this.drawCard(ctx, 26, 74, 112, 34, 17, theme.hudCardBg, theme.isDark ? '#434C8A' : 'rgba(230,159,82,0.32)');
    ctx.fillStyle = theme.hudSubText;
    ctx.font = `700 11px ${FONT_FAMILY}`;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText('下一个', 38, 91.5);

    const nextDef = theme.items[state.nextLevel];
    this.drawItemGraphic(
      ctx,
      nextDef,
      108,
      91,
      Math.min(12.5, nextDef.radius * 0.56),
      0,
      false,
      false,
      false,
      false,
      state.elapsed,
    );

    // 右侧：连击 / 安全护盾 / 操作提示胶囊
    if (state.reviveSafeTimer > 0) {
      this.drawCard(ctx, 250, 74, 144, 34, 17, 'rgba(16, 185, 129, 0.94)', '#A7F3D0');
      ctx.fillStyle = '#FFFFFF';
      ctx.font = `800 12px ${FONT_FAMILY}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(`🛡️ 复活保护 ${state.reviveSafeTimer.toFixed(1)}s`, 322, 91.5);
    } else if (state.comboCount >= 2 && state.comboTimer > 0) {
      const pulse = 1 + Math.sin(state.elapsed * 16) * 0.04;
      ctx.save();
      ctx.translate(322, 91);
      ctx.scale(pulse, pulse);
      this.drawCard(ctx, -72, -17, 144, 34, 17, 'rgba(255, 107, 53, 0.95)', '#FDE68A');
      ctx.fillStyle = '#FFFFFF';
      ctx.font = `800 12px ${FONT_FAMILY}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      const mul = Math.min(2, 1 + (state.comboCount - 1) * 0.15).toFixed(2);
      ctx.fillText(`🔥 ${state.comboCount}连击  x${mul}`, 0, 0.5);
      ctx.restore();
    } else {
      this.drawCard(ctx, 250, 74, 144, 34, 17, theme.hudCardBg, theme.isDark ? '#434C8A' : 'rgba(230,159,82,0.28)');
      ctx.fillStyle = theme.hudSubText;
      ctx.font = `600 11px ${FONT_FAMILY}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('滑动瞄准 · 松手下落', 322, 91.5);
    }

    // 待投放水果 + 垂直瞄准虚线（独立轨道，无左右遮挡）
    if (state.canDrop && (state.phase === 'playing' || state.phase === 'prop_modal')) {
      const dropRadius = state.currentIsRainbow
        ? 25
        : theme.items[state.currentLevel].radius;

      // 虚线引导线
      ctx.save();
      ctx.strokeStyle = state.currentIsRainbow
        ? 'rgba(168, 85, 247, 0.55)'
        : theme.isDark
          ? 'rgba(165, 180, 252, 0.42)'
          : 'rgba(180, 110, 48, 0.38)';
      ctx.lineWidth = 2;
      ctx.setLineDash([6, 6]);
      ctx.beginPath();
      ctx.moveTo(state.aimX, DROPPER_Y + dropRadius);
      ctx.lineTo(state.aimX, JAR_RECT.bottom - 4);
      ctx.stroke();
      ctx.restore();

      // 待投放水果预览
      if (state.currentIsRainbow) {
        this.drawRainbowOrb(ctx, state.aimX, DROPPER_Y, 25, state.elapsed);
      } else {
        const curDef = theme.items[state.currentLevel];
        this.drawItemGraphic(ctx, curDef, state.aimX, DROPPER_Y, curDef.radius, 0, false, false, false, false, state.elapsed);
      }
    }
  }

  private drawJarBack(ctx: CanvasRenderingContext2D, theme: ThemeDef): void {
    ctx.save();
    // 玻璃容器背景填充（顶部开口，底部圆角）
    const r = 22;
    const { left, right, top, bottom } = JAR_RECT;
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
    ctx.fillStyle = theme.isDark ? 'rgba(255,255,255,0.04)' : 'rgba(255,255,255,0.42)';
    this.drawRoundRect(ctx, left + 10, top + 14, 10, JAR_RECT.height - 46, 5);
    ctx.fill();
    ctx.restore();
  }

  private drawJarFront(ctx: CanvasRenderingContext2D, theme: ThemeDef): void {
    ctx.save();
    const r = 22;
    const { left, right, top, bottom } = JAR_RECT;

    // 外描边 U 型玻璃壁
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

    // 细腻内高光描边
    ctx.lineWidth = 2;
    ctx.strokeStyle = theme.jarWallAccent;
    ctx.stroke();
    ctx.restore();
  }

  private drawDangerLine(
    ctx: CanvasRenderingContext2D,
    theme: ThemeDef,
    state: GameRenderState,
  ): void {
    const isWarning = state.dangerTimer > 0 && state.reviveSafeTimer <= 0;
    const pulse = isWarning ? 0.55 + 0.45 * Math.sin(state.elapsed * 14) : 0.35;

    ctx.save();
    ctx.strokeStyle = isWarning
      ? `rgba(239, 68, 68, ${pulse.toFixed(2)})`
      : theme.isDark
        ? 'rgba(165, 180, 252, 0.35)'
        : 'rgba(220, 96, 64, 0.32)';
    ctx.lineWidth = isWarning ? 3 : 2;
    ctx.setLineDash([8, 6]);
    ctx.beginPath();
    ctx.moveTo(JAR_RECT.left + 8, DANGER_Y);
    ctx.lineTo(JAR_RECT.right - 8, DANGER_Y);
    ctx.stroke();
    ctx.setLineDash([]);

    if (isWarning) {
      const remain = Math.max(0, DANGER_LIMIT_SEC - state.dangerTimer);
      this.drawRoundRect(ctx, VIRTUAL_W * 0.5 - 58, DANGER_Y - 14, 116, 26, 13);
      ctx.fillStyle = 'rgba(239, 68, 68, 0.94)';
      ctx.fill();
      ctx.fillStyle = '#FFFFFF';
      ctx.font = `800 12px ${FONT_FAMILY}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(`⚠️ 即将满屏 ${remain.toFixed(1)}s`, VIRTUAL_W * 0.5, DANGER_Y - 0.5);
    } else {
      ctx.fillStyle = theme.isDark ? 'rgba(165, 180, 252, 0.55)' : 'rgba(180, 100, 50, 0.52)';
      ctx.font = `600 10px ${FONT_FAMILY}`;
      ctx.textAlign = 'right';
      ctx.textBaseline = 'bottom';
      ctx.fillText('警戒线', JAR_RECT.right - 10, DANGER_Y - 4);
    }
    ctx.restore();
  }

  private drawFruits(ctx: CanvasRenderingContext2D, theme: ThemeDef, state: GameRenderState): void {
    const isHammerMode = state.phase === 'hammer_target';
    for (const f of state.fruits) {
      const drawR = f.radius * f.scaleAnim;
      if (f.isRainbow) {
        this.drawRainbowOrb(ctx, f.x, f.y, drawR, state.elapsed);
      } else {
        const def = theme.items[Math.max(0, Math.min(10, f.level))];
        this.drawItemGraphic(
          ctx,
          def,
          f.x,
          f.y,
          drawR,
          f.angle,
          f.isBlinking,
          f.happyTimer > 0,
          f.inDanger && state.reviveSafeTimer <= 0,
          true,
          state.elapsed,
        );
      }

      // 锤子模式给每个可敲击水果增加高亮瞄准圈
      if (isHammerMode) {
        const ringPulse = 0.65 + 0.35 * Math.sin(state.elapsed * 10 + f.id);
        ctx.save();
        ctx.strokeStyle = `rgba(255, 82, 82, ${ringPulse.toFixed(2)})`;
        ctx.lineWidth = 2.5;
        ctx.setLineDash([5, 4]);
        ctx.beginPath();
        ctx.arc(f.x, f.y, drawR + 4, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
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

    // 柔和彩虹光晕
    const aura = ctx.createRadialGradient(0, 0, r * 0.4, 0, 0, r * 1.45);
    aura.addColorStop(0, 'rgba(255, 255, 255, 0.55)');
    aura.addColorStop(0.55, 'rgba(192, 132, 252, 0.35)');
    aura.addColorStop(1, 'rgba(192, 132, 252, 0)');
    ctx.fillStyle = aura;
    ctx.beginPath();
    ctx.arc(0, 0, r * 1.45, 0, Math.PI * 2);
    ctx.fill();

    // 渐变球体（随时间色相旋转）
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

    // 中心旋转星芒
    ctx.rotate(elapsed * 2.2);
    ctx.fillStyle = '#FFFFFF';
    this.drawStarPath(ctx, 0, 0, 4, r * 0.55, r * 0.22);
    ctx.fill();

    ctx.restore();
  }

  private drawItemGraphic(
    ctx: CanvasRenderingContext2D,
    def: ItemTierDef,
    x: number,
    y: number,
    r: number,
    angle: number,
    isBlinking: boolean,
    isHappy: boolean,
    isDanger: boolean,
    showFace: boolean,
    elapsed: number,
  ): void {
    ctx.save();
    ctx.translate(x, y);

    // 太阳或土星外环装饰（在球体底层或表层）
    if (def.pattern === 'sun') {
      ctx.save();
      ctx.rotate(elapsed * 0.4);
      const flare = ctx.createRadialGradient(0, 0, r * 0.75, 0, 0, r * 1.18);
      flare.addColorStop(0, 'rgba(255, 224, 102, 0.55)');
      flare.addColorStop(1, 'rgba(255, 145, 0, 0)');
      ctx.fillStyle = flare;
      ctx.beginPath();
      ctx.arc(0, 0, r * 1.18, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    ctx.save();
    ctx.rotate(angle);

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

    // 顶部可爱小绿叶（水果主题）
    if (
      def.pattern === 'cherry' ||
      def.pattern === 'orange' ||
      def.pattern === 'tomato' ||
      def.pattern === 'peach' ||
      def.pattern === 'pineapple'
    ) {
      ctx.fillStyle = def.accentColor;
      ctx.beginPath();
      ctx.ellipse(r * 0.12, -r * 0.88, r * 0.24, r * 0.11, -0.45, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.restore();

    // 俏皮矢量表情（始终保持正向不随球体倒立，体验更萌！）
    if (showFace && r >= 14) {
      this.drawKawaiiFace(ctx, r, isBlinking, isHappy, isDanger);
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
        // 外圈绿皮 + 白瓤 + 粉肉 + 黑籽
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
          ctx.ellipse(Math.cos(a) * r * 0.56, Math.sin(a) * r * 0.56, r * 0.04, r * 0.07, a + Math.PI / 2, 0, Math.PI * 2);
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
        const chips = [
          [-0.35, -0.2],
          [0.32, -0.25],
          [-0.15, 0.38],
          [0.35, 0.3],
          [0.05, -0.48],
        ];
        for (const [cx, cy] of chips) {
          ctx.beginPath();
          ctx.arc(cx * r, cy * r, r * 0.09, 0, Math.PI * 2);
          ctx.fill();
        }
        break;
      }
      case 'donut': {
        ctx.fillStyle = 'rgba(255, 255, 255, 0.72)';
        ctx.beginPath();
        ctx.arc(0, 0, r * 0.28, 0, Math.PI * 2);
        ctx.fill();
        const sprinkles = ['#FDE047', '#38BDF8', '#FFFFFF', '#4ADE80', '#C084FC'];
        for (let i = 0; i < 10; i++) {
          const a = (i * Math.PI * 2) / 10;
          ctx.fillStyle = sprinkles[i % sprinkles.length];
          ctx.save();
          ctx.translate(Math.cos(a) * r * 0.62, Math.sin(a) * r * 0.62);
          ctx.rotate(a);
          ctx.fillRect(-r * 0.08, -r * 0.03, r * 0.16, r * 0.06);
          ctx.restore();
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
      default:
        break;
    }
  }

  private drawKawaiiFace(
    ctx: CanvasRenderingContext2D,
    r: number,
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

    if (isHappy) {
      // 开心弯弯眼 ^ ^
      for (const sign of [-1, 1]) {
        ctx.beginPath();
        ctx.arc(sign * eyeOffsetX, eyeY + eyeR * 0.3, eyeR * 1.1, Math.PI * 1.15, Math.PI * 1.85);
        ctx.stroke();
      }
      // 灿烂张嘴笑
      ctx.beginPath();
      ctx.arc(0, eyeY + r * 0.12, r * 0.14, 0.1, Math.PI - 0.1);
      ctx.stroke();
    } else if (isDanger) {
      // 慌张大眼 + O 型嘴 + 蓝色冷汗
      for (const sign of [-1, 1]) {
        ctx.fillStyle = '#FFFFFF';
        ctx.beginPath();
        ctx.arc(sign * eyeOffsetX, eyeY, eyeR * 1.2, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#2B1810';
        ctx.beginPath();
        ctx.arc(sign * eyeOffsetX, eyeY, eyeR * 0.55, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.beginPath();
      ctx.arc(0, eyeY + r * 0.22, r * 0.085, 0, Math.PI * 2);
      ctx.stroke();

      // 小汗滴
      ctx.fillStyle = '#38BDF8';
      ctx.beginPath();
      ctx.moveTo(r * 0.42, -r * 0.42);
      ctx.quadraticCurveTo(r * 0.54, -r * 0.22, r * 0.42, -r * 0.18);
      ctx.quadraticCurveTo(r * 0.3, -r * 0.22, r * 0.42, -r * 0.42);
      ctx.fill();
    } else {
      // 日常可爱豆豆眼（会眨眼）
      if (isBlinking) {
        for (const sign of [-1, 1]) {
          ctx.beginPath();
          ctx.moveTo(sign * eyeOffsetX - eyeR, eyeY);
          ctx.lineTo(sign * eyeOffsetX + eyeR, eyeY);
          ctx.stroke();
        }
      } else {
        for (const sign of [-1, 1]) {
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
      // 微笑
      ctx.beginPath();
      ctx.arc(0, eyeY + r * 0.1, r * 0.11, 0.2, Math.PI - 0.2);
      ctx.stroke();
    }
  }

  private drawParticlesAndTexts(ctx: CanvasRenderingContext2D, state: GameRenderState): void {
    for (const p of state.particles) {
      const progress = 1 - p.life / p.maxLife;
      ctx.save();
      ctx.globalAlpha = Math.max(0, p.alpha * (1 - progress));
      if (p.shape === 'ring') {
        ctx.strokeStyle = p.color;
        ctx.lineWidth = Math.max(1.5, 4 * (1 - progress));
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.radius * (0.6 + progress * 1.4), 0, Math.PI * 2);
        ctx.stroke();
      } else if (p.shape === 'confetti') {
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rotation);
        ctx.fillStyle = p.color;
        ctx.fillRect(-p.radius, -p.radius * 0.5, p.radius * 2, p.radius);
      } else if (p.shape === 'star') {
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rotation);
        ctx.fillStyle = p.color;
        this.drawStarPath(ctx, 0, 0, 4, p.radius, p.radius * 0.42);
        ctx.fill();
      } else {
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.arc(p.x, p.y, Math.max(1, p.radius * (1 - progress * 0.45)), 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    for (const ft of state.floatingTexts) {
      const t = 1 - ft.life / ft.maxLife;
      const alpha = t < 0.2 ? t / 0.2 : Math.max(0, 1 - (t - 0.2) / 0.8);
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.font = `900 ${ft.fontSize}px ${FONT_FAMILY}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.lineWidth = 4;
      ctx.strokeStyle = ft.strokeColor;
      ctx.strokeText(ft.text, ft.x, ft.y);
      ctx.fillStyle = ft.color;
      ctx.fillText(ft.text, ft.x, ft.y);
      ctx.restore();
    }
  }

  private drawHammerBanner(ctx: CanvasRenderingContext2D): void {
    const bx = 56;
    const by = 164;
    const bw = 308;
    const bh = 42;
    this.drawCard(ctx, bx, by, bw, bh, 21, 'rgba(239, 68, 68, 0.94)', '#FECACA');
    ctx.fillStyle = '#FFFFFF';
    ctx.font = `700 13px ${FONT_FAMILY}`;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText('🔨 请点击容器内任意水果消除', bx + 16, by + 21.5);

    const cancelX = bx + bw - 66;
    const cancelY = by + 7;
    this.drawPillButton(ctx, cancelX, cancelY, 56, 28, '#FFFFFF', '#DC2626', '取消', 12);
    this.registerButton('hammer_cancel', cancelX, cancelY, 56, 28);
  }

  private drawEvolutionChain(
    ctx: CanvasRenderingContext2D,
    theme: ThemeDef,
    maxLevelReached: number,
  ): void {
    const y = 626;
    const startX = 36;
    const step = (VIRTUAL_W - 72) / 10;

    for (let i = 0; i < 11; i++) {
      const cx = startX + i * step;
      const item = theme.items[i];
      const unlocked = i <= maxLevelReached;
      const r = 6 + i * 0.32;

      ctx.save();
      ctx.globalAlpha = unlocked ? 1 : 0.42;
      ctx.fillStyle = item.baseColor;
      ctx.beginPath();
      ctx.arc(cx, y, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.lineWidth = 1.2;
      ctx.strokeStyle = item.darkColor;
      ctx.stroke();

      if (i < 10) {
        ctx.fillStyle = theme.hudSubText;
        ctx.font = `700 9px ${FONT_FAMILY}`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('›', cx + step * 0.5, y);
      }
      ctx.restore();
    }
  }

  private drawPropBar(ctx: CanvasRenderingContext2D, theme: ThemeDef, state: GameRenderState): void {
    const y = 642;
    const h = 66;
    const gap = 8;
    const w = (JAR_RECT.width - gap * 3) / 4; // 86px
    const isInteractive = state.phase === 'playing' || state.phase === 'hammer_target';

    PROP_ORDER.forEach((propId, idx) => {
      const rule = AD_CONFIG.props[propId];
      const pState = state.props[propId];
      const x = JAR_RECT.left + idx * (w + gap);
      const isActive =
        (propId === 'hammer' && state.phase === 'hammer_target') ||
        (propId === 'rainbow' && state.currentIsRainbow);
      const isDisabled =
        (propId === 'undo' && !state.canUndo) ||
        (propId === 'hammer' && state.fruits.length === 0) ||
        (propId === 'shake' && state.fruits.length === 0);

      ctx.save();
      if (isDisabled) ctx.globalAlpha = 0.55;

      // 立体按钮底座阴影
      this.drawRoundRect(ctx, x, y + 3, w, h, 15);
      ctx.fillStyle = isActive
        ? '#B91C1C'
        : theme.isDark
          ? 'rgba(10, 14, 40, 0.7)'
          : 'rgba(180, 110, 48, 0.28)';
      ctx.fill();

      // 按钮主体
      this.drawRoundRect(ctx, x, y, w, h - 2, 15);
      ctx.fillStyle = isActive ? '#FEE2E2' : theme.hudCardBg;
      ctx.fill();
      ctx.lineWidth = isActive ? 2.5 : 1.5;
      ctx.strokeStyle = isActive
        ? '#EF4444'
        : theme.isDark
          ? '#4E5AA6'
          : 'rgba(230, 159, 82, 0.5)';
      ctx.stroke();

      // 图标与名称
      ctx.font = `20px ${FONT_FAMILY}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(rule.icon, x + w * 0.5, y + 23);

      ctx.fillStyle = theme.hudText;
      ctx.font = `700 11px ${FONT_FAMILY}`;
      ctx.fillText(rule.label, x + w * 0.5, y + 48);

      // 右上角商业化角标（免费次数 / 🎬视频免费 / 🪙金币）
      let badgeText = '';
      let badgeBg = '#10B981';
      if (pState.freeLeft > 0) {
        badgeText = `免费${pState.freeLeft}`;
        badgeBg = '#10B981';
      } else if (pState.adUsed < rule.maxAdUsesPerRun) {
        badgeText = '🎬免费';
        badgeBg = '#FF6B35';
      } else {
        badgeText = `¥${rule.coinCost}`;
        badgeBg = '#F59E0B';
      }

      this.drawRoundRect(ctx, x + w - 44, y - 6, 46, 18, 9);
      ctx.fillStyle = badgeBg;
      ctx.fill();
      ctx.fillStyle = '#FFFFFF';
      ctx.font = `800 10px ${FONT_FAMILY}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(badgeText, x + w - 21, y + 3.5);

      ctx.restore();

      if (isInteractive) {
        this.registerButton(`prop_${propId}`, x, y, w, h, isDisabled);
      }
    });
  }

  private drawBannerSafeArea(
    ctx: CanvasRenderingContext2D,
    theme: ThemeDef,
    platformName: 'wechat' | 'douyin' | 'web',
  ): void {
    const { x, y, w, h } = BANNER_SAFE_RECT;
    ctx.save();
    this.drawRoundRect(ctx, x, y, w, h, 12);
    ctx.fillStyle = theme.isDark ? 'rgba(255,255,255,0.06)' : 'rgba(130, 82, 34, 0.08)';
    ctx.fill();
    ctx.strokeStyle = theme.isDark ? 'rgba(165,180,252,0.22)' : 'rgba(180,110,48,0.22)';
    ctx.lineWidth = 1;
    ctx.setLineDash([4, 4]);
    ctx.stroke();
    ctx.setLineDash([]);

    ctx.fillStyle = theme.hudSubText;
    ctx.font = `600 11px ${FONT_FAMILY}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const label =
      platformName === 'web'
        ? '底部 Banner 广告安全预留区（距道具栏 8px 防误触）'
        : 'Banner 广告位';
    ctx.fillText(label, x + w * 0.5, y + h * 0.5);
    ctx.restore();
  }

  private drawReviveModal(
    ctx: CanvasRenderingContext2D,
    theme: ThemeDef,
    state: GameRenderState,
  ): void {
    this.drawModalBackdrop(ctx);

    const mx = 34;
    const my = 178;
    const mw = VIRTUAL_W - 68;
    const mh = 354;
    this.drawModalShell(ctx, mx, my, mw, mh, '#FFFDF9', '#F59E0B');

    // 顶部跳动红心图标
    const beat = 1 + Math.sin(state.elapsed * 9) * 0.08;
    ctx.save();
    ctx.translate(VIRTUAL_W * 0.5, my + 52);
    ctx.scale(beat, beat);
    ctx.fillStyle = '#FEF3C7';
    ctx.beginPath();
    ctx.arc(0, 0, 32, 0, Math.PI * 2);
    ctx.fill();
    ctx.font = `34px ${FONT_FAMILY}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('⚡', 0, 2);
    ctx.restore();

    ctx.fillStyle = '#5A3114';
    ctx.font = `900 24px ${FONT_FAMILY}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    ctx.fillText('差一点就破纪录啦！', VIRTUAL_W * 0.5, my + 96);

    const gap = state.bestScore > state.score ? state.bestScore - state.score : 0;
    ctx.fillStyle = '#9C6B3B';
    ctx.font = `600 13px ${FONT_FAMILY}`;
    const subText =
      gap > 0
        ? `当前 ${state.score} 分 · 距最高分仅差 ${gap} 分！`
        : `当前 ${state.score} 分 · 正在刷新历史新纪录！`;
    ctx.fillText(subText, VIRTUAL_W * 0.5, my + 132);

    // 复活特权说明卡
    this.drawCard(ctx, mx + 22, my + 162, mw - 44, 58, 14, '#FFF7ED', '#FDBA74');
    ctx.fillStyle = '#C2410C';
    ctx.font = `700 13px ${FONT_FAMILY}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('✨ 自动爆破上半区危险水果并结算加分', VIRTUAL_W * 0.5, my + 181);
    ctx.fillStyle = '#9A3412';
    ctx.font = `600 12px ${FONT_FAMILY}`;
    ctx.fillText(`🛡️ 额外赠送 ${AD_CONFIG.revive.safeSeconds} 秒警戒线免伤保护`, VIRTUAL_W * 0.5, my + 203);

    // 主 CTA：看激励视频复活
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
      '#16A34A',
      '#FFFFFF',
      `🎬 看视频立即复活（剩 ${remain}/${state.maxRevives} 次）`,
      15,
    );
    this.registerButton('revive_watch_ad', btnX, btnY, btnW, btnH);

    // 次要按钮：放弃结算
    const giveX = VIRTUAL_W * 0.5 - 70;
    const giveY = my + 304;
    ctx.fillStyle = theme.isDark ? '#64748B' : '#9CA3AF';
    ctx.font = `600 13px ${FONT_FAMILY}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('放弃复活，直接结算 ›', VIRTUAL_W * 0.5, giveY + 14);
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
    const canAfford = state.coins >= rule.coinCost;

    const mx = 42;
    const my = 205;
    const mw = VIRTUAL_W - 84;
    const mh = 310;
    this.drawModalShell(ctx, mx, my, mw, mh, '#FFFDF9', '#FF8C42');

    // 关闭按钮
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

    // 选项 1：激励视频免费领取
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

    // 选项 2：金币兑换
    const coinBtnY = my + 224;
    this.drawPillButton(
      ctx,
      btnX,
      coinBtnY,
      btnW,
      46,
      canAfford ? '#F59E0B' : '#E2E8F0',
      canAfford ? '#FFFFFF' : '#94A3B8',
      `🪙 消耗 ${rule.coinCost} 金币使用（当前 ${state.coins}）`,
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

    // 标题
    ctx.fillStyle = '#5A3114';
    ctx.font = `900 24px ${FONT_FAMILY}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    ctx.fillText('本局结算', VIRTUAL_W * 0.5, my + 22);

    if (state.isNewBest) {
      this.drawRoundRect(ctx, VIRTUAL_W * 0.5 - 52, my + 54, 104, 24, 12);
      ctx.fillStyle = '#EF4444';
      ctx.fill();
      ctx.fillStyle = '#FFFFFF';
      ctx.font = `800 12px ${FONT_FAMILY}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('🏆 刷新最高分!', VIRTUAL_W * 0.5, my + 66.5);
    }

    // 最高合成成果展示
    const maxItem = theme.items[Math.max(0, Math.min(10, state.maxLevelReached))];
    this.drawItemGraphic(
      ctx,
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

    // 得分 & 最高分 & 奖励金币三栏统计
    this.drawCard(ctx, mx + 20, my + 198, mw - 40, 74, 16, '#FFF7ED', '#FED7AA');
    const colW = (mw - 40) / 3;
    const stats = [
      { label: '本局得分', value: String(state.score), color: '#EA580C' },
      { label: '历史最高', value: String(state.bestScore), color: '#5A3114' },
      {
        label: '获得金币',
        value: `+${state.doubleCoinsClaimed ? state.runCoinsEarned * 2 : state.runCoinsEarned}`,
        color: '#D97706',
      },
    ];
    stats.forEach((s, i) => {
      const cx = mx + 20 + colW * (i + 0.5);
      ctx.fillStyle = '#9C6B3B';
      ctx.font = `600 11px ${FONT_FAMILY}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'top';
      ctx.fillText(s.label, cx, my + 212);

      ctx.fillStyle = s.color;
      ctx.font = `900 20px ${FONT_FAMILY}`;
      ctx.fillText(s.value, cx, my + 234);
    });

    // 激励视频双倍领金币按钮
    const btnX = mx + 22;
    const btnW = mw - 44;
    const doubleY = my + 290;
    const doubleLabel = state.doubleCoinsClaimed
      ? `✅ 已双倍领取（共 +${state.runCoinsEarned * 2} 金币）`
      : `🎬 看视频双倍领金币（额外 +${state.runCoinsEarned} 🪙）`;
    this.drawPillButton(
      ctx,
      btnX,
      doubleY,
      btnW,
      52,
      state.doubleCoinsClaimed ? '#10B981' : '#F59E0B',
      '#FFFFFF',
      doubleLabel,
      14,
    );
    this.registerButton('gameover_double_coins', btnX, doubleY, btnW, 52, state.doubleCoinsClaimed);

    // 底部操作按钮：再来一局 + 炫耀战绩
    const rowY = my + 358;
    const halfW = (btnW - 12) * 0.5;
    this.drawPillButton(ctx, btnX, rowY, halfW, 48, '#FF6B35', '#FFFFFF', '🔄 再来一局', 15);
    this.registerButton('gameover_restart', btnX, rowY, halfW, 48);

    this.drawPillButton(
      ctx,
      btnX + halfW + 12,
      rowY,
      halfW,
      48,
      '#3B82F6',
      '#FFFFFF',
      '📤 炫耀战绩',
      15,
    );
    this.registerButton('gameover_share', btnX + halfW + 12, rowY, halfW, 48);

    // 换肤快捷入口
    ctx.fillStyle = '#9C6B3B';
    ctx.font = `600 12px ${FONT_FAMILY}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('🎨 去皮肤商店兑换主题 ›', VIRTUAL_W * 0.5, my + 428);
    this.registerButton('gameover_open_shop', VIRTUAL_W * 0.5 - 86, my + 414, 172, 28);
  }

  private drawSkinShopModal(
    ctx: CanvasRenderingContext2D,
    _theme: ThemeDef,
    state: GameRenderState,
  ): void {
    this.drawModalBackdrop(ctx);

    const mx = 22;
    const my = 96;
    const mw = VIRTUAL_W - 44;
    const mh = 532;
    this.drawModalShell(ctx, mx, my, mw, mh, '#FFFDF9', '#A855F7');

    this.drawCloseButton(ctx, mx + mw - 40, my + 14);
    this.registerButton('modal_close', mx + mw - 44, my + 10, 36, 36);

    ctx.fillStyle = '#5A3114';
    ctx.font = `900 22px ${FONT_FAMILY}`;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.fillText('🎨 主题皮肤商店', mx + 22, my + 20);

    ctx.fillStyle = '#D97706';
    ctx.font = `800 13px ${FONT_FAMILY}`;
    ctx.fillText(`当前金币：🪙 ${state.coins}`, mx + 22, my + 50);

    THEME_LIST.forEach((t, idx) => {
      const cardY = my + 82 + idx * 144;
      const cardX = mx + 18;
      const cardW = mw - 36;
      const cardH = 132;
      const isUnlocked = state.unlockedThemes.includes(t.id);
      const isActive = state.themeId === t.id;
      const adProg = state.themeAdProgress[t.id] || 0;

      // 主题预览卡片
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

      // 名称 & 副标题
      ctx.fillStyle = '#3B200E';
      ctx.font = `800 16px ${FONT_FAMILY}`;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';
      ctx.fillText(t.name, cardX + 16, cardY + 14);

      ctx.fillStyle = '#8C6245';
      ctx.font = `600 11px ${FONT_FAMILY}`;
      ctx.fillText(t.subtitle, cardX + 16, cardY + 37);

      // 4 个代表性主题道具预览
      const sampleLevels = [1, 4, 7, 10];
      sampleLevels.forEach((lvl, sIdx) => {
        const item = t.items[lvl];
        this.drawItemGraphic(
          ctx,
          item,
          cardX + cardW - 134 + sIdx * 36,
          cardY + 36,
          14,
          0,
          false,
          true,
          false,
          false,
          state.elapsed,
        );
      });

      // 底部按钮区
      const actY = cardY + 76;
      if (isActive) {
        this.drawPillButton(ctx, cardX + 14, actY, cardW - 28, 40, '#10B981', '#FFFFFF', '✓ 当前使用中', 14);
      } else if (isUnlocked) {
        this.drawPillButton(ctx, cardX + 14, actY, cardW - 28, 40, '#3B82F6', '#FFFFFF', '立即切换主题', 14);
        this.registerButton(`skin_select_${t.id}`, cardX + 14, actY, cardW - 28, 40);
      } else {
        const adW = (cardW - 38) * 0.58;
        const coinW = (cardW - 38) * 0.42;
        this.drawPillButton(
          ctx,
          cardX + 14,
          actY,
          adW,
          40,
          '#FF6B35',
          '#FFFFFF',
          `🎬 看视频解锁 (${adProg}/${t.unlockAdsRequired})`,
          12,
        );
        this.registerButton(`skin_ad_${t.id}`, cardX + 14, actY, adW, 40);

        const canBuy = state.coins >= t.unlockCoins;
        this.drawPillButton(
          ctx,
          cardX + 24 + adW,
          actY,
          coinW,
          40,
          canBuy ? '#F59E0B' : '#E2E8F0',
          canBuy ? '#FFFFFF' : '#94A3B8',
          `🪙 ${t.unlockCoins} 解锁`,
          12,
        );
        this.registerButton(`skin_buy_${t.id}`, cardX + 24 + adW, actY, coinW, 40, !canBuy);
      }
    });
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
    ctx.save();
    ctx.shadowColor = 'rgba(15, 23, 42, 0.28)';
    ctx.shadowBlur = 24;
    ctx.shadowOffsetY = 10;
    this.drawRoundRect(ctx, x, y, w, h, 26);
    ctx.fillStyle = bg;
    ctx.fill();
    ctx.restore();

    ctx.save();
    this.drawRoundRect(ctx, x, y, w, h, 26);
    ctx.lineWidth = 3;
    ctx.strokeStyle = border;
    ctx.stroke();
    ctx.restore();
  }

  private drawCloseButton(ctx: CanvasRenderingContext2D, x: number, y: number): void {
    ctx.save();
    ctx.fillStyle = '#F3F4F6';
    ctx.beginPath();
    ctx.arc(x + 14, y + 14, 14, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#6B7280';
    ctx.font = `700 14px ${FONT_FAMILY}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('✕', x + 14, y + 14.5);
    ctx.restore();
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
    ctx.save();
    this.drawRoundRect(ctx, x, y, w, h, r);
    ctx.fillStyle = fill;
    ctx.fill();
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = stroke;
    ctx.stroke();
    ctx.restore();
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
    ctx.save();
    // 底部轻阴影增加按压质感
    this.drawRoundRect(ctx, x, y + 3, w, h, h * 0.48);
    ctx.fillStyle = 'rgba(0, 0, 0, 0.14)';
    ctx.fill();

    this.drawRoundRect(ctx, x, y, w, h, h * 0.48);
    ctx.fillStyle = bg;
    ctx.fill();

    // 顶部柔和光泽
    this.drawRoundRect(ctx, x + 6, y + 3, w - 12, h * 0.36, h * 0.25);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.18)';
    ctx.fill();

    ctx.fillStyle = textColor;
    ctx.font = `800 ${fontSize}px ${FONT_FAMILY}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, x + w * 0.5, y + h * 0.5 + 0.5);
    ctx.restore();
  }

  private drawToast(ctx: CanvasRenderingContext2D, text: string, alpha: number): void {
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.font = `700 13px ${FONT_FAMILY}`;
    const textW = ctx.measureText(text).width;
    const w = Math.min(VIRTUAL_W - 40, Math.max(150, textW + 34));
    const h = 38;
    const x = (VIRTUAL_W - w) * 0.5;
    const y = 166;

    this.drawRoundRect(ctx, x, y, w, h, 19);
    ctx.fillStyle = 'rgba(17, 24, 39, 0.9)';
    ctx.fill();
    ctx.fillStyle = '#FFFFFF';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, VIRTUAL_W * 0.5, y + h * 0.5);
    ctx.restore();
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
