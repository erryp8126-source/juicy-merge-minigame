import { AD_CONFIG, type PropType } from '../config/adConfig';
import { DISCOVERY_REWARD_COINS, THEME_IDS, type ThemeId } from '../config/themes';
import type { IPlatformAdapter } from '../platform/types';
import {
  VIRTUAL_H,
  VIRTUAL_W,
  type GameMode,
  type PersistedFruitData,
  type PersistedReviveReason,
  type PersistedRunSnapshot,
  type RunPropState,
  type SaveData,
} from './types';

const STORAGE_KEY = 'juicy_merge_save_v1';
const RUN_SNAPSHOT_KEY = 'juicy_merge_run_snapshot_v1';
const SAVE_DEBOUNCE_MS = 400;
const RUN_SNAPSHOT_DEBOUNCE_MS = 450;

const DEFAULT_SAVE: SaveData = {
  bestScore: 0,
  bestScoreByMode: {
    classic: 0,
    blitz: 0,
    bouncy: 0,
  },
  coins: 120,
  activeTheme: 'fruit',
  unlockedThemes: ['fruit'],
  themeAdProgress: {
    fruit: 0,
    planet: 0,
    dessert: 0,
    capybara: 0,
    cats: 0,
  },
  discoveredByTheme: {
    fruit: [],
    planet: [],
    dessert: [],
    capybara: [],
    cats: [],
  },
  muted: false,
  totalWatermelons: 0,
  totalGames: 0,
  hasCompletedTutorial: false,
};

function sanitizeNonNegInt(val: unknown, fallback = 0): number {
  const n = Number(val);
  return Number.isFinite(n) && n >= 0 ? Math.floor(n) : fallback;
}

function isValidThemeId(val: unknown): val is ThemeId {
  return (
    val === 'fruit' ||
    val === 'planet' ||
    val === 'dessert' ||
    val === 'capybara' ||
    val === 'cats'
  );
}

function isValidGameMode(val: unknown): val is GameMode {
  return val === 'classic' || val === 'blitz' || val === 'bouncy';
}

function sanitizeDiscoveredLevels(arr: unknown): number[] {
  if (!Array.isArray(arr)) return [];
  const seen = new Set<number>();
  for (let i = 0; i < arr.length; i++) {
    const n = Number(arr[i]);
    if (Number.isInteger(n) && n >= 0 && n <= 10) {
      seen.add(n);
    }
  }
  return Array.from(seen).sort((a, b) => a - b);
}

/**
 * 持久化存档管理（自动通过 IPlatformAdapter 映射至 wx / tt / localStorage）
 * 内置脏标记 + 400ms 防抖合并写入与显式 flush()，减少小游戏同步存储 I/O 卡顿
 */
export class GameStore {
  private readonly adapter: IPlatformAdapter;
  private data: SaveData;
  private dirty = false;
  private saveTimer: ReturnType<typeof setTimeout> | null = null;
  private runSnapshotTimer: ReturnType<typeof setTimeout> | null = null;
  private pendingRunSnapshot: PersistedRunSnapshot | null = null;
  private cachedData: Readonly<SaveData> | null = null;

  constructor(adapter: IPlatformAdapter) {
    this.adapter = adapter;
    this.data = this.load();
    this.adapter.setMuted(this.data.muted);
  }

