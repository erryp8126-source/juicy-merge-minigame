# 🍉 元气大西瓜（Juicy Merge）

一款零运行时依赖、首包极小的轻量级物理合成休闲小游戏，支持 **微信小游戏 (`wx`)** 与 **抖音小游戏 (`tt`)** 双端适配，内置完整的 IAA 商业化激励视频、Banner 安全区、插屏频控与 Web 端高仿真广告调试台。

## ✨ 核心玩法与体验

- **11 级物理合成进化链**：蓝莓 → 樱桃 → 金桔 → 柠檬 → 猕猴桃 → 番茄 → 水蜜桃 → 菠萝 → 椰子 → 半瓜 → **大西瓜**（两个大西瓜相撞触发满级爆破大丰收）。
- **零依赖 2D 圆形刚体物理**：6 子步防穿模碰撞、按面积加权质量、真实滚动与摩擦、连击（Combo）倍率加分与五声音阶解压音效。
- **3 套可解锁主题皮肤**：
  - `元气果园`（默认免费）
  - `星河漫游`（浩瀚宇宙星球主题，看 2 次激励视频或 300 金币解锁）
  - `甜蜜烘焙`（马卡龙甜品主题，看 2 次激励视频或 500 金币解锁）

## 💰 内置商业化变现（IAA）机制

| 变现场景 | 广告形式 | 触发与防滥用规则 |
| --- | --- | --- |
| **失败复活续命** | 激励视频 (`revive`) | 越过警戒线 3 秒后触发；清除上半区危险水果 + 结算爆破分 + 3.5 秒护盾；**每局限 2 次** |
| **局内 4 大道具** | 激励视频 / 金币 (`prop_*`) | **小锤子**（点击单消）、**万能彩球**（碰谁升一级）、**摇一摇**（物理晃动连消）、**撤回一步**；免费次数用尽后可看视频免费使用（每局均设上限）或花金币使用 |
| **结算双倍奖励** | 激励视频 (`double_coins`) | 局末结算页点击翻倍领取金币，单局仅可触发 1 次 |
| **主题皮肤解锁** | 激励视频 (`unlock_skin`) | 累计观看 2 次激励视频永久解锁（进度持久化保存），亦支持金币直接兑换 |
| **底部 Banner** | Banner (`banner`) | 底部固定预留 `58px` 独立安全区，距道具栏保持防误触间距，符合双端过审规范 |
| **局间插屏** | 插屏 (`interstitial`) | 首局免打扰、每 2 局尝试触发 1 次、90 秒冷却、刚看完激励视频后 30 秒免打扰 |

## 🚀 快速启动与打包

```bash
# 1. 安装依赖
npm install

# 2. 启动浏览器本地试玩（含高仿真激励视频模拟器 + 右上角「📊 IAA 调试台」）
npm run dev

# 3. 打包 H5 生产版本（输出到 dist/）
npm run build

# 4. 一键打包微信 & 抖音小游戏工程（输出到 dist-minigame/wechat 与 dist-minigame/douyin）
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
├── config/
│   ├── adConfig.ts               # 双端广告位 ID、复活/道具限次与插屏频控配置
│   └── themes.ts                 # 11 级水果参数与 3 套主题皮肤配置
├── platform/
│   ├── types.ts                  # 统一平台接口（存储、广告、触摸、音频、震动、埋点）
│   ├── AdManager.ts              # 商业化调度中心（防连点、结果校验、频控、漏斗统计）
│   ├── WeChatPlatformAdapter.ts  # 微信小游戏 wx API 适配层
│   ├── DouyinPlatformAdapter.ts  # 抖音小游戏 tt API 适配层
│   ├── WebPlatformAdapter.ts     # H5 浏览器适配层
│   ├── SoundSynth.ts             # 零资源 Web Audio 程序化音效合成器
│   └── createPlatform.ts         # 运行时平台自动探测工厂（优先识别 tt）
├── game/
│   ├── types.ts                  # 核心游戏与虚拟画布布局常量
│   ├── PhysicsEngine.ts          # 轻量级 2D 圆形刚体物理引擎
│   ├── Renderer.ts               # 全 Canvas 2D 矢量绘制引擎（含所有游戏内弹窗，零 DOM 依赖）
│   ├── Store.ts                  # 本地存档管理
│   └── GameEngine.ts             # 主循环与玩法/商业化状态机
├── web/
│   ├── styles.css                # 浏览器手机壳、模拟激励视频与调试面板样式
│   └── WebAdOverlay.ts           # 浏览器高仿真激励视频/Banner/插屏模拟器 + IAA 调试台
├── main.ts                       # Web 端启动入口
└── minigame-entry.ts             # 微信/抖音小游戏零 DOM 打包入口
```
