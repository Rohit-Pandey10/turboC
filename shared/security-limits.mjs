/**
 * Shared security limits, filename sanitization, zip-bomb checks, and C:\WORK
 * persistence filtering used by both the browser runtime and unit tests.
 */
import { unzipSync, zipSync } from "fflate";

export const ALLOWED_UPLOAD_EXTS = [".C", ".CPP", ".H", ".TXT"];
export const ALLOWED_SHARE_EXTS = [".C", ".CPP", ".H"];

export const MAX_UPLOAD_FILE_BYTES = 256 * 1024; // 256 KB
export const MAX_WORK_FILES = 100;
export const MAX_WORK_TOTAL_BYTES = 10 * 1024 * 1024; // 10 MB
export const STORAGE_WARN_RATIO = 0.8;

export const MAX_SHARE_HASH_BYTES = 8 * 1024; // 8 KB
export const MAX_SHARE_DECODED_BYTES = 64 * 1024; // 64 KB

export const ZIP_LIMITS_BYO = {
  maxEntries: 1024,
  maxFileBytes: 4 * 1024 * 1024,
  maxTotalBytes: 32 * 1024 * 1024,
};

export const ZIP_LIMITS_WORK = {
  maxEntries: 256,
  maxFileBytes: 4 * 1024 * 1024,
  maxTotalBytes: 12 * 1024 * 1024,
};

export class WorkspaceQuotaError extends Error {
  constructor(message) {
    super(message);
    this.name = "WorkspaceQuotaError";
  }
}

export class UnsafeArchiveError extends Error {
  constructor(message) {
    super(message);
    this.name = "UnsafeArchiveError";
  }
}

export class InvalidFilenameError extends Error {
  constructor(message) {
    super(message);
    this.name = "InvalidFilenameError";
  }
}

/**
 * Sanitizes an untrusted filename into a safe DOS 8.3 uppercase filename.
 * Rejects disallowed extensions, control characters, and traversal-only names.
 */
export function sanitizeDosFilename(rawName, allowedExts = ALLOWED_UPLOAD_EXTS) {
  if (typeof rawName !== "string") {
    throw new InvalidFilenameError("Filename must be a string.");
  }

  // Remove ASCII control characters (0x00-0x1F, 0x7F)
  const noCtrl = rawName.replace(/[\x00-\x1f\x7f]/g, "").trim();
  if (!noCtrl) {
    throw new InvalidFilenameError("Filename is empty.");
  }

  // Strip Windows drive prefixes (e.g. C:) and path components
  const withoutDrive = noCtrl.replace(/^[a-zA-Z]:/, "");
  const segments = withoutDrive.split(/[/\\]+/).filter(Boolean);
  const leaf = segments.pop() ?? "";
  if (!leaf || leaf === "." || leaf === "..") {
    throw new InvalidFilenameError("Invalid filename.");
  }

  const dotIdx = leaf.lastIndexOf(".");
  if (dotIdx <= 0) {
    throw new InvalidFilenameError(
      `Missing file extension. Allowed: ${allowedExts.join(", ")}`
    );
  }

  const rawBase = leaf.slice(0, dotIdx);
  const rawExt = `.${leaf.slice(dotIdx + 1).toUpperCase()}`;

  if (!allowedExts.includes(rawExt)) {
    throw new InvalidFilenameError(
      `File type "${rawExt}" is not allowed. Allowed: ${allowedExts.join(", ")}`
    );
  }

  let base = rawBase
    .toUpperCase()
    .replace(/\.\./g, "_")
    .replace(/[^A-Z0-9_$-]/g, "_")
    .slice(0, 8);

  if (!base) base = "PROG";

  const dosName = `${base}${rawExt}`;
  return {
    dosName,
    renamed: dosName !== leaf.toUpperCase(),
  };
}

/**
 * Picks a non-colliding DOS 8.3 uppercase filename (e.g. SHARED1.C, SHARED2.C)
 * so shared links never silently overwrite existing files in C:\WORK.
 */
