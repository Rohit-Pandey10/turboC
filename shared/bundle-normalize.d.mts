import type { TcVersion } from "./tc-profiles.mjs";

export function toDosCrlf(bytes: Uint8Array): Uint8Array;
export function normalizeZipPath(rawPath: string): string;
export function detectTcRoot(entryPaths: string[]): {
  prefix: string;
  hasBinDir: boolean;
} | null;
export function buildJsdosFromFiles(
  fileMap: Record<string, Uint8Array>,
  sampleMap: Record<string, string | Uint8Array>,
  profileId?: TcVersion
): Uint8Array;
export function convertRawZipToJsdos(
  zipBytes: Uint8Array,
  sampleMap: Record<string, string | Uint8Array>,
  profileId?: TcVersion
): Uint8Array;
export function buildOverlayZip(
  files: Record<string, Uint8Array>
): Uint8Array;
