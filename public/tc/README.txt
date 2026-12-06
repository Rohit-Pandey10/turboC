Place your built .jsdos bundle in this directory:

  - Turbo C++ 3.0 (default): public/tc/turbo-cpp.jsdos
  - Turbo C 2.01 (if TC_VERSION="tc201"): public/tc/turbo-c-201.jsdos

How to build it:
1. Drop your user-supplied Turbo C++ 3.0 files into ../../tc-source/:
     tc-source/
       BIN/      (TC.EXE, TCC.EXE, TLINK.EXE, etc.)
       INCLUDE/  (STDIO.H, CONIO.H, GRAPHICS.H, IOSTREAM.H, etc.)
       LIB/      (CS.LIB, GRAPHICS.LIB, EMU.LIB, etc.)
       BGI/      (EGAVGA.BGI, CGA.BGI, *.CHR, etc.)

2. Run:
     npm run build:bundle

   Or point directly to an existing local folder or zip:
     npm run build:bundle -- --src /path/to/TC
     npm run build:bundle -- --zip /path/to/turboc3.zip

Alternatively, set BYO_TURBO_C = true in src/config.ts (or VITE_BYO_TURBO_C=true)
to let each visitor upload their own Turbo C++ 3.0 .zip directly in the browser.
