/// <reference types="vitest/config" />
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { VitePWA } from 'vite-plugin-pwa';
import { visualizer } from 'rollup-plugin-visualizer';

// GitHub Pages serves the site from /<repo>/. Override with BASE_PATH for other hosts.
const base = process.env.BASE_PATH ?? '/decision/';

export default defineConfig({
  base,
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      registerType: 'prompt',
      includeAssets: ['icon.svg'],
      workbox: {
        // The Life Hub sign-in callback is its own static page: the service worker must not answer it with index.html.
        navigateFallbackDenylist: [/\/lifehub\//],
      },
      manifest: {
        name: 'Decision — personal judgment lab',
        short_name: 'Decision',
        description: '의사결정·예측을 기록하고 실제 결과와 비교해 판단력을 검증하는 개인 연구소',
        lang: 'ko',
        theme_color: '#f2f2f7',
        background_color: '#f2f2f7',
        display: 'standalone',
        start_url: '.',
        icons: [
          { src: 'icon.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'any' },
          { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png' },
        ],
      },
    }),
    // `ANALYZE=1 pnpm build` writes a bundle treemap to dist/stats.html
    !!process.env.ANALYZE && visualizer({ filename: process.env.ANALYZE_OUT ?? 'dist/stats.html', template: process.env.ANALYZE_OUT ? 'raw-data' : 'treemap', gzipSize: true }),
  ],
  build: {
    // routes, sheets, export code, zod and the demo data are lazy-loaded.
    // react + router live in their own chunk so it stays cached between deploys.
    chunkSizeWarningLimit: 400,
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (/node_modules[\\/](react|react-dom|scheduler|react-router)[\\/]/.test(id)) return 'vendor';
        },
      },
    },
  },
  test: {
    environment: 'jsdom',
    setupFiles: ['./src/test-setup.ts'],
    include: ['src/**/*.test.{ts,tsx}'],
  },
});
