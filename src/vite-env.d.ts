/// <reference types="vite/client" />
/// <reference types="vite-plugin-pwa/client" />

declare module 'virtual:asset-manifest' {
  export const availableAssets: Readonly<Record<string, string>>;
  export const hasDisplayFont: boolean;
}
