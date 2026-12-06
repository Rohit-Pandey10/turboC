# Turbo C Web

Run the real **Borland Turbo C++ 1.01** DOS IDE directly in your browser using [js-dos v8](https://js-dos.com/) (`wdosbox.wasm`). 100% static site — no backend, no database, and no server-side compiler.

## Features

- **Instant Boot into Turbo C++ 1.01:** Ships the prebuilt `public/tc/turbo-cpp-101.jsdos` (`1.84 MB`) bundle containing only `BIN/`, `INCLUDE/`, `LIB/`, `BGI/`, preconfigured `TCCONFIG.TC`/`TURBOC.CFG`, and `C:\WORK\` sample programs (no docs, installers, or extra examples).
- **Genuine IDE Fidelity:** Borland Programmer's Platform with blue text-mode editor, menus, mouse support (`autolock=false` absolute tracking), `F1` help (`TCHELP.TCH`), `F2` save, `F3` open, `F9` make, `Ctrl+F9` run, `Alt+F5` user screen, `Alt+F3` close window, `Alt+X` exit, and the Message window with jump-to-line on errors.
- **C & C++ 2.0 + BGI Graphics:** Preloaded samples in `C:\WORK`:
  - `HELLO.C` — Basic C program (`stdio.h` / `conio.h`)
  - `CONIO.C` — `clrscr()`, `gotoxy()`, `textcolor()`, `getch()`
  - `GRAPHICS.C` — `graphics.h` BGI demo (`initgraph(&gd, &gm, "C:\\TC\\BGI")`)
  - `ERRORS.C` — Deliberate compile errors to demonstrate the Message window jump-to-line
  - `CPP_DEMO.CPP` — Borland C++ `class` + `<iostream.h>` demo
- **IndexedDB Persistence:** Changes inside `C:\WORK` and saved IDE settings (`Options -> Save` writing `TCCONFIG.TC`) persist locally in IndexedDB via `js-dos` `ci.persist(true)` delta overlays. **Reset** clears the IndexedDB delta store and reloads cleanly.
- **File Transfer & URL Share:** Upload `.c`/`.cpp`/`.h` files into `C:\WORK` (button or drag-and-drop), download individual files or `turboc-work.zip`, or share a compressed `#share=...` URL (capped at ~8 KB encoded hash; larger files prompt you to use Download instead).
- **Touch / Mobile Key Bar:** Automatically shown on touch devices (and toggleable via **Keys**), with sticky `Ctrl`/`Alt` modifiers, `F1`–`F10`, arrows, `Esc`, `Tab`, `Enter`, and one-tap chords (`F9`, `Ctrl+F9`, `Alt+F5`, `Alt+F3`, `Alt+X`).
- **Optional `BYO_TURBO_C` Fallback:** `BYO_TURBO_C` is `false` by default. If the bundle fails to load, visitors see a Retry button and optional manual `.zip` upload; you can also force BYO mode at build time with `VITE_BYO_TURBO_C=true`.

---

## Local Development (From Fresh Clone)

`public/tc/turbo-cpp-101.jsdos` is already committed in the repository, so a fresh clone runs immediately with no local Turbo C installer needed:

```bash
git clone https://github.com/Rohit-Pandey10/turboC.git
cd turboC
npm ci
npm run dev
```

To verify the production build locally:
```bash
npm run build
npx serve dist
```

*(If you ever want to rebuild `public/tc/turbo-cpp-101.jsdos` from unpacked binaries in `tc-source/`, run `npm run build:bundle`. Swap profiles between `"tcpp101"`, `"tcpp30"`, and `"tc201"` in [`src/config.ts`](src/config.ts).)*

---

## Deploying to Vercel (Static Site)

[`vercel.json`](vercel.json) configures Vite static deployment with `application/wasm` / `application/zip` MIME types and long-lived immutable cache headers (`Cache-Control: public, max-age=31536000, immutable`). Both `/vendor/js-dos/*` and `/tc/*.jsdos` URLs automatically include build-time version/content-hash query parameters (`?v=...`) so updates bust caches. `prebuild` and `postinstall` run `scripts/sync-emulators.mjs` cleanly without needing `tc-source/`.

1. In the Vercel dashboard, click **Add New... -> Project** and import `Rohit-Pandey10/turboC`.
2. Verify settings:
   - **Framework Preset:** `Vite`
   - **Build Command:** `npm run build`
   - **Output Directory:** `dist`
3. Click **Deploy**.

### Cross-Origin Isolation (COOP / COEP)
`js-dos@8.5.4`'s standard `wdosbox` backend runs single-threaded inside a Web Worker and does **not** require `SharedArrayBuffer`. Therefore, `Cross-Origin-Opener-Policy` and `Cross-Origin-Embedder-Policy` headers are **not** required.

---

## Keyboard & Browser Shortcut Notes

- **Captured in DOSBox:** `F1`–`F10`, `Ctrl+F9`, `Alt+F5`, `Alt+F3`, `Alt+X`, `Alt+F`..`Alt+H`, `Tab`, `Esc`, and cursor keys are forwarded to Turbo C++ with `preventDefault()`.
- **Browser-reserved outside Fullscreen:** `Ctrl+W` (Delete word in Turbo C; closes tab on Windows/Linux), `Ctrl+T`, `Ctrl+N`, `Ctrl+Shift+T`, `Ctrl+Tab`, `Alt+F4` (Windows), and `Cmd+*` (macOS) are intercepted by the browser/OS before JavaScript sees them.
  - Entering **Fullscreen** activates Chromium's Keyboard Lock (`navigator.keyboard.lock(["KeyW", "Escape"])`) when supported.
  - On macOS, `Ctrl+W` reaches the browser (`Cmd+W` closes tabs), and `Option` acts as `Alt`.
  - The on-screen **Keys** bar provides sticky `Ctrl`/`Alt` plus one-tap `F9`, `Ctrl+F9`, `Alt+F5`, `Alt+F3`, and `Alt+X`.

---

## LICENSE-NOTICE

- **Wrapper codebase:** Bundles `js-dos` v8 (GPL-2.0) and `fflate` (MIT).
- **Turbo C++ 1.01 binaries (`public/tc/turbo-cpp-101.jsdos`):** Packaged from Borland/Embarcadero's free **Antique Software** archive:
  - **Original museum article:** `http://edn.embarcadero.com/article/21751` ([Wayback Machine snapshot](https://web.archive.org/web/20100305223502/http://edn.embarcadero.com/article/21751))
  - **CodeCentral item:** `http://cc.embarcadero.com/item/26014` ([Wayback Machine snapshot](https://web.archive.org/web/20190922125910/http://cc.embarcadero.com/item/26014))
  - **Original zip URL:** `http://altd.embarcadero.com/download/museum/tcpp101.zip` ([Wayback Machine snapshot](https://web.archive.org/web/20160304131355id_/http://altd.embarcadero.com/download/museum/tcpp101.zip))
  - **`tcpp101.zip` SHA-256:** `9f8c8df36c7faa0d32cca1a871761de3fcab9a8b769bab93a414e14c403f92fc`

Original Antique Software notice text from `edn.embarcadero.com/article/21751`:

> These historical files may be downloaded and used "as is" for personal use only. No developer support is provided. Each individual product contains copyright notices that are still in force. These files may not be made available via the Internet or any hard copy media (e.g. diskette, CDROM). We make no claims about Year 2000 compatibility for our antique software. If you have technical questions, you should ask the questions on the threaded conversions for this antique software or ask our Internet newsgroups (there may be someone who remembers these old tools).
