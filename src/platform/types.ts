import type { RewardedAdScene } from '../config/adConfig';

export type PlatformType = 'wechat' | 'douyin' | 'web';

export type SoundEffectName =
  | 'drop'
  | 'merge'
  | 'megaMerge'
  | 'hammer'
  | 'shake'
  | 'undo'
  | 'revive'
  | 'coin'
  | 'button'
  | 'warning'
  | 'gameover'
  | 'unlock';

export interface RewardedAdResult {
  rewarded: boolean;
  reason: 'completed' | 'abandoned' | 'load_failed' | 'busy' | 'unsupported';
  scene: RewardedAdScene;
  message?: string;
}

export interface InterstitialResult {
  shown: boolean;
  reason: 'shown' | 'throttled' | 'load_failed' | 'unsupported';
}

export interface ViewportInfo {
  width: number;
  height: number;
  pixelRatio: number;
  safeAreaTop: number;
  safeAreaBottom: number;
}

export interface SafeAreaInsets {
  top: number;
  bottom: number;
}

export interface PointerHandlers {
  onDown: (clientX: number, clientY: number) => void;
  onMove: (clientX: number, clientY: number) => void;
  onUp: (clientX: number, clientY: number) => void;
  onCancel?: () => void;
}

export interface AnalyticsEvent {
  name: string;
  timestamp: number;
  params?: Record<string, string | number | boolean>;
}

export interface AdMetricsSnapshot {
  platform: PlatformType;
  rewardedRequests: number;
  rewardedCompleted: number;
  rewardedAbandoned: number;
  rewardedFailed: number;
  interstitialShown: number;
  interstitialThrottled: number;
  bannerVisible: boolean;
  byScene: Record<string, { requests: number; completed: number }>;
  recentEvents: AnalyticsEvent[];
}

export interface IPlatformAdapter {
  readonly platform: PlatformType;
  getCanvas(): HTMLCanvasElement;
  getViewport(): ViewportInfo;
  getSafeAreaInsets(): SafeAreaInsets;
  bindPointerEvents(handlers: PointerHandlers): () => void;
  onResize(callback: () => void): () => void;
  onShow(callback: () => void): () => void;
  onHide(callback: () => void): () => void;
  requestFrame(callback: (timestamp: number) => void): number;
  cancelFrame(id: number): void;
  createOffscreenCanvas(width: number, height: number): HTMLCanvasElement | null;
  getStorageItem(key: string): string | null;
  setStorageItem(key: string, value: string): void;
  removeStorageItem(key: string): void;
  vibrate(style: 'light' | 'medium' | 'heavy'): void;
  playSound(name: SoundEffectName, pitchStep?: number): void;
  setMuted(muted: boolean): void;
  isMuted(): boolean;
  shareGame(title: string, score: number, modeLabel?: string): Promise<boolean>;
  showRewardedVideoRaw(scene: RewardedAdScene, rewardDesc: string): Promise<RewardedAdResult>;
  showBannerRaw(): void;
  hideBannerRaw(): void;
  setBannerSafeRect?(rect: { left: number; top: number; width: number; height: number }): void;
  isBannerOverlayVisible?(): boolean;
  showInterstitialRaw(scene: string): Promise<InterstitialResult>;
  trackEventRaw(event: AnalyticsEvent): void;
  destroy(): void;
}

export function getMonotonicNow(): number {
  return typeof performance !== 'undefined' && typeof performance.now === 'function'
    ? performance.now()
    : Date.now();
}
