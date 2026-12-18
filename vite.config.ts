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
  server: {
    host: '0.0.0.0',
    // Arena previews are proxied under *.e2b.app; allow that host explicitly.
    allowedHosts: ['.e2b.app'],
  },
  build: {
    outDir: 'dist',
    assetsInlineLimit: 0,
    rollupOptions: {
      input: {
        main: resolve(__dirname, 'index.html'),
        cine: resolve(__dirname, 'cine.html'),
        forge: resolve(__dirname, 'forgelab.html'),
      },
    },
  },
  test: {
    environment: 'node',
    include: ['tests/**/*.test.ts'],
  },
});
