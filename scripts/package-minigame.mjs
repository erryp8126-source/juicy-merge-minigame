import { copyFileSync, cpSync, existsSync, mkdirSync, readdirSync, rmSync, statSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const rootDir = resolve(__dirname, '..');
const bundlePath = resolve(rootDir, 'dist-minigame/shared/game-bundle.js');
const MAX_MAIN_PACKAGE_BYTES = 4 * 1024 * 1024;

function getDirectorySizeBytes(dirPath) {
  let total = 0;
  const entries = readdirSync(dirPath, { withFileTypes: true });
  for (const entry of entries) {
    const fullPath = resolve(dirPath, entry.name);
    if (entry.isDirectory()) {
      total += getDirectorySizeBytes(fullPath);
    } else if (entry.isFile()) {
      total += statSync(fullPath).size;
    }
  }
  return total;
}

if (!existsSync(bundlePath)) {
  console.error('未找到 game-bundle.js，请先执行 vite build --config vite.minigame.config.ts');
  process.exit(1);
}

const packageSizes = {};

for (const platform of ['wechat', 'douyin']) {
  const srcTemplate = resolve(rootDir, 'minigame', platform);
  const outDir = resolve(rootDir, 'dist-minigame', platform);

  rmSync(outDir, { recursive: true, force: true });
  mkdirSync(outDir, { recursive: true });
  cpSync(srcTemplate, outDir, { recursive: true });
  copyFileSync(bundlePath, resolve(outDir, 'game-bundle.js'));

  const totalBytes = getDirectorySizeBytes(outDir);
  packageSizes[platform] = totalBytes;

  if (totalBytes > MAX_MAIN_PACKAGE_BYTES) {
    const totalMB = (totalBytes / (1024 * 1024)).toFixed(2);
    console.error(
      `❌ ${platform} 小游戏包体积 (${totalMB} MB) 超过 4.00 MB 首包上限，请检查冗余资源！`,
    );
    process.exit(1);
  }
}

const bundleKB = (statSync(bundlePath).size / 1024).toFixed(2);
const wechatKB = (packageSizes.wechat / 1024).toFixed(2);
const douyinKB = (packageSizes.douyin / 1024).toFixed(2);

console.log('✅ 微信 & 抖音小游戏分包产物已生成！');
console.log(`   - 核心脚本体积: ${bundleKB} KB`);
console.log(`   - 微信小游戏实际包体 (dist-minigame/wechat): ${wechatKB} KB / 4096 KB`);
console.log(`   - 抖音小游戏实际包体 (dist-minigame/douyin): ${douyinKB} KB / 4096 KB`);
