import type { PropType } from '../config/adConfig';
import type { ThemeId } from '../config/themes';

export const VIRTUAL_W = 420;
export const VIRTUAL_H = 780;

export const JAR_RECT = {
  left: 26,
  right: 394,
  top: 158,
  bottom: 598,
  width: 368,
  height: 440,
} as const;

export const DANGER_Y = 216;
export const DROPPER_Y = 140;
export const DANGER_LIMIT_SEC = 3.0;

export type GameMode = 'classic' | 'blitz' | 'bouncy';

export interface GameModeDef {
  id: GameMode;
  label: string;
  shortLabel: string;
  dropCooldown: number;
  blitzSeconds: number;
}

export const GAME_MODES: Record<GameMode, GameModeDef> = {
  classic: {
    id: 'classic',
    label: '经典模式',
    shortLabel: '🍉 经典',
    dropCooldown: 0.38,
    blitzSeconds: 0,
  },
  blitz: {
    id: 'blitz',
    label: '90秒冲刺',
    shortLabel: '⏱️ 90秒冲刺',
    dropCooldown: 0.26,
    blitzSeconds: 90,
  },
  bouncy: {
    id: 'bouncy',
    label: '弹跳狂欢',
    shortLabel: '🏀 弹跳狂欢',
    dropCooldown: 0.38,
    blitzSeconds: 0,
  },
};

export const GAME_MODE_LIST: readonly GameMode[] = ['classic', 'blitz', 'bouncy'];

export const BANNER_SAFE_RECT = {
  x: 18,
  y: 716,
  w: 384,
  h: 58,
} as const;

export interface FruitBody {
  id: number;
  level: number;
  isRainbow: boolean;
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  mass: number;
  angle: number;
  angularVel: number;
  age: number;
  hasCollided: boolean;
  scaleAnim: number;
  scaleVel: number;
  happyTimer: number;
  blinkTimer: number;
  isBlinking: boolean;
  inDanger: boolean;
  merging: boolean;
}

export interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  color: string;
  alpha: number;
  life: number;
  maxLife: number;
  shape: 'circle' | 'ring' | 'star' | 'confetti';
  rotation: number;
  rotSpeed: number;
}

export interface FloatingText {
  text: string;
  x: number;
  y: number;
  vy: number;
  color: string;
  strokeColor: string;
  fontSize: number;
  life: number;
  maxLife: number;
}

export interface FruitSnapshot {
  id: number;
  level: number;
  isRainbow: boolean;
  x: number;
  y: number;
  vx: number;
  vy: number;
  angle: number;
  angularVel: number;
  age: number;
  hasCollided: boolean;
}

export type PersistedReviveReason = 'overflow' | 'blitz_timeup';

export interface BoardSnapshot {
  fruits: FruitSnapshot[];
  score: number;
  maxLevelReached: number;
  currentLevel: number;
  currentIsRainbow: boolean;
  nextLevel: number;
  comboCount: number;
  comboTimer: number;
  dangerTimer: number;
  watermelonsMerged: number;
  droppedLevel: number;
  droppedIsRainbow: boolean;
  droppedLabel: string;
  prevModeBestScore: number;
  prevBestScore: number;
  prevIsNewBest: boolean;
  stepCoinsEarned: number;
  stepWatermelonsEarned: number;
  stepDiscovered: Array<{ themeId: ThemeId; level: number }>;
}

export interface PersistedFruitData {
  level: number;
  isRainbow: boolean;
  x: number;
  y: number;
  radius: number;
  angle: number;
}

export interface PersistedRunSnapshot {
  version: number;
  savedAt: number;
  mode: GameMode;
  dangerTimer: number;
  reviveSafeTimer: number;
  blitzTimeLeft: number;
  blitzOvertimeUsed: number;
  pendingRevive?: boolean;
  reviveReason?: PersistedReviveReason;
  fruits: PersistedFruitData[];
  score: number;
  currentLevel: number;
  currentIsRainbow: boolean;
  nextLevel: number;
  maxLevelReached: number;
  revivesUsed: number;
  watermelonsMerged: number;
  runCoinsEarned: number;
  dropsCount: number;
  props: Record<PropType, RunPropState>;
}

export type TutorialStep = 0 | 1 | 2 | 3 | 4;

export type GamePhase =
  | 'playing'
  | 'hammer_target'
  | 'prop_modal'
  | 'revive_prompt'
  | 'resume_prompt'
  | 'game_over'
  | 'skin_shop';

export interface UIButtonRect {
  id: string;
  x: number;
  y: number;
  w: number;
  h: number;
  disabled?: boolean;
}

export interface RunPropState {
  freeLeft: number;
  adUsed: number;
}

export interface SaveData {
  bestScore: number;
  bestScoreByMode: Record<GameMode, number>;
  coins: number;
  activeTheme: ThemeId;
  unlockedThemes: ThemeId[];
  themeAdProgress: Record<ThemeId, number>;
  discoveredByTheme: Record<ThemeId, number[]>;
  muted: boolean;
  totalWatermelons: number;
  totalGames: number;
  hasCompletedTutorial: boolean;
}

export interface GameRenderState {
  phase: GamePhase;
  mode: GameMode;
  blitzTimeLeft: number;
  blitzOvertimeUsed: number;
  themeId: ThemeId;
  score: number;
  displayScore: number;
  bestScore: number;
  isNewBest: boolean;
  coins: number;
  undoAvailableCoins: number;
  muted: boolean;
  fruits: FruitBody[];
  particles: Particle[];
  floatingTexts: FloatingText[];
  aimX: number;
  canDrop: boolean;
  landingPreviewY: number | null;
  cancelDropHover: boolean;
  cancelReboundTimer: number;
  currentLevel: number;
  currentIsRainbow: boolean;
  nextLevel: number;
  comboCount: number;
  comboTimer: number;
  dangerTimer: number;
  dangerTickPulse: number;
  reviveSafeTimer: number;
  reviveMaxSafeSeconds: number;
  reviveSweepTimer: number;
  reviveClearCount: number;
  reviveReason: 'overflow' | 'time_up';
  revivesUsed: number;
  maxRevives: number;
  maxLevelReached: number;
  runCoinsEarned: number;
  doubleCoinsClaimed: boolean;
  canUndo: boolean;
  undoConfirmPending: boolean;
  undoConfirmLabel: string;
  undoConfirmTargetScore: number;
  undoConfirmScoreDiff: number;
  actionConfirmActive: boolean;
  actionConfirmText: string;
  rainbowActivateTimer: number;
  skinUnlockBannerTimer: number;
  skinUnlockBannerName: string;
  bannerText: string;
  bannerAccent: 'gold' | 'emerald';
  bannerTimer: number;
  bannerDuration: number;
  props: Record<PropType, RunPropState>;
  pendingPropModal: PropType | null;
  shakeVisualTimer: number;
  flashAlpha: number;
  flashColor: string;
  adLoading: boolean;
  tutorialStep: TutorialStep;
  tutorialHighlightProp: PropType | null;
  resumeSnapshotScore: number;
  resumeSnapshotFruitCount: number;
  resumeSnapshotMaxLevel: number;
  resumeSnapshotSavedAt: number;
  resumeSnapshotMode: GameMode;
  shopPage: number;
  elapsed: number;
  toastText: string;
  toastTimer: number;
  unlockedThemes: readonly ThemeId[];
  themeAdProgress: Readonly<Record<ThemeId, number>>;
  discoveredByTheme: Readonly<Record<ThemeId, readonly number[]>>;
  platformName: 'wechat' | 'douyin' | 'web';
  bannerOverlayVisible: boolean;
}
