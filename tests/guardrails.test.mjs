import assert from "node:assert/strict";
import { deflateRawSync } from "node:zlib";
import test from "node:test";
import { strToU8, unzipSync, zipSync } from "fflate";
import {
  ALLOWED_SHARE_EXTS,
  extractWorkOnlyDeltaZip,
  InvalidFilenameError,
  MAX_SHARE_HASH_BYTES,
  MAX_UPLOAD_FILE_BYTES,
  MAX_WORK_FILES,
  MAX_WORK_TOTAL_BYTES,
  pickNonCollidingDosName,
  safeUnzip,
  sanitizeDosFilename,
  UnsafeArchiveError,
  validateWorkAddition,
  WorkspaceQuotaError,
} from "../shared/security-limits.mjs";
import { generateDosboxConf } from "../shared/tc-profiles.mjs";
import { decodeShareHash } from "../src/features/share.ts";

function toBase64Url(buf) {
  return Buffer.from(buf)
    .toString("base64")
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
}

test("sanitizeDosFilename strips paths, drives, control chars and rejects dangerous extensions", () => {
  assert.deepEqual(sanitizeDosFilename("../../etc/passwd.c"), {
    dosName: "PASSWD.C",
    renamed: false,
  });
  assert.deepEqual(sanitizeDosFilename("C:\\Users\\dev\\hello@world! test.cpp"), {
    dosName: "HELLO_WO.CPP",
    renamed: true,
  });
  assert.deepEqual(sanitizeDosFilename("\x00\x07prog\n.h"), {
    dosName: "PROG.H",
    renamed: false,
  });
  assert.deepEqual(sanitizeDosFilename("NOTES.TXT"), {
    dosName: "NOTES.TXT",
    renamed: false,
  });

  for (const bad of [
    "..",
    ".",
    "",
    "\x00\x07",
    "NOEXT",
    "RUN.EXE",
    "AUTOEXEC.BAT",
    "SCRIPT.JS",
    "HACK.COM",
  ]) {
    assert.throws(() => sanitizeDosFilename(bad), InvalidFilenameError);
  }

  assert.throws(
    () => sanitizeDosFilename("README.TXT", ALLOWED_SHARE_EXTS),
    InvalidFilenameError
  );
});

test("decodeShareHash rejects oversized hashes, deflate bombs, malformed payloads, and unsafe filenames", async () => {
  // > 8 KB encoded hash rejected before inflating
  const oversizedHash = `#share=u.${"A".repeat(MAX_SHARE_HASH_BYTES + 100)}`;
  await assert.rejects(() => decodeShareHash(oversizedHash), /8 KB/);

  // Highly compressible payload (> 64 KB decompressed, < 1 KB compressed) rejected
  const bombJson = JSON.stringify({ n: "BOMB.C", c: "A".repeat(70 * 1024) });
  const deflatedBomb = deflateRawSync(Buffer.from(bombJson, "utf8"));
  assert.ok(deflatedBomb.byteLength < 1024);
  await assert.rejects(
    () => decodeShareHash(`#share=z.${toBase64Url(deflatedBomb)}`),
    /64 KB/
  );

  // Wrong JSON shapes / field types
  for (const badObj of [
    ["HELLO.C", "int main(){}"],
    { n: 123, c: "hi" },
    { n: "HELLO.C", c: { nested: true } },
    null,
  ]) {
    const encoded = toBase64Url(Buffer.from(JSON.stringify(badObj), "utf8"));
    await assert.rejects(() => decodeShareHash(`#share=u.${encoded}`));
  }

  // Bad prefix, invalid base64url, and invalid JSON
  await assert.rejects(() => decodeShareHash("#share=x.AAAA"));
  await assert.rejects(() => decodeShareHash("#share=u.!!!notbase64!!!"));
  await assert.rejects(
    () => decodeShareHash(`#share=u.${toBase64Url(Buffer.from("{not-json", "utf8"))}`)
  );

  // Traversal path gets sanitized to safe filename, disallowed ext throws
  const traversalJson = JSON.stringify({ n: "../../tmp/run.c", c: "int main(){return 0;}" });
  const traversalDecoded = await decodeShareHash(
    `#share=u.${toBase64Url(Buffer.from(traversalJson, "utf8"))}`
  );
  assert.deepEqual(traversalDecoded, {
    name: "RUN.C",
    content: "int main(){return 0;}",
  });

  const batJson = JSON.stringify({ n: "EVIL.BAT", c: "@echo off" });
  await assert.rejects(
    () => decodeShareHash(`#share=u.${toBase64Url(Buffer.from(batJson, "utf8"))}`),
    InvalidFilenameError
  );
});

test("pickNonCollidingDosName avoids silently overwriting existing WORK files", () => {
  assert.equal(pickNonCollidingDosName("SHARED.C", ["HELLO.C"]), "SHARED.C");
  assert.equal(
    pickNonCollidingDosName("HELLO.C", ["hello.c", "OTHER.C"]),
    "HELLO1.C"
  );
  assert.equal(
    pickNonCollidingDosName("HELLO.C", ["HELLO.C", "HELLO1.C"]),
    "HELLO2.C"
  );
  assert.equal(
    pickNonCollidingDosName("LONGNAME.CPP", ["LONGNAME.CPP"]),
    "LONGNAM1.CPP"
  );
});

