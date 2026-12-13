# Turbo C Web

Run the real **Borland Turbo C++ 1.01** DOS IDE directly in your browser using [js-dos v8](https://js-dos.com/) (`wdosbox.wasm`). 100% static site — no backend, no database, and no server-side compiler.

- **Live Demo:** [turboc-three.vercel.app](https://turboc-three.vercel.app)
- **Stack:** TypeScript, Vite, [js-dos v8](https://js-dos.com/) (`wdosbox.wasm`), [fflate](https://github.com/101arrowz/fflate), IndexedDB, Playwright (E2E)

## Features

- **Instant Boot into Turbo C++ 1.01:** Ships the prebuilt `public/tc/turbo-cpp-101.jsdos` (`1.84 MB`) bundle containing only `BIN/`, `INCLUDE/`, `LIB/`, `BGI/`, preconfigured `TCCONFIG.TC`/`TURBOC.CFG`, and `C:\WORK\` sample programs (no docs, installers, or extra examples).
- **Genuine IDE Fidelity:** Borland Programmer's Platform with blue text-mode editor, menus, mouse support (`autolock=false` absolute tracking), `F1` help (`TCHELP.TCH`), `F2` save, `F3` open, `F9` make, `Ctrl+F9` run, `Alt+F5` user screen, `Alt+F3` close window, `Alt+X` exit, and the Message window with jump-to-line on errors.
- **C & C++ 2.0 + BGI Graphics:** Preloaded samples in `C:\WORK`:
  - `HELLO.C` — Basic C program (`stdio.h` / `conio.h`)
  - `CONIO.C` — `clrscr()`, `gotoxy()`, `textcolor()`, `getch()`
  - `GRAPHICS.C` — `graphics.h` BGI demo (`initgraph(&gd, &gm, "C:\\TC\\BGI")`)
  - `ERRORS.C` — Deliberate compile errors to demonstrate the Message window jump-to-line
  - `CPP_DEMO.CPP` — Borland C++ `class` + `<iostream.h>` demo
- **IndexedDB Persistence (`C:\WORK` Only):** Changes inside `C:\WORK` persist locally in IndexedDB via filtered `ci.persist(true)` deltas (`extractWorkOnlyDeltaZip` excludes `C:\TC\` and temporary `.SWP` files). Deleting or corrupting IDE files inside `C:\TC\` via the DOS shell automatically repairs on page reload or **Reset**. Quotas cap `C:\WORK` at **256 KB/file**, **100 files**, and **10 MB total**, warn above 80% storage quota, and degrade gracefully if IndexedDB is blocked or full.
- **Runaway Program Guardrails:** **Restart** terminates the DOSBox Web Worker and reboots Turbo C++ cleanly while preserving saved `C:\WORK` files; tabs hidden or blurred for >10s auto-pause with a resume dialog; a 20s stall detector offers a Restart dialog if frames/keys freeze. DOSBox runs with `memsize=16` MB (`DOSBOX_MEMSIZE_MB`) and `cycles=max limit 60000` (`DOSBOX_CYCLES`, cutting idle CPU polling by ~64% vs uncapped `cycles=max` while keeping compiles sub-second).
- **Hardened Upload, Download, Audio & Share Links:** Upload allows only `.c`, `.cpp`, `.h`, and `.txt` (normalized to DOS 8.3 uppercase, prompting before overwriting). Archives are checked for zip-bombs and traversal paths. Shared `#share=` URLs validate JSON payloads (`8 KB` encoded / `64 KB` decoded max), choose non-colliding filenames (`SHARED1.C`), show a review warning dialog, and **never** auto-compile or auto-run. Includes **Mute** (audio initializes after first user gesture) and a **Limits** summary dialog.
- **Direct 1:1 Mouse Alignment & Authentic VGA Chrome:** Capture-phase pointer sync maps mouse coordinates directly to `<canvas>` bounds so Turbo C's block cursor aligns 1:1 with your pointer in every row and mode (avoiding `js-dos` v8's aspect-ratio vertical drift). Default mode renders `4:3` between the slim top bar and bottom line with pixel-sharp rendering, **Fit** (`#btn-aspect`) expands edge-to-edge, and **Fullscreen** (`#btn-fullscreen`) keeps the top bar visible with **Exit Fullscreen**.
- **Touch / Mobile Key Bar & Cross-Browser Keyboard Fix:** Automatically shown on touch devices (and toggleable from the **Keys** dialog), with sticky `Ctrl`/`Alt` modifiers, `F1`–`F10` in two rows, arrows, `Esc`, `Tab`, `Enter`, and one-tap chords (`F9`, `Ctrl+F9`, `Alt+F5`, `Alt+F3`, `Alt+X`). Capture-phase key routing (`src/features/keyboard.ts`) fixes macOS `Cmd` (`keyCode` `91`/`93`) phantom `[` / `]` brackets, `CapsLock` sync, `Numpad` keys, and Firefox `=` (`keyCode` `61`).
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
   - Optional: set `VITE_SITE_URL` (e.g. `https://your-domain.com`) for custom-domain `<link rel="canonical">`, `robots.txt`, and `sitemap.xml` URLs (otherwise Vercel's `VERCEL_PROJECT_PRODUCTION_URL` is used automatically).
3. Click **Deploy**.

### Cross-Origin Isolation (COOP / COEP)
`js-dos@8.5.4`'s standard `wdosbox` backend runs single-threaded inside a Web Worker and does **not** require `SharedArrayBuffer`. Therefore, `Cross-Origin-Opener-Policy` and `Cross-Origin-Embedder-Policy` headers are **not** required.

### Content-Security-Policy & Security Headers
[`vercel.json`](vercel.json), [`public/_headers`](public/_headers), and the Vite dev/preview server apply `X-Content-Type-Options: nosniff`, `Referrer-Policy: no-referrer`, `X-Frame-Options: DENY`, `Permissions-Policy: camera=(), microphone=(), geolocation=(), payment=(), usb=()`, and the following CSP:

```
default-src 'self'; script-src 'self' 'wasm-unsafe-eval' 'unsafe-eval' blob:; worker-src 'self' blob:; connect-src 'self'; img-src 'self' data: blob:; font-src 'self'; style-src 'self' 'unsafe-inline'; media-src 'self' blob:; object-src 'none'; base-uri 'none'; frame-ancestors 'none'
```

Relaxations required specifically by `js-dos@8.5.4`:
- `'wasm-unsafe-eval'`: WebAssembly (`wdosbox.wasm` / `wlibzip.wasm`) compilation.
- `'unsafe-eval'`: `emulators.js` fetches `wdosbox.js` / `wlibzip.js` over XHR and evaluates them via `eval.call(window, ...)`.
- `blob:` (in `script-src`, `worker-src`, `media-src`, `img-src`): DOSBox Web Worker, AudioWorklet (`URL.createObjectURL`), and canvas/audio blobs.
- `'unsafe-inline'` (in `style-src`) and `data:` (in `img-src`): `js-dos` runtime element styles and inline icons.

---

## Verification

```bash
npm test                     # Unit tests (bundle profiles, sanitization, zip limits, share decoding, keyboard mapping, C:\WORK deltas)
npm run build                # Type check + Vite production build
node tests/e2e-ide.mjs       # End-to-end Playwright run against `vite preview` with real Turbo C++ 1.01
node tests/e2e-keyboard-ui.mjs  # Keyboard mapping, keyboard-only nav, mouse alignment & multi-viewport UI verification
```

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
- **UI Bitmap Font (`public/fonts/Px437_IBM_VGA_8x16.woff2`):** `Px437 IBM VGA 8x16` from [The Ultimate Oldschool PC Font Pack](https://int10h.org/oldschool-pc-fonts/) by VileR, converted to WOFF2 and licensed under [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/).
- **Turbo C++ 1.01 binaries (`public/tc/turbo-cpp-101.jsdos`):** Packaged from Borland/Embarcadero's free **Antique Software** archive:
  - **Original museum article:** `http://edn.embarcadero.com/article/21751` ([Wayback Machine snapshot](https://web.archive.org/web/20100305223502/http://edn.embarcadero.com/article/21751))
  - **CodeCentral item:** `http://cc.embarcadero.com/item/26014` ([Wayback Machine snapshot](https://web.archive.org/web/20190922125910/http://cc.embarcadero.com/item/26014))
  - **Original zip URL:** `http://altd.embarcadero.com/download/museum/tcpp101.zip` ([Wayback Machine snapshot](https://web.archive.org/web/20160304131355id_/http://altd.embarcadero.com/download/museum/tcpp101.zip))
  - **`tcpp101.zip` SHA-256:** `9f8c8df36c7faa0d32cca1a871761de3fcab9a8b769bab93a414e14c403f92fc`

Original Antique Software notice text from `edn.embarcadero.com/article/21751`:

> These historical files may be downloaded and used "as is" for personal use only. No developer support is provided. Each individual product contains copyright notices that are still in force. These files may not be made available via the Internet or any hard copy media (e.g. diskette, CDROM). We make no claims about Year 2000 compatibility for our antique software. If you have technical questions, you should ask the questions on the threaded conversions for this antique software or ask our Internet newsgroups (there may be someone who remembers these old tools).
