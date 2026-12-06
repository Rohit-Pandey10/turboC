/**
 * URL-hash source sharing (`#share=...`).
 * Compresses `{ n: dosName, c: sourceText }` with native deflate-raw + URL-safe base64
 * with strict size, type, and filename sanitization guardrails.
 */
import {
  ALLOWED_SHARE_EXTS,
  MAX_SHARE_DECODED_BYTES,
  MAX_SHARE_HASH_BYTES,
  sanitizeDosFilename,
} from "../../shared/security-limits.mjs";

const SHARE_PREFIX = "#share=";

export { MAX_SHARE_DECODED_BYTES, MAX_SHARE_HASH_BYTES };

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
  return sanitizeDosFilename(rawName, ALLOWED_SHARE_EXTS);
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
  if (!/^[A-Za-z0-9_-]*$/.test(b64Url)) {
    throw new Error("Invalid base64url characters in share payload.");
  }
  const padded =
    b64Url.replace(/-/g, "+").replace(/_/g, "/") +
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
  const writePromise = writer
    .write(new Uint8Array(input))
    .then(() => writer.close())
    .catch(() => {});
  const chunks: Uint8Array[] = [];
  const reader = stream.readable.getReader();
  let total = 0;

  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > MAX_SHARE_DECODED_BYTES) {
      await reader.cancel().catch(() => {});
      await writePromise;
      throw new Error(
        `Shared payload exceeds ${Math.round(MAX_SHARE_DECODED_BYTES / 1024)} KB decoded limit.`
      );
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
  const { dosName } = sanitizeDosFilename(name, ALLOWED_SHARE_EXTS);
  const jsonBytes = new TextEncoder().encode(JSON.stringify({ n: dosName, c: content }));
  if (jsonBytes.byteLength > MAX_SHARE_DECODED_BYTES) {
    throw new SharePayloadTooLargeError(jsonBytes.byteLength);
  }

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
  if (typeof hash !== "string" || !hash.startsWith(SHARE_PREFIX)) return null;

  const hashBytes = new TextEncoder().encode(hash).byteLength;
  if (hashBytes > MAX_SHARE_HASH_BYTES) {
    throw new Error("Share link exceeds the 8 KB encoded hash limit.");
  }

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
    if (jsonBytes.byteLength > MAX_SHARE_DECODED_BYTES) {
      throw new Error("Shared payload exceeds 64 KB decoded limit.");
    }
  } else {
    throw new Error("Unrecognized share link format.");
  }

  const parsed: unknown = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(jsonBytes));
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw new Error("Invalid shared file payload structure.");
  }

  const obj = parsed as { n?: unknown; c?: unknown };
  if (typeof obj.n !== "string" || typeof obj.c !== "string") {
    throw new Error("Shared payload must contain string name and content.");
  }

  const { dosName } = sanitizeDosFilename(obj.n, ALLOWED_SHARE_EXTS);
  return { name: dosName, content: obj.c };
}

export async function buildShareUrl(
  name: string,
  content: string
): Promise<string> {
  const encoded = await encodeSharePayload(name, content);
  return `${window.location.origin}${window.location.pathname}${SHARE_PREFIX}${encoded}`;
}