export function pickNonCollidingDosName(desiredDosName, existingNames) {
  const existingSet = new Set(
    Array.from(existingNames, (n) => String(n).toUpperCase())
  );
  const upperDesired = desiredDosName.toUpperCase();
  if (!existingSet.has(upperDesired)) return upperDesired;

  const dotIdx = upperDesired.lastIndexOf(".");
  const base = dotIdx > 0 ? upperDesired.slice(0, dotIdx) : upperDesired;
  const ext = dotIdx > 0 ? upperDesired.slice(dotIdx) : ".C";

  for (let i = 1; i < 1000; i++) {
    const suffix = String(i);
    const trimmedBase = base.slice(0, Math.max(1, 8 - suffix.length));
    const candidate = `${trimmedBase}${suffix}${ext}`;
    if (!existingSet.has(candidate)) return candidate;
  }

  throw new WorkspaceQuotaError("Too many identically named files in C:\\WORK.");
}

/**
 * Validates that a zip entry path has no traversal, absolute prefixes, or control chars.
 */
export function assertSafeZipEntryPath(rawPath) {
  if (typeof rawPath !== "string" || !rawPath) {
    throw new UnsafeArchiveError("Empty zip entry path.");
  }
  if (/[\x00-\x1f\x7f]/.test(rawPath)) {
    throw new UnsafeArchiveError("Archive entry contains control characters.");
  }
  if (rawPath.startsWith("/") || rawPath.startsWith("\\") || /^[a-zA-Z]:/.test(rawPath)) {
    throw new UnsafeArchiveError(`Archive entry uses unsafe absolute path: ${rawPath}`);
  }
  const normalized = rawPath.replace(/\\/g, "/");
  const parts = normalized.split("/");
  if (parts.some((p) => p === "..")) {
    throw new UnsafeArchiveError(`Archive entry contains path traversal: ${rawPath}`);
  }
  return normalized.replace(/\/+/g, "/");
}

/**
 * Unzips an archive while enforcing entry count, single-file size, total
 * decompressed size (zip-bomb guard), and safe relative paths.
 */
export function safeUnzip(zipBytes, limits = ZIP_LIMITS_BYO) {
  let declaredEntries = 0;
  let declaredTotal = 0;

  const entries = unzipSync(zipBytes, {
    filter(file) {
      assertSafeZipEntryPath(file.name);
      declaredEntries++;
      if (declaredEntries > limits.maxEntries) {
        throw new UnsafeArchiveError(
          `Archive exceeds maximum entry limit (${limits.maxEntries}).`
        );
      }
      if (file.originalSize > limits.maxFileBytes) {
        throw new UnsafeArchiveError(
          `Archive entry "${file.name}" exceeds ${(limits.maxFileBytes / (1024 * 1024)).toFixed(1)} MB limit.`
        );
      }
      declaredTotal += file.originalSize;
      if (declaredTotal > limits.maxTotalBytes) {
        throw new UnsafeArchiveError(
          `Archive exceeds ${(limits.maxTotalBytes / (1024 * 1024)).toFixed(1)} MB uncompressed limit.`
        );
      }
      return true;
    },
  });

  // Re-verify actual decompressed sizes in case central directory headers lied.
  let actualTotal = 0;
  for (const [name, bytes] of Object.entries(entries)) {
    if (bytes.byteLength > limits.maxFileBytes) {
      throw new UnsafeArchiveError(`Decompressed entry "${name}" exceeds file limit.`);
    }
    actualTotal += bytes.byteLength;
    if (actualTotal > limits.maxTotalBytes) {
      throw new UnsafeArchiveError("Decompressed archive exceeds total size limit.");
    }
  }

  return entries;
}

/**
 * Checks whether adding/updating a file in C:\WORK stays within workspace quotas.
 */
