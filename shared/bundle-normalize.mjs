/**
 * Normalizes a Turbo C directory/zip tree into a valid .jsdos bundle
 * with .jsdos/dosbox.conf, .jsdos/jsdos.json, C:\TC\..., and C:\WORK\...
 *
 * Shared between Node (scripts/build-bundle.mjs) and the browser BYO loader.
 */
import { zipSync, strToU8 } from "fflate";
import { TC_PROFILES, generateDosboxConf } from "./tc-profiles.mjs";
import { safeUnzip, ZIP_LIMITS_BYO } from "./security-limits.mjs";

const CRLF_EXTS = new Set([".c", ".cpp", ".h", ".hpp", ".cfg", ".txt", ".bat"]);

export function toDosCrlf(bytes) {
  const text = new TextDecoder("utf-8", { fatal: false }).decode(bytes);
  const normalized = text.replace(/\r\n/g, "\n").replace(/\n/g, "\r\n");
  return strToU8(normalized);
}

export function normalizeZipPath(rawPath) {
  return rawPath.replace(/\\/g, "/").replace(/^\/+/, "").replace(/\/+/g, "/");
}

/**
 * Finds the parent prefix of TC.EXE inside an arbitrary zip/folder tree.
 * Returns { prefix, isRootedInBin } or null if TC.EXE is missing.
 *
 * Examples:
 * - "TC/BIN/TC.EXE"      -> prefix = "TC/", hasBinDir = true
 * - "TURBOC3/BIN/TC.EXE" -> prefix = "TURBOC3/", hasBinDir = true
 * - "BIN/TC.EXE"         -> prefix = "", hasBinDir = true
 * - "TC/TC.EXE"          -> prefix = "TC/", hasBinDir = false
 * - "TC.EXE"             -> prefix = "", hasBinDir = false
 */
export function detectTcRoot(entryPaths) {
  const candidates = [];
  for (const raw of entryPaths) {
    const clean = normalizeZipPath(raw);
    const lower = clean.toLowerCase();
    if (lower === "tc.exe" || lower.endsWith("/tc.exe")) {
      candidates.push(clean);
    }
  }
  if (candidates.length === 0) return null;

  // Prefer .../BIN/TC.EXE (Turbo C++ 3.0) over any shallow helper binary.
  candidates.sort((a, b) => {
    const aBin = a.toLowerCase().includes("/bin/tc.exe") || a.toLowerCase() === "bin/tc.exe" ? 0 : 1;
    const bBin = b.toLowerCase().includes("/bin/tc.exe") || b.toLowerCase() === "bin/tc.exe" ? 0 : 1;
    return aBin - bBin || a.length - b.length;
  });

  const best = candidates[0];
  const lower = best.toLowerCase();
  if (lower.endsWith("/bin/tc.exe")) {
    return {
      prefix: best.slice(0, best.length - "bin/tc.exe".length),
      hasBinDir: true,
    };
  }
  if (lower === "bin/tc.exe") {
    return { prefix: "", hasBinDir: true };
  }
  return {
    prefix: best.slice(0, best.length - "tc.exe".length),
    hasBinDir: false,
  };
}

/**
 * Validates and builds a .jsdos archive (Uint8Array) from a map of file entries
 * and sample programs for C:\WORK.
 */
