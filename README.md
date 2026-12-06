# Turbo C Web

Run the real **Borland Turbo C++ 1.01** (or **Turbo C 2.01** / **Turbo C++ 3.0**) DOS IDE directly in your browser using [js-dos v8](https://js-dos.com/) (`wdosbox.wasm`). 100% static site — no backend, no database, and no server-side compiler.

## Features

- **Genuine Turbo C++ 1.01 IDE:** Borland Programmer's Platform with blue text-mode editor, menus, mouse support (`autolock=false` absolute tracking), `F1` help (`TCHELP.TCH`), `F2` save, `F3` open, `F9` make, `Ctrl+F9` run, `Alt+F5` user screen, `Alt+F3` close window, `Alt+X` exit, and the Message window with jump-to-line on errors.
- **C & C++ 2.0 + BGI Graphics:** Mounts `C:\TC\BIN`, `C:\TC\INCLUDE`, `C:\TC\LIB`, and `C:\TC\BGI` (`EGAVGA.BGI`), plus preconfigured `TCCONFIG.TC` and `TURBOC.CFG`, and sample programs in `C:\WORK`:
  - `HELLO.C` — Basic C program (`stdio.h` / `conio.h`)
  - `CONIO.C` — `clrscr()`, `gotoxy()`, `textcolor()`, `getch()`
  - `GRAPHICS.C` — `graphics.h` BGI demo (`initgraph(&gd, &gm, "C:\\TC\\BGI")`)
  - `ERRORS.C` — Deliberate compile errors to demonstrate the Message window jump-to-line
  - `CPP_DEMO.CPP` — Borland C++ `class` + `<iostream.h>` demo
- **IndexedDB Persistence:** Changes inside `C:\WORK` and saved IDE settings (`Options -> Save` writing `TCCONFIG.TC`) persist locally in IndexedDB via `js-dos` `ci.persist(true)` delta overlays. **Reset** clears the IndexedDB delta store and reloads cleanly.
- **File Transfer & URL Share:** Upload `.c`/`.cpp`/`.h` files into `C:\WORK` (button or drag-and-drop), download individual files or `turboc-work.zip`, or share a compressed `#share=...` URL (capped at ~8 KB encoded hash; larger files prompt you to use Download instead).
- **Touch / Mobile Key Bar:** Automatically shown on touch devices (and toggleable via **Keys**), with sticky `Ctrl`/`Alt` modifiers, `F1`–`F10`, arrows, `Esc`, `Tab`, `Enter`, and one-tap chords (`F9`, `Ctrl+F9`, `Alt+F5`, `Alt+F3`, `Alt+X`).
- **Optional `BYO_TURBO_C` Mode:** Deploy publicly on Vercel without hosting any Borland binaries — visitors drop their own Turbo C `.zip` locally (stored strictly in IndexedDB).

---

## First Run Checklist

1. **Install dependencies** (auto-syncs `js-dos` v8 runtime/WASM via `postinstall`):
   ```bash
   npm install
   ```
2. **Supply Turbo C++ 1.01 files** (installed from the official Borland Antique Software `tcpp101.zip` via `INSTALL.EXE`) into `./tc-source/`:
   ```text
   tc-source/
     BIN/       # TC.EXE, TCC.EXE, TLINK.EXE, TCHELP.TCH, TCCONFIG.TC, TURBOC.CFG, ...
     INCLUDE/   # STDIO.H, CONIO.H, GRAPHICS.H, IOSTREAM.H, ...
     LIB/       # CS.LIB, GRAPHICS.LIB, EMU.LIB, ...
     BGI/       # EGAVGA.BGI, CGA.BGI, *.CHR, ...
   ```
   *(If using Turbo C++ 3.0 or Turbo C 2.01, change `TC_VERSION` in [`src/config.ts`](src/config.ts).)*
3. **Build the `.jsdos` bundle**:
   ```bash
   npm run build:bundle
   ```
   This outputs `public/tc/turbo-cpp-101.jsdos` (for the default `"tcpp101"` profile).
4. **Start the dev server**:
   ```bash
   npm run dev
   ```
5. **Walk through the acceptance tests**:
   1. Confirm the site lands directly inside the blue Turbo C++ 1.01 IDE (`C:\WORK`) with no manual DOS commands.
   2. Open `HELLO.C` (`F3`), press `F9` (Make/Compile), `Ctrl+F9` (Run), and `Alt+F5` (User Screen).
   3. Open `ERRORS.C`, press `F9`, and press `Enter` on an error in the Message window to jump to the line.
   4. Compile and run `CONIO.C` to verify `clrscr`, `gotoxy`, `textcolor`, and `getch`.
   5. Compile and run `GRAPHICS.C` to verify `initgraph(&gd, &gm, "C:\\TC\\BGI")` draws the circle, lines, and rectangle.
   6. Save a file (`F2`), reload the page, and confirm the saved file (and any `Options -> Save` changes) persists in IndexedDB.
   7. Test **Upload** and **Download** with a `.c` file.
   8. Test **Share** on a small source file and open `#share=...` in a new tab.
   9. Open the **Keys** bar (or a mobile/touch viewport) and test `F9 Compile`, `Ctrl+F9 Run`, and `Alt+F5 Screen`.
   10. Run `npm run build && npx vite preview` and verify the production bundle boots identically.
   11. Compile and run `CPP_DEMO.CPP` (`Ctrl+F9`) to confirm C++ (`class` + `<iostream.h>`).

---

## Configuration

- **Turbo C profile (`TC_VERSION`) & BYO flag (`BYO_TURBO_C`):** Configured in [`src/config.ts`](src/config.ts) (`"tcpp101"` default; `"tc201"` and `"tcpp30"` also supported). Toggle BYO mode via `BYO_TURBO_C = true` or `VITE_BYO_TURBO_C=true npm run build`.
- **DOSBox hardware/CPU tuning:** `DOSBOX_MACHINE = "vgaonly"` and `DOSBOX_CYCLES = "max"` are defined in [`src/dosbox-conf.ts`](src/dosbox-conf.ts) and [`shared/tc-profiles.mjs`](shared/tc-profiles.mjs).
- **IDE paths (`C:\TC\INCLUDE`, `C:\TC\LIB`, `C:\TC\BGI`):** `INSTALL.EXE` configures `C:\TC\INCLUDE` and `C:\TC\LIB` inside `TC.EXE` and `TURBOC.CFG`; shipping `TC/BIN/TCCONFIG.TC` keeps saved IDE options ready out of the box, and `Options -> Save` persists any updates in IndexedDB.

---

## Keyboard & Browser Shortcut Notes

- **Captured in DOSBox:** `F1`–`F10`, `Ctrl+F9`, `Alt+F5`, `Alt+F3`, `Alt+X`, `Alt+F`..`Alt+H`, `Tab`, `Esc`, and cursor keys are forwarded to Turbo C++ with `preventDefault()`.
- **Browser-reserved outside Fullscreen:** `Ctrl+W` (Delete word in Turbo C; closes tab on Windows/Linux), `Ctrl+T`, `Ctrl+N`, `Ctrl+Shift+T`, `Ctrl+Tab`, `Alt+F4` (Windows), and `Cmd+*` (macOS) are intercepted by the browser/OS before JavaScript sees them.
  - Entering **Fullscreen** activates Chromium's Keyboard Lock (`navigator.keyboard.lock(["KeyW", "Escape"])`) when supported.
  - On macOS, `Ctrl+W` reaches the browser (`Cmd+W` closes tabs), and `Option` acts as `Alt`.
  - The on-screen **Keys** bar provides sticky `Ctrl`/`Alt` plus one-tap `F9`, `Ctrl+F9`, `Alt+F5`, `Alt+F3`, and `Alt+X`.

---

## Deploying to Vercel (Static Site)

[`vercel.json`](vercel.json) is preconfigured for Vite static deployment with long-term caching and `application/wasm` MIME headers. `prebuild` and `postinstall` automatically run `scripts/sync-emulators.mjs` so `public/vendor/js-dos/` does not need to be committed to Git.

1. Push this repository to GitHub. Because `tc-source/` and `public/tc/*.jsdos` are gitignored by default, set `VITE_BYO_TURBO_C=true` in Vercel Environment Variables if deploying publicly without binaries (or upload `public/tc/turbo-cpp-101.jsdos` only if you are cleared under the license terms below).
2. In Vercel, click **Add New... -> Project** and import your GitHub repository.
3. Configure build settings:
   - **Framework Preset:** `Vite`
   - **Build Command:** `npm run build`
   - **Output Directory:** `dist`
4. Click **Deploy**.

### Cross-Origin Isolation (COOP / COEP)
`js-dos@8.5.4`'s standard `wdosbox` backend runs single-threaded inside a Web Worker and does **not** require `SharedArrayBuffer`. Therefore, `Cross-Origin-Opener-Policy` and `Cross-Origin-Embedder-Policy` headers are **not** required, allowing effortless deployment on Vercel, Netlify (`public/_headers`), and GitHub Pages.

---

## Antique Software Source & Licensing Note

- **Wrapper codebase:** Bundles `js-dos` v8 (GPL-2.0) and `fflate` (MIT).
- **Turbo C++ 1.01 binaries (not committed to Git):** Sourced from Borland/Embarcadero's free **Antique Software** release:
  - Museum Article (Wayback): `https://web.archive.org/web/20100305223502/http://edn.embarcadero.com/article/21751`
  - CodeCentral Item (Wayback): `https://web.archive.org/web/20190922125910/http://cc.embarcadero.com/item/26014`
  - Original Zip Snapshot: `https://web.archive.org/web/20160304131355id_/http://altd.embarcadero.com/download/museum/tcpp101.zip`
  - `tcpp101.zip` SHA-256: `9f8c8df36c7faa0d32cca1a871761de3fcab9a8b769bab93a414e14c403f92fc`
- **Redistribution notice:** Embarcadero's Antique Software terms state the files are provided free *"for personal use only"* and *"may not be made available via the Internet or any hard copy media."* You (the site owner) are responsible for redistribution compliance before hosting the `.jsdos` bundle publicly; use `BYO_TURBO_C=true` on public deployments so visitors supply their own local copy.
