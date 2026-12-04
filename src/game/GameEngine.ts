import { AD_CONFIG, type PropType, type RewardedAdScene } from '../config/adConfig';
import {
  THEMES,
  THEME_LIST,
  TIER_RADII,
  TIER_SCORES,
  type ThemeId,
} from '../config/themes';
import type { AdManager } from '../platform/AdManager';
import {
  getMonotonicNow,
  type IPlatformAdapter,
  type RewardedAdResult,
} from '../platform/types';
import { PhysicsEngine } from './PhysicsEngine';
import { GameRenderer, type ViewportTransform } from './Renderer';
import { GameStore } from './Store';
import {
  BANNER_SAFE_RECT,
  DANGER_LIMIT_SEC,
  DANGER_Y,
  DROPPER_Y,
  GAME_MODES,
  JAR_RECT,
  VIRTUAL_H,
  VIRTUAL_W,
  type BoardSnapshot,
  type FloatingText,
  type FruitBody,
  type GameMode,
  type GamePhase,
  type GameRenderState,
  type Particle,
  type PersistedRunSnapshot,
  type RunPropState,
  type TutorialStep,
} from './types';

const COMBO_WINDOW_SEC = 1.65;
const AIM_ZONE_MIN_Y = 114;
const CANCEL_DROP_Y = 82;
const CANCEL_REBOUND_SEC = 0.16;
const TUTORIAL_PROP_ORDER: readonly PropType[] = ['rainbow', 'hammer', 'shake', 'undo'];

export class GameEngine {
  private readonly adapter: IPlatformAdapter;
  private readonly adManager: AdManager;
  private readonly store: GameStore;
  private readonly physics = new PhysicsEngine();
  private readonly renderer: GameRenderer;
  private readonly ctx: CanvasRenderingContext2D;

  private transform: ViewportTransform = { scale: 1, offsetX: 0, offsetY: 0, width: 420, height: 780 };
  private rafId = 0;
  private isRunning = false;
  private lastTimestamp = 0;
  private wasPhysicsActive = false;
  private unbindInput: (() => void) | null = null;
  private unbindResize: (() => void) | null = null;
  private hidden = false;
  private unbindShow: (() => void) | null = null;
  private unbindHide: (() => void) | null = null;
  private gameOverInterstitialTimer: ReturnType<typeof setTimeout> | null = null;

  private phase: GamePhase = 'playing';
  private runId = 0;
  private shopReturnPhase: 'playing' | 'game_over' = 'playing';
  private pendingPropModal: PropType | null = null;

  private fruits: FruitBody[] = [];
  private particles: Particle[] = [];
  private floatingTexts: FloatingText[] = [];
  private lastSnapshot: BoardSnapshot | null = null;

  private score = 0;
  private displayScore = 0;
  private isNewBest = false;
  private maxLevelReached = 0;
  private watermelonsMerged = 0;
  private runCoinsEarned = 0;
  private doubleCoinsClaimed = false;

  private aimX = VIRTUAL_W * 0.5;
  private isDraggingDrop = false;
  private cancelDropHover = false;
  private cancelReboundTimer = 0;
  private dropCooldown = 0;
  private currentLevel = 0;
  private currentIsRainbow = false;
  private nextLevel = 1;
  private runDropsCount = 0;
  private needsLandingSnapshot = false;

  private comboCount = 0;
  private comboTimer = 0;
  private dangerTimer = 0;
  private dangerTickPulse = 0;
  private lastWarningBeepSec = 0;
  private reviveSafeTimer = 0;
  private reviveSweepTimer = 0;
  private revivePreviewClearCount = 0;
  private revivesUsed = 0;
  private hitstopTimer = 0;
  private mode: GameMode = 'classic';
  private blitzTimeLeft = 0;
  private blitzOvertimeUsed = 0;
  private reviveReason: 'overflow' | 'time_up' = 'overflow';
  private shopPage = 0;
  private bannerQueue: Array<{ text: string; accent: 'gold' | 'emerald'; duration: number }> = [];
  private activeBannerText = '';
  private activeBannerAccent: 'gold' | 'emerald' = 'gold';
  private activeBannerTimer = 0;
  private activeBannerDuration = 2.6;
  private tutorialStep: TutorialStep = 4;
  private tutorialStep2Timer = 0;
  private pendingResumeSnapshot: PersistedRunSnapshot | null = null;

  private shakeVisualTimer = 0;
  private flashAlpha = 0;
  private flashColor = '#FFFFFF';
  private elapsed = 0;
  private toastText = '';
  private toastTimer = 0;
  private undoConfirmPending = false;
  private undoConfirmTimer = 0;
  private pendingRevive = false;
  private actionConfirmPending:
    | { kind: 'restart' }
    | { kind: 'switch_mode'; mode: GameMode }
    | null = null;
  private actionConfirmTimer = 0;
  private actionConfirmText = '';
  private rainbowActivateTimer = 0;
  private skinUnlockBannerTimer = 0;
  private skinUnlockBannerName = '';

  private props: Record<PropType, RunPropState> = this.createInitialProps();
  private readonly renderState: GameRenderState;

  constructor(adapter: IPlatformAdapter, adManager: AdManager) {
    this.adapter = adapter;
    this.adManager = adManager;
    this.store = new GameStore(adapter);
    this.renderer = new GameRenderer((w, h) => this.adapter.createOffscreenCanvas(w, h));

    const canvas = adapter.getCanvas();
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('无法获取 Canvas 2D 渲染上下文');
    }
    this.ctx = ctx;

    this.handleResize();
    this.startNewRun(false, false);

    const save = this.store.getData();
    this.renderState = {
      phase: this.phase,
      themeId: save.activeTheme,
      score: this.score,
      displayScore: this.displayScore,
      bestScore: save.bestScore,
      isNewBest: this.isNewBest,
      coins: save.coins,
      undoAvailableCoins: save.coins,
      muted: save.muted,
      fruits: this.fruits,
      particles: this.particles,
      floatingTexts: this.floatingTexts,
      aimX: this.aimX,
      canDrop: true,
      landingPreviewY: null,
      cancelDropHover: false,
      cancelReboundTimer: 0,
      currentLevel: this.currentLevel,
      currentIsRainbow: this.currentIsRainbow,
      nextLevel: this.nextLevel,
      comboCount: 0,
      comboTimer: 0,
      dangerTimer: 0,
      dangerTickPulse: 0,
      reviveSafeTimer: 0,
      reviveMaxSafeSeconds: AD_CONFIG.revive.safeSeconds,
      reviveSweepTimer: 0,
      reviveClearCount: 0,
      revivesUsed: 0,
      maxRevives: AD_CONFIG.revive.maxPerRun,
      maxLevelReached: 0,
      runCoinsEarned: 0,
      doubleCoinsClaimed: false,
      canUndo: false,
      undoConfirmPending: false,
      undoConfirmLabel: '',
      undoConfirmTargetScore: 0,
      undoConfirmScoreDiff: 0,
      actionConfirmActive: false,
      actionConfirmText: '',
      rainbowActivateTimer: 0,
      skinUnlockBannerTimer: 0,
      skinUnlockBannerName: '',
      props: this.props,
      pendingPropModal: null,
      shakeVisualTimer: 0,
      flashAlpha: 0,
      flashColor: '#FFFFFF',
      mode: 'classic',
      blitzTimeLeft: 0,
      blitzOvertimeUsed: 0,
      reviveReason: 'overflow',
      bannerText: '',
      bannerAccent: 'gold',
      bannerTimer: 0,
      bannerDuration: 2.6,
      resumeSnapshotMode: 'classic',
      shopPage: 0,
      discoveredByTheme: this.store.getData().discoveredByTheme,
      adLoading: false,
      tutorialStep: this.tutorialStep,
      tutorialHighlightProp: null,
      resumeSnapshotScore: 0,
      resumeSnapshotFruitCount: 0,
      resumeSnapshotMaxLevel: 0,
      resumeSnapshotSavedAt: 0,
      elapsed: 0,
      toastText: '',
      toastTimer: 0,
      unlockedThemes: save.unlockedThemes,
      themeAdProgress: save.themeAdProgress,
      platformName: this.adapter.platform,
      bannerOverlayVisible: this.adapter.isBannerOverlayVisible?.() ?? false,
    };

