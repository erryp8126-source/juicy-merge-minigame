import { GameEngine } from './game/GameEngine';
import { AdManager } from './platform/AdManager';
import { createMiniGamePlatform } from './platform/createPlatform';

/**
 * 微信小游戏 & 抖音小游戏共用启动入口（零 DOM 依赖）
 * 运行 npm run build:minigame 后会生成单文件 game-bundle.js，
 * 由 minigame/wechat/game.js 或 minigame/douyin/game.js 直接 require 启动。
 */
export function startMiniGame(): GameEngine {
  const adapter = createMiniGamePlatform();
  const adManager = new AdManager(adapter);
  const engine = new GameEngine(adapter, adManager);
  engine.start();
  return engine;
}

startMiniGame();
