import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import test from "node:test";
import {
  decodeShareHash,
  encodeSharePayload,
  normalizeDosFilename,
  SharePayloadTooLargeError,
} from "../src/features/share.ts";

test("normalizeDosFilename enforces DOS 8.3 uppercase filenames", () => {
  assert.deepEqual(normalizeDosFilename("hello_world_demo.cpp"), {
    dosName: "HELLO_WO.CPP",
    renamed: true,
  });
  assert.deepEqual(normalizeDosFilename("C:\\temp\\main.c"), {
    dosName: "MAIN.C",
    renamed: false,
  });
  assert.deepEqual(normalizeDosFilename("HELLO.C"), {
    dosName: "HELLO.C",
    renamed: false,
  });
});

test("encodeSharePayload and decodeShareHash round-trip source code", async () => {
  const source = '#include <stdio.h>\nint main() { printf("hi"); return 0; }\n';
  const encoded = await encodeSharePayload("my_long_file.c", source);
  assert.ok(encoded.startsWith("z.") || encoded.startsWith("u."));

  const decoded = await decodeShareHash(`#share=${encoded}`);
  assert.deepEqual(decoded, {
    name: "MY_LONG_.C",
    content: source,
  });
});

test("decodeShareHash returns null for unrelated or empty hashes", async () => {
  assert.equal(await decodeShareHash(""), null);
  assert.equal(await decodeShareHash("#section"), null);
});

test("encodeSharePayload refuses payloads exceeding 8 KB hash limit", async () => {
  // Incompressible random payload that stays above 8 KB even after deflate-raw
  const large = `/* ${randomBytes(9000).toString("base64")} */\n`;
  await assert.rejects(
    () => encodeSharePayload("LARGE.C", large),
    (err) => err instanceof SharePayloadTooLargeError && /Download/i.test(err.message)
  );
});
