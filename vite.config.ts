import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';

// GitHub Pages serves the app from /<repo name>/.
const base = process.env.GITHUB_PAGES ? '/Workout-Coach-App/' : '/';

// Shown in Settings so it's easy to tell which version a phone is running.
const version = `${new Date().toISOString().slice(0, 16).replace('T', ' ')} UTC · ${process.env.GITHUB_SHA?.slice(0, 7) ?? 'dev'}`;

export default defineConfig({
  base,
  define: { __APP_VERSION__: JSON.stringify(version) },
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['favicon.png', 'apple-touch-icon.png'],
      manifest: {
        name: 'Workout Coach',
        short_name: 'Coach',
        description: 'Log sets, rest, and follow your program.',
        start_url: base,
        scope: base,
        display: 'standalone',
        orientation: 'portrait',
        background_color: '#000000',
        theme_color: '#000000',
        icons: [
          { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: { globPatterns: ['**/*.{js,css,html,png,jpg,svg,webmanifest,woff2}'] },
    }),
  ],
});
