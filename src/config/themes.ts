export type ThemeId = 'fruit' | 'planet' | 'dessert' | 'capybara' | 'cats';

export const THEME_IDS: readonly ThemeId[] = [
  'fruit',
  'planet',
  'dessert',
  'capybara',
  'cats',
];

export const DISCOVERY_REWARD_COINS = [0, 0, 0, 0, 10, 15, 20, 30, 45, 65, 100] as const;

export interface ItemTierDef {
  level: number;
  name: string;
  radius: number;
  score: number;
  baseColor: string;
  lightColor: string;
  darkColor: string;
  accentColor: string;
  pattern:
    | 'blueberry'
    | 'cherry'
    | 'orange'
    | 'lemon'
    | 'kiwi'
    | 'tomato'
    | 'peach'
    | 'pineapple'
    | 'coconut'
    | 'halfmelon'
    | 'watermelon'
    | 'crater'
    | 'band'
    | 'earth'
    | 'ringed'
    | 'sun'
    | 'macaron'
    | 'cookie'
    | 'donut'
    | 'pudding'
    | 'cupcake'
    | 'cake'
    | 'yuzu'
    | 'duck'
    | 'capy_baby'
    | 'capy_towel'
    | 'capy_yuzu'
    | 'capy_leaf'
    | 'capy_king'
    | 'cat_bell'
    | 'cat_kitten'
    | 'cat_cow'
    | 'cat_calico'
    | 'cat_ragdoll'
    | 'cat_tabby'
    | 'cat_lucky'
    | 'cat_king';
}

export interface ThemeDef {
  id: ThemeId;
  name: string;
  subtitle: string;
  unlockCoins: number;
  unlockAdsRequired: number;
  bgTop: string;
  bgBottom: string;
  jarFill: string;
  jarBorder: string;
  jarWallAccent: string;
  hudCardBg: string;
  hudText: string;
  hudSubText: string;
  accentPrimary: string;
  accentSecondary: string;
  isDark: boolean;
  items: ItemTierDef[];
}

export const TIER_RADII = [16, 21, 27, 34, 41, 49, 57, 66, 76, 87, 99] as const;
export const TIER_SCORES = [2, 4, 8, 16, 32, 64, 128, 256, 512, 1024, 2048] as const;

