/**
 * URL-hash source sharing (`#share=...`).
 * Compresses `{ n: dosName, c: sourceText }` with native deflate-raw + URL-safe base64
 * (with uncompressed fallback when CompressionStream is unavailable).
 */

const SHARE_PREFIX = "#share=";
const MAX_DECODED_BYTES = 256 * 1024;
export const MAX_SHARE_HASH_BYTES = 8 * 1024;
const ALLOWED_EXTS = new Set(["C", "CPP", "H", "HPP", "TXT"]);

export class SharePayloadTooLargeError extends Error {
  constructor(hashBytes: number) {
    super(
      `Encoded share link is ${(hashBytes / 1024).toFixed(1)} KB, exceeding the 8 KB URL hash limit. ` +
        `Use Download instead to export this file.`
    );
    this.name = "SharePayloadTooLargeError";
  }
}

export interface SharedFilePayload {
  name: string;
  content: string;
}

export function normalizeDosFilename(rawName: string): {
  dosName: string;
  renamed: boolean;
} {
  const stripped = rawName.split(/[/\\]/).pop()?.trim() ?? "";
  const dotIdx = stripped.lastIndexOf(".");
  let rawBase = dotIdx > 0 ? stripped.slice(0, dotIdx) : stripped;
  let rawExt = dotIdx > 0 ? stripped.slice(dotIdx + 1) : "C";

  rawBase = rawBase.toUpperCase().replace(/[^A-Z0-9_$-]/g, "_").slice(0, 8);
  rawExt = rawExt.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 3);

  if (!rawBase) rawBase = "PROG";
  if (!ALLOWED_EXTS.has(rawExt)) rawExt = "C";

  const dosName = `${rawBase}.${rawExt}`;
  return {
    dosName,
    renamed: dosName !== stripped.toUpperCase(),
  };
}

function bytesToBase64Url(bytes: Uint8Array): string {
  let binary = "";
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function base64UrlToBytes(b64Url: string): Uint8Array {
  const padded = b64Url.replace(/-/g, "+").replace(/_/g, "/") +
    "=".repeat((4 - (b64Url.length % 4)) % 4);
  const binary = atob(padded);
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    out[i] = binary.charCodeAt(i);
  }
  return out;
}

async function transformStreamBytes(
  input: Uint8Array,
  stream: CompressionStream | DecompressionStream
): Promise<Uint8Array> {
  const writer = stream.writable.getWriter();
  const writePromise = writer.write(new Uint8Array(input)).then(() => writer.close());
  const chunks: Uint8Array[] = [];
  const reader = stream.readable.getReader();
  let total = 0;

  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > MAX_DECODED_BYTES) {
      throw new Error("Shared file exceeds 256 KB limit.");
    }
    chunks.push(value);
  }
  await writePromise;

  const out = new Uint8Array(total);
  let offset = 0;
  for (const part of chunks) {
    out.set(part, offset);
    offset += part.byteLength;
  }
  return out;
}

export async function encodeSharePayload(
  name: string,
  content: string
): Promise<string> {
  const { dosName } = normalizeDosFilename(name);
  const jsonBytes = new TextEncoder().encode(JSON.stringify({ n: dosName, c: content }));

  let payload: string;
  if (typeof CompressionStream !== "undefined") {
    const compressed = await transformStreamBytes(
      jsonBytes,
      new CompressionStream("deflate-raw")
    );
    payload = `z.${bytesToBase64Url(compressed)}`;
  } else {
    payload = `u.${bytesToBase64Url(jsonBytes)}`;
  }

  const hashByteLength = new TextEncoder().encode(`${SHARE_PREFIX}${payload}`).byteLength;
  if (hashByteLength > MAX_SHARE_HASH_BYTES) {
    throw new SharePayloadTooLargeError(hashByteLength);
  }

  return payload;
}

export async function decodeShareHash(
  hash: string
): Promise<SharedFilePayload | null> {
  if (!hash.startsWith(SHARE_PREFIX)) return null;
  const raw = hash.slice(SHARE_PREFIX.length);
  if (!raw) return null;

  let jsonBytes: Uint8Array;
  if (raw.startsWith("z.")) {
    if (typeof DecompressionStream === "undefined") {
      throw new Error("This browser does not support DecompressionStream for share links.");
    }
    const compressed = base64UrlToBytes(raw.slice(2));
    jsonBytes = await transformStreamBytes(
      compressed,
      new DecompressionStream("deflate-raw")
    );
  } else if (raw.startsWith("u.")) {
    jsonBytes = base64UrlToBytes(raw.slice(2));
  } else {
    throw new Error("Unrecognized share link format.");
  }

  const parsed = JSON.parse(new TextDecoder().decode(jsonBytes)) as {
    n?: unknown;
    c?: unknown;
  };
  if (typeof parsed.n !== "string" || typeof parsed.c !== "string") {
    throw new Error("Invalid shared file payload.");
  }

  const { dosName } = normalizeDosFilename(parsed.n);
  return { name: dosName, content: parsed.c };
}

export async function buildShareUrl(
  name: string,
  content: string
): Promise<string> {
  const encoded = await encodeSharePayload(name, content);
  return `${window.location.origin}${window.location.pathname}${SHARE_PREFIX}${encoded}`;
}
