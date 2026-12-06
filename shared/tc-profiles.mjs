/**
 * Shared Turbo C profile definitions and dosbox.conf generator used by both
 * the browser runtime (TypeScript) and the Node bundle builder script.
 */

export const TC_PROFILES = {
  tcpp101: {
    id: "tcpp101",
    label: "Turbo C++ 1.01",
    bundleFile: "turbo-cpp-101.jsdos",
    bundleUrl: "/tc/turbo-cpp-101.jsdos",
    tcRoot: "TC",
    binDir: "C:\\TC\\BIN",
    exePath: "C:\\TC\\BIN\\TC.EXE",
    includeDir: "C:\\TC\\INCLUDE",
    libDir: "C:\\TC\\LIB",
    bgiDir: "C:\\TC\\BGI",
    workDir: "WORK",
  },
  tcpp30: {
    id: "tcpp30",
    label: "Turbo C++ 3.0",
    bundleFile: "turbo-cpp.jsdos",
    bundleUrl: "/tc/turbo-cpp.jsdos",
    tcRoot: "TC",
    binDir: "C:\\TC\\BIN",
    exePath: "C:\\TC\\BIN\\TC.EXE",
    includeDir: "C:\\TC\\INCLUDE",
    libDir: "C:\\TC\\LIB",
    bgiDir: "C:\\TC\\BGI",
    workDir: "WORK",
  },
  tc201: {
    id: "tc201",
    label: "Turbo C 2.01",
    bundleFile: "turbo-c-201.jsdos",
    bundleUrl: "/tc/turbo-c-201.jsdos",
    tcRoot: "TC",
    binDir: "C:\\TC",
    exePath: "C:\\TC\\TC.EXE",
    includeDir: "C:\\TC\\INCLUDE",
    libDir: "C:\\TC\\LIB",
    bgiDir: "C:\\TC",
    workDir: "WORK",
  },
};

export const DEFAULT_DOSBOX_OPTIONS = {
  machine: "vgaonly",
  cycles: "max",
};

/**
 * Generates a dosbox.conf tuned for Turbo C IDE fidelity:
 * - autolock=false enables seamless absolute mouse tracking for IDE menus/windows
 * - vgaonly + 16MB + XMS/EMS/UMB + cycles=max matches Turbo C++ 1.01/3.0 & BGI
 * - autoexec mounts C:, sets PATH, enters C:\WORK, and boots TC.EXE
 */
export function generateDosboxConf(
  profileId,
  openFile = null,
  overrides = DEFAULT_DOSBOX_OPTIONS
) {
  const profile = TC_PROFILES[profileId] || TC_PROFILES.tcpp101;
  const machine = overrides?.machine || DEFAULT_DOSBOX_OPTIONS.machine;
  const cycles = overrides?.cycles || DEFAULT_DOSBOX_OPTIONS.cycles;
  const launchCmd = openFile
    ? `${profile.exePath} ${openFile}`
    : profile.exePath;

  return [
    "[sdl]",
    "autolock=false",
    "fullscreen=false",
    "fulldouble=false",
    "output=surface",
    "usescancodes=true",
    "vsync=false",
    "",
    "[dosbox]",
    `machine=${machine}`,
    "memsize=16",
    "",
    "[cpu]",
    "core=auto",
    "cputype=auto",
    `cycles=${cycles}`,
    "",
    "[render]",
    "frameskip=0",
    "aspect=false",
    "scaler=none",
    "",
    "[mixer]",
    "nosound=false",
    "rate=44100",
    "blocksize=1024",
    "prebuffer=20",
    "",
    "[dos]",
    "xms=true",
    "ems=true",
    "umb=true",
    "",
    "[autoexec]",
    "@echo off",
    "mount c .",
    "c:",
    `set PATH=${profile.binDir};%PATH%`,
    `cd \\${profile.workDir}`,
    "cls",
    launchCmd,
    "",
  ].join("\n");
}
