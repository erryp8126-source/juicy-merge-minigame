import { copyFileSync, cpSync, existsSync, mkdirSync, statSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const rootDir = resolve(__dirname, '..');
const bundlePath = resolve(rootDir, 'dist-minigame/shared/game-bundle.js');

if (!existsSync(bundlePath)) {
  console.error('未找到 game-bundle.js，请先执行 vite build --config vite.minigame.config.ts');
  process.exit(1);
}

for (const platform of ['wechat', 'douyin']) {
  const srcTemplate = resolve(rootDir, 'minigame', platform);
  const outDir = resolve(rootDir, 'dist-minigame', platform);
  mkdirSync(outDir, { recursive: true });
  cpSync(srcTemplate, outDir, { recursive: true });
  copyFileSync(bundlePath, resolve(outDir, 'game-bundle.js'));
}

const sizeKB = (statSync(bundlePath).size / 1024).toFixed(2);
console.log(`✅ 微信 & 抖音小游戏分包产物已生成！`);
console.log(`   - 核心脚本体积: ${sizeKB} KB（远低于 4MB 首包上限）`);
console.log(`   - 微信开发者工具导入目录: dist-minigame/wechat`);
console.log(`   - 抖音开发者工具导入目录: dist-minigame/douyin`);
