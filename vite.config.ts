import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      registerType: 'prompt',
      includeAssets: [
        'favicon.svg',
        'apple-touch-icon.png',
        'pwa-192x192.png',
        'pwa-512x512.png',
        'fonts/space_grotesk.ttf',
        'fonts/plus_jakarta_sans.ttf',
        'fonts/jetbrains_mono.ttf',
        'fonts/opendyslexic-400.woff2',
        'fonts/opendyslexic-700.woff2',
        'fonts/OFL.txt',
        'worklets/cw-processor.js',
      ],
      manifest: {
        name: 'ADHDit — CW Morse Trainer',
        short_name: 'ADHDit',
        description:
          '100% offline LCWO Koch Method CW trainer with Adaptive Overload Guard, DX/POTA bursts, QSO Simulator, and live Iambic/Straight Keyer.',
        theme_color: '#0B0F14',
        background_color: '#0B0F14',
        display: 'standalone',
        orientation: 'portrait-primary',
        start_url: '/',
        scope: '/',
        icons: [
          {
            src: 'pwa-192x192.png',
            sizes: '192x192',
            type: 'image/png',
            purpose: 'any',
          },
          {
            src: 'pwa-512x512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'any maskable',
          },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,png,ttf,ico,woff2}'],
        cleanupOutdatedCaches: true,
        clientsClaim: true,
      },
    }),
  ],
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts'],
  },
});
