import { resolve } from 'node:path';
import { defineConfig } from 'vitest/config';

const revision = process.env.GITHUB_SHA ?? '';
export default defineConfig({
  plugins: [{
    name: 'starsilk-build-revision',
    transformIndexHtml() {
      if (!/^[a-f0-9]{40}$/.test(revision)) return [];
      return [{ tag: 'meta', attrs: { name: 'starsilk-revision', content: revision }, injectTo: 'head' }];
    },
  }],
  base: './',
  build: {
    outDir: 'dist',
    assetsInlineLimit: 0,
    rollupOptions: {
      input: {
        main: resolve(__dirname, 'index.html'),
      },
    },
  },
  test: {
    environment: 'node',
    include: ['tests/**/*.test.ts'],
  },
});
