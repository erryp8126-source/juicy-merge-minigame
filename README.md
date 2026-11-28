# 🍉 元气大西瓜

一款零运行时依赖、首包极小的轻量级物理合成休闲小游戏，支持 **微信小游戏 (`wx`)** 与 **抖音小游戏 (`tt`)** 双端适配，内置完整的 IAA 商业化激励视频、Banner 高度安全区联动、插屏频控、多模式排行榜与本地调试台（仅开发环境启用）。

## ✨ 核心玩法与体验

- **11 级物理合成进化链**：支持 5 套纯 Canvas 矢量绘制主题，每套均拥有独立的 11 级合成体系（两个满级球体相撞触发大爆破加分与额外金币）。
- **零依赖 2D 圆形刚体物理**：6 子步防穿模碰撞、按面积加权质量、真实滚动与摩擦、连击（Combo）倍率加分与五声音阶程序化音效。
- **3 种可切换玩法模式**（各自独立记录历史最高分与断点续局状态，局中切换与重开具备二次确认防误触）：
  - **经典模式 (`classic`)**：标准重力与碰撞弹性，稳健冲分。
  - **90 秒冲刺 (`blitz`)**：`0.26s` 更短投放冷却 + 90 秒限时抢分；倒计时归零时每局可观看 1 次激励视频加时 `+20` 秒（`blitz_overtime`）。
  - **弹跳狂欢 (`bouncy`)**：更轻重力（~72%）与更高碰撞弹性系数，触发更多意外连锁弹跳合成。
- **5 套纯 Canvas 主题皮肤**（商店分页展示）：
  - `元气果园`（经典鲜果，默认免费）
  - `星河漫游`（宇宙星球，看 2 次激励视频或 300 金币解锁）
  - `甜蜜烘焙`（梦幻甜品，看 2 次激励视频或 500 金币解锁）
  - `卡皮巴拉温泉`（佛系水豚，看 2 次激励视频或 400 金币解锁）
  - `招财喵星人`（福气萌猫，看 2 次激励视频或 600 金币解锁）
- **主题图鉴收集（共 55 项）**：任意主题首次合出 4–10 级新图鉴均有一次性金币奖励（+10 ~ +100 金币）与队列祝贺横幅，商店卡片实时统计每套主题与总图鉴解锁进度。

## 💰 内置商业化变现（IAA）机制

| 变现场景 | 广告形式 | 触发与防滥用规则 |
| --- | --- | --- |
| **溢出复活续命** | 激励视频 (`revive`) | 越过警戒线 3 秒后触发；清除上半区危险球体 + 结算爆破分 + 3.5 秒护盾；**每局限 2 次** |
| **冲刺加时续命** | 激励视频 (`blitz_overtime`) | 「90秒冲刺」模式时间归零时触发；立即增加 **+20 秒**继续冲分；**每局限 1 次** |
| **局内 4 大道具** | 激励视频 / 金币 (`prop_*`) | **小锤子**（点击单消）、**万能彩球**（碰谁升一级）、**摇一摇**（物理晃动连消）、**撤回一步**（含二次确认，精准回退棋盘与该步奖励并保留已装填彩球） |
| **结算双倍奖励** | 激励视频 (`double_coins`) | 局末结算页点击翻倍领取金币，单局仅可触发 1 次 |
| **主题皮肤解锁** | 激励视频 (`unlock_skin`) | 累计观看 2 次激励视频永久解锁（进度持久化保存），亦支持金币直接兑换 |
| **底部 Banner** | Banner (`banner`) | 监听原生 `bannerAd.onResize` 实时纳入底部安全区并重算画布视口，避免遮挡底部道具栏 |
| **局间插屏** | 插屏 (`interstitial`) | 首局免打扰、每 2 局尝试触发 1 次、90 秒冷却、刚看完激励视频后 30 秒免打扰 |

## 🚀 快速启动与打包

```bash
# 1. 安装依赖
npm install

# 2. 启动浏览器本地试玩（仅开发环境自动挂载右上角「📊 IAA 调试台」）
npm run dev

# 3. 类型检查
npm run typecheck

# 4. 打包 H5 生产版本（输出到 dist/，自动剥离调试台与测试占位文案）
npm run build

# 5. 一键打包微信 & 抖音小游戏工程（输出到 dist-minigame/wechat 与 dist-minigame/douyin）
npm run build:minigame
```

## 📱 上线微信 / 抖音小游戏步骤

1. 在微信公众平台或抖音开放平台开通「流量主」，分别创建 **激励视频广告**、**Banner 广告** 和 **插屏广告**。
2. 打开 [src/config/adConfig.ts](src/config/adConfig.ts)，将 `wechat` 与 `douyin` 中的 `adUnitId` 替换为你的真实广告位 ID。
3. 将 [minigame/wechat/project.config.json](minigame/wechat/project.config.json) 和 [minigame/douyin/project.config.json](minigame/douyin/project.config.json) 中的 `appid` 替换为你的小游戏 AppID。
4. 执行 `npm run build:minigame`，随后分别使用 **微信开发者工具** 导入 `dist-minigame/wechat`、使用 **抖音开发者工具** 导入 `dist-minigame/douyin` 即可真机预览与提审。

## 🗂️ 目录结构

```text
src/
├── vite-env.d.ts                 # Vite 客户端环境变量类型声明
├── config/
│   ├── adConfig.ts               # 双端广告位 ID、复活/加时/道具限次与插屏频控配置
│   └── themes.ts                 # 11 级参数、图鉴奖励与 5 套纯 Canvas 主题皮肤配置
├── platform/
│   ├── types.ts                  # 统一平台接口与单调时钟工具
│   ├── AdManager.ts              # 商业化调度中心（防连点、结果校验、频控、漏斗统计）
│   ├── MiniGameAudioPool.ts      # 小游戏多实例受控音频池
│   ├── WeChatPlatformAdapter.ts  # 微信小游戏 wx API 适配层
│   ├── DouyinPlatformAdapter.ts  # 抖音小游戏 tt API 适配层
│   ├── WebPlatformAdapter.ts     # H5 浏览器适配层
│   ├── SoundSynth.ts             # 零资源 Web Audio 程序化音效合成器
│   └── createPlatform.ts         # 运行时平台自动探测工厂（优先识别 tt）
├── game/
│   ├── types.ts                  # 核心玩法模式、图鉴及虚拟画布布局常量
│   ├── PhysicsEngine.ts          # 轻量级 2D 圆形刚体物理引擎（经典/弹跳物理参数）
│   ├── Renderer.ts               # 全 Canvas 2D 矢量绘制引擎（离屏图集缓存、零 DOM 依赖）
│   ├── Store.ts                  # 本地存档、图鉴记录、断点续局与撤回奖励回滚
│   └── GameEngine.ts             # 主循环、模式状态机与防误触/防刷档保护
├── web/
│   ├── styles.css                # 浏览器手机壳与模拟广告弹窗样式
│   ├── WebAdOverlay.ts           # 浏览器模拟激励视频/插屏/分享兜底弹窗
│   └── WebDebugPanel.ts          # 仅 DEV 环境按需加载的 IAA 商业化调试抽屉
├── main.ts                       # Web 端启动入口
└── minigame-entry.ts             # 微信/抖音小游戏零 DOM 打包入口
```
