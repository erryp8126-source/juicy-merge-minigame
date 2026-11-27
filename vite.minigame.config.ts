import { defineConfig } from 'vite';
import { resolve } from 'path';

export default defineConfig({
  build: {
    outDir: 'dist-minigame/shared',
    emptyOutDir: true,
    target: 'es2018',
    minify: 'esbuild',
    lib: {
      entry: resolve(__dirname, 'src/minigame-entry.ts'),
      name: 'JuicyMergeGame',
      formats: ['iife'],
      fileName: () => 'game-bundle.js',
    },
    rollupOptions: {
      output: {
        inlineDynamicImports: true,
      },
    },
  },
});
