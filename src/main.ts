import './web/styles.css';
import { GameEngine } from './game/GameEngine';
import { AdManager } from './platform/AdManager';
import { WebPlatformAdapter } from './platform/WebPlatformAdapter';
import { WebAdOverlay } from './web/WebAdOverlay';

function bootstrapWeb(): void {
  const canvas = document.getElementById('game-canvas') as HTMLCanvasElement | null;
  if (!canvas) {
    throw new Error('找不到 #game-canvas 元素');
  }

  const adOverlay = new WebAdOverlay();
  const adapter = new WebPlatformAdapter(canvas, adOverlay);
  const adManager = new AdManager(adapter);
  const engine = new GameEngine(adapter, adManager);

  if (import.meta.env.DEV) {
    void import('./web/WebDebugPanel').then(({ mountWebDebugPanel }) => {
      mountWebDebugPanel(adOverlay, adManager, engine);
    });
  }

  engine.start();
}

bootstrapWeb();
