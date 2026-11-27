import type { ThemeId } from '../config/themes';
import type { IPlatformAdapter } from '../platform/types';
import type { SaveData } from './types';

const STORAGE_KEY = 'juicy_merge_save_v1';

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
};

/**
 * 持久化存档管理（自动通过 IPlatformAdapter 映射至 wx / tt / localStorage）
 */
export class GameStore {
  private readonly adapter: IPlatformAdapter;
  private data: SaveData;

  constructor(adapter: IPlatformAdapter) {
    this.adapter = adapter;
    this.data = this.load();
    this.adapter.setMuted(this.data.muted);
  }

  private load(): SaveData {
    const raw = this.adapter.getStorageItem(STORAGE_KEY);
    if (!raw) return this.cloneDefault();

    try {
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
        bestScore: Math.max(0, Number(parsed.bestScore) || 0),
        coins: Math.max(0, Number(parsed.coins) || 0),
        activeTheme,
        unlockedThemes: unlocked,
        themeAdProgress: {
          fruit: 0,
          planet: Math.max(0, Number(parsed.themeAdProgress?.planet) || 0),
          dessert: Math.max(0, Number(parsed.themeAdProgress?.dessert) || 0),
        },
        muted: Boolean(parsed.muted),
        totalWatermelons: Math.max(0, Number(parsed.totalWatermelons) || 0),
        totalGames: Math.max(0, Number(parsed.totalGames) || 0),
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
    this.adapter.setStorageItem(STORAGE_KEY, JSON.stringify(this.data));
  }

  public getData(): SaveData {
    return this.data;
  }

  public updateBestScore(score: number): boolean {
    if (score > this.data.bestScore) {
      this.data.bestScore = score;
      this.save();
      return true;
    }
    return false;
  }

  public addCoins(amount: number): void {
    if (amount <= 0) return;
    this.data.coins += Math.floor(amount);
    this.save();
  }

  public spendCoins(amount: number): boolean {
    if (this.data.coins < amount) return false;
    this.data.coins -= amount;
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
}
