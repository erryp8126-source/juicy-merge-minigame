import type { PropType } from '../config/adConfig';
import type { ThemeId } from '../config/themes';
import type { IPlatformAdapter } from '../platform/types';
import type {
  PersistedFruitData,
  PersistedRunSnapshot,
  RunPropState,
  SaveData,
} from './types';

const STORAGE_KEY = 'juicy_merge_save_v1';
const RUN_SNAPSHOT_KEY = 'juicy_merge_run_snapshot_v1';
const SAVE_DEBOUNCE_MS = 400;
const RUN_SNAPSHOT_DEBOUNCE_MS = 450;

const DEFAULT_SAVE: SaveData = {
  bestScore: 0,
  coins: 120,
  activeTheme: 'fruit',
  unlockedThemes: ['fruit'],
  themeAdProgress: {
    fruit: 0,
    planet: 0,
    dessert: 0,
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
      const unlocked: ThemeId[] = Array.isArray(parsed.unlockedThemes)
        ? parsed.unlockedThemes.filter(
            (t): t is ThemeId => t === 'fruit' || t === 'planet' || t === 'dessert',
          )
        : ['fruit'];
      if (!unlocked.includes('fruit')) unlocked.unshift('fruit');

      const activeTheme: ThemeId =
        parsed.activeTheme && unlocked.includes(parsed.activeTheme) ? parsed.activeTheme : 'fruit';

      return {
        bestScore: sanitizeNonNegInt(parsed.bestScore, 0),
        coins: sanitizeNonNegInt(parsed.coins, DEFAULT_SAVE.coins),
        activeTheme,
        unlockedThemes: unlocked,
        themeAdProgress: {
          fruit: 0,
          planet: sanitizeNonNegInt(parsed.themeAdProgress?.planet, 0),
          dessert: sanitizeNonNegInt(parsed.themeAdProgress?.dessert, 0),
        },
        muted: Boolean(parsed.muted),
        totalWatermelons: sanitizeNonNegInt(parsed.totalWatermelons, 0),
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
      unlockedThemes: [...DEFAULT_SAVE.unlockedThemes],
      themeAdProgress: { ...DEFAULT_SAVE.themeAdProgress },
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
      this.cachedData = Object.freeze({
        ...this.data,
        unlockedThemes: Object.freeze([...this.data.unlockedThemes]) as ThemeId[],
        themeAdProgress: Object.freeze({ ...this.data.themeAdProgress }),
      });
    }
    return this.cachedData;
  }

  public updateBestScore(score: number): boolean {
    if (!Number.isFinite(score)) return false;
    const clean = Math.max(0, Math.floor(score));
    if (clean > this.data.bestScore) {
      this.data.bestScore = clean;
      this.save();
      return true;
    }
    return false;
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
          x > 420 ||
          y < 0 ||
          y > 780
        ) {
          this.clearRunSnapshot();
          return null;
        }

        cleanFruits.push({ level, isRainbow, x, y, radius, angle });
      }

      const currentIsRainbow = Boolean(parsed.currentIsRainbow);
      const currentLevel = Number(parsed.currentLevel);
      const nextLevel = Number(parsed.nextLevel);
      const maxLevelReached = Number(parsed.maxLevelReached);

      const validCurrent = currentIsRainbow
        ? currentLevel === -1
        : Number.isInteger(currentLevel) && currentLevel >= 0 && currentLevel <= 10;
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

      return {
        version: 1,
        savedAt,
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
