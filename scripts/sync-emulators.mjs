#!/usr/bin/env node
/**
 * Copies the required js-dos v8 runtime assets from node_modules/js-dos/dist
 * into public/vendor/js-dos/ so the app works 100% offline/self-hosted with
 * zero external CDN requests.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, "..");
const srcDir = path.join(rootDir, "node_modules", "js-dos", "dist");
const outDir = path.join(rootDir, "public", "vendor", "js-dos");
const outEmuDir = path.join(outDir, "emulators");

if (!fs.existsSync(srcDir)) {
  console.warn("[sync-emulators] node_modules/js-dos/dist not found yet; skipping.");
  process.exit(0);
}

fs.mkdirSync(outEmuDir, { recursive: true });

// Keep only the standard dosbox + libzip runtime assets (~1.7 MB total),
// omitting multi-MB debug and dosbox-x builds that Turbo C++ does not use.
const rootFiles = ["js-dos.js", "js-dos.css"];
const emuFiles = [
  "emulators.js",
  "wdosbox.js",
  "wdosbox.wasm",
  "wlibzip.js",
  "wlibzip.wasm",
];

for (const file of rootFiles) {
  fs.copyFileSync(path.join(srcDir, file), path.join(outDir, file));
}

for (const file of emuFiles) {
  fs.copyFileSync(path.join(srcDir, "emulators", file), path.join(outEmuDir, file));
}

console.log(`[sync-emulators] Synced js-dos v8 assets to ${path.relative(rootDir, outDir)}`);
