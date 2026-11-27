import { DouyinPlatformAdapter } from './DouyinPlatformAdapter';
import { WeChatPlatformAdapter } from './WeChatPlatformAdapter';
import type { IPlatformAdapter } from './types';

/* eslint-disable @typescript-eslint/no-explicit-any */
declare const wx: any;
declare const tt: any;

/**
 * 运行时自动检测微信小游戏 / 抖音小游戏环境并实例化对应适配层。
 * 注意：抖音小游戏同时注入了 tt 和部分兼容 wx，因此必须优先检测 tt！
 */
export function createMiniGamePlatform(): IPlatformAdapter {
  if (typeof tt !== 'undefined' && typeof tt.createCanvas === 'function') {
    return new DouyinPlatformAdapter();
  }
  if (typeof wx !== 'undefined' && typeof wx.createCanvas === 'function') {
    return new WeChatPlatformAdapter();
  }
  throw new Error('当前环境非微信或抖音小游戏，请使用 Web 入口启动。');
}
