import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import test from "node:test";
import { strToU8, unzipSync, zipSync } from "fflate";
import {
  buildJsdosFromFiles,
  convertRawZipToJsdos,
  detectTcRoot,
  toDosCrlf,
} from "../shared/bundle-normalize.mjs";
import { generateDosboxConf, TC_PROFILES } from "../shared/tc-profiles.mjs";

test("generateDosboxConf outputs Turbo C++ 1.01 autoexec, vgaonly, memsize=16, bounded max cycles, and absolute mouse settings", () => {
  const conf = generateDosboxConf("tcpp101");
  assert.match(conf, /memsize=16/);
  assert.match(conf, /autolock=false/);
  assert.match(conf, /machine=vgaonly/);
  assert.match(conf, /cycles=max limit 60000/);
  assert.match(conf, /set PATH=C:\\TC\\BIN;%PATH%/);
  assert.match(conf, /cd \\WORK/);
  assert.match(conf, /C:\\TC\\BIN\\TC\.EXE\s*$/);

  const shareConf = generateDosboxConf("tcpp101", "SHARED.CPP");
  assert.match(shareConf, /C:\\TC\\BIN\\TC\.EXE SHARED\.CPP\s*$/);

  const tc201Conf = generateDosboxConf("tc201");
  assert.match(tc201Conf, /C:\\TC\\TC\.EXE\s*$/);
});

test("detectTcRoot handles TC/BIN, TURBOC3/BIN, root BIN, and TC 2.01 layouts", () => {
  assert.deepEqual(
    detectTcRoot(["TC/BIN/TC.EXE", "TC/BGI/EGAVGA.BGI"]),
    { prefix: "TC/", hasBinDir: true }
  );
  assert.deepEqual(
    detectTcRoot(["TURBOC3/BIN/TC.EXE", "TURBOC3/INCLUDE/STDIO.H"]),
    { prefix: "TURBOC3/", hasBinDir: true }
  );
  assert.deepEqual(
    detectTcRoot(["BIN/TC.EXE", "LIB/CS.LIB"]),
    { prefix: "", hasBinDir: true }
  );
  assert.deepEqual(
    detectTcRoot(["TC201/TC.EXE", "TC201/INCLUDE/STDIO.H"]),
    { prefix: "TC201/", hasBinDir: false }
  );
});

test("convertRawZipToJsdos normalizes directory prefix, BGI path, CRLF samples, and .jsdos config", () => {
  const inputZip = zipSync({
    "TURBOC3/BIN/TC.EXE": strToU8("MZ"),
    "TURBOC3/BIN/EGAVGA.BGI": strToU8("BGI"),
    "TURBOC3/INCLUDE/STDIO.H": strToU8("/* stdio */\n"),
    "TURBOC3/LIB/CS.LIB": strToU8("LIB"),
  });

  const samples = {
    "HELLO.C": "int main() {\n  return 0;\n}\n",
    "GRAPHICS.C": 'initgraph(&gd, &gm, "C:\\\\TC\\\\BGI");\n',
  };

  const outBytes = convertRawZipToJsdos(inputZip, samples, "tcpp101");
  const outEntries = unzipSync(outBytes);

  assert.ok(outEntries["TC/BIN/TC.EXE"]);
  assert.ok(outEntries["TC/BGI/EGAVGA.BGI"]);
  assert.ok(outEntries["TC/BIN/TURBOC.CFG"]);
  assert.ok(outEntries[".jsdos/dosbox.conf"]);
  assert.ok(outEntries[".jsdos/jsdos.json"]);

  const helloText = new TextDecoder().decode(outEntries["WORK/HELLO.C"]);
  assert.ok(helloText.includes("\r\n"), "Expected CRLF line endings for DOS editor");

  const cfgText = new TextDecoder().decode(outEntries["TC/BIN/TURBOC.CFG"]);
  assert.match(cfgText, /-IC:\\TC\\INCLUDE/);
  assert.match(cfgText, /-LC:\\TC\\LIB/);
});

test("buildJsdosFromFiles rejects TC 2.01 layout when TC++ 1.01 profile is active", () => {
  assert.throws(
    () =>
      buildJsdosFromFiles(
        { "TC/TC.EXE": strToU8("MZ") },
        { "HELLO.C": "int main(){return 0;}" },
        "tcpp101"
      ),
    /Turbo C\+\+ 1\.01 layout/
  );
});

test("scripts/build-bundle.mjs builds a valid .jsdos bundle from a temp directory", () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "tc-bundle-test-"));
  try {
    const srcDir = path.join(tmpDir, "TC");
    fs.mkdirSync(path.join(srcDir, "BIN"), { recursive: true });
    fs.mkdirSync(path.join(srcDir, "BGI"), { recursive: true });
    fs.mkdirSync(path.join(srcDir, "INCLUDE"), { recursive: true });
    fs.mkdirSync(path.join(srcDir, "LIB"), { recursive: true });
    fs.writeFileSync(path.join(srcDir, "BIN", "TC.EXE"), "MZ");
    fs.writeFileSync(path.join(srcDir, "BGI", "EGAVGA.BGI"), "BGI");

    const outFile = path.join(tmpDir, TC_PROFILES.tcpp101.bundleFile);
    execFileSync(
      process.execPath,
      ["scripts/build-bundle.mjs", "--src", srcDir, "--out", outFile],
      { cwd: path.resolve(".") }
    );

    const entries = unzipSync(new Uint8Array(fs.readFileSync(outFile)));
    assert.ok(entries["TC/BIN/TC.EXE"]);
    assert.ok(entries["TC/BGI/EGAVGA.BGI"]);
    assert.ok(entries["WORK/HELLO.C"]);
    assert.ok(entries["WORK/CONIO.C"]);
    assert.ok(entries["WORK/GRAPHICS.C"]);
    assert.ok(entries["WORK/ERRORS.C"]);
    assert.ok(entries["WORK/CPP_DEMO.CPP"]);
    assert.ok(entries[".jsdos/dosbox.conf"]);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test("toDosCrlf normalizes mixed LF and CRLF cleanly", () => {
  const out = new TextDecoder().decode(toDosCrlf(strToU8("a\r\nb\nc\n")));
  assert.equal(out, "a\r\nb\r\nc\r\n");
});