    const savedRun = this.store.loadRunSnapshot();
    if (savedRun) {
      this.pendingResumeSnapshot = savedRun;
      this.mode = savedRun.mode ?? 'classic';
      this.renderState.mode = this.mode;
      this.renderState.bestScore = save.bestScoreByMode[this.mode] ?? save.bestScore;
      this.phase = 'resume_prompt';
    }
  }

  public start(): void {
    if (this.isRunning) return;
    this.isRunning = true;

    this.unbindResize = this.adapter.onResize(() => this.handleResize());
    this.hidden = false;
    this.unbindShow = this.adapter.onShow(() => {
      this.hidden = false;
      this.lastTimestamp = getMonotonicNow();
    });
    this.unbindHide = this.adapter.onHide(() => {
      this.hidden = true;
      this.wasPhysicsActive = false;
      this.persistRunSnapshot(true);
      this.store.flush();
    });
    this.unbindInput = this.adapter.bindPointerEvents({
      onDown: (x, y) => this.onPointerDown(x, y),
      onMove: (x, y) => this.onPointerMove(x, y),
      onUp: (x, y) => this.onPointerUp(x, y),
      onCancel: () => {
        this.isDraggingDrop = false;
        this.cancelDropHover = false;
      },
    });

    // 展示底部安全区 Banner 广告
    this.adManager.showBanner();
    this.lastTimestamp = 0;
    this.wasPhysicsActive = false;
    this.renderFrame();
    this.rafId = this.adapter.requestFrame(this.loop);
  }

  public destroy(): void {
    this.isRunning = false;
    this.runId += 1;
    this.lastTimestamp = 0;
    this.wasPhysicsActive = false;
    if (this.rafId) {
      this.adapter.cancelFrame(this.rafId);
      this.rafId = 0;
    }
    if (this.gameOverInterstitialTimer !== null) {
      clearTimeout(this.gameOverInterstitialTimer);
      this.gameOverInterstitialTimer = null;
    }
    this.unbindInput?.();
    this.unbindInput = null;
    this.unbindResize?.();
    this.unbindResize = null;
    this.unbindShow?.();
    this.unbindShow = null;
    this.unbindHide?.();
    this.unbindHide = null;
    this.persistRunSnapshot(true);
    this.store.flush();
    this.adManager.hideBanner();
    this.adapter.destroy();
  }

  public handleResize(): void {
    const vp = this.adapter.getViewport();
    const insets = this.adapter.getSafeAreaInsets();
    const canvas = this.adapter.getCanvas();
    const targetW = Math.round(vp.width * vp.pixelRatio);
    const targetH = Math.round(vp.height * vp.pixelRatio);
    if (canvas.width !== targetW || canvas.height !== targetH) {
      canvas.width = targetW;
      canvas.height = targetH;
    }
    if (canvas.style) {
      const cssW = `${vp.width}px`;
      const cssH = `${vp.height}px`;
      if (canvas.style.width !== cssW) canvas.style.width = cssW;
      if (canvas.style.height !== cssH) canvas.style.height = cssH;
    }
    this.ctx.setTransform(vp.pixelRatio, 0, 0, vp.pixelRatio, 0, 0);
    this.transform = this.renderer.computeTransform(vp.width, vp.height, insets);
    this.adapter.setBannerSafeRect?.({
      left: Math.round((this.transform.offsetX + BANNER_SAFE_RECT.x * this.transform.scale) * 10) / 10,
      top: Math.round((this.transform.offsetY + BANNER_SAFE_RECT.y * this.transform.scale) * 10) / 10,
      width: Math.round(BANNER_SAFE_RECT.w * this.transform.scale * 10) / 10,
      height: Math.round(BANNER_SAFE_RECT.h * this.transform.scale * 10) / 10,
    });
  }

  private clearActionConfirm(): void {
    this.actionConfirmPending = null;
    this.actionConfirmTimer = 0;
    this.actionConfirmText = '';
  }

  private createInitialProps(): Record<PropType, RunPropState> {
    return {
      hammer: { freeLeft: AD_CONFIG.props.hammer.initialFreePerRun, adUsed: 0 },
      rainbow: { freeLeft: AD_CONFIG.props.rainbow.initialFreePerRun, adUsed: 0 },
      shake: { freeLeft: AD_CONFIG.props.shake.initialFreePerRun, adUsed: 0 },
      undo: { freeLeft: AD_CONFIG.props.undo.initialFreePerRun, adUsed: 0 },
    };
  }

  public startNewRun(trackEvent = true, clearSnapshot = true): void {
    this.runId += 1;
    this.wasPhysicsActive = false;
    if (this.gameOverInterstitialTimer !== null) {
      clearTimeout(this.gameOverInterstitialTimer);
      this.gameOverInterstitialTimer = null;
    }
    if (clearSnapshot) {
      this.store.clearRunSnapshot();
    }
    this.pendingResumeSnapshot = null;
    this.phase = 'playing';
    this.pendingPropModal = null;
    this.fruits = [];
    this.particles = [];
    this.floatingTexts = [];
    this.lastSnapshot = null;

    this.score = 0;
    this.displayScore = 0;
    this.isNewBest = false;
    this.maxLevelReached = 0;
    this.watermelonsMerged = 0;
    this.runCoinsEarned = 0;
    this.doubleCoinsClaimed = false;

    this.aimX = VIRTUAL_W * 0.5;
    this.isDraggingDrop = false;
    this.cancelDropHover = false;
    this.cancelReboundTimer = 0;
    this.undoConfirmPending = false;
    this.undoConfirmTimer = 0;
    this.pendingRevive = false;
    this.clearActionConfirm();
    this.rainbowActivateTimer = 0;
    this.dropCooldown = 0;
    this.currentLevel = this.rollNextDropLevel();
    this.currentIsRainbow = false;
    this.nextLevel = this.rollNextDropLevel();
    this.runDropsCount = 0;
    this.needsLandingSnapshot = false;

    this.comboCount = 0;
    this.comboTimer = 0;
    this.dangerTimer = 0;
    this.dangerTickPulse = 0;
    this.lastWarningBeepSec = 0;
    this.reviveSafeTimer = 0;
    this.reviveSweepTimer = 0;
    this.revivePreviewClearCount = 0;
    this.revivesUsed = 0;
    this.hitstopTimer = 0;
    this.blitzTimeLeft = GAME_MODES[this.mode].blitzSeconds;
    this.blitzOvertimeUsed = 0;
    this.reviveReason = 'overflow';
    this.activeBannerTimer = 0;
    this.activeBannerText = '';
    this.bannerQueue = [];
    this.tutorialStep = this.store.getData().hasCompletedTutorial ? 4 : 0;
    this.tutorialStep2Timer = 0;
    this.props = this.createInitialProps();

    if (trackEvent) {
      this.adManager.track('game_start', {
        theme: this.store.getData().activeTheme,
        mode: this.mode,
      });
    }
  }

  private getActiveThemeShopPage(): number {
    const active = this.store.getData().activeTheme;
    const idx = THEME_LIST.findIndex((t) => t.id === active);
    return Math.max(0, Math.floor(Math.max(0, idx) / 3));
  }

  private enqueueBanner(text: string, accent: 'gold' | 'emerald', duration = 2.6): void {
    if (this.activeBannerTimer <= 0 && this.bannerQueue.length === 0) {
      this.activeBannerText = text;
      this.activeBannerAccent = accent;
      this.activeBannerDuration = duration;
      this.activeBannerTimer = duration;
      return;
    }
    if (this.bannerQueue.length < 4) {
      this.bannerQueue.push({ text, accent, duration });
    }
  }

  private switchMode(nextMode: GameMode): void {
    this.mode = nextMode;
    this.renderer.resetLayerCaches(this.store.getData().activeTheme);
    this.startNewRun(true, true);
    this.showToast(`✨ 已切换至【${GAME_MODES[nextMode].label}】`);
  }

  private rollNextDropLevel(): number {
    const r = Math.random();
    if (this.score < 80) {
      if (r < 0.45) return 0;
      if (r < 0.8) return 1;
      return 2;
    }
    if (this.score < 280) {
      if (r < 0.3) return 0;
      if (r < 0.58) return 1;
      if (r < 0.84) return 2;
      return 3;
    }
    if (r < 0.24) return 0;
    if (r < 0.48) return 1;
    if (r < 0.72) return 2;
    if (r < 0.9) return 3;
    return 4;
  }

  private toVirtual(clientX: number, clientY: number): { x: number; y: number } {
    return {
      x: (clientX - this.transform.offsetX) / this.transform.scale,
      y: (clientY - this.transform.offsetY) / this.transform.scale,
    };
  }

  private clampAimX(vx: number): number {
    const r = this.currentIsRainbow ? 25 : TIER_RADII[this.currentLevel];
    return Math.max(JAR_RECT.left + r + 2, Math.min(JAR_RECT.right - r - 2, vx));
  }

  private hitTestButton(vx: number, vy: number): string | null {
    const buttons = this.renderer.getButtons();
    // 反向遍历确保上层按钮优先响应
    for (let i = buttons.length - 1; i >= 0; i--) {
      const b = buttons[i];
      if (vx >= b.x && vx <= b.x + b.w && vy >= b.y && vy <= b.y + b.h) {
        return b.disabled ? '__DISABLED__' : b.id;
      }
    }
    return null;
  }

  private onPointerDown(clientX: number, clientY: number): void {
    if (this.adManager.isBusy()) return;
    const { x, y } = this.toVirtual(clientX, clientY);

    // 1. 优先判定按钮点击
    const btnId = this.hitTestButton(x, y);
    if (btnId) {
      if (btnId !== '__DISABLED__') {
        this.adapter.playSound('button');
        this.handleButtonClick(btnId);
      }
      return;
    }

    // 若正处于操作确认态或撤回二次确认态，点击容器或空白处先取消确认，避免误投球
    if ((this.actionConfirmPending || this.undoConfirmPending) && this.phase === 'playing') {
      this.clearActionConfirm();
      this.undoConfirmPending = false;
      this.undoConfirmTimer = 0;
      return;
    }

    // 2. 锤子模式：点选容器内任意水果直接消除
    if (this.phase === 'hammer_target') {
      const hit = this.findFruitAt(x, y);
      if (hit) {
        this.executeHammerOnFruit(hit);
      }
      return;
    }

    // 3. 正常游戏模式：容器及投放区任意高度按下均可平滑拖动瞄准，防止手指遮挡顶部视野
    if (this.phase === 'playing') {
      if (y >= AIM_ZONE_MIN_Y && y <= JAR_RECT.bottom + 14 && x >= 0 && x <= VIRTUAL_W) {
        this.isDraggingDrop = true;
        this.cancelDropHover = false;
        this.cancelReboundTimer = 0;
        this.aimX = this.clampAimX(x);
      }
    }
  }

  private onPointerMove(clientX: number, clientY: number): void {
    if (this.adManager.isBusy() || this.phase !== 'playing') return;
    const { x, y } = this.toVirtual(clientX, clientY);
    if (this.isDraggingDrop) {
      this.aimX = this.clampAimX(x);
      this.cancelDropHover = y < CANCEL_DROP_Y;
    } else {
      this.cancelDropHover = false;
      if (y >= AIM_ZONE_MIN_Y && y <= JAR_RECT.bottom) {
        this.aimX = this.clampAimX(x);
      }
    }
  }

  private onPointerUp(clientX: number, clientY: number): void {
    const wasDragging = this.isDraggingDrop;
    this.isDraggingDrop = false;
    this.cancelDropHover = false;
    if (this.adManager.isBusy() || !wasDragging) return;
    if (this.phase !== 'playing') return;

    const { x, y } = this.toVirtual(clientX, clientY);
    if (y < CANCEL_DROP_Y) {
      this.cancelReboundTimer = CANCEL_REBOUND_SEC;
      this.adapter.playSound('button');
      this.showToast('⬆️ 已取消本次投放');
      return;
    }
    this.aimX = this.clampAimX(x);
    this.tryDropCurrentFruit();
  }

  private computeLandingPreviewY(): number | null {
    if (this.phase !== 'playing' || this.dropCooldown > 0 || this.cancelDropHover) {
      return null;
    }
    const r = this.currentIsRainbow ? 25 : TIER_RADII[this.currentLevel];
    let minContactY = JAR_RECT.bottom - r;

    for (let i = 0; i < this.fruits.length; i++) {
      const f = this.fruits[i];
      const dx = this.aimX - f.x;
      const sumR = r + f.radius;
      if (Math.abs(dx) < sumR) {
        const dy = Math.sqrt(sumR * sumR - dx * dx);
        const contactY = f.y - dy;
        if (contactY < minContactY) {
          minContactY = contactY;
        }
      }
    }

    return Math.max(DROPPER_Y + r * 0.5, minContactY);
  }

  private tryDropCurrentFruit(): void {
    if (this.dropCooldown > 0) return;

    // 投放前记录快照（用于「撤回」道具精准回退）
    this.saveUndoSnapshot();

    const fruit = this.physics.createFruit(this.currentLevel, this.aimX, DROPPER_Y, {
      isRainbow: this.currentIsRainbow,
      vy: 60,
      initialScale: 0.92,
    });
    this.fruits.push(fruit);

    this.adapter.playSound('drop');
    this.adapter.vibrate('light');

    this.runDropsCount += 1;
    if (this.tutorialStep === 0) {
      this.tutorialStep = 1;
    } else if (this.tutorialStep === 2) {
      this.enterTutorialStep3();
    }

    if (!this.currentIsRainbow && this.currentLevel <= 3) {
      const activeTheme = this.store.getData().activeTheme;
      const disc = this.store.recordDiscovery(activeTheme, this.currentLevel);
      if (disc.isNew && this.lastSnapshot) {
        this.lastSnapshot.stepDiscovered.push({
          themeId: activeTheme,
          level: this.currentLevel,
        });
      }
    }

    this.dropCooldown = GAME_MODES[this.mode].dropCooldown;
    this.currentIsRainbow = false;
    this.rainbowActivateTimer = 0;
    this.undoConfirmPending = false;
    this.undoConfirmTimer = 0;
    this.clearActionConfirm();
    this.currentLevel = this.nextLevel;
    this.nextLevel = this.rollNextDropLevel();
    this.aimX = this.clampAimX(this.aimX);

    this.needsLandingSnapshot = true;
    this.persistRunSnapshot(false);
  }

  private saveUndoSnapshot(): void {
    const save = this.store.getData();
    const theme = THEMES[save.activeTheme];
    const droppedLabel = this.currentIsRainbow
      ? '万能彩球'
      : theme.items[Math.max(0, Math.min(10, this.currentLevel))].name;
    this.lastSnapshot = {
      fruits: this.fruits.map((f) => ({
        id: f.id,
        level: f.level,
        isRainbow: f.isRainbow,
        x: f.x,
        y: f.y,
        vx: f.vx,
        vy: f.vy,
        angle: f.angle,
        angularVel: f.angularVel,
        age: f.age,
        hasCollided: f.hasCollided,
      })),
      score: this.score,
      maxLevelReached: this.maxLevelReached,
      currentLevel: this.currentLevel,
      currentIsRainbow: this.currentIsRainbow,
      nextLevel: this.nextLevel,
      comboCount: this.comboCount,
      comboTimer: this.comboTimer,
      dangerTimer: this.dangerTimer,
      watermelonsMerged: this.watermelonsMerged,
      droppedLevel: this.currentLevel,
      droppedIsRainbow: this.currentIsRainbow,
      droppedLabel,
      prevModeBestScore: save.bestScoreByMode[this.mode] ?? 0,
      prevBestScore: save.bestScore,
      prevIsNewBest: this.isNewBest,
      stepCoinsEarned: 0,
      stepWatermelonsEarned: 0,
      stepDiscovered: [],
    };
  }

  private findFruitAt(vx: number, vy: number): FruitBody | null {
    let best: FruitBody | null = null;
    let bestDist = Infinity;
    for (const f of this.fruits) {
      const dx = vx - f.x;
      const dy = vy - f.y;
      const d = Math.sqrt(dx * dx + dy * dy);
      if (d <= f.radius + 8 && d < bestDist) {
        best = f;
        bestDist = d;
      }
    }
    return best;
  }

  private handleButtonClick(id: string): void {
    if (
      id !== 'prop_undo' &&
      id !== 'undo_confirm_ok' &&
      id !== 'undo_confirm_cancel' &&
      this.undoConfirmPending
    ) {
      this.undoConfirmPending = false;
      this.undoConfirmTimer = 0;
    }

    if (
      id !== 'action_confirm_ok' &&
      id !== 'action_confirm_cancel' &&
      id !== 'hud_restart' &&
      id !== 'mode_classic' &&
      id !== 'mode_blitz' &&
      id !== 'mode_bouncy' &&
      this.actionConfirmPending
    ) {
      this.clearActionConfirm();
    }

    // 撤回二次确认浮动条按钮
    if (id === 'undo_confirm_ok') {
      this.undoConfirmPending = true;
      this.onClickPropButton('undo');
      return;
    }
    if (id === 'undo_confirm_cancel') {
      this.undoConfirmPending = false;
      this.undoConfirmTimer = 0;
      this.showToast('↩️ 已取消撤回');
      return;
    }

    // 重开 / 切换模式二次确认浮动条按钮
    if (id === 'action_confirm_ok') {
      const pending = this.actionConfirmPending;
      this.clearActionConfirm();
      if (!pending) return;
      if (pending.kind === 'restart') {
        this.startNewRun(true);
        this.showToast('🔄 已开始新的一局');
      } else if (pending.kind === 'switch_mode') {
        this.switchMode(pending.mode);
      }
      return;
    }
    if (id === 'action_confirm_cancel') {
      this.clearActionConfirm();
      this.showToast('已取消操作');
      return;
    }

    // 顶部 HUD
    if (id === 'hud_mute') {
      const nextMuted = !this.store.getData().muted;
      this.store.setMuted(nextMuted);
      this.showToast(nextMuted ? '🔇 音效已静音' : '🔊 音效已开启');
      return;
    }
    if (id === 'hud_restart') {
      if ((this.fruits.length > 0 || this.currentIsRainbow) && this.phase === 'playing') {
        if (this.actionConfirmPending?.kind === 'restart') {
          this.clearActionConfirm();
          this.startNewRun(true);
          this.showToast('🔄 已开始新的一局');
        } else {
          this.undoConfirmPending = false;
          this.undoConfirmTimer = 0;
          this.actionConfirmPending = { kind: 'restart' };
          this.actionConfirmTimer = 5.0;
          this.actionConfirmText = '🔄 放弃当前对局并重新开始？';
        }
        return;
      }
      this.clearActionConfirm();
      this.startNewRun(true);
      this.showToast('🔄 已开始新的一局');
      return;
    }
    if (id === 'hud_skin') {
      this.shopReturnPhase = 'playing';
      this.shopPage = this.getActiveThemeShopPage();
      this.phase = 'skin_shop';
      return;
    }

    // 新手引导跳过
    if (id === 'tutorial_skip') {
      this.completeTutorial();
      this.showToast('✅ 已跳过新手引导');
      return;
    }

    // 锤子模式取消（不扣除已持有的锤子次数）
    if (id === 'hammer_cancel') {
      this.phase = 'playing';
      this.showToast('🔨 已取消敲除，道具次数未消耗');
      return;
    }

    // 断点续局选择弹窗
    if (id === 'resume_continue') {
      if (this.pendingResumeSnapshot) {
        this.restoreRunSnapshot(this.pendingResumeSnapshot);
      } else {
        this.phase = 'playing';
      }
      return;
    }
    if (id === 'resume_new_game') {
      if (this.pendingResumeSnapshot?.mode && this.pendingResumeSnapshot.mode !== this.mode) {
        this.mode = this.pendingResumeSnapshot.mode;
        this.renderer.resetLayerCaches(this.store.getData().activeTheme);
      }
      this.startNewRun(true, true);
      this.showToast(`🔄 已开始【${GAME_MODES[this.mode].label}】新对局`);
      return;
    }

    // 通用关闭模态窗
    if (id === 'modal_close') {
      if (this.phase === 'skin_shop') {
        this.phase = this.shopReturnPhase;
      } else if (this.phase === 'prop_modal') {
        this.pendingPropModal = null;
        this.phase = 'playing';
      }
      return;
    }

    // 底部 4 大道具栏
    if (id.startsWith('prop_') && !id.startsWith('prop_modal_')) {
      const propId = id.replace('prop_', '') as PropType;
      this.onClickPropButton(propId);
      return;
    }

    // 道具获取弹窗
    if (id === 'prop_modal_ad' && this.pendingPropModal) {
      void this.acquirePropViaAd(this.pendingPropModal);
      return;
    }
    if (id === 'prop_modal_coin' && this.pendingPropModal) {
      this.acquirePropViaCoins(this.pendingPropModal);
      return;
    }

    // 复活弹窗
    if (id === 'revive_watch_ad') {
      void this.handleReviveWatchAd();
      return;
    }
    if (id === 'revive_give_up') {
      this.enterGameOver();
      return;
    }

    // 结算弹窗
    if (id === 'gameover_double_coins') {
      void this.handleDoubleCoinsAd();
      return;
    }
    if (id === 'gameover_restart') {
      this.startNewRun(true);
      return;
    }
    if (id === 'gameover_share') {
      void this.handleShareScore();
      return;
    }
    if (id === 'mode_classic' || id === 'mode_blitz' || id === 'mode_bouncy') {
      const targetMode = id.replace('mode_', '') as GameMode;
      if (targetMode === this.mode) {
        this.clearActionConfirm();
        return;
      }
      if ((this.fruits.length > 0 || this.currentIsRainbow) && this.phase === 'playing') {
        if (
          this.actionConfirmPending?.kind === 'switch_mode' &&
          this.actionConfirmPending.mode === targetMode
        ) {
          this.clearActionConfirm();
          this.switchMode(targetMode);
        } else {
          this.undoConfirmPending = false;
          this.undoConfirmTimer = 0;
          this.actionConfirmPending = { kind: 'switch_mode', mode: targetMode };
          this.actionConfirmTimer = 5.0;
          this.actionConfirmText = `✨ 放弃当前对局并切换【${GAME_MODES[targetMode].label}】？`;
        }
        return;
      }
      this.clearActionConfirm();
      this.switchMode(targetMode);
      return;
    }

    if (id === 'gameover_open_shop') {
      this.shopReturnPhase = 'game_over';
      this.shopPage = this.getActiveThemeShopPage();
      this.phase = 'skin_shop';
      return;
    }

    // 皮肤商店操作
    if (id === 'skin_shop_prev') {
      this.shopPage = Math.max(0, this.shopPage - 1);
      return;
    }
    if (id === 'skin_shop_next') {
      const maxPage = Math.max(0, Math.ceil(THEME_LIST.length / 3) - 1);
      this.shopPage = Math.min(maxPage, this.shopPage + 1);
      return;
    }
    if (id.startsWith('skin_select_')) {
      const tid = id.replace('skin_select_', '') as ThemeId;
      if (this.store.setActiveTheme(tid)) {
        this.renderer.resetLayerCaches(tid);
        this.adapter.playSound('unlock');
        this.showToast(`✨ 已切换主题：${THEMES[tid].name}`);
      }
      return;
    }
    if (id.startsWith('skin_ad_')) {
      const tid = id.replace('skin_ad_', '') as ThemeId;
      void this.handleUnlockSkinViaAd(tid);
      return;
    }
    if (id.startsWith('skin_buy_')) {
      const tid = id.replace('skin_buy_', '') as ThemeId;
      this.handleBuySkinWithCoins(tid);
      return;
    }
  }

  private onClickPropButton(propId: PropType): void {
    // 校验道具前置条件
    if (propId === 'hammer') {
      if (this.phase === 'hammer_target') {
        this.phase = 'playing';
        return;
      }
      if (this.fruits.length === 0) {
        this.showToast('场上还没有可消除的水果');
        return;
      }
    }
    if (propId === 'rainbow' && this.currentIsRainbow) {
      this.showToast('🌈 当前已经装填了万能彩球！');
      return;
    }
    if (propId === 'shake' && this.fruits.length === 0) {
      this.showToast('场上还没有可摇晃的水果');
      return;
    }
    if (propId === 'undo') {
      if (!this.lastSnapshot) {
        this.undoConfirmPending = false;
        this.undoConfirmTimer = 0;
        this.showToast('暂无可撤回的上一步');
        return;
      }
      if (!this.undoConfirmPending) {
        this.undoConfirmPending = true;
        this.undoConfirmTimer = 6.0;
        return;
      }
      this.undoConfirmPending = false;
      this.undoConfirmTimer = 0;
    }

    const pState = this.props[propId];
    if (pState.freeLeft > 0) {
      if (propId === 'hammer') {
        // 锤子进入选目标模式，实际砸碎时才扣除 freeLeft
        this.phase = 'hammer_target';
        if (this.tutorialStep === 3) this.completeTutorial();
      } else {
        pState.freeLeft -= 1;
        if (!this.activateInstantProp(propId)) {
          pState.freeLeft += 1;
          return;
        }
        if (this.tutorialStep === 3) this.completeTutorial();
      }
      return;
    }

    // 免费次数用尽 -> 弹出商业化获取弹窗（🎬 看视频免费 / 🪙 金币兑换）
    this.pendingPropModal = propId;
    this.phase = 'prop_modal';
  }

  private async acquirePropViaAd(propId: PropType): Promise<void> {
    if (propId === 'rainbow' && this.currentIsRainbow) {
      this.pendingPropModal = null;
      this.phase = 'playing';
      this.showToast('🌈 当前已经装填了万能彩球！');
      return;
    }

    const rule = AD_CONFIG.props[propId];
    const pState = this.props[propId];
    if (pState.adUsed >= rule.maxAdUsesPerRun) {
      this.showToast('本局该道具的视频免费次数已达上限');
      return;
    }

    const reqRunId = this.runId;
    const scene = `prop_${propId}` as RewardedAdScene;
    const res = await this.adManager.showRewardedVideo(scene, `免费使用【${rule.label}】1 次`);
    if (
      !this.isRunning ||
      this.runId !== reqRunId ||
      this.phase !== 'prop_modal' ||
      this.pendingPropModal !== propId
    ) {
      return;
    }
    if (!res.rewarded) {
      this.showAdFailureToast(res, '完整观看视频即可免费领取道具');
      return;
    }
    if (propId === 'rainbow' && this.currentIsRainbow) {
      this.pendingPropModal = null;
      this.phase = 'playing';
      this.showToast('🌈 当前已经装填了万能彩球！');
      return;
    }
    if (pState.adUsed >= rule.maxAdUsesPerRun) {
      this.pendingPropModal = null;
      this.phase = 'playing';
      this.showToast('本局该道具的视频免费次数已达上限');
      return;
    }

    pState.adUsed += 1;
    this.pendingPropModal = null;
    if (this.tutorialStep === 3) this.completeTutorial();
    this.adManager.track('prop_used', { prop: propId, source: 'rewarded_ad' });

    if (propId === 'hammer') {
      pState.freeLeft += 1;
      this.phase = 'hammer_target';
      this.persistRunSnapshot(false);
      this.showToast('🔨 锤子已就绪！点击任意水果消除');
    } else {
      this.phase = 'playing';
      this.activateInstantProp(propId);
    }
  }

  private undoAvailableCoins(): number {
    return Math.max(0, this.store.getData().coins - (this.lastSnapshot?.stepCoinsEarned ?? 0));
  }

  private acquirePropViaCoins(propId: PropType): void {
    if (propId === 'rainbow' && this.currentIsRainbow) {
      this.pendingPropModal = null;
      this.phase = 'playing';
      this.showToast('🌈 当前已经装填了万能彩球！');
      return;
    }

    const rule = AD_CONFIG.props[propId];
    if (propId === 'undo' && this.undoAvailableCoins() < rule.coinCost) {
      this.showToast('撤回需使用本步奖励以外的金币');
      return;
    }
    if (!this.store.spendCoins(rule.coinCost)) {
      this.showToast('金币不足，可以看视频免费使用哦！');
      return;
    }

    this.pendingPropModal = null;
    if (
      propId !== 'undo' &&
      this.lastSnapshot &&
      this.lastSnapshot.stepCoinsEarned > 0 &&
      this.store.getData().coins < this.lastSnapshot.stepCoinsEarned
    ) {
      // 仅当本次扣币已动用本步待回滚的临时奖励金币时，提交局面防止先花后撤
      this.lastSnapshot = null;
    }
    if (this.tutorialStep === 3) this.completeTutorial();
    this.adManager.track('prop_used', { prop: propId, source: 'coins' });

    if (propId === 'hammer') {
      this.props.hammer.freeLeft += 1;
      this.phase = 'hammer_target';
      this.persistRunSnapshot(false);
      this.showToast('🔨 锤子已就绪！点击任意水果消除');
    } else {
      this.phase = 'playing';
      this.activateInstantProp(propId);
    }
  }

  private activateInstantProp(propId: PropType): boolean {
    if (propId === 'rainbow') {
      if (this.currentIsRainbow) {
        this.showToast('🌈 当前已经装填了万能彩球！');
        return false;
      }
      this.currentIsRainbow = true;
      this.rainbowActivateTimer = 0.95;
      this.aimX = this.clampAimX(this.aimX);
      this.spawnBurstParticles(this.aimX, DROPPER_Y, '#C084FC', 28, 14);
      this.adapter.playSound('unlock');
      this.adapter.vibrate('medium');
      this.persistRunSnapshot(false);
      this.showToast('🌈 已变为万能彩球（碰谁升一级）');
      return true;
    }
    if (propId === 'shake') {
      this.physics.applyShakeImpulse(this.fruits);
      this.lastSnapshot = null;
      this.undoConfirmPending = false;
      this.undoConfirmTimer = 0;
      this.shakeVisualTimer = 0.5;
      this.adapter.playSound('shake');
      this.adapter.vibrate('heavy');
      this.persistRunSnapshot(false);
      this.showToast('📳 摇一摇！触发连锁滚动');
      return true;
    }
    if (propId === 'undo') {
      if (!this.lastSnapshot) return false;
      const snap = this.lastSnapshot;
      const preserveRainbow = this.currentIsRainbow;
      this.fruits = snap.fruits.map((sf) => {
        const b = this.physics.createFruit(sf.level, sf.x, sf.y, {
          isRainbow: sf.isRainbow,
          vx: sf.vx * 0.3,
          vy: sf.vy * 0.3,
          hasCollided: sf.hasCollided,
        });
        b.angle = sf.angle;
        b.angularVel = sf.angularVel * 0.3;
        b.age = sf.age;
        return b;
      });
      this.score = snap.score;
      this.displayScore = snap.score;
      this.isNewBest = snap.prevIsNewBest;
      this.maxLevelReached = snap.maxLevelReached;
      this.currentLevel = snap.currentLevel;
      if (preserveRainbow && snap.currentIsRainbow) this.props.rainbow.freeLeft += 1;
      this.currentIsRainbow = preserveRainbow || snap.currentIsRainbow;
      this.nextLevel = snap.nextLevel;
      this.comboCount = snap.comboCount;
      this.comboTimer = snap.comboTimer;
      this.watermelonsMerged = snap.watermelonsMerged;
      this.aimX = this.clampAimX(this.aimX);
      this.lastSnapshot = null;
      this.dangerTimer = Math.max(0, Math.min(DANGER_LIMIT_SEC, snap.dangerTimer));
      this.lastWarningBeepSec =
        this.dangerTimer >= 0.05
          ? 4 - Math.max(1, Math.ceil(DANGER_LIMIT_SEC - this.dangerTimer))
          : 0;

      if (
        snap.stepCoinsEarned > 0 ||
        snap.stepWatermelonsEarned > 0 ||
        snap.stepDiscovered.length > 0 ||
        this.store.getData().bestScoreByMode[this.mode] > snap.prevModeBestScore ||
        this.store.getData().bestScore > snap.prevBestScore
      ) {
        this.store.rollbackUndoRewards({
          mode: this.mode,
          coinsToDeduct: snap.stepCoinsEarned,
          watermelonsToDeduct: snap.stepWatermelonsEarned,
          prevModeBestScore: snap.prevModeBestScore,
          prevBestScore: snap.prevBestScore,
          discoveredToRevert: snap.stepDiscovered,
        });
        this.store.flush();
      }

      this.adapter.playSound('undo');
      this.adapter.vibrate('light');
      this.persistRunSnapshot(true);
      if (snap.stepCoinsEarned > 0) {
        this.showToast(`↩️ 已撤回并回退本步奖励 ${snap.stepCoinsEarned} 金币`);
      } else if (preserveRainbow && !snap.currentIsRainbow) {
        this.showToast('↩️ 已撤回，并为您保留已装填的万能彩球');
      } else {
        this.showToast('↩️ 已撤回上一次投放');
      }
      return true;
    }
    return false;
  }

  private executeHammerOnFruit(target: FruitBody): void {
    const idx = this.fruits.indexOf(target);
    if (idx === -1) return;

    this.props.hammer.freeLeft = Math.max(0, this.props.hammer.freeLeft - 1);
    this.fruits.splice(idx, 1);
    this.lastSnapshot = null;
    this.undoConfirmPending = false;
    this.undoConfirmTimer = 0;
    this.phase = 'playing';
    this.dangerTimer = 0;

    const theme = THEMES[this.store.getData().activeTheme];
    const color = target.isRainbow
      ? '#C084FC'
      : theme.items[Math.max(0, Math.min(10, target.level))].baseColor;
    this.spawnBurstParticles(target.x, target.y, color, target.radius, 18);
    this.spawnFloatingText('🔨 消除!', target.x, target.y, '#EF4444', '#FFFFFF', 18);
    this.shakeVisualTimer = 0.22;
    this.adapter.playSound('hammer');
    this.adapter.vibrate('heavy');
    this.persistRunSnapshot(false);
  }

  private getReviveClearCandidates(): FruitBody[] {
    const clearCutoffY = JAR_RECT.top + JAR_RECT.height * AD_CONFIG.revive.clearTopRatio;
    const selectedIds = new Set<number>();
    const candidates: FruitBody[] = [];

    for (const f of this.fruits) {
      if (f.y - f.radius < clearCutoffY) {
        selectedIds.add(f.id);
        candidates.push(f);
      }
    }

    // 若顶部水果较少，则从最高处补足至至少清除约 42% 水果
    const minRemoveCount = Math.max(3, Math.ceil(this.fruits.length * 0.42));
    if (candidates.length < minRemoveCount) {
      const sortedByTop = [...this.fruits].sort((a, b) => a.y - a.radius - (b.y - b.radius));
      for (let i = 0; i < sortedByTop.length && candidates.length < minRemoveCount; i++) {
        const f = sortedByTop[i];
        if (!selectedIds.has(f.id)) {
          selectedIds.add(f.id);
          candidates.push(f);
        }
      }
    }

    return candidates;
  }

  private async handleReviveWatchAd(): Promise<void> {
    const reqRunId = this.runId;
    const reqReason = this.reviveReason;

    if (reqReason === 'time_up') {
      if (this.blitzOvertimeUsed >= AD_CONFIG.blitz.maxOvertimePerRun) {
        this.enterGameOver();
        return;
      }
      const res = await this.adManager.showRewardedVideo(
        'blitz_overtime',
        `极速模式加时 +${AD_CONFIG.blitz.overtimeSeconds} 秒继续冲刺`,
      );
      if (
        !this.isRunning ||
        this.runId !== reqRunId ||
        this.phase !== 'revive_prompt' ||
        this.reviveReason !== reqReason
      ) {
        return;
      }
      if (!res.rewarded) {
        this.showAdFailureToast(res, '未完整观看视频，暂未获得加时');
        return;
      }
      if (this.blitzOvertimeUsed >= AD_CONFIG.blitz.maxOvertimePerRun) {
        this.enterGameOver();
        return;
      }
      this.performBlitzOvertime();
      return;
    }

    if (this.revivesUsed >= AD_CONFIG.revive.maxPerRun) {
      this.enterGameOver();
      return;
    }

    const clearPreview = this.revivePreviewClearCount || this.getReviveClearCandidates().length;
    const res = await this.adManager.showRewardedVideo(
      'revive',
      `立即清除 ${clearPreview} 个危险水果 + ${AD_CONFIG.revive.safeSeconds}秒护盾`,
    );
    if (
      !this.isRunning ||
      this.runId !== reqRunId ||
      this.phase !== 'revive_prompt' ||
      this.reviveReason !== reqReason
    ) {
      return;
    }
    if (!res.rewarded) {
      this.showAdFailureToast(res, '未完整观看视频，暂未复活');
      return;
    }
    if (this.revivesUsed >= AD_CONFIG.revive.maxPerRun) {
      this.enterGameOver();
      return;
    }

    this.performRevive();
  }

  private performBlitzOvertime(): void {
    this.blitzOvertimeUsed += 1;
    this.adManager.track('revive_used', {
      reason: 'time_up',
      mode: this.mode,
      overtimeIndex: this.blitzOvertimeUsed,
      score: this.score,
    });
    this.blitzTimeLeft = AD_CONFIG.blitz.overtimeSeconds;
    this.dangerTimer = 0;
    this.dangerTickPulse = 0;
    this.lastWarningBeepSec = 0;
    this.flashColor = '#38BDF8';
    this.flashAlpha = 0.45;
    this.shakeVisualTimer = 0.18;
    this.pendingRevive = false;
    this.phase = 'playing';
    this.adapter.playSound('revive');
    this.adapter.vibrate('heavy');
    this.persistRunSnapshot(true);
    this.showToast(`⏱️ 加时成功！获得 +${AD_CONFIG.blitz.overtimeSeconds} 秒冲刺时间`);
  }

  private performRevive(): void {
    this.revivesUsed += 1;
    this.adManager.track('revive_used', {
      reviveIndex: this.revivesUsed,
      score: this.score,
    });

    const theme = THEMES[this.store.getData().activeTheme];
    const candidates = this.getReviveClearCandidates();
    const toRemove = new Set<number>();
    for (const f of candidates) {
      toRemove.add(f.id);
    }

    let bonusScore = 0;
    const remaining: FruitBody[] = [];
    for (const f of this.fruits) {
      if (toRemove.has(f.id)) {
        const color = f.isRainbow
          ? '#FDE047'
          : theme.items[Math.max(0, Math.min(10, f.level))].baseColor;
        bonusScore += f.isRainbow ? 20 : TIER_SCORES[Math.max(0, Math.min(10, f.level))];
        this.spawnBurstParticles(f.x, f.y, color, f.radius, 14);
      } else {
        f.inDanger = false;
        remaining.push(f);
      }
    }
    this.fruits = remaining;

    if (bonusScore > 0) {
      this.addScore(bonusScore);
      this.spawnFloatingText(`⚡ 复活爆破 +${bonusScore}`, VIRTUAL_W * 0.5, DANGER_Y + 40, '#F59E0B', '#FFFFFF', 22);
    }

    this.lastSnapshot = null;
    this.dangerTimer = 0;
    this.dangerTickPulse = 0;
    this.lastWarningBeepSec = 0;
    this.revivePreviewClearCount = 0;
    this.reviveSafeTimer = AD_CONFIG.revive.safeSeconds;
    this.reviveSweepTimer = 0.65;
    this.flashColor = '#FEF08A';
    this.flashAlpha = 0.65;
    this.shakeVisualTimer = 0.25;
    this.pendingRevive = false;
    this.phase = 'playing';
    this.adapter.playSound('revive');
    this.adapter.vibrate('heavy');
    this.persistRunSnapshot(true);
    this.showToast(`✨ 复活成功！已清除 ${toRemove.size} 个危险水果`);
  }

  private enterGameOver(): void {
    this.phase = 'game_over';
    this.pendingRevive = false;
    this.dangerTimer = 0;
    this.undoConfirmPending = false;
    this.undoConfirmTimer = 0;
    this.clearActionConfirm();
    this.runCoinsEarned = Math.max(15, Math.floor(this.score / 25));
    this.doubleCoinsClaimed = false;

    this.store.clearRunSnapshot();
    this.store.addCoins(this.runCoinsEarned);
    this.store.recordGameComplete();
    this.store.flush();
    this.adapter.playSound('gameover');

    this.adManager.track('game_over', {
      score: this.score,
      bestScore: this.store.getData().bestScoreByMode[this.mode] ?? this.store.getData().bestScore,
      mode: this.mode,
      revivesUsed: this.revivesUsed,
      maxLevel: this.maxLevelReached,
      watermelonsMerged: this.watermelonsMerged,
    });

    // 延迟少许尝试触发符合频控的局间插屏广告
    if (this.gameOverInterstitialTimer !== null) {
      clearTimeout(this.gameOverInterstitialTimer);
    }
    this.gameOverInterstitialTimer = setTimeout(() => {
      this.gameOverInterstitialTimer = null;
      if (this.isRunning && this.phase === 'game_over') {
        void this.adManager.maybeShowGameOverInterstitial();
      }
    }, 450);
  }

  private async handleDoubleCoinsAd(): Promise<void> {
    if (this.doubleCoinsClaimed || this.phase !== 'game_over') return;
    const reqRunId = this.runId;
    const res = await this.adManager.showRewardedVideo(
      'double_coins',
      `额外领取 +${this.runCoinsEarned} 金币（双倍结算）`,
    );
    if (
      !this.isRunning ||
      this.runId !== reqRunId ||
      this.phase !== 'game_over' ||
      this.doubleCoinsClaimed
    ) {
      return;
    }
    if (!res.rewarded) {
      this.showAdFailureToast(res, '完整观看视频才能领取双倍金币哦');
      return;
    }

    this.doubleCoinsClaimed = true;
    this.store.addCoins(this.runCoinsEarned);
    this.store.flush();
    this.adapter.playSound('coin');
    this.adapter.vibrate('medium');
    this.spawnConfetti(VIRTUAL_W * 0.5, 360, 26);
    this.showToast(`🎉 额外领取 +${this.runCoinsEarned} 金币！`);
  }

  private async handleUnlockSkinViaAd(themeId: ThemeId): Promise<void> {
    if (this.store.getData().unlockedThemes.includes(themeId)) {
      return;
    }
    const reqRunId = this.runId;
    const theme = THEMES[themeId];
    const currentProg = this.store.getData().themeAdProgress[themeId] || 0;
    const res = await this.adManager.showRewardedVideo(
      'unlock_skin',
      `解锁【${theme.name}】主题进度 (${currentProg + 1}/${theme.unlockAdsRequired})`,
    );
    if (!this.isRunning || this.runId !== reqRunId || this.phase !== 'skin_shop') {
      return;
    }
    if (this.store.getData().unlockedThemes.includes(themeId)) {
      return;
    }
    if (!res.rewarded) {
      this.showAdFailureToast(res, '完整观看视频可累计皮肤解锁进度');
      return;
    }

    const result = this.store.incrementThemeAdProgress(themeId, theme.unlockAdsRequired);
    this.store.flush();
    if (result.unlocked) {
      this.renderer.resetLayerCaches(this.store.getData().activeTheme);
      this.adapter.playSound('unlock');
      this.adapter.vibrate('heavy');
      this.spawnConfetti(VIRTUAL_W * 0.5, 340, 32);
      this.adManager.track('skin_unlocked', { theme: themeId, source: 'rewarded_ad' });
      this.skinUnlockBannerName = theme.name;
      this.skinUnlockBannerTimer = 2.2;
    } else {
      this.adapter.playSound('coin');
      const remainAds = Math.max(1, theme.unlockAdsRequired - result.progress);
      this.showToast(
        `🎬 解锁进度 +1（${result.progress}/${theme.unlockAdsRequired}），再看 ${remainAds} 次即可解锁！`,
      );
    }
  }

  private handleBuySkinWithCoins(themeId: ThemeId): void {
    const theme = THEMES[themeId];
    const currentCoins = this.store.getData().coins;
    if (currentCoins < theme.unlockCoins || !this.store.spendCoins(theme.unlockCoins)) {
      const deficit = Math.max(1, theme.unlockCoins - currentCoins);
      this.showToast(`🪙 还差 ${deficit} 金币，看广告也可免费解锁！`);
      return;
    }
    this.lastSnapshot = null;
    this.store.unlockTheme(themeId);
    this.store.flush();
    this.renderer.resetLayerCaches(this.store.getData().activeTheme);
    this.adapter.playSound('unlock');
    this.adapter.vibrate('heavy');
    this.spawnConfetti(VIRTUAL_W * 0.5, 340, 30);
    this.adManager.track('skin_unlocked', { theme: themeId, source: 'coins' });
    this.skinUnlockBannerName = theme.name;
    this.skinUnlockBannerTimer = 2.2;
  }

  private async handleShareScore(): Promise<void> {
    const reqRunId = this.runId;
    const shareScore = this.score;
    const shareMode = this.mode;
    const ok = await this.adapter.shareGame('元气大西瓜', shareScore, GAME_MODES[shareMode].label);
    if (!this.isRunning || this.runId !== reqRunId) return;
    this.adManager.track('share_click', { score: shareScore, mode: shareMode, shared: ok });
    if (this.adapter.platform === 'web') {
      if (ok) {
        this.showToast('📋 战绩文案已复制，快发给好友吧！');
      }
    } else if (!ok) {
      this.showToast('📤 可点击右上角菜单转发给好友');
    }
  }

  private addScore(points: number): void {
    this.score += points;
    if (this.store.updateBestScore(this.score, this.mode)) {
      this.isNewBest = true;
    }
  }

  private showToast(msg: string): void {
    this.toastText = msg;
    this.toastTimer = 2.4;
  }

  private showAdFailureToast(res: RewardedAdResult, abandonedMsg: string): void {
    if (res.reason === 'abandoned') {
      this.showToast(res.message || abandonedMsg);
      return;
    }
    if (res.reason === 'busy') {
      this.showToast(res.message || '广告正在加载中，请稍候');
      return;
    }
    this.showToast('广告暂未准备好，请稍后再试');
  }

  private persistRunSnapshot(immediate: boolean): void {
    if (
      this.phase === 'game_over' ||
      this.phase === 'resume_prompt' ||
      (this.phase === 'skin_shop' && this.shopReturnPhase === 'game_over')
    ) {
      return;
    }
    const isUntouchedBlitz =
      this.mode === 'blitz' &&
      this.blitzTimeLeft >= GAME_MODES.blitz.blitzSeconds - 1 &&
      this.blitzOvertimeUsed === 0 &&
      !this.pendingRevive &&
      this.phase !== 'revive_prompt';
    if (
      this.fruits.length === 0 &&
      this.runDropsCount === 0 &&
      !this.currentIsRainbow &&
      (this.mode !== 'blitz' || isUntouchedBlitz)
    ) {
      this.store.clearRunSnapshot();
      return;
    }

    const isPendingRevive = this.phase === 'revive_prompt' || this.pendingRevive;
    const snap: PersistedRunSnapshot = {
      version: 1,
      savedAt: Date.now(),
      mode: this.mode,
      dangerTimer: this.dangerTimer,
      reviveSafeTimer: this.reviveSafeTimer,
      blitzTimeLeft: Math.round(this.blitzTimeLeft * 10) / 10,
      blitzOvertimeUsed: this.blitzOvertimeUsed,
      pendingRevive: isPendingRevive,
      reviveReason: isPendingRevive
        ? this.reviveReason === 'time_up'
          ? 'blitz_timeup'
          : 'overflow'
        : undefined,
      fruits: this.fruits.map((f) => ({
        level: f.level,
        isRainbow: f.isRainbow,
        x: Math.max(0, Math.min(VIRTUAL_W, Math.round(f.x * 10) / 10)),
        y: Math.max(0, Math.min(VIRTUAL_H, Math.round(f.y * 10) / 10)),
        radius: f.radius,
        angle: Math.round(f.angle * 100) / 100,
      })),
      score: this.score,
      currentLevel: this.currentLevel,
      currentIsRainbow: this.currentIsRainbow,
      nextLevel: this.nextLevel,
      maxLevelReached: this.maxLevelReached,
      revivesUsed: this.revivesUsed,
      watermelonsMerged: this.watermelonsMerged,
      runCoinsEarned: this.runCoinsEarned,
      dropsCount: this.runDropsCount,
      props: {
        hammer: { ...this.props.hammer },
        rainbow: { ...this.props.rainbow },
        shake: { ...this.props.shake },
        undo: { ...this.props.undo },
      },
    };
    this.store.saveRunSnapshot(snap, immediate);
  }

  private restoreRunSnapshot(snap: PersistedRunSnapshot): void {
    this.runId += 1;
    this.pendingResumeSnapshot = null;
    this.lastSnapshot = null;
    this.particles = [];
    this.floatingTexts = [];

    this.fruits = snap.fruits.map((sf) => {
      const rx = Math.max(
        JAR_RECT.left + sf.radius + 1,
        Math.min(JAR_RECT.right - sf.radius - 1, sf.x),
      );
      const ry = Math.max(JAR_RECT.top + 8, Math.min(JAR_RECT.bottom - sf.radius - 1, sf.y));
      const body = this.physics.createFruit(sf.level, rx, ry, {
        isRainbow: sf.isRainbow,
        vx: 0,
        vy: 0,
        hasCollided: true,
      });
      body.angle = sf.angle;
      body.angularVel = 0;
      body.age = 2.0;
      return body;
    });

    this.mode = snap.mode ?? 'classic';
    this.wasPhysicsActive = false;
    this.renderer.resetLayerCaches(this.store.getData().activeTheme);
    this.score = snap.score;
    this.displayScore = snap.score;
    const modeBest =
      this.store.getData().bestScoreByMode[this.mode] ?? this.store.getData().bestScore;
    this.isNewBest = snap.score > 0 && snap.score >= modeBest;
    this.maxLevelReached = snap.maxLevelReached;
    this.watermelonsMerged = snap.watermelonsMerged;
    this.runCoinsEarned = snap.runCoinsEarned;
    this.currentLevel = snap.currentLevel;
    this.currentIsRainbow = snap.currentIsRainbow;
    this.nextLevel = snap.nextLevel;
    this.revivesUsed = snap.revivesUsed;
    this.runDropsCount = snap.dropsCount;
    this.props = {
      hammer: { ...snap.props.hammer },
      rainbow: { ...snap.props.rainbow },
      shake: { ...snap.props.shake },
      undo: { ...snap.props.undo },
    };

    this.comboCount = 0;
    this.comboTimer = 0;
    this.dangerTimer = snap.dangerTimer;
    this.dangerTickPulse = 0;
    this.lastWarningBeepSec =
      snap.dangerTimer >= 0.05
        ? 4 - Math.max(1, Math.ceil(DANGER_LIMIT_SEC - snap.dangerTimer))
        : 0;
    this.reviveSafeTimer = snap.dangerTimer > 0 ? 0 : snap.reviveSafeTimer;
    this.reviveSweepTimer = 0;
    this.revivePreviewClearCount = 0;
    this.hitstopTimer = 0;
    this.blitzTimeLeft = this.mode === 'blitz' ? Math.max(0, snap.blitzTimeLeft) : 0;
    this.blitzOvertimeUsed = snap.blitzOvertimeUsed ?? 0;
    this.reviveReason = snap.reviveReason === 'blitz_timeup' ? 'time_up' : 'overflow';
    this.activeBannerTimer = 0;
    this.activeBannerText = '';
    this.bannerQueue = [];
    this.cancelReboundTimer = 0;
    this.undoConfirmPending = false;
    this.undoConfirmTimer = 0;
    this.pendingRevive = false;
    this.clearActionConfirm();
    this.rainbowActivateTimer = 0;
    this.dropCooldown = 0;
    this.aimX = this.clampAimX(VIRTUAL_W * 0.5);

    if (this.store.getData().hasCompletedTutorial) {
      this.tutorialStep = 4;
      this.tutorialStep2Timer = 0;
    } else if (snap.maxLevelReached > 0) {
      this.tutorialStep = 2;
      this.tutorialStep2Timer = 2.5;
    } else if (snap.dropsCount > 0) {
      this.tutorialStep = 1;
      this.tutorialStep2Timer = 0;
    } else {
      this.tutorialStep = 0;
      this.tutorialStep2Timer = 0;
    }

    if (this.mode === 'blitz' && this.blitzTimeLeft <= 0) {
      this.reviveSafeTimer = 0;
      this.onBlitzTimeUp(true);
      return;
    }

    if (snap.pendingRevive) {
      this.reviveSafeTimer = 0;
      if (snap.reviveReason === 'blitz_timeup') {
        this.onBlitzTimeUp(true);
      } else {
        this.onOverflowTriggered(true);
      }
      return;
    }

    this.phase = 'playing';
    this.showToast(`📂 已恢复【${GAME_MODES[this.mode].label}】进度`);
  }

  private completeTutorial(): void {
    if (this.tutorialStep >= 4) return;
    this.tutorialStep = 4;
    this.tutorialStep2Timer = 0;
    this.store.markTutorialCompleted();
    this.store.flush();
  }

  private enterTutorialStep3(): void {
    this.tutorialStep2Timer = 0;
    for (let i = 0; i < TUTORIAL_PROP_ORDER.length; i++) {
      if (this.props[TUTORIAL_PROP_ORDER[i]].freeLeft > 0) {
        this.tutorialStep = 3;
        return;
      }
    }
    this.completeTutorial();
  }

  private getTutorialHighlightProp(): PropType | null {
    if (this.tutorialStep !== 3) return null;
    for (let i = 0; i < TUTORIAL_PROP_ORDER.length; i++) {
      const p = TUTORIAL_PROP_ORDER[i];
      if (this.props[p].freeLeft <= 0) continue;
      if (p === 'rainbow' && !this.currentIsRainbow) return p;
      if ((p === 'hammer' || p === 'shake') && this.fruits.length > 0) return p;
      if (p === 'undo' && this.lastSnapshot !== null) return p;
    }
    for (let i = 0; i < TUTORIAL_PROP_ORDER.length; i++) {
      const p = TUTORIAL_PROP_ORDER[i];
      if (this.props[p].freeLeft > 0) return p;
    }
    return null;
  }

  private loop = (_timestamp?: number): void => {
    if (!this.isRunning) return;
    const now = getMonotonicNow();
    const prevTimestamp = this.lastTimestamp;
    const frameStart =
      prevTimestamp > 0 ? Math.max(prevTimestamp, this.adManager.getLastModalAdEndTime()) : 0;
    const rawDt = frameStart > 0 ? (now - frameStart) / 1000 : 1 / 60;
    this.lastTimestamp = now;
    const dt =
      !Number.isFinite(rawDt) || rawDt <= 0 || rawDt > 1
        ? 1 / 60
        : Math.min(0.05, Math.max(0.001, rawDt));
    const activeSeconds =
      !Number.isFinite(rawDt) || rawDt <= 0 ? 0 : rawDt > 1 ? dt : rawDt;

    try {
      if (!this.hidden) this.update(dt, activeSeconds);
      this.renderFrame();
    } catch (err) {
      console.error('[GameEngine] frame loop error:', err);
    } finally {
      if (this.isRunning) {
        this.rafId = this.adapter.requestFrame(this.loop);
      }
    }
  };

  private update(dt: number, activeSeconds: number): void {
    this.elapsed += dt;
    if (this.toastTimer > 0) this.toastTimer = Math.max(0, this.toastTimer - dt);
    if (this.flashAlpha > 0) this.flashAlpha = Math.max(0, this.flashAlpha - dt * 1.8);
    if (this.shakeVisualTimer > 0) this.shakeVisualTimer = Math.max(0, this.shakeVisualTimer - dt);
    if (this.reviveSweepTimer > 0) this.reviveSweepTimer = Math.max(0, this.reviveSweepTimer - dt);
    if (this.cancelReboundTimer > 0) {
      this.cancelReboundTimer = Math.max(0, this.cancelReboundTimer - dt);
    }
    if (this.dangerTickPulse > 0) {
      this.dangerTickPulse = Math.max(0, this.dangerTickPulse - dt);
    }
    if (this.activeBannerTimer > 0) {
      this.activeBannerTimer = Math.max(0, this.activeBannerTimer - dt);
      if (this.activeBannerTimer === 0 && this.bannerQueue.length > 0) {
        const nextBanner = this.bannerQueue.shift()!;
        this.activeBannerText = nextBanner.text;
        this.activeBannerAccent = nextBanner.accent;
        this.activeBannerDuration = nextBanner.duration;
        this.activeBannerTimer = nextBanner.duration;
      }
    }
    if (this.rainbowActivateTimer > 0) {
      this.rainbowActivateTimer = Math.max(0, this.rainbowActivateTimer - dt);
    }
    if (this.skinUnlockBannerTimer > 0) {
      this.skinUnlockBannerTimer = Math.max(0, this.skinUnlockBannerTimer - dt);
    }
    if (this.undoConfirmTimer > 0) {
      this.undoConfirmTimer = Math.max(0, this.undoConfirmTimer - dt);
      if (this.undoConfirmTimer === 0) {
        this.undoConfirmPending = false;
      }
    }
    if (this.actionConfirmTimer > 0) {
      this.actionConfirmTimer = Math.max(0, this.actionConfirmTimer - dt);
      if (this.actionConfirmTimer === 0) {
        this.clearActionConfirm();
      }
    }

    // 平滑跳分动画
    if (this.displayScore < this.score) {
      this.displayScore += Math.max(1, (this.score - this.displayScore) * Math.min(1, dt * 12));
      if (this.score - this.displayScore < 0.6) this.displayScore = this.score;
    } else if (this.displayScore > this.score) {
      this.displayScore = this.score;
    }

    this.updateParticles(dt);

    // 非活跃弹窗暂停物理演进（保证玩家看广告或选道具时不会莫名其妙超时失败！）
    const physicsActive = this.phase === 'playing' && !this.adManager.isBusy();
    if (!physicsActive) {
      this.wasPhysicsActive = false;
      return;
    }
    const blitzStep = this.wasPhysicsActive ? activeSeconds : 0;
    this.wasPhysicsActive = true;

    if (this.mode === 'blitz' && this.blitzTimeLeft > 0 && blitzStep > 0) {
      const prevSec = Math.ceil(this.blitzTimeLeft);
      this.blitzTimeLeft = Math.max(0, this.blitzTimeLeft - blitzStep);
      const nextSec = Math.ceil(this.blitzTimeLeft);
      if (this.blitzTimeLeft === 0) {
        this.onBlitzTimeUp();
        return;
      }
      if (nextSec < prevSec && nextSec >= 1 && nextSec <= 5) {
        this.adapter.playSound('warning', Math.min(2, 5 - nextSec));
      }
    }

    if (this.tutorialStep === 2 && this.tutorialStep2Timer > 0) {
      this.tutorialStep2Timer = Math.max(0, this.tutorialStep2Timer - dt);
      if (this.tutorialStep2Timer === 0) {
        this.enterTutorialStep3();
      }
    }

    // 极短高阶合成顿帧（Hitstop）：保留粒子/飘字动画，短暂冻结刚体步进增强打击感
    if (this.hitstopTimer > 0) {
      this.hitstopTimer = Math.max(0, this.hitstopTimer - dt);
      return;
    }

    if (this.dropCooldown > 0) this.dropCooldown = Math.max(0, this.dropCooldown - dt);
    if (this.reviveSafeTimer > 0) this.reviveSafeTimer = Math.max(0, this.reviveSafeTimer - dt);
    if (this.comboTimer > 0) {
      this.comboTimer = Math.max(0, this.comboTimer - dt);
      if (this.comboTimer === 0) this.comboCount = 0;
    }

    const merges = this.physics.step(this.fruits, dt, this.mode);
    if (merges.length > 0) {
      this.processMerges(merges);
    }

    if (this.needsLandingSnapshot && this.fruits.length > 0) {
      const latest = this.fruits[this.fruits.length - 1];
      if (latest.hasCollided) {
        this.needsLandingSnapshot = false;
        this.persistRunSnapshot(false);
      }
    }

    // 警戒线检测
    this.checkDangerLine(dt);
  }

  private processMerges(merges: ReturnType<PhysicsEngine['step']>): void {
    const theme = THEMES[this.store.getData().activeTheme];
    const removedIds = new Set<number>();
    const spawned: FruitBody[] = [];

    for (const m of merges) {
      removedIds.add(m.a.id);
      removedIds.add(m.b.id);

      this.comboCount += 1;
      this.comboTimer = COMBO_WINDOW_SEC;
      const comboMul = Math.min(2, 1 + (this.comboCount - 1) * 0.15);

      if (m.targetLevel >= 11) {
        // 满级大西瓜再次合成（或彩虹球点大西瓜）-> 超级狂欢爆破！
        const bonus = Math.round(3000 * comboMul);
        this.addScore(bonus);
        this.store.addCoins(60);
        this.store.recordWatermelon();
        this.watermelonsMerged += 1;
        if (this.lastSnapshot) {
          this.lastSnapshot.stepCoinsEarned += 60;
          this.lastSnapshot.stepWatermelonsEarned += 1;
        }
        this.flashColor = '#FEF08A';
        this.flashAlpha = 0.7;
        this.shakeVisualTimer = 0.45;
        this.hitstopTimer = Math.max(this.hitstopTimer, 0.05);
        this.adapter.playSound('megaMerge');
        this.adapter.vibrate('heavy');
        this.spawnConfetti(m.x, m.y, 44);
        this.spawnFloatingText(`🍉 满级大爆破 +${bonus}!`, m.x, m.y, '#F59E0B', '#FFFFFF', 24);
        this.showToast('🎉 满级大爆破！额外奖励 +60 金币！');
        continue;
      }

      const targetDef = theme.items[m.targetLevel];
      const clampedX = Math.max(
        JAR_RECT.left + targetDef.radius + 1,
        Math.min(JAR_RECT.right - targetDef.radius - 1, m.x),
      );
      const clampedY = Math.min(JAR_RECT.bottom - targetDef.radius - 1, m.y);

      const merged = this.physics.createFruit(m.targetLevel, clampedX, clampedY, {
        vx: (m.a.vx + m.b.vx) * 0.25,
        vy: Math.min(-60, (m.a.vy + m.b.vy) * 0.25),
        initialScale: 0.42,
        hasCollided: true,
      });
      merged.happyTimer = 1.1;
      spawned.push(merged);

      if (m.targetLevel > this.maxLevelReached) {
        this.maxLevelReached = m.targetLevel;
      }

      const gained = Math.round(targetDef.score * comboMul);
      this.addScore(gained);
      const discovery = this.store.recordDiscovery(theme.id, m.targetLevel);
      if (discovery.isNew && this.lastSnapshot) {
        this.lastSnapshot.stepDiscovered.push({ themeId: theme.id, level: m.targetLevel });
        this.lastSnapshot.stepCoinsEarned += discovery.rewardCoins;
      }

      this.spawnBurstParticles(clampedX, clampedY, targetDef.baseColor, targetDef.radius, 12 + m.targetLevel * 2);
      this.physics.applyRadialPush(this.fruits, clampedX, clampedY, targetDef.radius, 140 + m.targetLevel * 18);

      const label =
        this.comboCount >= 2 ? `+${gained}  x${this.comboCount}!` : `+${gained}`;
      this.spawnFloatingText(
        label,
        clampedX,
        clampedY - targetDef.radius * 0.5,
        this.comboCount >= 3 ? '#F59E0B' : '#FFFFFF',
        targetDef.darkColor,
        this.comboCount >= 3 ? 21 : 17,
      );

      if (m.targetLevel === 10) {
        // 首次/每次合成大西瓜（或太阳/梦幻蛋糕/佛系豚王/胖橘招财王）庆祝奖励！
        if (this.watermelonsMerged === 0) {
          this.enqueueBanner(`🏆 恭喜！本局首次合成【${targetDef.name}】！`, 'gold', 2.8);
        }
        this.store.addCoins(50);
        this.store.recordWatermelon();
        this.watermelonsMerged += 1;
        if (this.lastSnapshot) {
          this.lastSnapshot.stepCoinsEarned += 50;
          this.lastSnapshot.stepWatermelonsEarned += 1;
        }
        this.flashColor = '#FFFBEB';
        this.flashAlpha = 0.55;
        this.shakeVisualTimer = 0.35;
        this.hitstopTimer = Math.max(this.hitstopTimer, 0.048);
        this.adapter.playSound('megaMerge');
        this.adapter.vibrate('heavy');
        this.spawnConfetti(clampedX, clampedY, 40);
        this.showToast(`🏆 合成【${targetDef.name}】！奖励 +50 金币！`);
      } else {
        if (m.targetLevel >= 8) {
          this.hitstopTimer = Math.max(this.hitstopTimer, 0.036);
          this.shakeVisualTimer = Math.max(this.shakeVisualTimer, 0.16);
        }
        this.adapter.playSound('merge', m.targetLevel + Math.min(3, this.comboCount - 1));
        if (this.comboCount >= 3 || m.targetLevel >= 6) {
          this.adapter.vibrate('medium');
        } else if (m.targetLevel >= 2) {
          this.adapter.vibrate('light');
        }
      }

      if (discovery.isNew && discovery.rewardCoins > 0) {
        this.enqueueBanner(
          `✨ 新图鉴解锁：【${targetDef.name}】 +${discovery.rewardCoins} 金币`,
          'emerald',
          2.4,
        );
        this.store.flush();
        if (m.targetLevel < 10) {
          this.adapter.playSound('coin');
        }
      }
    }

    this.fruits = this.fruits.filter((f) => !removedIds.has(f.id));
    this.fruits.push(...spawned);
    if (this.tutorialStep === 0 || this.tutorialStep === 1) {
      this.tutorialStep = 2;
      this.tutorialStep2Timer = 2.5;
    }
    this.persistRunSnapshot(false);
  }

  private checkDangerLine(dt: number): void {
    let anyCrossed = false;
    for (const f of this.fruits) {
      // 仅检查已经碰撞稳定且出生超过 1.1 秒的水果，防止新下落的水果误触发
      const crossed = f.hasCollided && f.age > 1.1 && f.y - f.radius < DANGER_Y;
      f.inDanger = crossed;
      if (crossed) anyCrossed = true;
    }

    if (anyCrossed && this.reviveSafeTimer <= 0) {
      this.dangerTimer += dt;
      if (this.dangerTimer >= DANGER_LIMIT_SEC) {
        this.onOverflowTriggered();
        return;
      }
      const remainSec = Math.max(1, Math.ceil(DANGER_LIMIT_SEC - this.dangerTimer));
      const stage = 4 - remainSec; // 1 => 剩3s, 2 => 剩2s, 3 => 剩1s
      if (this.dangerTimer >= 0.05 && stage > this.lastWarningBeepSec) {
        this.lastWarningBeepSec = stage;
        this.dangerTickPulse = 0.28;
        this.adapter.playSound('warning', stage - 1);
        this.adapter.vibrate('light');
      }
    } else {
      this.dangerTimer = Math.max(0, this.dangerTimer - dt * 2.5);
      if (this.dangerTimer === 0) {
        this.lastWarningBeepSec = 0;
      } else {
        const remainSec = Math.max(1, Math.ceil(DANGER_LIMIT_SEC - this.dangerTimer + 0.35));
        const armedStage = Math.max(0, 4 - remainSec);
        if (armedStage < this.lastWarningBeepSec) {
          this.lastWarningBeepSec = armedStage;
        }
      }
    }
  }

  private onOverflowTriggered(isRestored = false): void {
    this.isDraggingDrop = false;
    this.cancelDropHover = false;
    this.undoConfirmPending = false;
    this.undoConfirmTimer = 0;
    this.clearActionConfirm();
    if (this.revivesUsed < AD_CONFIG.revive.maxPerRun) {
      this.reviveReason = 'overflow';
      this.revivePreviewClearCount = this.getReviveClearCandidates().length;
      this.pendingRevive = true;
      this.phase = 'revive_prompt';
      this.persistRunSnapshot(true);
      if (isRestored) {
        this.showToast('📂 已恢复进度，请选择是否复活');
      } else {
        this.adapter.playSound('warning', 2);
        this.adapter.vibrate('heavy');
        this.adManager.track('revive_prompt_shown', {
          reason: 'overflow',
          mode: this.mode,
          score: this.score,
          revivesUsed: this.revivesUsed,
        });
      }
    } else {
      this.enterGameOver();
    }
  }

  private onBlitzTimeUp(isRestored = false): void {
    this.isDraggingDrop = false;
    this.cancelDropHover = false;
    this.undoConfirmPending = false;
    this.undoConfirmTimer = 0;
    this.clearActionConfirm();
    if (this.blitzOvertimeUsed < AD_CONFIG.blitz.maxOvertimePerRun) {
      this.reviveReason = 'time_up';
      this.pendingRevive = true;
      this.phase = 'revive_prompt';
      this.persistRunSnapshot(true);
      if (isRestored) {
        this.showToast('📂 已恢复进度，请选择是否加时');
      } else {
        this.adapter.playSound('warning', 2);
        this.adapter.vibrate('heavy');
        this.adManager.track('revive_prompt_shown', {
          reason: 'time_up',
          mode: this.mode,
          score: this.score,
          overtimeUsed: this.blitzOvertimeUsed,
        });
      }
    } else {
      this.enterGameOver();
    }
  }

  private spawnBurstParticles(
    x: number,
    y: number,
    color: string,
    radius: number,
    count: number,
  ): void {
    // 扩散光环
    this.particles.push({
      x,
      y,
      vx: 0,
      vy: 0,
      radius: Math.max(16, radius * 0.9),
      color,
      alpha: 0.75,
      life: 0.36,
      maxLife: 0.36,
      shape: 'ring',
      rotation: 0,
      rotSpeed: 0,
    });

    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const spd = 75 + Math.random() * 220;
      this.particles.push({
        x: x + Math.cos(a) * radius * 0.3,
        y: y + Math.sin(a) * radius * 0.3,
        vx: Math.cos(a) * spd,
        vy: Math.sin(a) * spd - 50,
        radius: 3 + Math.random() * 4.5,
        color: i % 3 === 0 ? '#FFFFFF' : color,
        alpha: 0.95,
        life: 0.42 + Math.random() * 0.32,
        maxLife: 0.74,
        shape: i % 4 === 0 ? 'star' : 'circle',
        rotation: Math.random() * Math.PI * 2,
        rotSpeed: (Math.random() - 0.5) * 10,
      });
    }
  }

  private spawnConfetti(x: number, y: number, count: number): void {
    const palette = ['#FF6B35', '#FACC15', '#4ADE80', '#38BDF8', '#EC4899', '#A855F7'];
    for (let i = 0; i < count; i++) {
      const a = -Math.PI * 0.85 + Math.random() * Math.PI * 0.7;
      const spd = 160 + Math.random() * 280;
      this.particles.push({
        x,
        y,
        vx: Math.cos(a) * spd,
        vy: Math.sin(a) * spd - 80,
        radius: 4.5 + Math.random() * 3,
        color: palette[i % palette.length],
        alpha: 1,
        life: 0.9 + Math.random() * 0.65,
        maxLife: 1.55,
        shape: 'confetti',
        rotation: Math.random() * Math.PI * 2,
        rotSpeed: (Math.random() - 0.5) * 14,
      });
    }
  }

  private spawnFloatingText(
    text: string,
    x: number,
    y: number,
    color: string,
    strokeColor: string,
    fontSize: number,
  ): void {
    this.floatingTexts.push({
      text,
      x: Math.max(70, Math.min(VIRTUAL_W - 70, x)),
      y,
      vy: -68,
      color,
      strokeColor,
      fontSize,
      life: 0.95,
      maxLife: 0.95,
    });
  }

  private updateParticles(dt: number): void {
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life -= dt;
      if (p.life <= 0) {
        this.particles.splice(i, 1);
        continue;
      }
      if (p.shape !== 'ring') {
        p.vy += (p.shape === 'confetti' ? 380 : 520) * dt;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.rotation += p.rotSpeed * dt;
      }
    }

    for (let i = this.floatingTexts.length - 1; i >= 0; i--) {
      const ft = this.floatingTexts[i];
      ft.life -= dt;
      if (ft.life <= 0) {
        this.floatingTexts.splice(i, 1);
        continue;
      }
      ft.y += ft.vy * dt;
      ft.vy *= 0.95;
    }
  }

  private renderFrame(): void {
    const save = this.store.getData();
    const s = this.renderState;
    s.phase = this.phase;
    s.themeId = save.activeTheme;
    s.score = this.score;
    s.displayScore = this.displayScore;
    s.bestScore = save.bestScoreByMode[this.mode] ?? save.bestScore;
    s.isNewBest = this.isNewBest;
    s.coins = save.coins;
    s.undoAvailableCoins = this.undoAvailableCoins();
    s.muted = save.muted;
    s.fruits = this.fruits;
    s.particles = this.particles;
    s.floatingTexts = this.floatingTexts;
    s.aimX = this.aimX;
    s.canDrop = this.dropCooldown <= 0;
    s.landingPreviewY = this.computeLandingPreviewY();
    s.cancelDropHover = this.cancelDropHover;
    s.cancelReboundTimer = this.cancelReboundTimer;
    s.currentLevel = this.currentLevel;
    s.currentIsRainbow = this.currentIsRainbow;
    s.nextLevel = this.nextLevel;
    s.comboCount = this.comboCount;
    s.comboTimer = this.comboTimer;
    s.dangerTimer = this.dangerTimer;
    s.dangerTickPulse = this.dangerTickPulse;
    s.reviveSafeTimer = this.reviveSafeTimer;
    s.reviveMaxSafeSeconds = AD_CONFIG.revive.safeSeconds;
    s.reviveSweepTimer = this.reviveSweepTimer;
    s.reviveClearCount = this.revivePreviewClearCount;
    s.revivesUsed = this.revivesUsed;
    s.maxRevives = AD_CONFIG.revive.maxPerRun;
    s.maxLevelReached = this.maxLevelReached;
    s.runCoinsEarned = this.runCoinsEarned;
    s.doubleCoinsClaimed = this.doubleCoinsClaimed;
    s.canUndo = this.lastSnapshot !== null;
    s.undoConfirmPending = this.undoConfirmPending && this.lastSnapshot !== null;
    s.undoConfirmLabel = this.lastSnapshot?.droppedLabel ?? '';
    s.undoConfirmTargetScore = this.lastSnapshot?.score ?? this.score;
    s.undoConfirmScoreDiff = this.lastSnapshot
      ? Math.max(0, this.score - this.lastSnapshot.score)
      : 0;
    s.actionConfirmActive = this.actionConfirmPending !== null;
    s.actionConfirmText = this.actionConfirmText;
    s.rainbowActivateTimer = this.rainbowActivateTimer;
    s.skinUnlockBannerTimer = this.skinUnlockBannerTimer;
    s.skinUnlockBannerName = this.skinUnlockBannerName;
    s.props = this.props;
    s.pendingPropModal = this.pendingPropModal;
    s.shakeVisualTimer = this.shakeVisualTimer;
    s.flashAlpha = this.flashAlpha;
    s.flashColor = this.flashColor;
    s.mode = this.mode;
    s.blitzTimeLeft = this.blitzTimeLeft;
    s.blitzOvertimeUsed = this.blitzOvertimeUsed;
    s.reviveReason = this.reviveReason;
    s.bannerText = this.activeBannerText;
    s.bannerAccent = this.activeBannerAccent;
    s.bannerTimer = this.activeBannerTimer;
    s.bannerDuration = this.activeBannerDuration;
    s.resumeSnapshotMode = this.pendingResumeSnapshot?.mode ?? this.mode;
    s.shopPage = this.shopPage;
    s.discoveredByTheme = save.discoveredByTheme;
    s.adLoading = this.adManager.isLoadingAd();
    s.tutorialStep = this.tutorialStep;
    s.tutorialHighlightProp = this.getTutorialHighlightProp();
    s.resumeSnapshotScore = this.pendingResumeSnapshot?.score ?? 0;
    s.resumeSnapshotFruitCount = this.pendingResumeSnapshot?.fruits.length ?? 0;
    s.resumeSnapshotMaxLevel = this.pendingResumeSnapshot?.maxLevelReached ?? 0;
    s.resumeSnapshotSavedAt = this.pendingResumeSnapshot?.savedAt ?? 0;
    s.elapsed = this.elapsed;
    s.toastText = this.toastText;
    s.toastTimer = this.toastTimer;
    s.unlockedThemes = save.unlockedThemes;
    s.themeAdProgress = save.themeAdProgress;
    s.platformName = this.adapter.platform;
    s.bannerOverlayVisible = this.adapter.isBannerOverlayVisible?.() ?? false;

    this.renderer.render(this.ctx, this.transform, s);
  }

  // ==================== 仅供 Web 商业化调试台调用的测试方法 ====================

  public debugFillDanger(): void {
    // 按错层非同级水果铺满至警戒线以上，保证首次点击即可稳定在 ~0.8s 内弹出「广告复活」弹窗
    this.phase = 'playing';
    this.reviveSafeTimer = 0;
    this.fruits = [];

    const rows: Array<{ y: number; items: Array<{ x: number; level: number }> }> = [
      {
        y: JAR_RECT.bottom - 76,
        items: [
          { x: 104, level: 8 },
          { x: 254, level: 7 },
          { x: 356, level: 4 },
        ],
      },
      {
        y: JAR_RECT.bottom - 194,
        items: [
          { x: 86, level: 6 },
          { x: 198, level: 5 },
          { x: 324, level: 6 },
        ],
      },
      {
        y: JAR_RECT.bottom - 304,
        items: [
          { x: 88, level: 5 },
          { x: 204, level: 7 },
          { x: 330, level: 4 },
        ],
      },
      {
        y: DANGER_Y - 18,
        items: [
          { x: 100, level: 4 },
          { x: 206, level: 6 },
          { x: 318, level: 3 },
        ],
      },
    ];

    for (const row of rows) {
      for (const item of row.items) {
        const f = this.physics.createFruit(item.level, item.x, row.y, { hasCollided: true });
        f.age = 2.5;
        this.fruits.push(f);
      }
    }

    this.addScore(520);
    this.maxLevelReached = Math.max(this.maxLevelReached, 8);
    this.dangerTimer = DANGER_LIMIT_SEC - 0.5;
    this.showToast('🧪 已模拟满屏危机，即将弹出复活广告！');
  }

  public debugAddCoins(amount: number): void {
    this.store.addCoins(amount);
    this.adapter.playSound('coin');
    this.showToast(`🧪 调试发放 +${amount} 金币`);
  }

  public debugTriggerGameOver(): void {
    this.addScore(Math.max(180, 680 - this.score));
    this.maxLevelReached = Math.max(this.maxLevelReached, 7);
    this.enterGameOver();
  }
}