export function buildJsdosFromFiles(fileMap, sampleMap, profileId = "tcpp101") {
  const profile = TC_PROFILES[profileId] || TC_PROFILES.tcpp101;
  const usesBinDir = profileId === "tcpp101" || profileId === "tcpp30";
  const cleanMap = {};
  for (const [k, v] of Object.entries(fileMap)) {
    const norm = normalizeZipPath(k);
    if (!norm || norm.endsWith("/")) continue;
    cleanMap[norm] = v;
  }

  const detected = detectTcRoot(Object.keys(cleanMap));
  if (!detected) {
    throw new Error(
      `Could not find TC.EXE inside the provided ${profile.label} files. ` +
        `Expected BIN/TC.EXE (${profile.label}) or TC.EXE.`
    );
  }

  if (usesBinDir && !detected.hasBinDir) {
    throw new Error(
      `Found TC.EXE, but expected ${profile.label} layout (BIN/TC.EXE, INCLUDE/, LIB/, BGI/). ` +
        `If you are using Turbo C 2.01, switch TC_VERSION to "tc201" in src/config.ts.`
    );
  }

  const outFiles = {};
  const bgiEntries = [];

  for (const [relPath, bytes] of Object.entries(cleanMap)) {
    const lowerRel = relPath.toLowerCase();
    if (lowerRel.startsWith(".jsdos/")) continue;

    // Preserve top-level WORK/ files if importing an existing .jsdos bundle.
    if (lowerRel.startsWith("work/")) {
      outFiles[`${profile.workDir}/${relPath.slice(5)}`] = bytes;
      continue;
    }

    if (!relPath.startsWith(detected.prefix)) continue;
    const subPath = relPath.slice(detected.prefix.length);
    if (!subPath) continue;

    const lowerSub = subPath.toLowerCase();
    if (lowerSub.startsWith(".jsdos/")) continue;

    const targetPath = lowerSub.startsWith("work/")
      ? `${profile.workDir}/${subPath.slice(5)}`
      : `${profile.tcRoot}/${subPath}`;

    outFiles[targetPath] = bytes;

    if (lowerSub.endsWith(".bgi") || lowerSub.endsWith(".chr")) {
      bgiEntries.push({
        baseName: subPath.split("/").pop(),
        bytes,
      });
    }
  }

  // Ensure BGI drivers/fonts are present in C:\TC\BGI (canonical TC++ path).
  if (usesBinDir) {
    for (const entry of bgiEntries) {
      const bgiTarget = `${profile.tcRoot}/BGI/${entry.baseName}`;
      if (!hasCaseInsensitiveKey(outFiles, bgiTarget)) {
        outFiles[bgiTarget] = entry.bytes;
      }
    }

    // Seed TURBOC.CFG for command-line TCC.EXE if absent.
    const cfgPath = `${profile.tcRoot}/BIN/TURBOC.CFG`;
    if (!hasCaseInsensitiveKey(outFiles, cfgPath)) {
      outFiles[cfgPath] = strToU8(
        `-I${profile.includeDir}\r\n-L${profile.libDir}\r\n`
      );
    }
  }

  // Add sample programs into C:\WORK\ (normalized to CRLF for DOS).
  for (const [name, content] of Object.entries(sampleMap)) {
    const ext = name.includes(".") ? `.${name.split(".").pop().toLowerCase()}` : "";
    const rawBytes = typeof content === "string" ? strToU8(content) : content;
    const finalBytes = CRLF_EXTS.has(ext) ? toDosCrlf(rawBytes) : rawBytes;
    outFiles[`${profile.workDir}/${name.toUpperCase()}`] = finalBytes;
  }

  // Write js-dos v8 bundle configuration.
  outFiles[".jsdos/dosbox.conf"] = strToU8(generateDosboxConf(profileId));
  outFiles[".jsdos/jsdos.json"] = strToU8(
    JSON.stringify({ version: "8" }, null, 2) + "\n"
  );

  return zipWithDirs(outFiles, 6);
}

/**
 * Wraps an arbitrary raw Turbo C++ 3.0 .zip buffer into a valid .jsdos bundle.
 */
export function convertRawZipToJsdos(zipBytes, sampleMap, profileId = "tcpp101") {
  const entries = safeUnzip(zipBytes, ZIP_LIMITS_BYO);
  return buildJsdosFromFiles(entries, sampleMap, profileId);
}

/**
 * Builds a small overlay .jsdos archive containing updated dosbox.conf and/or
 * extra files (such as a #share=... source file) to layer on top at boot.
 */
export function buildOverlayZip(files) {
  return zipWithDirs(files, 1);
}

/**
 * Emits explicit directory entries (e.g. "TC/", "TC/BIN/") before file entries,
 * because wdosbox's C _zip_to_fs extractor requires directory entries to exist
 * in the archive before opening files inside them.
 */
function zipWithDirs(fileMap, level = 6) {
  const dirs = new Set();
  for (const filePath of Object.keys(fileMap)) {
    const parts = normalizeZipPath(filePath).split("/");
    for (let i = 1; i < parts.length; i++) {
      dirs.add(parts.slice(0, i).join("/") + "/");
    }
  }

  const ordered = {};
  for (const dir of Array.from(dirs).sort()) {
    ordered[dir] = [new Uint8Array(0), { level: 0 }];
  }
  for (const [filePath, bytes] of Object.entries(fileMap)) {
    ordered[normalizeZipPath(filePath)] = [bytes, { level }];
  }

  return zipSync(ordered);
}

function hasCaseInsensitiveKey(obj, target) {
  const lower = target.toLowerCase();
  return Object.keys(obj).some((k) => k.toLowerCase() === lower);
}
