# Turbo C Web

Run the real **Borland Turbo C++ 3.0** (or **Turbo C 2.01**) DOS IDE directly in your browser using [js-dos v8](https://js-dos.com/) (`wdosbox.wasm`). 100% static site — no backend, no database, and no server-side compiler.

## Features

- **Genuine Turbo C++ 3.0 IDE:** Full blue TUI, menus, mouse support (`autolock=false` absolute tracking), `F1` help, `F2` save, `F3` open, `F9` compile, `Ctrl+F9` run, `Alt+F5` user screen, `Alt+F3` close window, `Alt+X` exit, and the Message window with jump-to-line on errors.
- **C & C++ + BGI Graphics:** Mounts `C:\TC\BIN`, `C:\TC\INCLUDE`, `C:\TC\LIB`, and `C:\TC\BGI` (`EGAVGA.BGI`), plus sample programs in `C:\WORK`:
  - `HELLO.C` — Basic C program (`stdio.h` / `conio.h`)
  - `CONIO.C` — `clrscr()`, `gotoxy()`, `textcolor()`, `getch()`
  - `GRAPHICS.C` — `graphics.h` BGI demo (`initgraph(&gd, &gm, "C:\\TC\\BGI")`)
  - `ERRORS.C` — Deliberate compile errors to demonstrate the Message window jump-to-line
  - `CPP_DEMO.CPP` — Borland C++ `class` + `<iostream.h>` demo
- **IndexedDB Persistence:** Changes inside `C:\WORK` and saved IDE settings (`Options -> Save`, `TCCONFIG.TC`) persist locally in IndexedDB via `js-dos` `ci.persist(true)` delta overlays. **Reset** clears the IndexedDB delta store and reloads cleanly.
- **File Transfer & URL Share:** Upload `.c`/`.cpp`/`.h` files into `C:\WORK` (button or drag-and-drop), download individual files or `turboc-work.zip`, or share a compressed `#share=...` URL (capped at ~8 KB encoded hash; larger files prompt you to use Download instead).
- **Touch / Mobile Key Bar:** Automatically shown on touch devices (and toggleable via **Keys**), with sticky `Ctrl`/`Alt` modifiers, `F1`–`F10`, arrows, `Esc`, `Tab`, `Enter`, and one-tap chords (`F9`, `Ctrl+F9`, `Alt+F5`, `Alt+F3`, `Alt+X`).
- **Optional `BYO_TURBO_C` Mode:** Let visitors supply their own Turbo C++ 3.0 `.zip` locally (stored in IndexedDB, never uploaded to any server) instead of bundling binaries.

---

## First Run Checklist

1. **Install dependencies** (auto-syncs `js-dos` v8 runtime/WASM via `postinstall`):
   ```bash
   npm install
   ```
2. **Supply Turbo C++ 3.0 files** in `./tc-source/TC` (or directly in `./tc-source`):
   ```text
   tc-source/TC/
     BIN/       # TC.EXE, TCC.EXE, TLINK.EXE, etc.
     INCLUDE/   # STDIO.H, CONIO.H, GRAPHICS.H, IOSTREAM.H, ...
     LIB/       # CS.LIB, GRAPHICS.LIB, EMU.LIB, ...
     BGI/       # EGAVGA.BGI, CGA.BGI, *.CHR, ...
   ```
   *(If you already have a `TCCONFIG.TC` or `TCPP.TC` configured for `C:\TC\INCLUDE` and `C:\TC\LIB`, place it inside `BIN/` and it will be preserved.)*
3. **Build the `.jsdos` bundle**:
   ```bash
   npm run build:bundle
   ```
   *(Or pass `--src /path/to/TC` or `--zip /path/to/turboc3.zip`.)*
   This produces `public/tc/turbo-cpp.jsdos`.
4. **Start the dev server**:
   ```bash
   npm run dev
   ```
5. **Walk through the acceptance tests**:
   1. Confirm the site lands directly inside the blue Turbo C++ 3.0 IDE (`C:\WORK`) with no manual DOS commands.
   2. Type/open `HELLO.C`, press `F9` (Compile), then `Ctrl+F9` (Run), then `Alt+F5` (User Screen).
   3. Open `ERRORS.C`, press `F9`, and press `Enter` on an error in the Message window to jump to the line.
   4. Compile and run `CONIO.C` to verify `clrscr`, `gotoxy`, `textcolor`, and `getch`.
   5. Compile and run `GRAPHICS.C` to verify `initgraph(&gd, &gm, "C:\\TC\\BGI")` draws the circle, lines, and rectangle.
   6. Save a file with `F2`, reload the browser page, and confirm the saved file persists in `C:\WORK` (and IDE settings saved via `Options -> Save` survive reload).
   7. Test **Upload** and **Download** with a `.c` file.
   8. Test **Share** on a small source file and open the `#share=...` link in a new tab.
   9. Open the **Keys** bar (or a mobile/touch viewport) and test `F9 Compile`, `Ctrl+F9 Run`, and `Alt+F5 Screen`.
   10. Run `npm run build && npx vite preview` (or `npx serve dist`) and verify the production bundle boots identically.
   11. Compile and run `CPP_DEMO.CPP` (`Ctrl+F9`) to confirm C++ (`class` + `<iostream.h>`).

---

## Configuration

- **Turbo C version (`TC_VERSION`) & BYO flag (`BYO_TURBO_C`):** Configured in [`src/config.ts`](src/config.ts) (`"tcpp30"` default, swappable to `"tc201"`). Toggle BYO mode via `BYO_TURBO_C = true` or `VITE_BYO_TURBO_C=true npm run build`.
- **DOSBox hardware/CPU tuning:** `DOSBOX_MACHINE = "vgaonly"` and `DOSBOX_CYCLES = "max"` are defined in [`src/dosbox-conf.ts`](src/dosbox-conf.ts) and [`shared/tc-profiles.mjs`](shared/tc-profiles.mjs).
- **BGI & IDE directories:**
  - `build-bundle.mjs` normalizes paths to `C:\TC\BIN\`, `C:\TC\INCLUDE\`, `C:\TC\LIB\`, and `C:\TC\BGI\`, and generates `C:\TC\BIN\TURBOC.CFG` (`-IC:\TC\INCLUDE`, `-LC:\TC\LIB`) for `TCC.EXE`.
  - Because `TCCONFIG.TC` is a proprietary Borland binary format, this repo does not fabricate a synthetic `TCCONFIG.TC`. Mounting at `C:\TC` matches Turbo C++ 3.0's default paths (`C:\TC\INCLUDE` and `C:\TC\LIB`); if your copy came from `C:\TURBOC3`, update **Options -> Directories** (`C:\TC\INCLUDE`, `C:\TC\LIB`) and **Options -> Linker -> Libraries -> `[X] Graphics library`**, then choose **Options -> Save** so it persists in IndexedDB across reloads.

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

1. Push this repository to GitHub (include `public/tc/turbo-cpp.jsdos` for bundled mode, or set `VITE_BYO_TURBO_C=true` in Vercel Environment Variables and uncomment `public/tc/*.jsdos` in `.gitignore` for BYO mode).
2. In Vercel, click **Add New... -> Project** and import your GitHub repository.
3. Configure build settings:
   - **Framework Preset:** `Vite`
   - **Build Command:** `npm run build`
   - **Output Directory:** `dist`
4. Click **Deploy**.

### Cross-Origin Isolation (COOP / COEP)
`js-dos@8.5.4`'s standard `wdosbox` backend runs single-threaded inside a Web Worker and does **not** require `SharedArrayBuffer`. Therefore, `Cross-Origin-Opener-Policy` and `Cross-Origin-Embedder-Policy` headers are **not** required, allowing effortless deployment on Vercel, Netlify (`public/_headers`), and GitHub Pages.

---

## Licensing Note

- **This wrapper codebase** bundles `js-dos` v8 (GPL-2.0) and `fflate` (MIT).
- **Borland Turbo C 2.01** was officially released as freeware via the Embarcadero/Borland Antique Software museum.
- **Borland Turbo C++ 3.0** is proprietary abandonware without an official public freeware license. The site operator is responsible for licensing compliance; use `BYO_TURBO_C=true` on public deployments so visitors supply their own local copy.
