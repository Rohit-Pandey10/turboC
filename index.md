# Project Index — Turbo C Web

## Architecture Summary
100% static Vite + TypeScript + plain CSS web app running real Borland Turbo C++ 1.01 (default; also supports Turbo C 2.01 / Turbo C++ 3.0) inside `js-dos@8.5.4` (`wdosbox.wasm` single-threaded Web Worker; no COOP/COEP headers required).

## Key Files
- `src/config.ts` — Single `TC_VERSION` (`"tcpp101"` default, or `"tc201"` / `"tcpp30"`) and `BYO_TURBO_C` constants.
- `shared/tc-profiles.mjs` (+ `.d.mts`) — Shared profile paths (`C:\TC\BIN\TC.EXE`, `C:\TC\BGI`, `C:\WORK`) and `generateDosboxConf()` (`autolock=false`, `memsize=16`, `machine=vgaonly`, `cycles=max limit 60000`).
- `shared/bundle-normalize.mjs` (+ `.d.mts`) — `fflate`-based Turbo C tree/zip detector (`detectTcRoot`), CRLF normalization (`toDosCrlf`), `buildJsdosFromFiles()`, `convertRawZipToJsdos()` (via `safeUnzip`), `buildOverlayZip()`.
- `shared/security-limits.mjs` (+ `.d.mts`) — Shared caps (`MAX_UPLOAD_FILE_BYTES`, `MAX_WORK_FILES`, `MAX_WORK_TOTAL_BYTES`, `MAX_SHARE_HASH_BYTES`, `MAX_SHARE_DECODED_BYTES`), `sanitizeDosFilename()`, `pickNonCollidingDosName()`, `safeUnzip()`, `validateWorkAddition()`, and `extractWorkOnlyDeltaZip()` (`C:\WORK`-only persistence filter).
- `src/dosbox-conf.ts` — Single constants `DOSBOX_MEMSIZE_MB` (`16`), `DOSBOX_MACHINE` (`"vgaonly"`), and `DOSBOX_CYCLES` (`"max limit 60000"`).
- `src/storage/idb.ts` — IndexedDB store (`turbo-c-web-v1` / `blobs`) for `workspace_delta:<profile>` and `byo_bundle:<profile>`.
- `src/emulator/bundle-builder.ts` — Embeds `samples/*` via `?raw`, normalizes BYO zips, builds boot overlays.
- `src/emulator/runner.ts` — `TurboCRunner`: tracks Web Workers for `stopAndRestart()`, auto-pauses after 10s inactive tab/window, 20s stuck-frame watchdog, filters `ci.persist(true)` deltas to `C:\WORK` only, checks browser quota, gates audio on first user gesture + `setMuted()`, syncs pointer coordinates 1:1 against `<canvas>` bounds (`handleStagePointer`), and opens `#share=` safely without auto-compile/run.
- `src/features/share.ts` — Strictly validates `{ n, c }` payloads, sanitizes DOS 8.3 `.C`/`.CPP`/`.H` names, enforces `8 KB` hash / `64 KB` decoded limits.
- `src/features/file-transfer.ts` — Safe single-file downloads and `MAX_WORK_FILES`/`MAX_WORK_TOTAL_BYTES`-checked zip exports.
- `src/features/touch-keys.ts` — `TouchKeyBar` with sticky `Ctrl`/`Alt` modifiers, `F1`–`F10`, arrows, and quick chords using js-dos GLFW key codes.
- `src/main.ts` & `src/style.css` — Dark neutral shell, 4:3 pixelated CRT stage, retro loader, BYO dropzone, toolbar (`Stop / Restart`, `Mute`, `Limits`, etc.), overwrite dialog, warning banners, safe `textContent` rendering.
- `scripts/sync-emulators.mjs` — Copies `node_modules/js-dos/dist/` runtime files into `public/vendor/js-dos/`.
- `scripts/build-bundle.mjs` — Packages local `tc-source/` (or `--src`/`--zip`) + `samples/` into `public/tc/turbo-cpp-101.jsdos`.
- `vercel.json`, `public/_headers`, & `vite.config.ts` — Strict CSP, security headers (`nosniff`, `no-referrer`, `DENY`, `Permissions-Policy`), cache headers, and `.wasm` MIME config.
- `tests/` — Unit tests (`bundle.test.mjs`, `share.test.mjs`, `guardrails.test.mjs`) and Playwright E2E suite (`e2e-ide.mjs`).
