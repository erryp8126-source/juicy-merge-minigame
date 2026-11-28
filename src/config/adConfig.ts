export type PropType = 'hammer' | 'rainbow' | 'shake' | 'undo';

export type RewardedAdScene =
  | 'revive'
  | 'blitz_overtime'
  | 'prop_hammer'
  | 'prop_rainbow'
  | 'prop_shake'
  | 'prop_undo'
  | 'double_coins'
  | 'unlock_skin';

export interface PropRule {
  id: PropType;
  label: string;
  shortDesc: string;
  icon: string;
  initialFreePerRun: number;
  coinCost: number;
  maxAdUsesPerRun: number;
}

export interface PlatformAdUnits {
  rewardedVideo: string;
  banner: string;
  interstitial: string;
}

export const AD_CONFIG = {
  /**
   * 微信小游戏广告位 ID（在微信公众平台「流量主」后台创建后替换此处）
   * 留空或保留占位符时，适配层会自动降级提示并避免崩溃
   */
  wechat: {
    rewardedVideo: 'adunit-wx-rewarded-video-replace-me',
    banner: 'adunit-wx-banner-replace-me',
    interstitial: 'adunit-wx-interstitial-replace-me',
  } satisfies PlatformAdUnits,

  /**
   * 抖音小游戏广告位 ID（在抖音开放平台「流量主」后台创建后替换此处）
   */
  douyin: {
    rewardedVideo: 'adunit-tt-rewarded-video-replace-me',
    banner: 'adunit-tt-banner-replace-me',
    interstitial: 'adunit-tt-interstitial-replace-me',
  } satisfies PlatformAdUnits,

  /** 复活与保底变现策略 */
  revive: {
    /** 单局最大复活次数（防无限刷分） */
    maxPerRun: 2,
    /** 复活后警戒线免伤保护时长（秒） */
    safeSeconds: 3.5,
    /** 复活时至少清出的危险比例（按容器顶部向下） */
    clearTopRatio: 0.48,
  },

  /** 90秒极速冲刺模式配置 */
  blitz: {
    /** 默认对局总时长（秒） */
    durationSeconds: 90,
    /** 看激励视频加时时长（秒） */
    overtimeSeconds: 20,
    /** 单局最多允许加时次数 */
    maxOvertimePerRun: 1,
  },

  /** 局内道具商业化与限次配置 */
  props: {
    hammer: {
      id: 'hammer',
      label: '小锤子',
      shortDesc: '点击消除任意一个水果',
      icon: '🔨',
      initialFreePerRun: 1,
      coinCost: 80,
      maxAdUsesPerRun: 4,
    },
    rainbow: {
      id: 'rainbow',
      label: '万能球',
      shortDesc: '碰到任意水果直接升级',
      icon: '🌈',
      initialFreePerRun: 0,
      coinCost: 100,
      maxAdUsesPerRun: 3,
    },
    shake: {
      id: 'shake',
      label: '摇一摇',
      shortDesc: '强力摇晃触发连锁合成',
      icon: '📳',
      initialFreePerRun: 1,
      coinCost: 60,
      maxAdUsesPerRun: 3,
    },
    undo: {
      id: 'undo',
      label: '撤回',
      shortDesc: '撤销上一次水果投放',
      icon: '↩️',
      initialFreePerRun: 1,
      coinCost: 50,
      maxAdUsesPerRun: 4,
    },
  } satisfies Record<PropType, PropRule>,

  /** 局间插屏广告频控（严格遵守微信/抖音防骚扰审核规范） */
  interstitial: {
    /** 新手保护：前 N 局不弹插屏 */
    minGamesBeforeFirst: 2,
    /** 每隔 N 局结束尝试展示一次 */
    everyNGames: 2,
    /** 两次插屏最小间隔（毫秒） */
    cooldownMs: 90_000,
    /** 刚看完激励视频后的免打扰冷却（毫秒） */
    afterRewardCooldownMs: 30_000,
  },

  /** 激励视频单次请求防连点冷却（毫秒） */
  rewardedClickLockMs: 800,

  /** Web 模拟激励视频默认倒计时（秒） */
  webMockVideoSeconds: 5,
} as const;
