import { strToU8 } from "fflate";
import {
  buildOverlayZip,
  convertRawZipToJsdos,
  toDosCrlf,
} from "../../shared/bundle-normalize.mjs";
import { ACTIVE_PROFILE, TC_VERSION } from "../config";
import { buildActiveDosboxConf } from "../dosbox-conf";

import helloSrc from "../../samples/HELLO.C?raw";
import conioSrc from "../../samples/CONIO.C?raw";
import graphicsSrc from "../../samples/GRAPHICS.C?raw";
import errorsSrc from "../../samples/ERRORS.C?raw";
import cppDemoSrc from "../../samples/CPP_DEMO.CPP?raw";

export function getSampleFiles(): Record<string, string> {
  return {
    "HELLO.C": helloSrc,
    "CONIO.C": conioSrc,
    "GRAPHICS.C": graphicsSrc,
    "ERRORS.C": errorsSrc,
    "CPP_DEMO.CPP": cppDemoSrc,
  };
}

/**
 * Normalizes a visitor-uploaded Turbo C++ 3.0 .zip (or .jsdos) into a
 * ready-to-mount .jsdos bundle with canonical dosbox.conf and samples.
 */
export function normalizeByoZipToJsdos(zipBytes: Uint8Array): Uint8Array {
  return convertRawZipToJsdos(zipBytes, getSampleFiles(), TC_VERSION);
}

/**
 * Builds the final overlay bundle layered last on boot so dosbox.conf
 * (and any URL-shared source file) takes precedence over cached deltas.
 */
export function createBootOverlay(sharedFile?: {
  name: string;
  content: string;
} | null): Uint8Array {
  const files: Record<string, Uint8Array> = {
    ".jsdos/dosbox.conf": strToU8(buildActiveDosboxConf(sharedFile?.name ?? null)),
    ".jsdos/jsdos.json": strToU8(JSON.stringify({ version: "8" }, null, 2) + "\n"),
  };

  if (sharedFile) {
    const raw = strToU8(sharedFile.content);
    files[`${ACTIVE_PROFILE.workDir}/${sharedFile.name}`] = toDosCrlf(raw);
  }

  return buildOverlayZip(files);
}
