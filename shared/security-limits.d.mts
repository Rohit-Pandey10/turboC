export const ALLOWED_UPLOAD_EXTS: readonly string[];
export const ALLOWED_SHARE_EXTS: readonly string[];
export const MAX_UPLOAD_FILE_BYTES: number;
export const MAX_WORK_FILES: number;
export const MAX_WORK_TOTAL_BYTES: number;
export const STORAGE_WARN_RATIO: number;
export const MAX_SHARE_HASH_BYTES: number;
export const MAX_SHARE_DECODED_BYTES: number;

export interface ZipLimits {
  maxEntries: number;
  maxFileBytes: number;
  maxTotalBytes: number;
}

export const ZIP_LIMITS_BYO: ZipLimits;
export const ZIP_LIMITS_WORK: ZipLimits;

export class WorkspaceQuotaError extends Error {}
export class UnsafeArchiveError extends Error {}
export class InvalidFilenameError extends Error {}

export function sanitizeDosFilename(
  rawName: string,
  allowedExts?: readonly string[]
): { dosName: string; renamed: boolean };

export function pickNonCollidingDosName(
  desiredDosName: string,
  existingNames: Iterable<string>
): string;

export function assertSafeZipEntryPath(rawPath: string): string;

export function safeUnzip(
  zipBytes: Uint8Array,
  limits?: ZipLimits
): Record<string, Uint8Array>;

export function validateWorkAddition(
  existingFiles: ReadonlyArray<{ name: string; size: number }>,
  targetDosName: string,
  newFileBytes: number,
  allowOverwrite?: boolean
): { needsOverwriteConfirm: boolean; existingSize: number };

export function extractWorkOnlyDeltaZip(
  rawDeltaZip: Uint8Array,
  limits?: ZipLimits
): { deltaZip: Uint8Array | null; fileCount: number; totalBytes: number };
