import { generateDosboxConf } from "../shared/tc-profiles.mjs";
import { TC_VERSION } from "./config";

/**
 * DOSBox hardware/CPU tuning constants (easy to tweak without touching bundle logic).
 * - machine: "vgaonly" is lighter than svga_s3 and matches Turbo C++ 3.0 / BGI VGA mode.
 * - cycles: "max" avoids artificial compile slowdowns.
 */
export const DOSBOX_MACHINE = "vgaonly";
export const DOSBOX_CYCLES = "max";

export function buildActiveDosboxConf(openFile: string | null = null): string {
  return generateDosboxConf(TC_VERSION, openFile, {
    machine: DOSBOX_MACHINE,
    cycles: DOSBOX_CYCLES,
  });
}
