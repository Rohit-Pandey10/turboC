/// <reference types="vite/client" />

declare const __BUNDLE_HASH__: string;
declare const __JSDOS_ASSET_TAG__: string;

declare module "*?raw" {
  const content: string;
  export default content;
}