export function validateWorkAddition(
  existingFiles,
  targetDosName,
  newFileBytes,
  allowOverwrite = false
) {
  if (newFileBytes > MAX_UPLOAD_FILE_BYTES) {
    throw new WorkspaceQuotaError(
      `File exceeds the ${Math.round(MAX_UPLOAD_FILE_BYTES / 1024)} KB per-file limit.`
    );
  }

  const upperTarget = targetDosName.toUpperCase();
  const existing = existingFiles.find((f) => f.name.toUpperCase() === upperTarget);

  if (existing && !allowOverwrite) {
    return { needsOverwriteConfirm: true, existingSize: existing.size };
  }

  const nextCount = existing ? existingFiles.length : existingFiles.length + 1;
  if (nextCount > MAX_WORK_FILES) {
    throw new WorkspaceQuotaError(
      `Workspace cannot exceed ${MAX_WORK_FILES} files in C:\\WORK.`
    );
  }

  const currentTotal = existingFiles.reduce((sum, f) => sum + (f.size || 0), 0);
  const nextTotal = currentTotal - (existing?.size || 0) + newFileBytes;
  if (nextTotal > MAX_WORK_TOTAL_BYTES) {
    throw new WorkspaceQuotaError(
      `Workspace cannot exceed ${Math.round(MAX_WORK_TOTAL_BYTES / (1024 * 1024))} MB total in C:\\WORK.`
    );
  }

  return { needsOverwriteConfirm: false, existingSize: existing?.size ?? 0 };
}

/**
 * Strips a js-dos delta archive down to ONLY C:\WORK entries (excluding temporary
 * Turbo C swap files like TC000A.SWP) and enforces C:\WORK file/byte quotas.
 * Ensures TC\BIN, TC\INCLUDE, TC\LIB, TC\BGI, and .jsdos\ always come fresh
 * from the base bundle.
 */
export function extractWorkOnlyDeltaZip(rawDeltaZip, limits = ZIP_LIMITS_WORK) {
  const entries = safeUnzip(rawDeltaZip, limits);
  const workFiles = {};
  let fileCount = 0;
  let totalBytes = 0;

  for (const [rawPath, bytes] of Object.entries(entries)) {
    const clean = assertSafeZipEntryPath(rawPath);
    if (clean.endsWith("/")) continue;

    // Only persist entries inside WORK/
    if (!/^work\//i.test(clean)) continue;

    // Skip Turbo C temporary virtual-memory swap files (e.g. WORK/TC000A.SWP)
    const relInWork = clean.slice(5);
    if (!relInWork || /^tc[0-9a-f]+\.swp$/i.test(relInWork)) continue;

    fileCount++;
    totalBytes += bytes.byteLength;
    workFiles[`WORK/${relInWork}`] = bytes;
  }

  if (fileCount > MAX_WORK_FILES) {
    throw new WorkspaceQuotaError(
      `C:\\WORK has ${fileCount} files, exceeding the ${MAX_WORK_FILES}-file persistence limit.`
    );
  }
  if (totalBytes > MAX_WORK_TOTAL_BYTES) {
    throw new WorkspaceQuotaError(
      `C:\\WORK uses ${(totalBytes / (1024 * 1024)).toFixed(1)} MB, exceeding the 10 MB persistence limit.`
    );
  }

  if (fileCount === 0) {
    return { deltaZip: null, fileCount: 0, totalBytes: 0 };
  }

  const dirs = new Set();
  for (const p of Object.keys(workFiles)) {
    const parts = p.split("/");
    for (let i = 1; i < parts.length; i++) {
      dirs.add(parts.slice(0, i).join("/") + "/");
    }
  }
  const ordered = {};
  for (const d of Array.from(dirs).sort()) {
    ordered[d] = [new Uint8Array(0), { level: 0 }];
  }
  for (const [p, bytes] of Object.entries(workFiles)) {
    ordered[p] = [bytes, { level: 5 }];
  }

  return {
    deltaZip: zipSync(ordered),
    fileCount,
    totalBytes,
  };
}
