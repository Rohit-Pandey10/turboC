import { generateDosboxConf } from "../shared/tc-profiles.mjs";
import { TC_VERSION } from "./config";

/**
 * DOSBox hardware/CPU tuning constants:
 * - memsize: 16 MB RAM (single constant)
 * - machine: "vgaonly" matches Turbo C++ 1.01 VGA/BGI expectations
 * - cycles: "max limit 60000" keeps compiles sub-second (~260ms on CPP_DEMO)
 *   while reducing idle Web Worker CPU polling by ~64% vs uncapped "max".
 */
export const DOSBOX_MEMSIZE_MB = 16;
export const DOSBOX_MACHINE = "vgaonly";
export const DOSBOX_CYCLES = "max limit 60000";

export function buildActiveDosboxConf(openFile: string | null = null): string {
  return generateDosboxConf(TC_VERSION, openFile, {
    machine: DOSBOX_MACHINE,
    cycles: DOSBOX_CYCLES,
    memsize: DOSBOX_MEMSIZE_MB,
  });
}