export const THEMES: Record<ThemeId, ThemeDef> = {
  fruit: {
    id: 'fruit',
    name: '元气果园',
    subtitle: '经典爆汁鲜果合成',
    unlockCoins: 0,
    unlockAdsRequired: 0,
    bgTop: '#FFF7E6',
    bgBottom: '#FFE0B5',
    jarFill: 'rgba(255, 250, 240, 0.72)',
    jarBorder: '#E69F52',
    jarWallAccent: '#FFF4DF',
    hudCardBg: 'rgba(255, 255, 255, 0.88)',
    hudText: '#5A3114',
    hudSubText: '#9C6B3B',
    accentPrimary: '#FF6B35',
    accentSecondary: '#4CAF50',
    isDark: false,
    items: [
      { level: 0, name: '蓝莓', radius: TIER_RADII[0], score: TIER_SCORES[0], baseColor: '#6E5CE6', lightColor: '#A69BFF', darkColor: '#4835B0', accentColor: '#C5BFFF', pattern: 'blueberry' },
      { level: 1, name: '樱桃', radius: TIER_RADII[1], score: TIER_SCORES[1], baseColor: '#FF4769', lightColor: '#FF8AA0', darkColor: '#C9183B', accentColor: '#56C45A', pattern: 'cherry' },
      { level: 2, name: '金桔', radius: TIER_RADII[2], score: TIER_SCORES[2], baseColor: '#FF922B', lightColor: '#FFC078', darkColor: '#D96200', accentColor: '#47B84E', pattern: 'orange' },
      { level: 3, name: '柠檬', radius: TIER_RADII[3], score: TIER_SCORES[3], baseColor: '#FFD43B', lightColor: '#FFF099', darkColor: '#E0A800', accentColor: '#FFFBE6', pattern: 'lemon' },
      { level: 4, name: '猕猴桃', radius: TIER_RADII[4], score: TIER_SCORES[4], baseColor: '#74C64D', lightColor: '#B5EA89', darkColor: '#4B8E2C', accentColor: '#F6FFE8', pattern: 'kiwi' },
      { level: 5, name: '番茄', radius: TIER_RADII[5], score: TIER_SCORES[5], baseColor: '#FA5252', lightColor: '#FF9494', darkColor: '#C92A2A', accentColor: '#40C057', pattern: 'tomato' },
      { level: 6, name: '水蜜桃', radius: TIER_RADII[6], score: TIER_SCORES[6], baseColor: '#FF94B2', lightColor: '#FFD1DF', darkColor: '#E6537F', accentColor: '#FFE8A3', pattern: 'peach' },
      { level: 7, name: '菠萝', radius: TIER_RADII[7], score: TIER_SCORES[7], baseColor: '#F5B82E', lightColor: '#FFE082', darkColor: '#C48400', accentColor: '#37B24D', pattern: 'pineapple' },
      { level: 8, name: '椰子', radius: TIER_RADII[8], score: TIER_SCORES[8], baseColor: '#9C6B4E', lightColor: '#D4A88B', darkColor: '#694029', accentColor: '#FFFDF8', pattern: 'coconut' },
      { level: 9, name: '半瓜', radius: TIER_RADII[9], score: TIER_SCORES[9], baseColor: '#FF5C77', lightColor: '#FF9EAE', darkColor: '#34A853', accentColor: '#2D1B1E', pattern: 'halfmelon' },
      { level: 10, name: '大西瓜', radius: TIER_RADII[10], score: TIER_SCORES[10], baseColor: '#2FB344', lightColor: '#8CE99A', darkColor: '#146B25', accentColor: '#0E4F1B', pattern: 'watermelon' },
    ],
  },

  planet: {
    id: 'planet',
    name: '星河漫游',
    subtitle: '浩瀚宇宙星球合成',
    unlockCoins: 300,
    unlockAdsRequired: 2,
    bgTop: '#0F1535',
    bgBottom: '#23164B',
    jarFill: 'rgba(34, 44, 98, 0.82)',
    jarBorder: '#8B9BFF',
    jarWallAccent: '#C7D2FE',
    hudCardBg: 'rgba(38, 49, 108, 0.92)',
    hudText: '#F8FAFF',
    hudSubText: '#C7D2FE',
    accentPrimary: '#7C5CFF',
    accentSecondary: '#38BDF8',
    isDark: true,
    items: [
      { level: 0, name: '流星', radius: TIER_RADII[0], score: TIER_SCORES[0], baseColor: '#94A3B8', lightColor: '#E2E8F0', darkColor: '#475569', accentColor: '#CBD5E1', pattern: 'crater' },
      { level: 1, name: '月球', radius: TIER_RADII[1], score: TIER_SCORES[1], baseColor: '#E2E8F0', lightColor: '#FFFFFF', darkColor: '#94A3B8', accentColor: '#94A3B8', pattern: 'crater' },
      { level: 2, name: '水星', radius: TIER_RADII[2], score: TIER_SCORES[2], baseColor: '#A78BFA', lightColor: '#DDD6FE', darkColor: '#6D28D9', accentColor: '#C4B5FD', pattern: 'crater' },
      { level: 3, name: '火星', radius: TIER_RADII[3], score: TIER_SCORES[3], baseColor: '#F97316', lightColor: '#FDBA74', darkColor: '#C2410C', accentColor: '#FED7AA', pattern: 'crater' },
      { level: 4, name: '金星', radius: TIER_RADII[4], score: TIER_SCORES[4], baseColor: '#FACC15', lightColor: '#FEF08A', darkColor: '#CA8A04', accentColor: '#FEF9C3', pattern: 'band' },
      { level: 5, name: '地球', radius: TIER_RADII[5], score: TIER_SCORES[5], baseColor: '#38BDF8', lightColor: '#BAE6FD', darkColor: '#0369A1', accentColor: '#4ADE80', pattern: 'earth' },
      { level: 6, name: '海王星', radius: TIER_RADII[6], score: TIER_SCORES[6], baseColor: '#3B82F6', lightColor: '#93C5FD', darkColor: '#1D4ED8', accentColor: '#DBEAFE', pattern: 'band' },
      { level: 7, name: '天王星', radius: TIER_RADII[7], score: TIER_SCORES[7], baseColor: '#2DD4BF', lightColor: '#99F6E4', darkColor: '#0F766E', accentColor: '#CCFBF1', pattern: 'ringed' },
      { level: 8, name: '土星', radius: TIER_RADII[8], score: TIER_SCORES[8], baseColor: '#F59E0B', lightColor: '#FDE68A', darkColor: '#B45309', accentColor: '#FEF3C7', pattern: 'ringed' },
      { level: 9, name: '木星', radius: TIER_RADII[9], score: TIER_SCORES[9], baseColor: '#EA580C', lightColor: '#FDBA74', darkColor: '#9A3412', accentColor: '#FEF3C7', pattern: 'band' },
      { level: 10, name: '太阳', radius: TIER_RADII[10], score: TIER_SCORES[10], baseColor: '#FF9900', lightColor: '#FFF176', darkColor: '#E65100', accentColor: '#FFFDE7', pattern: 'sun' },
    ],
  },

  dessert: {
    id: 'dessert',
    name: '甜蜜烘焙',
    subtitle: '马卡龙梦幻甜品屋',
    unlockCoins: 500,
    unlockAdsRequired: 2,
    bgTop: '#FFF0F6',
    bgBottom: '#F3D9FA',
    jarFill: 'rgba(255, 248, 252, 0.78)',
    jarBorder: '#E599F7',
    jarWallAccent: '#FFF0F6',
    hudCardBg: 'rgba(255, 255, 255, 0.9)',
    hudText: '#66245B',
    hudSubText: '#A8558F',
    accentPrimary: '#EC4899',
    accentSecondary: '#A855F7',
    isDark: false,
    items: [
      { level: 0, name: '糖豆', radius: TIER_RADII[0], score: TIER_SCORES[0], baseColor: '#F472B6', lightColor: '#FBCFE8', darkColor: '#DB2777', accentColor: '#FFFFFF', pattern: 'macaron' },
      { level: 1, name: '马卡龙', radius: TIER_RADII[1], score: TIER_SCORES[1], baseColor: '#C084FC', lightColor: '#E9D5FF', darkColor: '#9333EA', accentColor: '#FEF9C3', pattern: 'macaron' },
      { level: 2, name: '曲奇', radius: TIER_RADII[2], score: TIER_SCORES[2], baseColor: '#D99B52', lightColor: '#F5D0A9', darkColor: '#9A5B1F', accentColor: '#5C3317', pattern: 'cookie' },
      { level: 3, name: '甜甜圈', radius: TIER_RADII[3], score: TIER_SCORES[3], baseColor: '#FB7185', lightColor: '#FECDD3', darkColor: '#E11D48', accentColor: '#FDE047', pattern: 'donut' },
      { level: 4, name: '布丁', radius: TIER_RADII[4], score: TIER_SCORES[4], baseColor: '#FDE047', lightColor: '#FEF9C3', darkColor: '#CA8A04', accentColor: '#9A3412', pattern: 'pudding' },
      { level: 5, name: '泡芙', radius: TIER_RADII[5], score: TIER_SCORES[5], baseColor: '#FDBA74', lightColor: '#FFEDD5', darkColor: '#EA580C', accentColor: '#FFFBEB', pattern: 'cookie' },
      { level: 6, name: '纸杯蛋糕', radius: TIER_RADII[6], score: TIER_SCORES[6], baseColor: '#F9A8D4', lightColor: '#FCE7F3', darkColor: '#DB2777', accentColor: '#EF4444', pattern: 'cupcake' },
      { level: 7, name: '抹茶卷', radius: TIER_RADII[7], score: TIER_SCORES[7], baseColor: '#86EFAC', lightColor: '#DCFCE7', darkColor: '#16A34A', accentColor: '#FFFBEB', pattern: 'donut' },
      { level: 8, name: '草莓大福', radius: TIER_RADII[8], score: TIER_SCORES[8], baseColor: '#FFF1F2', lightColor: '#FFFFFF', darkColor: '#FDA4AF', accentColor: '#F43F5E', pattern: 'cupcake' },
      { level: 9, name: '蓝莓慕斯', radius: TIER_RADII[9], score: TIER_SCORES[9], baseColor: '#93C5FD', lightColor: '#DBEAFE', darkColor: '#2563EB', accentColor: '#FDF2F8', pattern: 'pudding' },
      { level: 10, name: '梦幻蛋糕', radius: TIER_RADII[10], score: TIER_SCORES[10], baseColor: '#F472B6', lightColor: '#FDF2F8', darkColor: '#BE185D', accentColor: '#FACC15', pattern: 'cake' },
    ],
  },

  capybara: {
    id: 'capybara',
    name: '卡皮巴拉温泉',
    subtitle: '佛系水豚暖泉物语',
    unlockCoins: 400,
    unlockAdsRequired: 2,
    bgTop: '#FFF6E5',
    bgBottom: '#F5DCB8',
    jarFill: 'rgba(255, 250, 238, 0.76)',
    jarBorder: '#C68B59',
    jarWallAccent: '#FFF4DC',
    hudCardBg: 'rgba(255, 255, 255, 0.9)',
    hudText: '#5C3A21',
    hudSubText: '#9C6B43',
    accentPrimary: '#EA8C38',
    accentSecondary: '#65A30D',
    isDark: false,
    items: [
      { level: 0, name: '小橘子', radius: TIER_RADII[0], score: TIER_SCORES[0], baseColor: '#FB923C', lightColor: '#FED7AA', darkColor: '#C2410C', accentColor: '#4D7C0F', pattern: 'yuzu' },
      { level: 1, name: '温泉鸭', radius: TIER_RADII[1], score: TIER_SCORES[1], baseColor: '#FACC15', lightColor: '#FEF9C3', darkColor: '#CA8A04', accentColor: '#F97316', pattern: 'duck' },
      { level: 2, name: '毛球幼豚', radius: TIER_RADII[2], score: TIER_SCORES[2], baseColor: '#C29368', lightColor: '#EBD3BA', darkColor: '#8B5E3C', accentColor: '#FFF8EC', pattern: 'capy_baby' },
      { level: 3, name: '浴巾幼豚', radius: TIER_RADII[3], score: TIER_SCORES[3], baseColor: '#B88456', lightColor: '#E6C9AD', darkColor: '#7C4D2B', accentColor: '#FFFFFF', pattern: 'capy_towel' },
      { level: 4, name: '头顶小橘豚', radius: TIER_RADII[4], score: TIER_SCORES[4], baseColor: '#AC7648', lightColor: '#DDBB99', darkColor: '#734522', accentColor: '#FB923C', pattern: 'capy_yuzu' },
      { level: 5, name: '荷叶水豚', radius: TIER_RADII[5], score: TIER_SCORES[5], baseColor: '#9E683B', lightColor: '#D6AF8B', darkColor: '#693D1B', accentColor: '#65A30D', pattern: 'capy_leaf' },
      { level: 6, name: '柚子汤豚', radius: TIER_RADII[6], score: TIER_SCORES[6], baseColor: '#965F34', lightColor: '#CFA37D', darkColor: '#5E3415', accentColor: '#F97316', pattern: 'capy_yuzu' },
      { level: 7, name: '蒸汽温泉豚', radius: TIER_RADII[7], score: TIER_SCORES[7], baseColor: '#8D582E', lightColor: '#C99C75', darkColor: '#562F12', accentColor: '#FEF3C7', pattern: 'capy_towel' },
      { level: 8, name: '大号卡皮', radius: TIER_RADII[8], score: TIER_SCORES[8], baseColor: '#845028', lightColor: '#C2936B', darkColor: '#4E290F', accentColor: '#84CC16', pattern: 'capy_leaf' },
      { level: 9, name: '尊享大豚总', radius: TIER_RADII[9], score: TIER_SCORES[9], baseColor: '#7A4721', lightColor: '#BB8B62', darkColor: '#47230C', accentColor: '#FB923C', pattern: 'capy_yuzu' },
      { level: 10, name: '佛系豚王', radius: TIER_RADII[10], score: TIER_SCORES[10], baseColor: '#713F1B', lightColor: '#BA875E', darkColor: '#3E1D08', accentColor: '#FACC15', pattern: 'capy_king' },
    ],
  },

  cats: {
    id: 'cats',
    name: '招财喵星人',
    subtitle: '福气招财萌猫养成',
    unlockCoins: 600,
    unlockAdsRequired: 2,
    bgTop: '#FFF3EE',
    bgBottom: '#FFD9CF',
    jarFill: 'rgba(255, 249, 246, 0.78)',
    jarBorder: '#E86F52',
    jarWallAccent: '#FFF3EE',
    hudCardBg: 'rgba(255, 255, 255, 0.9)',
    hudText: '#5E2318',
    hudSubText: '#A85644',
    accentPrimary: '#EF4444',
    accentSecondary: '#F59E0B',
    isDark: false,
    items: [
      { level: 0, name: '小铃铛', radius: TIER_RADII[0], score: TIER_SCORES[0], baseColor: '#FACC15', lightColor: '#FEF08A', darkColor: '#CA8A04', accentColor: '#EF4444', pattern: 'cat_bell' },
      { level: 1, name: '小奶猫', radius: TIER_RADII[1], score: TIER_SCORES[1], baseColor: '#FFF7ED', lightColor: '#FFFFFF', darkColor: '#E2CBB5', accentColor: '#FDA4AF', pattern: 'cat_kitten' },
      { level: 2, name: '奶牛猫', radius: TIER_RADII[2], score: TIER_SCORES[2], baseColor: '#F8FAFC', lightColor: '#FFFFFF', darkColor: '#CBD5E1', accentColor: '#334155', pattern: 'cat_cow' },
      { level: 3, name: '三花猫', radius: TIER_RADII[3], score: TIER_SCORES[3], baseColor: '#FFFBEB', lightColor: '#FFFFFF', darkColor: '#E5D3B3', accentColor: '#F97316', pattern: 'cat_calico' },
      { level: 4, name: '布偶猫', radius: TIER_RADII[4], score: TIER_SCORES[4], baseColor: '#F5EFE6', lightColor: '#FFFFFF', darkColor: '#C5B4A3', accentColor: '#8D7B68', pattern: 'cat_ragdoll' },
      { level: 5, name: '虎斑橘猫', radius: TIER_RADII[5], score: TIER_SCORES[5], baseColor: '#FB923C', lightColor: '#FED7AA', darkColor: '#C2410C', accentColor: '#9A3412', pattern: 'cat_tabby' },
      { level: 6, name: '围巾福猫', radius: TIER_RADII[6], score: TIER_SCORES[6], baseColor: '#FFFDF7', lightColor: '#FFFFFF', darkColor: '#E7D5C4', accentColor: '#EF4444', pattern: 'cat_lucky' },
      { level: 7, name: '金铃大猫', radius: TIER_RADII[7], score: TIER_SCORES[7], baseColor: '#F59E0B', lightColor: '#FDE68A', darkColor: '#B45309', accentColor: '#7C2D12', pattern: 'cat_tabby' },
      { level: 8, name: '御守招财猫', radius: TIER_RADII[8], score: TIER_SCORES[8], baseColor: '#FEF3C7', lightColor: '#FFFFFF', darkColor: '#E5C07B', accentColor: '#DC2626', pattern: 'cat_lucky' },
      { level: 9, name: '千两猫大人', radius: TIER_RADII[9], score: TIER_SCORES[9], baseColor: '#FDBA74', lightColor: '#FFEDD5', darkColor: '#C2410C', accentColor: '#FACC15', pattern: 'cat_calico' },
      { level: 10, name: '胖橘招财王', radius: TIER_RADII[10], score: TIER_SCORES[10], baseColor: '#F97316', lightColor: '#FDBA74', darkColor: '#B45309', accentColor: '#FACC15', pattern: 'cat_king' },
    ],
  },
};

export const THEME_LIST: ThemeDef[] = [
  THEMES.fruit,
  THEMES.planet,
  THEMES.dessert,
  THEMES.capybara,
  THEMES.cats,
];
