# Turbo C Web

Run the real **Borland Turbo C++ 3.0** (or **Turbo C 2.01**) DOS IDE directly in your browser using [js-dos v8](https://js-dos.com/) (`wdosbox.wasm`). 100% static site — no backend, no database, and no server-side compiler.

## Features

- **Genuine Turbo C++ 3.0 IDE:** Full blue TUI, menus, mouse support (`autolock=false` absolute tracking), `F1` help, `F2` save, `F3` open, `F9` compile, `Ctrl+F9` run, `Alt+F5` user screen, `Alt+F3` close window, `Alt+X` exit, and the Message window with jump-to-line on errors.
- **C & C++ + BGI Graphics:** Preconfigures `C:\TC\BIN`, `C:\TC\INCLUDE`, `C:\TC\LIB`, and `C:\TC\BGI` (`EGAVGA.BGI`), plus sample programs in `C:\WORK`:
  - `HELLO.C` — Basic C program (`stdio.h` / `conio.h`)
  - `CONIO.C` — `clrscr()`, `gotoxy()`, `textcolor()`, `getch()`
  - `GRAPHICS.C` — `graphics.h` BGI demo (`initgraph`, `circle`, `line`, `rectangle`)
  - `ERRORS.C` — Deliberate compile errors to demonstrate the Message window jump-to-line
  - `CPP_DEMO.CPP` — Borland C++ `class` + `<iostream.h>` demo
- **IndexedDB Persistence:** Changes inside `C:\WORK` (and IDE settings like `TCCONFIG.TC`) persist locally in IndexedDB via `js-dos` `ci.persist(true)` delta overlays.
- **File Transfer & URL Share:** Upload `.c`/`.cpp`/`.h` files into `C:\WORK` (button or drag-and-drop), download individual files or `turboc-work.zip`, reset `C:\WORK`, or share a compressed `#share=...` URL that preloads a source file on boot.
- **Touch / Mobile Key Bar:** Automatically shown on touch devices (and toggleable via **Keys**), with sticky `Ctrl`/`Alt` modifiers, `F1`–`F10`, arrows, `Esc`, `Tab`, `Enter`, and one-tap chords (`F9`, `Ctrl+F9`, `Alt+F5`, `Alt+F3`, `Alt+X`).
- **Optional `BYO_TURBO_C` Mode:** Let visitors supply their own Turbo C++ 3.0 `.zip` locally (stored in IndexedDB, never uploaded to any server) instead of bundling binaries.

---

## Quick Start

### 1. Install dependencies
```bash
npm install
```
`postinstall` runs `scripts/sync-emulators.mjs` to copy the `js-dos` v8 runtime and WASM assets (`js-dos.js`, `js-dos.css`, `emulators.js`, `wdosbox.*`, `wlibzip.*`) into `public/vendor/js-dos/` so there are zero external runtime dependencies.

### 2. Supply Turbo C++ 3.0 files & build the `.jsdos` bundle
This repository does **not** ship copyrighted or abandonware Borland binaries. Supply your own copy of **Turbo C++ 3.0**:

1. Place your Turbo C++ 3.0 directory contents inside `tc-source/` with the standard layout:
   ```text
   tc-source/
     BIN/       # TC.EXE, TCC.EXE, TLINK.EXE, etc.
     INCLUDE/   # STDIO.H, CONIO.H, GRAPHICS.H, IOSTREAM.H, ...
     LIB/       # CS.LIB, GRAPHICS.LIB, EMU.LIB, ...
     BGI/       # EGAVGA.BGI, CGA.BGI, *.CHR, ...
   ```
2. Build the bundle:
   ```bash
   npm run build:bundle
   ```
   Or point directly at an existing folder or `.zip` anywhere on disk:
   ```bash
   npm run build:bundle -- --src /path/to/TC
   npm run build:bundle -- --zip /path/to/turboc3.zip
   ```
   This outputs `public/tc/turbo-cpp.jsdos` containing `TC/`, `WORK/` (with the 5 sample programs), `.jsdos/dosbox.conf`, and `.jsdos/jsdos.json`.

### 3. Run locally
```bash
npm run dev
```

### Swapping between Turbo C++ 3.0 and Turbo C 2.01
Edit the single `TC_VERSION` constant in [`src/config.ts`](src/config.ts):
```ts
export const TC_VERSION: TcVersion = "tcpp30"; // or "tc201"
```

### Enabling `BYO_TURBO_C` mode (visitor-uploaded zip)
Either set `BYO_TURBO_C = true` in [`src/config.ts`](src/config.ts) or build with:
```bash
VITE_BYO_TURBO_C=true npm run build
```
Visitors will see a clean dropzone to load their own Turbo C++ 3.0 `.zip` (stored strictly in IndexedDB).

---

## BGI Graphics Notes (`graphics.h`)
- `scripts/build-bundle.mjs` (and the browser BYO loader) places `.BGI` / `.CHR` files in `C:\TC\BGI\` and seeds `C:\TC\BIN\TURBOC.CFG` with `-IC:\TC\INCLUDE` and `-LC:\TC\LIB`.
- In `samples/GRAPHICS.C`, `initgraph(&gd, &gm, "C:\\TC\\BGI")` matches `C:\TC\BGI\EGAVGA.BGI`.
- Inside the Turbo C++ 3.0 IDE, make sure:
  1. `Options -> Linker -> Libraries...` has **`[X] Graphics library`** enabled.
  2. `Options -> Directories...` points Include to `C:\TC\INCLUDE` and Library to `C:\TC\LIB`.
  3. Run `Options -> Save...` once to persist your `TCCONFIG.TC` preferences in IndexedDB.

---

## Keyboard & Browser Shortcut Notes
- **Captured in DOSBox:** `F1`–`F10`, `Ctrl+F9`, `Alt+F5`, `Alt+F3`, `Alt+X`, `Alt+F`..`Alt+H`, `Tab`, `Esc`, and cursor keys are forwarded to Turbo C++ with `preventDefault()`.
- **Browser-reserved outside Fullscreen:** `Ctrl+W` (Delete word in Turbo C; closes tab on Windows/Linux), `Ctrl+T`, `Ctrl+N`, `Ctrl+Shift+T`, `Ctrl+Tab`, `Alt+F4` (Windows), and `Cmd+*` (macOS) are intercepted by the browser/OS before JavaScript sees them.
  - Entering **Fullscreen** activates Chromium's Keyboard Lock (`navigator.keyboard.lock(["KeyW", "Escape"])`) when supported.
  - On macOS, `Ctrl+W` reaches the browser (`Cmd+W` is the tab-close shortcut), and `Option` acts as `Alt`.
  - The on-screen **Keys** bar provides one-tap access to `F1`–`F10`, sticky `Ctrl`/`Alt`, and common chords on both mobile and desktop.
- **Uploading files mid-session:** After uploading a `.c`/`.cpp` file into `C:\WORK` while Turbo C++ is running, type the filename directly in `F3` Open or click **Sync IDE** to refresh DOSBox's directory listing cache (`*.C`/`*.CPP`).

---

## Deploying to Vercel (Static Site)

[`vercel.json`](vercel.json) is preconfigured for Vite static deployment with long-term caching and `application/wasm` MIME headers for `/vendor/js-dos/*.wasm` and `/tc/*.jsdos`.

1. Push this repository to GitHub (including `public/tc/turbo-cpp.jsdos` if deploying bundled mode, or set `VITE_BYO_TURBO_C=true` in Vercel Environment Variables for BYO mode).
2. In the Vercel dashboard, click **Add New... -> Project** and import your GitHub repository.
3. Configure build settings:
   - **Framework Preset:** `Vite`
   - **Build Command:** `npm run build`
   - **Output Directory:** `dist`
4. Click **Deploy**.

### Cross-Origin Isolation (COOP / COEP)
`js-dos@8.5.4`'s standard `wdosbox` backend runs single-threaded inside a Web Worker and does **not** require `SharedArrayBuffer`. Therefore, `Cross-Origin-Opener-Policy` and `Cross-Origin-Embedder-Policy` headers are **not** required, allowing effortless deployment on Vercel, Netlify (`public/_headers` included), and GitHub Pages.

---

## Licensing Note

- **This wrapper codebase** is self-contained and bundles `js-dos` v8 (GPL-2.0) and `fflate` (MIT).
- **Borland Turbo C 2.01** was officially released as freeware via the Embarcadero/Borland Antique Software museum.
- **Borland Turbo C++ 3.0** is proprietary abandonware without an official public freeware license. The site operator is responsible for licensing compliance; use `BYO_TURBO_C=true` on public deployments so visitors supply their own local copy.
