# Project Index — Turbo C Web

## Architecture Summary
100% static Vite + TypeScript + plain CSS web app running real Borland Turbo C++ 1.01 (default; also supports Turbo C 2.01 / Turbo C++ 3.0) inside `js-dos@8.5.4` (`wdosbox.wasm` single-threaded Web Worker; no COOP/COEP headers required).

## Key Files
- `src/config.ts` — Single `TC_VERSION` (`"tcpp101"` default, or `"tc201"` / `"tcpp30"`) and `BYO_TURBO_C` constants.
- `shared/tc-profiles.mjs` (+ `.d.mts`) — Shared profile paths (`C:\TC\BIN\TC.EXE`, `C:\TC\BGI`, `C:\WORK`) and `generateDosboxConf()` (`autolock=false`, `vgaonly`, `cycles=max`).
- `shared/bundle-normalize.mjs` (+ `.d.mts`) — `fflate`-based Turbo C tree/zip detector (`detectTcRoot`), CRLF normalization (`toDosCrlf`), `buildJsdosFromFiles()`, `convertRawZipToJsdos()`, `buildOverlayZip()`.
- `src/dosbox-conf.ts` — Browser helper with easy-to-tweak `DOSBOX_MACHINE` (`"vgaonly"`) and `DOSBOX_CYCLES` (`"max"`).
- `src/storage/idb.ts` — IndexedDB store (`turbo-c-web-v1` / `blobs`) for `workspace_delta:<profile>` and `byo_bundle:<profile>`.
- `src/emulator/bundle-builder.ts` — Embeds `samples/*` via `?raw`, normalizes BYO zips, builds boot overlays.
- `src/emulator/runner.ts` — `TurboCRunner`: lazy-loads `/vendor/js-dos/*`, streams `.jsdos` download progress, layers `[baseBundle, savedDelta, bootOverlay]`, handles `ci.persist(true)` autosave, `fsTree`/`fsReadFile`/`fsWriteFile`, and workspace reset/sync.
- `src/features/share.ts` — `normalizeDosFilename` (DOS 8.3), deflate-raw + base64url `#share=` encode/decode with 8 KB (`MAX_SHARE_HASH_BYTES`) limit enforcement.
- `src/features/file-transfer.ts` — Browser single-file and `.zip` workspace downloads.
- `src/features/touch-keys.ts` — `TouchKeyBar` with sticky `Ctrl`/`Alt` modifiers, `F1`–`F10`, arrows, and quick chords using js-dos GLFW key codes (`290..299`, `340..342`, etc.).
- `src/main.ts` & `src/style.css` — Dark neutral shell, 4:3 pixelated CRT stage, retro loader, BYO dropzone, toolbar, modals, capture-phase keyboard guard.
- `scripts/sync-emulators.mjs` — Copies `node_modules/js-dos/dist/` runtime files into `public/vendor/js-dos/`.
- `scripts/build-bundle.mjs` — Packages local `tc-source/` (or `--src`/`--zip`) + `samples/` into `public/tc/turbo-cpp.jsdos`.
- `vercel.json` & `public/_headers` — Cache headers and `.wasm` MIME config.
