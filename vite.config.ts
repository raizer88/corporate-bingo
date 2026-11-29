import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { defineConfig, type Plugin } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';

/**
 * Gli asset grafici sono opzionali e vengono scoperti a build time (niente
 * richieste di rete all'avvio, niente 404 in console, e offline restano attivi
 * perché entrano nel precache). Il nome pubblico resta quello della specifica.
 */
const ASSET_FILES: Readonly<Record<string, string>> = {
  aurora: 'bg-aurora.webp',
  badge: 'badge-title.png',
  cellTexture: 'cell-texture.webp',
  noise: 'noise.png',
  trophy: 'trophy-bingo.png',
  sparks: 'spark-particles.png',
};

const FONT_FILE = 'fonts/SpaceGrotesk-Variable.woff2';
const VIRTUAL_ID = 'virtual:asset-manifest';

function assetManifestPlugin(): Plugin {
  let root = '.';
  let includeAssets = true;
  const resolvedId = `\0${VIRTUAL_ID}`;

  return {
    name: 'corporate-bingo-asset-manifest',
    configResolved(config) {
      root = config.root;
      // `vite build --mode no-assets` serve a verificare i fallback CSS.
      includeAssets = config.mode !== 'no-assets';
    },
    resolveId(id) {
      return id === VIRTUAL_ID ? resolvedId : null;
    },
    load(id) {
      if (id !== resolvedId) {
        return null;
      }
      const publicDir = join(root, 'public');
      const available: Record<string, string> = {};
      if (includeAssets) {
        for (const [name, file] of Object.entries(ASSET_FILES)) {
          if (existsSync(join(publicDir, 'assets', file))) {
            available[name] = `assets/${file}`;
          }
        }
      }
      const hasFont = includeAssets && existsSync(join(publicDir, FONT_FILE));
      return [
        `export const availableAssets = ${JSON.stringify(available)};`,
        `export const hasDisplayFont = ${JSON.stringify(hasFont)};`,
      ].join('\n');
    },
  };
}

export default defineConfig({
  // Percorsi relativi: il sito funziona sia sulla radice del dominio sia in una sottocartella.
  base: './',
  build: {
    target: 'es2022',
    reportCompressedSize: true,
    chunkSizeWarningLimit: 160,
  },
  plugins: [
    assetManifestPlugin(),
    VitePWA({
      registerType: 'autoUpdate',
      // La registrazione è fatta a mano in src/main.ts, così l'HTML non contiene script inline
      // e la CSP può restare `script-src 'self'`.
      injectRegister: null,
      // Il manifest è un file statico in public/: una sola fonte di verità.
      manifest: false,
      workbox: {
        globPatterns: ['**/*.{js,css,html,webp,png,woff2,csv,json,webmanifest}'],
        navigateFallback: 'index.html',
        cleanupOutdatedCaches: true,
        clientsClaim: true,
        skipWaiting: true,
        // Rete di sicurezza: gli asset del progetto stanno sotto i 400 KB, ma un
        // file sostituito a mano non deve far fallire la build.
        maximumFileSizeToCacheInBytes: 4 * 1024 * 1024,
      },
    }),
  ],
});
