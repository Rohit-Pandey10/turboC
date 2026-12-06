#!/usr/bin/env node
/**
 * Builds the ready-to-mount .jsdos bundle in public/tc/ from a local
 * user-supplied Turbo C++ 3.0 (or Turbo C 2.01) directory or .zip archive.
 *
 * Usage:
 *   npm run build:bundle
 *   npm run build:bundle -- --src /path/to/TC
 *   npm run build:bundle -- --zip /path/to/turboc3.zip
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { TC_PROFILES } from "../shared/tc-profiles.mjs";
import {
  buildJsdosFromFiles,
  convertRawZipToJsdos,
} from "../shared/bundle-normalize.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, "..");

function readActiveVersionFromConfig() {
  const configPath = path.join(rootDir, "src", "config.ts");
  const raw = fs.readFileSync(configPath, "utf8");
  const match = raw.match(/export const TC_VERSION[^=]*=\s*"([^"]+)"/);
  return match ? match[1] : "tcpp101";
}

function parseArgs(argv) {
  const opts = { src: null, zip: null, version: null, out: null };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "--src" && argv[i + 1]) opts.src = argv[++i];
    else if (arg === "--zip" && argv[i + 1]) opts.zip = argv[++i];
    else if (arg === "--version" && argv[i + 1]) opts.version = argv[++i];
    else if (arg === "--out" && argv[i + 1]) opts.out = argv[++i];
  }
  return opts;
}

const SKIP_SOURCE_ENTRIES = new Set(["downloads", "SOURCES.txt"]);

function walkDir(dir, baseDir = dir, acc = {}) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name.startsWith(".")) continue;
    if (dir === baseDir && SKIP_SOURCE_ENTRIES.has(entry.name)) continue;
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      walkDir(fullPath, baseDir, acc);
    } else if (entry.isFile()) {
      const rel = path.relative(baseDir, fullPath).replace(/\\/g, "/");
      acc[rel] = new Uint8Array(fs.readFileSync(fullPath));
    }
  }
  return acc;
}

function loadSamples() {
  const samplesDir = path.join(rootDir, "samples");
  const samples = {};
  if (!fs.existsSync(samplesDir)) return samples;
  for (const entry of fs.readdirSync(samplesDir, { withFileTypes: true })) {
    if (entry.isFile()) {
      samples[entry.name] = new Uint8Array(
        fs.readFileSync(path.join(samplesDir, entry.name))
      );
    }
  }
  return samples;
}

const args = parseArgs(process.argv.slice(2));
const profileId = args.version || readActiveVersionFromConfig();
const profile = TC_PROFILES[profileId];

if (!profile) {
  console.error(`Unknown TC_VERSION "${profileId}". Expected "tcpp101", "tcpp30", or "tc201".`);
  process.exit(1);
}

const outPath = args.out
  ? path.resolve(args.out)
  : path.join(rootDir, "public", "tc", profile.bundleFile);

const samples = loadSamples();
let bundleBytes;

if (args.zip) {
  const zipPath = path.resolve(args.zip);
  if (!fs.existsSync(zipPath)) {
    console.error(`Zip file not found: ${zipPath}`);
    process.exit(1);
  }
  bundleBytes = convertRawZipToJsdos(
    new Uint8Array(fs.readFileSync(zipPath)),
    samples,
    profileId
  );
} else {
  const candidates = args.src
    ? [path.resolve(args.src)]
    : [
        path.join(rootDir, "tc-source"),
        path.join(rootDir, "public", "tc", "TC"),
      ];

  const srcDir = candidates.find((dir) => fs.existsSync(dir));
  if (!srcDir) {
    console.error(
      "Turbo C source folder not found. Drop your files into tc-source/ or pass --src <dir>."
    );
    process.exit(1);
  }

  const fileMap = walkDir(srcDir);
  if (Object.keys(fileMap).length === 0) {
    console.error(
      `No binaries found in ${path.relative(rootDir, srcDir)}.\n` +
        `Drop your ${profile.label} files (BIN/TC.EXE, INCLUDE/, LIB/, BGI/) into tc-source/ first.`
    );
    process.exit(1);
  }

  bundleBytes = buildJsdosFromFiles(fileMap, samples, profileId);
}

fs.mkdirSync(path.dirname(outPath), { recursive: true });
fs.writeFileSync(outPath, bundleBytes);

const sizeMb = (bundleBytes.byteLength / (1024 * 1024)).toFixed(2);
console.log(
  `[build-bundle] Built ${path.relative(rootDir, outPath)} (${sizeMb} MB) for ${profile.label}`
);
