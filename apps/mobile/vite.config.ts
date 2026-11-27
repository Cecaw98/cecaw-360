import { resolve } from 'node:path';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig, loadEnv } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';

const repoRoot = resolve(import.meta.dirname, '../..');

export default defineConfig(({ mode }) => {
  // Le .env unique du monorepo est à la racine ; seules les variables explicitement listées
  // ci-dessous sont exposées au navigateur (jamais de secret).
  const env = loadEnv(mode, repoRoot, '');
  return {
    envDir: repoRoot,
    envPrefix: 'VITE_',
    define: {
      'import.meta.env.VITE_API_URL': JSON.stringify(env.PUBLIC_API_URL ?? 'http://localhost:4000'),
    },
    resolve: { alias: { '@': resolve(import.meta.dirname, 'src') } },
    server: { port: 3001, strictPort: true },
    preview: { port: 3001, strictPort: true },
    plugins: [
      react(),
      tailwindcss(),
      VitePWA({
        registerType: 'prompt',
        includeAssets: ['icons/apple-touch-icon.png'],
        manifest: {
          name: 'CECAW 360 — Terrain',
          short_name: 'CECAW 360',
          description: 'Missions et comptes rendus terrain — CECAW FINANCE S.A.',
          lang: 'fr',
          start_url: '/today',
          scope: '/',
          display: 'standalone',
          orientation: 'portrait',
          background_color: '#F3F5F8',
          theme_color: '#102B70',
          icons: [
            { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png' },
            { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png' },
            {
              src: '/icons/icon-maskable-512.png',
              sizes: '512x512',
              type: 'image/png',
              purpose: 'maskable',
            },
          ],
        },
        workbox: {
          // Seul le « shell » de l'application est mis en cache. Les réponses de l'API ne le
          // sont jamais : les données hors connexion passeront par IndexedDB (étape 3), avec
          // minimisation, et jamais par le cache HTTP du service worker.
          globPatterns: ['**/*.{js,css,html,png,svg,webmanifest}'],
          navigateFallback: '/index.html',
          navigateFallbackDenylist: [/^\/api\//],
          runtimeCaching: [],
        },
      }),
    ],
  };
});