test("shared link boot configuration opens file in editor without auto-compiling or running", () => {
  const conf = generateDosboxConf("tcpp101", "SHARED1.C", {
    machine: "vgaonly",
    cycles: "max limit 60000",
    memsize: 16,
  });
  const autoexec = conf.split("[autoexec]")[1] ?? "";
  assert.match(autoexec, /C:\\TC\\BIN\\TC\.EXE SHARED1\.C\s*$/);
  assert.doesNotMatch(autoexec, /TCC\.EXE/i);
  assert.doesNotMatch(autoexec, /SHARED1\.EXE/i);
});

test("safeUnzip blocks path traversal and zip-bomb entry/file/total limits", () => {
  const limits = { maxEntries: 3, maxFileBytes: 1024, maxTotalBytes: 2048 };

  const okZip = zipSync({ "A.C": strToU8("int main(){}"), "B.H": strToU8("#define X 1") });
  const unzipped = safeUnzip(okZip, limits);
  assert.deepEqual(Object.keys(unzipped).sort(), ["A.C", "B.H"]);

  // Traversal & absolute paths
  const traversalZip = zipSync({ "../../EVIL.C": strToU8("oops") });
  assert.throws(() => safeUnzip(traversalZip, limits), UnsafeArchiveError);

  const absZip = zipSync({ "/etc/passwd": strToU8("oops") });
  assert.throws(() => safeUnzip(absZip, limits), UnsafeArchiveError);

  const driveZip = zipSync({ "C:\\EVIL.C": strToU8("oops") });
  assert.throws(() => safeUnzip(driveZip, limits), UnsafeArchiveError);

  // Entry count limit
  const tooManyZip = zipSync({
    "1.C": strToU8("1"),
    "2.C": strToU8("2"),
    "3.C": strToU8("3"),
    "4.C": strToU8("4"),
  });
  assert.throws(() => safeUnzip(tooManyZip, limits), UnsafeArchiveError);

  // Per-file compressed bomb (2048 zeroes compress tiny)
  const bigFileZip = zipSync({ "BIG.C": new Uint8Array(1500) });
  assert.throws(() => safeUnzip(bigFileZip, limits), UnsafeArchiveError);

  // Total decompressed size bomb across multiple valid-sized files (900 * 3 = 2700 > 2048)
  const totalBombZip = zipSync({
    "F1.C": new Uint8Array(900),
    "F2.C": new Uint8Array(900),
    "F3.C": new Uint8Array(900),
  });
  assert.throws(() => safeUnzip(totalBombZip, limits), UnsafeArchiveError);
});

test("extractWorkOnlyDeltaZip persists only C:\\WORK and strips TC/ and swap files", () => {
  const dirtyDelta = zipSync({
    "TC/": new Uint8Array(0),
    "TC/BIN/TC.EXE": strToU8("corrupted"),
    ".jsdos/dosbox.conf": strToU8("tampered"),
    "WORK/": new Uint8Array(0),
    "WORK/TC000A.SWP": strToU8("swap-temp"),
    "WORK/MAIN.C": strToU8("int main() { return 0; }"),
    "WORK/INC/DEFS.H": strToU8("#define OK 1"),
  });

  const { deltaZip, fileCount, totalBytes } = extractWorkOnlyDeltaZip(dirtyDelta);
  assert.equal(fileCount, 2);
  assert.ok(totalBytes > 0);
  assert.ok(deltaZip instanceof Uint8Array);

  const restored = unzipSync(deltaZip);
  const paths = Object.keys(restored).filter((p) => !p.endsWith("/")).sort();
  assert.deepEqual(paths, ["WORK/INC/DEFS.H", "WORK/MAIN.C"]);

  // Delta containing only TC/ tampering produces null deltaZip
  const tcOnlyDelta = zipSync({
    "TC/BIN/TCC.EXE": new Uint8Array(0),
    "WORK/TC001F.SWP": strToU8("swap"),
  });
  const stripped = extractWorkOnlyDeltaZip(tcOnlyDelta);
  assert.equal(stripped.deltaZip, null);
  assert.equal(stripped.fileCount, 0);
});

test("validateWorkAddition enforces file size, file count, total workspace MB, and overwrite confirm", () => {
  assert.throws(
    () => validateWorkAddition([], "HUGE.C", MAX_UPLOAD_FILE_BYTES + 1, false),
    WorkspaceQuotaError
  );

  // Overwrite detection (case-insensitive)
  const needsConfirm = validateWorkAddition(
    [{ name: "HELLO.C", size: 120 }],
    "hello.c",
    200,
    false
  );
  assert.deepEqual(needsConfirm, { needsOverwriteConfirm: true, existingSize: 120 });

  // File count limit (100 files max)
  const fullWork = Array.from({ length: MAX_WORK_FILES }, (_, i) => ({
    name: `F${i}.C`,
    size: 10,
  }));
  assert.throws(
    () => validateWorkAddition(fullWork, "NEW.C", 10, false),
    WorkspaceQuotaError
  );
  // Overwriting an existing file within 100-file workspace is allowed when confirmed
  const overwriteAllowed = validateWorkAddition(fullWork, "F0.C", 50, true);
  assert.equal(overwriteAllowed.needsOverwriteConfirm, false);

  // Total 10 MB workspace cap
  const nearlyFull = Array.from({ length: 40 }, (_, i) => ({
    name: `BIG${i}.C`,
    size: MAX_UPLOAD_FILE_BYTES, // 40 * 256 KB = 10 MB exactly
  }));
  assert.equal(
    nearlyFull.reduce((acc, f) => acc + f.size, 0),
    MAX_WORK_TOTAL_BYTES
  );
  assert.throws(
    () => validateWorkAddition(nearlyFull, "ONE_MORE.C", 1, false),
    WorkspaceQuotaError
  );
});
