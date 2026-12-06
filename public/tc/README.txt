Place your built .jsdos bundle in this directory:

  - Turbo C++ 1.01 (default): public/tc/turbo-cpp-101.jsdos
  - Turbo C++ 3.0 (if TC_VERSION="tcpp30"): public/tc/turbo-cpp.jsdos
  - Turbo C 2.01 (if TC_VERSION="tc201"): public/tc/turbo-c-201.jsdos

How to build it:
1. Unpack Borland Antique Software Turbo C++ 1.01 (tcpp101.zip) using INSTALL.EXE,
   and place BIN/, INCLUDE/, LIB/, BGI/ into ../../tc-source/:
     tc-source/
       BIN/      (TC.EXE, TCC.EXE, TLINK.EXE, TCHELP.TCH, TCCONFIG.TC, TURBOC.CFG, ...)
       INCLUDE/  (STDIO.H, CONIO.H, GRAPHICS.H, IOSTREAM.H, ...)
       LIB/      (CS.LIB, GRAPHICS.LIB, EMU.LIB, ...)
       BGI/      (EGAVGA.BGI, CGA.BGI, *.CHR, ...)

2. Run:
     npm run build:bundle

Alternatively, set BYO_TURBO_C = true in src/config.ts (or VITE_BYO_TURBO_C=true)
to let each visitor upload their own Turbo C .zip directly in the browser.
