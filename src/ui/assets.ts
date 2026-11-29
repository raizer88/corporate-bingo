/**
 * Asset opzionali in `public/assets/` e font self-hosted.
 *
 * La disponibilità è decisa a build time dal plugin in `vite.config.ts`: qui non
 * si fa nessuna richiesta di rete, quindi niente 404 in console e gli asset
 * restano disponibili offline perché fanno parte del precache.
 */

import { availableAssets, hasDisplayFont } from 'virtual:asset-manifest';

export type AssetName = 'aurora' | 'badge' | 'cellTexture' | 'noise' | 'trophy' | 'sparks';

const CSS_VARIABLES: Partial<Record<AssetName, string>> = {
  aurora: '--aurora-image',
  badge: '--badge-image',
  cellTexture: '--cell-texture',
  noise: '--noise-image',
  trophy: '--trophy-image',
};

const CLASS_NAMES: Partial<Record<AssetName, string>> = {
  aurora: 'has-aurora',
  badge: 'has-badge',
  noise: 'has-noise',
  trophy: 'has-trophy',
  sparks: 'has-sparks',
};

const FONT_PATH = 'fonts/SpaceGrotesk-Variable.woff2';
const FONT_FAMILY = 'Space Grotesk';

export function assetUrl(name: AssetName): string | null {
  const path = availableAssets[name];
  return path === undefined ? null : new URL(path, document.baseURI).href;
}

async function loadFont(): Promise<void> {
  try {
    const url = new URL(FONT_PATH, document.baseURI);
    const face = new FontFace(FONT_FAMILY, `url("${url.href}")`, {
      weight: '300 700',
      display: 'swap',
    });
    await face.load();
    document.fonts.add(face);
    document.documentElement.classList.add('has-display-font');
  } catch {
    // Font illeggibile: resta lo stack di sistema.
  }
}

export function setupAssets(): void {
  const root = document.documentElement;
  for (const name of Object.keys(availableAssets) as AssetName[]) {
    const path = availableAssets[name];
    if (path === undefined) {
      continue;
    }
    const className = CLASS_NAMES[name];
    if (className !== undefined) {
      root.classList.add(className);
    }
    const property = CSS_VARIABLES[name];
    if (property !== undefined) {
      root.style.setProperty(property, `url("${new URL(path, document.baseURI).href}")`);
    }
  }
  if (hasDisplayFont) {
    void loadFont();
  }
}
