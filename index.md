# Project Index — Turbo C Web

## Architecture Summary
100% static Vite + TypeScript + plain CSS web app running real Borland Turbo C++ 1.01 (default; also supports Turbo C 2.01 / Turbo C++ 3.0) inside `js-dos@8.5.4` (`wdosbox.wasm` single-threaded Web Worker; no COOP/COEP headers required).

## Key Files
- `src/config.ts` — Single `TC_VERSION` (`"tcpp101"` default, or `"tc201"` / `"tcpp30"`) and `BYO_TURBO_C` constants.
- `shared/tc-profiles.mjs` (+ `.d.mts`) — Shared profile paths (`C:\TC\BIN\TC.EXE`, `C:\TC\BGI`, `C:\WORK`) and `generateDosboxConf()` (`autolock=false`, `memsize=16`, `machine=vgaonly`, `cycles=max limit 60000`).
- `shared/bundle-normalize.mjs` (+ `.d.mts`) — `fflate`-based Turbo C tree/zip detector (`detectTcRoot`), CRLF normalization (`toDosCrlf`), `buildJsdosFromFiles()`, `convertRawZipToJsdos()` (via `safeUnzip`), `buildOverlayZip()`.
- `shared/security-limits.mjs` (+ `.d.mts`) — Shared caps (`MAX_UPLOAD_FILE_BYTES`, `MAX_WORK_FILES`, `MAX_WORK_TOTAL_BYTES`, `MAX_SHARE_HASH_BYTES`, `MAX_SHARE_DECODED_BYTES`), `sanitizeDosFilename()`, `pickNonCollidingDosName()`, `safeUnzip()`, `validateWorkAddition()`, and `extractWorkOnlyDeltaZip()` (`C:\WORK`-only persistence filter).
- `src/dosbox-conf.ts` — Single constants `DOSBOX_MEMSIZE_MB` (`16`), `DOSBOX_MACHINE` (`"vgaonly"`), and `DOSBOX_CYCLES` (`"max limit 60000"`).
- `src/storage/idb.ts` — IndexedDB store (`turbo-c-web-v1` / `blobs`) for `workspace_delta:<profile>` and `byo_bundle:<profile>`, with `onblocked` and 3s timeouts so hung/privacy-blocked IDB never stalls boot.
- `src/emulator/bundle-builder.ts` — Embeds `samples/*` via `?raw`, normalizes BYO zips, builds boot overlays.
- `src/emulator/runner.ts` — `TurboCRunner`: tracks Web Workers for `stopAndRestart()`, auto-pauses after 10s inactive tab/window, 20s boot watchdog (`BOOT_WATCHDOG_MS`, requires a non-black video frame before declaring `running`) & 20s stuck-frame watchdog, filters `ci.persist(true)` deltas to `C:\WORK` only, checks browser quota, gates audio on first user gesture + `setMuted()`, syncs pointer coordinates 1:1 against `<canvas>` bounds (`handleStagePointer`), manages `#app` fullscreen + Keyboard Lock, and opens `#share=` safely without auto-compile/run.
- `src/features/keyboard.ts` — `DosKeyboardController` & `resolveDosKeyAction`: capture-phase cross-browser keyboard router fixing macOS `Cmd` (`keyCode` 91/93) stray `[` / `]`, `CapsLock` sync, numeric keypad keys, Firefox `=` (`keyCode` 61), `Option+letter` shortcuts, and UI focus isolation.
- `src/features/share.ts` — Strictly validates `{ n, c }` payloads, sanitizes DOS 8.3 `.C`/`.CPP`/`.H` names, enforces `8 KB` hash / `64 KB` decoded limits.
- `src/features/file-transfer.ts` — Safe single-file downloads and `MAX_WORK_FILES`/`MAX_WORK_TOTAL_BYTES`-checked zip exports.
- `src/features/touch-keys.ts` — `TouchKeyBar` with sticky `Ctrl`/`Alt` inverse-video modifiers, `F1`–`F10` in two 5-key rows, >=44px tap targets, arrows, and quick chords.
- `src/main.ts` & `src/style.css` — Authentic 16-color VGA DOS chrome, self-hosted `Px437 IBM VGA 8x16` (`/public/fonts/Px437_IBM_VGA_8x16.woff2`), slim 1-row top bar and bottom line (with 8s first-visit tip), DOS-style double-border windows with offset black shadow (including `#boot-error-screen` with Retry), text-mode block progress loader, and keyboard-only dialog/topbar navigation.
- `scripts/sync-emulators.mjs` — Copies `node_modules/js-dos/dist/` runtime files into `public/vendor/js-dos/`.
- `scripts/build-bundle.mjs` — Packages local `tc-source/` (or `--src`/`--zip`) + `samples/` into `public/tc/turbo-cpp-101.jsdos`.
- `vercel.json`, `public/_headers`, & `vite.config.ts` — Strict CSP (`font-src 'self'`), security headers (`nosniff`, `no-referrer`, `DENY`, `Permissions-Policy`), cache headers, and `.wasm`/`.woff2` MIME config.
- `tests/` — Unit tests (`bundle.test.mjs`, `share.test.mjs`, `guardrails.test.mjs`, `keyboard.test.mjs`), Playwright E2E suites (`e2e-ide.mjs`, `e2e-keyboard-ui.mjs`), and production smoke test (`smoke-prod.mjs`).