  private load(): SaveData {
    try {
      const raw = this.adapter.getStorageItem(STORAGE_KEY);
      if (!raw) return this.cloneDefault();

      const parsed = JSON.parse(raw) as Partial<SaveData>;
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
        return this.cloneDefault();
      }
      const unlocked: ThemeId[] = Array.isArray(parsed.unlockedThemes)
        ? Array.from(new Set(parsed.unlockedThemes.filter(isValidThemeId)))
        : ['fruit'];
      if (!unlocked.includes('fruit')) unlocked.unshift('fruit');

      const activeTheme: ThemeId =
        parsed.activeTheme && isValidThemeId(parsed.activeTheme) && unlocked.includes(parsed.activeTheme)
          ? parsed.activeTheme
          : 'fruit';

      const themeAdProgress: Record<ThemeId, number> = {
        fruit: 0,
        planet: 0,
        dessert: 0,
        capybara: 0,
        cats: 0,
      };
      const discoveredByTheme: Record<ThemeId, number[]> = {
        fruit: [],
        planet: [],
        dessert: [],
        capybara: [],
        cats: [],
      };
      const rawAdProg = parsed.themeAdProgress as Record<string, unknown> | undefined;
      const rawDiscovered = parsed.discoveredByTheme as Record<string, unknown> | undefined;
      for (const tid of THEME_IDS) {
        if (tid !== 'fruit') {
          themeAdProgress[tid] = sanitizeNonNegInt(rawAdProg?.[tid], 0);
        }
        discoveredByTheme[tid] = sanitizeDiscoveredLevels(rawDiscovered?.[tid]);
      }

      // 旧版本无 discoveredByTheme 时保持空集，让老玩家自然解锁并领取图鉴首次奖励金币，避免误归属到新切换的主题
      const totalWatermelons = sanitizeNonNegInt(parsed.totalWatermelons, 0);

      const legacyBest = sanitizeNonNegInt(parsed.bestScore, 0);
      const rawBestByMode = parsed.bestScoreByMode as Record<string, unknown> | undefined;
      const bestScoreByMode: Record<GameMode, number> = {
        classic: sanitizeNonNegInt(rawBestByMode?.classic, legacyBest),
        blitz: sanitizeNonNegInt(rawBestByMode?.blitz, 0),
        bouncy: sanitizeNonNegInt(rawBestByMode?.bouncy, 0),
      };
      const bestScore = Math.max(
        legacyBest,
        bestScoreByMode.classic,
        bestScoreByMode.blitz,
        bestScoreByMode.bouncy,
      );

      return {
        bestScore,
        bestScoreByMode,
        coins: sanitizeNonNegInt(parsed.coins, DEFAULT_SAVE.coins),
        activeTheme,
        unlockedThemes: unlocked,
        themeAdProgress,
        discoveredByTheme,
        muted: Boolean(parsed.muted),
        totalWatermelons,
        totalGames: sanitizeNonNegInt(parsed.totalGames, 0),
        hasCompletedTutorial: Boolean(parsed.hasCompletedTutorial),
      };
    } catch {
      return this.cloneDefault();
    }
  }

  private cloneDefault(): SaveData {
    return {
      ...DEFAULT_SAVE,
      bestScoreByMode: { ...DEFAULT_SAVE.bestScoreByMode },
      unlockedThemes: [...DEFAULT_SAVE.unlockedThemes],
      themeAdProgress: { ...DEFAULT_SAVE.themeAdProgress },
      discoveredByTheme: {
        fruit: [],
        planet: [],
        dessert: [],
        capybara: [],
        cats: [],
      },
    };
  }

  public save(): void {
    this.cachedData = null;
    this.dirty = true;
    if (this.saveTimer === null) {
      this.saveTimer = setTimeout(() => {
        this.flush();
      }, SAVE_DEBOUNCE_MS);
    }
  }

  public flush(): void {
    if (this.saveTimer !== null) {
      clearTimeout(this.saveTimer);
      this.saveTimer = null;
    }
    if (this.dirty) {
      this.dirty = false;
      try {
        this.adapter.setStorageItem(STORAGE_KEY, JSON.stringify(this.data));
      } catch {
        // ignore storage write errors
      }
    }
    this.flushRunSnapshot();
  }

  public getData(): Readonly<SaveData> {
    if (!this.cachedData) {
      const frozenDiscovered = {} as Record<ThemeId, number[]>;
      for (const tid of THEME_IDS) {
        frozenDiscovered[tid] = Object.freeze([
          ...(this.data.discoveredByTheme[tid] || []),
        ]) as number[];
      }
      this.cachedData = Object.freeze({
        ...this.data,
        bestScoreByMode: Object.freeze({ ...this.data.bestScoreByMode }),
        unlockedThemes: Object.freeze([...this.data.unlockedThemes]) as ThemeId[],
        themeAdProgress: Object.freeze({ ...this.data.themeAdProgress }),
        discoveredByTheme: Object.freeze(frozenDiscovered),
      });
    }
    return this.cachedData;
  }

  public updateBestScore(score: number, mode: GameMode = 'classic'): boolean {
    if (!Number.isFinite(score)) return false;
    const clean = Math.max(0, Math.floor(score));
    const prevModeBest = this.data.bestScoreByMode[mode] || 0;
    let isModeRecord = false;
    if (clean > prevModeBest) {
      this.data.bestScoreByMode[mode] = clean;
      isModeRecord = true;
    }
    if (clean > this.data.bestScore) {
      this.data.bestScore = clean;
    }
    if (isModeRecord) {
      this.save();
    }
    return isModeRecord;
  }

  public addCoins(amount: number): void {
    if (!Number.isFinite(amount) || amount <= 0) return;
    const delta = Math.floor(amount);
    if (delta <= 0) return;
    this.data.coins += delta;
    this.save();
  }

  public spendCoins(amount: number): boolean {
    if (!Number.isFinite(amount) || amount <= 0) return false;
    const cost = Math.floor(amount);
    if (cost <= 0 || this.data.coins < cost) return false;
    this.data.coins -= cost;
    this.save();
    return true;
  }

  public setMuted(muted: boolean): void {
    this.data.muted = muted;
    this.adapter.setMuted(muted);
    this.save();
  }

  public setActiveTheme(themeId: ThemeId): boolean {
    if (!this.data.unlockedThemes.includes(themeId)) return false;
    this.data.activeTheme = themeId;
    this.save();
    return true;
  }

  public unlockTheme(themeId: ThemeId): void {
    if (!this.data.unlockedThemes.includes(themeId)) {
      this.data.unlockedThemes.push(themeId);
    }
    this.data.activeTheme = themeId;
    this.save();
  }

  public incrementThemeAdProgress(themeId: ThemeId, required: number): {
    progress: number;
    unlocked: boolean;
  } {
    const next = (this.data.themeAdProgress[themeId] || 0) + 1;
    this.data.themeAdProgress[themeId] = next;
    if (next >= required) {
      this.unlockTheme(themeId);
      return { progress: next, unlocked: true };
    }
    this.save();
    return { progress: next, unlocked: false };
  }

  public recordGameComplete(): void {
    this.data.totalGames += 1;
    this.save();
  }

  public recordWatermelon(): void {
    this.data.totalWatermelons += 1;
    this.save();
  }

  public recordDiscovery(
    themeId: ThemeId,
    level: number,
  ): { isNew: boolean; rewardCoins: number } {
    if (!Number.isInteger(level) || level < 0 || level > 10) {
      return { isNew: false, rewardCoins: 0 };
    }
    const list = this.data.discoveredByTheme[themeId] ?? [];
    if (list.includes(level)) {
      return { isNew: false, rewardCoins: 0 };
    }
    list.push(level);
    list.sort((a, b) => a - b);
    this.data.discoveredByTheme[themeId] = list;

    const rewardCoins = DISCOVERY_REWARD_COINS[level] ?? 0;
    if (rewardCoins > 0) {
      this.data.coins += rewardCoins;
    }
    this.save();
    return { isNew: true, rewardCoins };
  }

  public rollbackUndoRewards(params: {
    mode: GameMode;
    coinsToDeduct: number;
    watermelonsToDeduct: number;
    prevModeBestScore: number;
    prevBestScore: number;
    discoveredToRevert?: ReadonlyArray<{ themeId: ThemeId; level: number }>;
  }): void {
    let changed = false;
    const coinsToDeduct = Number.isFinite(params.coinsToDeduct)
      ? Math.max(0, Math.floor(params.coinsToDeduct))
      : 0;
    if (coinsToDeduct > 0) {
      const nextCoins = Math.max(0, this.data.coins - coinsToDeduct);
      if (nextCoins !== this.data.coins) {
        this.data.coins = nextCoins;
        changed = true;
      }
    }

    const watermelonsToDeduct = Number.isFinite(params.watermelonsToDeduct)
      ? Math.max(0, Math.floor(params.watermelonsToDeduct))
      : 0;
    if (watermelonsToDeduct > 0) {
      const nextWatermelons = Math.max(0, this.data.totalWatermelons - watermelonsToDeduct);
      if (nextWatermelons !== this.data.totalWatermelons) {
        this.data.totalWatermelons = nextWatermelons;
        changed = true;
      }
    }

    const cleanModeBest = Number.isFinite(params.prevModeBestScore)
      ? Math.max(0, Math.floor(params.prevModeBestScore))
      : 0;
    if ((this.data.bestScoreByMode[params.mode] || 0) > cleanModeBest) {
      this.data.bestScoreByMode[params.mode] = cleanModeBest;
      changed = true;
    }

    const cleanBest = Number.isFinite(params.prevBestScore)
      ? Math.max(0, Math.floor(params.prevBestScore))
      : 0;
    if (this.data.bestScore > cleanBest) {
      this.data.bestScore = Math.max(
        cleanBest,
        this.data.bestScoreByMode.classic || 0,
        this.data.bestScoreByMode.blitz || 0,
        this.data.bestScoreByMode.bouncy || 0,
      );
      changed = true;
    }

    if (params.discoveredToRevert && params.discoveredToRevert.length > 0) {
      for (let i = 0; i < params.discoveredToRevert.length; i++) {
        const entry = params.discoveredToRevert[i];
        const list = this.data.discoveredByTheme[entry.themeId];
        if (!list) continue;
        const idx = list.indexOf(entry.level);
        if (idx !== -1) {
          list.splice(idx, 1);
          changed = true;
        }
      }
    }

    if (changed) {
      this.save();
    }
  }

  public markTutorialCompleted(): void {
    if (this.data.hasCompletedTutorial) return;
    this.data.hasCompletedTutorial = true;
    this.save();
  }

  public saveRunSnapshot(snapshot: PersistedRunSnapshot, immediate = false): void {
    if (immediate) {
      if (this.runSnapshotTimer !== null) {
        clearTimeout(this.runSnapshotTimer);
        this.runSnapshotTimer = null;
      }
      this.pendingRunSnapshot = null;
      this.writeRunSnapshotSync(snapshot);
      return;
    }

    this.pendingRunSnapshot = snapshot;
    if (this.runSnapshotTimer === null) {
      this.runSnapshotTimer = setTimeout(() => {
        this.runSnapshotTimer = null;
        this.flushRunSnapshot();
      }, RUN_SNAPSHOT_DEBOUNCE_MS);
    }
  }

  public flushRunSnapshot(): void {
    if (this.runSnapshotTimer !== null) {
      clearTimeout(this.runSnapshotTimer);
      this.runSnapshotTimer = null;
    }
    if (!this.pendingRunSnapshot) return;
    const snap = this.pendingRunSnapshot;
    this.pendingRunSnapshot = null;
    this.writeRunSnapshotSync(snap);
  }

  private writeRunSnapshotSync(snapshot: PersistedRunSnapshot): void {
    try {
      this.adapter.setStorageItem(RUN_SNAPSHOT_KEY, JSON.stringify(snapshot));
    } catch {
      // ignore storage write errors
    }
  }

  public clearRunSnapshot(): void {
    if (this.runSnapshotTimer !== null) {
      clearTimeout(this.runSnapshotTimer);
      this.runSnapshotTimer = null;
    }
    this.pendingRunSnapshot = null;
    try {
      this.adapter.removeStorageItem(RUN_SNAPSHOT_KEY);
    } catch {
      // ignore storage errors
    }
  }

  public loadRunSnapshot(): PersistedRunSnapshot | null {
    try {
      const raw = this.adapter.getStorageItem(RUN_SNAPSHOT_KEY);
      if (!raw) return null;

      const parsed = JSON.parse(raw) as Partial<PersistedRunSnapshot>;
      if (!parsed || parsed.version !== 1 || !Array.isArray(parsed.fruits)) {
        this.clearRunSnapshot();
        return null;
      }
      if (parsed.fruits.length === 0 || parsed.fruits.length > 140) {
        this.clearRunSnapshot();
        return null;
      }

      const cleanFruits: PersistedFruitData[] = [];
      for (let i = 0; i < parsed.fruits.length; i++) {
        const f = parsed.fruits[i] as Partial<PersistedFruitData> | null | undefined;
        if (!f || typeof f !== 'object') {
          this.clearRunSnapshot();
          return null;
        }
        const isRainbow = Boolean(f.isRainbow);
        const level = Number(f.level);
        const x = Number(f.x);
        const y = Number(f.y);
        const radius = Number(f.radius);
        const angle = Number(f.angle);

        const validLevel = isRainbow
          ? level === -1
          : Number.isInteger(level) && level >= 0 && level <= 10;
        if (
          !validLevel ||
          !Number.isFinite(x) ||
          !Number.isFinite(y) ||
          !Number.isFinite(radius) ||
          !Number.isFinite(angle) ||
          radius <= 2 ||
          radius >= 220 ||
          x < 0 ||
          x > VIRTUAL_W ||
          y < -220 ||
          y > VIRTUAL_H
        ) {
          this.clearRunSnapshot();
          return null;
        }

        cleanFruits.push({
          level,
          isRainbow,
          x: Math.max(0, Math.min(VIRTUAL_W, x)),
          y: Math.max(0, Math.min(VIRTUAL_H, y)),
          radius,
          angle,
        });
      }

      const currentIsRainbow = Boolean(parsed.currentIsRainbow);
      const rawCurrentLevel = Number(parsed.currentLevel);
      const currentLevel =
        currentIsRainbow && rawCurrentLevel === -1 ? 0 : rawCurrentLevel;
      const nextLevel = Number(parsed.nextLevel);
      const maxLevelReached = Number(parsed.maxLevelReached);

      const validCurrent =
        Number.isInteger(currentLevel) && currentLevel >= 0 && currentLevel <= 10;
      const validNext = Number.isInteger(nextLevel) && nextLevel >= 0 && nextLevel <= 10;
      const validMax =
        Number.isInteger(maxLevelReached) && maxLevelReached >= 0 && maxLevelReached <= 10;

      if (!validCurrent || !validNext || !validMax || !parsed.props) {
        this.clearRunSnapshot();
        return null;
      }

      const sanitizeProp = (prop: PropType): RunPropState => {
        const entry = (parsed.props as Record<string, Partial<RunPropState> | undefined>)?.[prop];
        return {
          freeLeft: sanitizeNonNegInt(entry?.freeLeft, 0),
          adUsed: sanitizeNonNegInt(entry?.adUsed, 0),
        };
      };

      const nowMs = Date.now();
      const rawSavedAt = Number(parsed.savedAt);
      const savedAt =
        Number.isFinite(rawSavedAt) && rawSavedAt > 0
          ? Math.min(Math.floor(rawSavedAt), nowMs)
          : nowMs;

      const mode: GameMode = isValidGameMode(parsed.mode) ? parsed.mode : 'classic';
      const rawBlitzTime = Number(parsed.blitzTimeLeft);
      const blitzTimeLeft =
        mode === 'blitz'
          ? Number.isFinite(rawBlitzTime) && rawBlitzTime >= 0
            ? Math.min(600, rawBlitzTime)
            : AD_CONFIG.blitz.durationSeconds
          : 0;

      const pendingRevive = Boolean(parsed.pendingRevive);
      const rawReviveReason = parsed.reviveReason as string | undefined;
      const reviveReason: PersistedReviveReason | undefined = pendingRevive
        ? rawReviveReason === 'blitz_timeup' || rawReviveReason === 'time_up'
          ? 'blitz_timeup'
          : 'overflow'
        : undefined;

      return {
        version: 1,
        savedAt,
        mode,
        blitzTimeLeft,
        blitzOvertimeUsed: sanitizeNonNegInt(parsed.blitzOvertimeUsed, 0),
        pendingRevive,
        reviveReason,
        fruits: cleanFruits,
        score: sanitizeNonNegInt(parsed.score, 0),
        currentLevel,
        currentIsRainbow,
        nextLevel,
        maxLevelReached,
        revivesUsed: sanitizeNonNegInt(parsed.revivesUsed, 0),
        watermelonsMerged: sanitizeNonNegInt(parsed.watermelonsMerged, 0),
        runCoinsEarned: sanitizeNonNegInt(parsed.runCoinsEarned, 0),
        dropsCount: sanitizeNonNegInt(parsed.dropsCount, 0),
        props: {
          hammer: sanitizeProp('hammer'),
          shake: sanitizeProp('shake'),
          rainbow: sanitizeProp('rainbow'),
          undo: sanitizeProp('undo'),
        },
      };
    } catch {
      this.clearRunSnapshot();
      return null;
    }
  }
}
