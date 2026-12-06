import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { defineConfig } from "vite";

function shortFileHash(relPath: string): string {
  const full = path.resolve(__dirname, relPath);
  if (!fs.existsSync(full)) return "dev";
  return createHash("sha256").update(fs.readFileSync(full)).digest("hex").slice(0, 10);
}

const pkg = JSON.parse(
  fs.readFileSync(path.resolve(__dirname, "package.json"), "utf8")
) as { dependencies?: Record<string, string> };

const bundleHash = shortFileHash("public/tc/turbo-cpp-101.jsdos");
const wasmHash = shortFileHash("public/vendor/js-dos/emulators/wdosbox.wasm");
const jsdosTag = `${(pkg.dependencies?.["js-dos"] ?? "8").replace(/[^\w.-]/g, "")}-${wasmHash}`;

export default defineConfig({
  define: {
    __BUNDLE_HASH__: JSON.stringify(bundleHash),
    __JSDOS_ASSET_TAG__: JSON.stringify(jsdosTag),
  },
  build: {
    target: "es2022",
    outDir: "dist",
  },
  server: {
    port: 5173,
  },
});
