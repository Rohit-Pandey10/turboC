import { ACTIVE_PROFILE, BYO_TURBO_C, TC_VERSION } from "../config";
import { buildActiveDosboxConf } from "../dosbox-conf";
import {
  byoBundleKey,
  idbDeleteKey,
  idbGetBytes,
  idbPutBytes,
  workspaceDeltaKey,
} from "../storage/idb";
import { createBootOverlay, normalizeByoZipToJsdos } from "./bundle-builder";
import { decodeShareHash, type SharedFilePayload } from "../features/share";
import { toDosCrlf } from "../../shared/bundle-normalize.mjs";
import {
  ALLOWED_UPLOAD_EXTS,
  extractWorkOnlyDeltaZip,
  pickNonCollidingDosName,
  safeUnzip,
  sanitizeDosFilename,
  STORAGE_WARN_RATIO,
  validateWorkAddition,
  WorkspaceQuotaError,
  ZIP_LIMITS_BYO,
} from "../../shared/security-limits.mjs";
import type { CommandInterface, DosProps, FsNode } from "../types/js-dos";

export type BootPhase =
  | "loading"
  | "byo-required"
  | "missing-bundle"
  | "running"
  | "error";

export interface RunnerStatus {
  phase: BootPhase;
  message: string;
  detail?: string;
  percent?: number;
}

export interface RunnerCallbacks {
  onStatus: (status: RunnerStatus) => void;
  onFullscreenChange?: (isFullscreen: boolean) => void;
  onAutoPauseChange?: (paused: boolean) => void;
  onStuckChange?: (stuck: boolean) => void;
  onPersistenceNotice?: (notice: string | null) => void;
  onSharedFileLoaded?: (dosName: string) => void;
  onShareWarning?: (warning: string) => void;
  onSessionReset?: () => void;
  fullscreenEl?: HTMLElement;
}

export interface WorkFileEntry {
  name: string;
  path: string;
  size: number;
  isSource: boolean;
}

export const AUTO_PAUSE_DELAY_MS = 10_000;
export const STUCK_TIMEOUT_MS = 20_000;
export const BOOT_WATCHDOG_MS = 20_000;

function frameHasVisiblePixels(rgb: Uint8Array | null, rgba: Uint8Array | null): boolean {
  const frame = rgb ?? rgba;
  if (!frame || frame.length < 3) return false;
  const channels = rgb ? 3 : 4;
  const pixelCount = Math.floor(frame.length / channels);
  if (pixelCount <= 0) return false;
  const stride = Math.max(1, Math.floor(pixelCount / 600));
  for (let p = 0; p < pixelCount; p += stride) {
    const idx = p * channels;
    if ((frame[idx] | frame[idx + 1] | frame[idx + 2]) !== 0) {
      return true;
    }
  }
  return false;
}

const SOURCE_EXTS = new Set([".C", ".CPP", ".H", ".HPP", ".TXT"]);
const ASSET_SUFFIX = `?v=${typeof __JSDOS_ASSET_TAG__ !== "undefined" ? __JSDOS_ASSET_TAG__ : "dev"}`;
const BUNDLE_SUFFIX = `?v=${typeof __BUNDLE_HASH__ !== "undefined" ? __BUNDLE_HASH__ : "dev"}`;
const JSDOS_CSS_PATH = `/vendor/js-dos/js-dos.css${ASSET_SUFFIX}`;
const JSDOS_JS_PATH = `/vendor/js-dos/js-dos.js${ASSET_SUFFIX}`;
const EMULATORS_PREFIX = "/vendor/js-dos/emulators/";

let jsDosLoadPromise: Promise<void> | null = null;
const spawnedWorkers = new Set<Worker>();
let workerHookInstalled = false;

function installWorkerTracker(): void {
  if (workerHookInstalled || typeof window.Worker === "undefined") return;
  workerHookInstalled = true;
  const OriginalWorker = window.Worker;

  const TrackedWorker = function (
    this: Worker,
    scriptURL: string | URL,
    options?: WorkerOptions
  ): Worker {
    const worker = new OriginalWorker(scriptURL, options);
    spawnedWorkers.add(worker);
    const origTerminate = worker.terminate.bind(worker);
    worker.terminate = () => {
      spawnedWorkers.delete(worker);
      origTerminate();
    };
    return worker;
  } as unknown as typeof Worker;

  TrackedWorker.prototype = OriginalWorker.prototype;
  window.Worker = TrackedWorker;
}

function terminateAllTrackedWorkers(): void {
  for (const w of Array.from(spawnedWorkers)) {
    try {
      w.terminate();
    } catch {
      // Ignore already-closed workers
    }
    spawnedWorkers.delete(w);
  }
}

function loadJsDosRuntime(): Promise<void> {
  if (window.Dos) return Promise.resolve();
  if (jsDosLoadPromise) return jsDosLoadPromise;

  jsDosLoadPromise = new Promise((resolve, reject) => {
    if (!document.querySelector("link[data-jsdos-css]")) {
      const link = document.createElement("link");
      link.rel = "stylesheet";
      link.href = JSDOS_CSS_PATH;
      link.dataset.jsdosCss = "1";
      // Prepend so js-dos's Tailwind preflight never overrides our app styles.
      document.head.prepend(link);
    }

    const script = document.createElement("script");
    script.src = JSDOS_JS_PATH;
    script.async = true;
    script.onload = () => {
      if (window.Dos) resolve();
      else reject(new Error("js-dos loaded, but window.Dos is unavailable."));
    };
    script.onerror = () => {
      jsDosLoadPromise = null;
      reject(new Error(`Failed to load ${JSDOS_JS_PATH}`));
    };
    document.head.appendChild(script);
  });

  return jsDosLoadPromise;
}

function isZipHeader(bytes: Uint8Array): boolean {
  return bytes.byteLength >= 4 && bytes[0] === 0x50 && bytes[1] === 0x4b;
}

async function fetchBundleWithProgress(
  url: string,
  onProgress: (percent: number, loadedBytes: number, totalBytes: number) => void
): Promise<Uint8Array | null> {
  const res = await fetch(url, { cache: "default" });
  if (!res.ok) return null;

  const total = Number.parseInt(res.headers.get("Content-Length") ?? "0", 10) || 0;
  const reader = res.body?.getReader();
  if (!reader) {
    const buf = new Uint8Array(await res.arrayBuffer());
    return isZipHeader(buf) ? buf : null;
  }

  const chunks: Uint8Array[] = [];
  let loaded = 0;

  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    loaded += value.byteLength;
    const pct = total > 0 ? Math.min(99, Math.round((loaded / total) * 100)) : 50;
    onProgress(pct, loaded, total);
  }

  const combined = new Uint8Array(loaded);
  let offset = 0;
  for (const part of chunks) {
    combined.set(part, offset);
    offset += part.byteLength;
  }

  return isZipHeader(combined) ? combined : null;
}

function collectExistingWorkNames(
  baseBundle: Uint8Array,
  workDelta: Uint8Array | null
): Set<string> {
  const names = new Set<string>();
  for (const archive of [baseBundle, workDelta]) {
    if (!archive) continue;
    try {
      const entries = safeUnzip(archive, ZIP_LIMITS_BYO);
      for (const entryPath of Object.keys(entries)) {
        const norm = entryPath.replace(/\\/g, "/");
        if (/^work\//i.test(norm) && !norm.endsWith("/")) {
          const leaf = norm.slice(5).split("/").pop();
          if (leaf) names.add(leaf.toUpperCase());
        }
      }
    } catch {
      // Ignore malformed delta during name collection; handled separately
    }
  }
  return names;
}

export class TurboCRunner {
  private stageEl: HTMLElement;
  private cb: RunnerCallbacks;

  private dosProps: DosProps | null = null;
  private ci: CommandInterface | null = null;
  private baseBundle: Uint8Array | null = null;

  private autosaveTimer: number | null = null;
  private watchdogTimer: number | null = null;
  private bootWatchdogTimer: number | null = null;
  private idlePauseTimer: number | null = null;
  private saveInFlight: Promise<boolean> | null = null;

  private pausedByModal = false;
  private pausedByIdle = false;
  private isMuted = false;
  private hasUserGesture = false;

  private lastFrameAt = 0;
  private lastPingOkAt = 0;
  private pendingInputAt: number | null = null;
  private pingInFlight = false;
  private stuckBannerShown = false;
  private isDisposed = false;
  private hasRenderedFirstFrame = false;
  private bootStageLabel = "Initializing runtime";
  private bootAttemptId = 0;
  private activePointerButtons = new Set<number>();

  constructor(stageEl: HTMLElement, callbacks: RunnerCallbacks) {
    this.stageEl = stageEl;
    this.cb = callbacks;
    installWorkerTracker();

    window.addEventListener("pagehide", this.handleUnloadSave);
    document.addEventListener("visibilitychange", this.handleVisibilityChange);
    document.addEventListener("fullscreenchange", this.handleFullscreenChange);
    window.addEventListener("blur", this.handleWindowBlur);
    window.addEventListener("focus", this.handleWindowFocus);
    document.addEventListener("pointerdown", this.handleFirstGesture, { capture: true, once: true });
    document.addEventListener("keydown", this.handleFirstGesture, { capture: true, once: true });

    this.stageEl.addEventListener("pointerdown", this.handleStagePointer, { capture: true });
    this.stageEl.addEventListener("pointermove", this.handleStagePointer, { capture: true });
    this.stageEl.addEventListener("pointerup", this.handleStagePointer, { capture: true });
    this.stageEl.addEventListener("pointercancel", this.handleStagePointer, { capture: true });
    this.stageEl.addEventListener("contextmenu", this.handleStageContextMenu);
  }

  /**
   * Maps pointer coordinates directly onto the rendered <canvas> rect,
   * overriding js-dos v8's mc() helper which ignores renderAspect / CSS fill
   * and assumes 720x400 (1.8) letterboxing inside the canvas.
   */
  private handleStagePointer = (e: PointerEvent): void => {
    if (!this.ci || !this.isRunning()) return;
    if (!(e.target instanceof HTMLCanvasElement)) return;

    const canvas = e.target;
    const rect = canvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;

    e.stopPropagation();

    if (e.type === "pointerdown") {
      this.handleFirstGesture();
      this.stageEl.focus({ preventScroll: true });
      try {
        canvas.setPointerCapture(e.pointerId);
      } catch {
        // Ignore if pointer capture is unavailable (e.g. synthetic events)
      }
    } else if (e.type === "pointerup" || e.type === "pointercancel") {
      try {
        if (canvas.hasPointerCapture(e.pointerId)) {
          canvas.releasePointerCapture(e.pointerId);
        }
      } catch {
        // Ignore release errors
      }
    }

    if (this.isEffectivePaused()) return;
    this.noteUserInput();

    let x = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    let y = Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height));
    if (x <= 0.004) x = 0;
    else if (x >= 0.996) x = 1;
    if (y <= 0.004) y = 0;
    else if (y >= 0.996) y = 1;

    this.ci.sendMouseMotion(x, y);

    const dosBtn = e.button === 2 ? 1 : e.button === 1 ? 2 : 0;
    if (e.type === "pointerdown") {
      this.activePointerButtons.add(dosBtn);
      this.ci.sendMouseButton(dosBtn, true);
    } else if (e.type === "pointerup") {
      this.activePointerButtons.delete(dosBtn);
      this.ci.sendMouseButton(dosBtn, false);
    } else if (e.type === "pointercancel") {
      for (const pressed of this.activePointerButtons) {
        this.ci.sendMouseButton(pressed, false);
      }
      this.activePointerButtons.clear();
    }
  };

  private handleStageContextMenu = (e: MouseEvent): void => {
    if (this.isRunning() && e.target instanceof HTMLCanvasElement) {
      e.preventDefault();
    }
  };

  private handleFirstGesture = (): void => {
    this.hasUserGesture = true;
    this.applyAudioState();
  };

  private handleUnloadSave = (): void => {
    void this.saveWorkspace();
  };

  private handleVisibilityChange = (): void => {
    if (document.visibilityState === "hidden") {
      void this.saveWorkspace();
      this.scheduleIdlePause();
    } else {
      this.cancelIdlePauseAndResume();
    }
  };

  private handleWindowBlur = (): void => {
    this.scheduleIdlePause();
  };

  private handleWindowFocus = (): void => {
    if (document.visibilityState === "visible") {
      this.cancelIdlePauseAndResume();
    }
  };

  private handleFullscreenChange = (): void => {
    const isFs = document.fullscreenElement !== null;
    const kb = (navigator as Navigator & { keyboard?: { unlock?: () => void } }).keyboard;
    if (!isFs) {
      try {
        kb?.unlock?.();
      } catch {
        // Ignore Keyboard Lock errors
      }
    }
    this.cb.onFullscreenChange?.(isFs);
  };

  private scheduleIdlePause(): void {
    if (!this.isRunning() || this.pausedByIdle || this.idlePauseTimer !== null) return;
    this.idlePauseTimer = window.setTimeout(() => {
      this.idlePauseTimer = null;
      if (!this.isRunning()) return;
      if (document.visibilityState === "hidden" || !document.hasFocus()) {
        this.pausedByIdle = true;
        this.syncPausedState();
        this.cb.onAutoPauseChange?.(true);
      }
    }, AUTO_PAUSE_DELAY_MS);
  }

  private cancelIdlePauseAndResume(): void {
    if (this.idlePauseTimer !== null) {
      window.clearTimeout(this.idlePauseTimer);
      this.idlePauseTimer = null;
    }
    if (this.pausedByIdle) {
      this.pausedByIdle = false;
      this.syncPausedState();
      this.cb.onAutoPauseChange?.(false);
    }
  }

  resumeFromAutoPause(): void {
    this.cancelIdlePauseAndResume();
  }

  setModalPaused(paused: boolean): void {
    this.pausedByModal = paused;
    this.syncPausedState();
  }

  private isEffectivePaused(): boolean {
    return this.pausedByModal || this.pausedByIdle;
  }

  private syncPausedState(): void {
    if (!this.dosProps) return;
    const paused = this.isEffectivePaused();
    this.dosProps.setPaused(paused);
    if (this.ci) {
      if (paused) {
        this.ci.pause();
      } else {
        this.ci.resume();
        this.resetWatchdogClock();
      }
    }
  }

  setMuted(muted: boolean): void {
    this.isMuted = muted;
    this.applyAudioState();
  }

  getMuted(): boolean {
    return this.isMuted;
  }

  private applyAudioState(): void {
    if (!this.dosProps) return;
    const allowSound = this.hasUserGesture && !this.isMuted;
    this.dosProps.setVolume(allowSound ? 1 : 0);
    if (this.ci) {
      if (allowSound) this.ci.unmute();
      else this.ci.mute();
    }
  }

  noteUserInput(): void {
    if (!this.isRunning() || this.isEffectivePaused()) return;
    if (this.pendingInputAt === null) {
      this.pendingInputAt = Date.now();
    }
  }

  getCommandInterface(): CommandInterface | null {
    return this.ci;
  }

  isRunning(): boolean {
    return this.ci !== null;
  }

  setFullscreen(fullscreen: boolean): void {
    const target = this.cb.fullscreenEl ?? this.stageEl;
    const kb = (
      navigator as Navigator & {
        keyboard?: { lock?: (keys: string[]) => Promise<void>; unlock?: () => void };
      }
    ).keyboard;

    if (fullscreen) {
      if (document.fullscreenElement) return;
      const req =
        target.requestFullscreen?.bind(target) ??
        (target as HTMLElement & { webkitRequestFullscreen?: () => Promise<void> })
          .webkitRequestFullscreen?.bind(target);
      if (req) {
        Promise.resolve(req())
          .then(() => kb?.lock?.(["KeyW", "Escape"]).catch(() => {}))
          .catch(() => {
            target.classList.add("app-fullscreen");
            this.cb.onFullscreenChange?.(true);
          });
      } else {
        target.classList.add("app-fullscreen");
        this.cb.onFullscreenChange?.(true);
      }
      return;
    }

    try {
      kb?.unlock?.();
    } catch {
      // Ignore unlock errors
    }
    if (target.classList.contains("app-fullscreen")) {
      target.classList.remove("app-fullscreen");
      this.cb.onFullscreenChange?.(false);
    }
    if (document.fullscreenElement) {
      const exit =
        document.exitFullscreen?.bind(document) ??
        (document as Document & { webkitExitFullscreen?: () => Promise<void> })
          .webkitExitFullscreen?.bind(document);
      void exit?.();
    }
  }

  private beginBootWatchdog(stageLabel: string): number {
    this.clearBootWatchdog();
    this.hasRenderedFirstFrame = false;
    this.bootStageLabel = stageLabel;
    const attemptId = ++this.bootAttemptId;
    let visibleElapsedMs = 0;
    this.bootWatchdogTimer = window.setInterval(() => {
      if (this.isDisposed || this.bootAttemptId !== attemptId || this.hasRenderedFirstFrame) {
        this.clearBootWatchdog();
        return;
      }
      if (document.visibilityState !== "visible") {
        return;
      }
      visibleElapsedMs += 1000;
      if (visibleElapsedMs >= BOOT_WATCHDOG_MS) {
        const lastStage = this.bootStageLabel;
        this.clearBootWatchdog();
        void this.stopEmulator(true);
        this.cb.onStatus({
          phase: "error",
          message: `${ACTIVE_PROFILE.label} did not render a frame within 20 seconds.`,
          detail: `Boot timed out at stage: ${lastStage}.`,
        });
      }
    }, 1000);
    return attemptId;
  }

  private clearBootWatchdog(): void {
    if (this.bootWatchdogTimer !== null) {
      window.clearInterval(this.bootWatchdogTimer);
      this.bootWatchdogTimer = null;
    }
  }

  async boot(): Promise<void> {
    const attemptId = this.beginBootWatchdog("Loading js-dos v8 engine");
    this.cb.onStatus({
      phase: "loading",
      message: `Loading ${ACTIVE_PROFILE.label} runtime...`,
      percent: 10,
    });

    try {
      await loadJsDosRuntime();
    } catch (err) {
      this.clearBootWatchdog();
      this.cb.onStatus({
        phase: "error",
        message: "Failed to load js-dos v8 engine",
        detail: err instanceof Error ? err.message : String(err),
      });
      return;
    }

    if (this.isDisposed || this.bootAttemptId !== attemptId) return;

    this.bootStageLabel = "Checking local IndexedDB storage";
    let bundleBytes: Uint8Array | null = null;
    let storedByo: Uint8Array | null = null;
    try {
      storedByo = await idbGetBytes(byoBundleKey(TC_VERSION));
    } catch (err) {
      console.warn("[idb] Read error:", err);
      this.cb.onPersistenceNotice?.("Browser storage unavailable - changes won't be saved.");
    }

    if (this.isDisposed || this.bootAttemptId !== attemptId) return;

    if (BYO_TURBO_C) {
      if (!storedByo) {
        this.clearBootWatchdog();
        this.cb.onStatus({
          phase: "byo-required",
          message: `Upload your ${ACTIVE_PROFILE.label} .zip archive`,
          detail: "Stored locally in IndexedDB inside your browser - never sent to any server.",
        });
        return;
      }
      bundleBytes = storedByo;
    } else {
      this.bootStageLabel = `Fetching ${ACTIVE_PROFILE.bundleFile}`;
      this.cb.onStatus({
        phase: "loading",
        message: `Fetching ${ACTIVE_PROFILE.bundleFile}...`,
        percent: 25,
      });

      let fetchErrorDetail: string | null = null;
      try {
        bundleBytes = await fetchBundleWithProgress(
          `${ACTIVE_PROFILE.bundleUrl}${BUNDLE_SUFFIX}`,
          (pct, loaded, total) => {
            const mbLoaded = (loaded / (1024 * 1024)).toFixed(2);
            const mbTotal = total > 0 ? ` / ${(total / (1024 * 1024)).toFixed(2)} MB` : " MB";
            this.cb.onStatus({
              phase: "loading",
              message: `Downloading ${ACTIVE_PROFILE.label}...`,
              detail: `${mbLoaded}${mbTotal}`,
              percent: Math.round(25 + pct * 0.45),
            });
          }
        );
      } catch (err) {
        console.warn("[bundle] Fetch failed:", err);
        fetchErrorDetail = err instanceof Error ? err.message : String(err);
        bundleBytes = null;
      }

      if (this.isDisposed || this.bootAttemptId !== attemptId) return;

      if (!bundleBytes && storedByo) {
        bundleBytes = storedByo;
      }

      if (!bundleBytes) {
        this.clearBootWatchdog();
        this.cb.onStatus({
          phase: "missing-bundle",
          message: `Failed to load ${ACTIVE_PROFILE.label} bundle`,
          detail: fetchErrorDetail
            ? `Could not fetch ${ACTIVE_PROFILE.bundleUrl}: ${fetchErrorDetail}`
            : `Could not fetch or verify ${ACTIVE_PROFILE.bundleUrl}.`,
        });
        return;
      }
    }

    try {
      await this.launchBundle(bundleBytes);
    } catch (err) {
      this.clearBootWatchdog();
      await this.stopEmulator(true).catch(() => {});
      this.cb.onStatus({
        phase: "error",
        message: `Failed to start ${ACTIVE_PROFILE.label}`,
        detail: err instanceof Error ? err.message : String(err),
      });
    }
  }

  async installByoZipAndBoot(file: File): Promise<void> {
    this.cb.onStatus({
      phase: "loading",
      message: `Preparing ${file.name}...`,
      detail: "Validating TC.EXE layout and packaging C:\\WORK samples...",
      percent: 40,
    });

    const rawBytes = new Uint8Array(await file.arrayBuffer());
    const normalizedBundle = normalizeByoZipToJsdos(rawBytes);

    try {
      await idbPutBytes(byoBundleKey(TC_VERSION), normalizedBundle);
    } catch (err) {
      console.warn("[idb] Unable to store BYO bundle:", err);
      this.cb.onPersistenceNotice?.("Browser storage unavailable - uploaded archive won't persist across reloads.");
    }

    if (!window.Dos) {
      await loadJsDosRuntime();
    }
    await this.launchBundle(normalizedBundle);
  }

  private async launchBundle(baseBundle: Uint8Array): Promise<void> {
    await this.stopEmulator(true);
    const launchAttemptId = this.beginBootWatchdog("Preparing C:\\WORK overlay");
    this.cb.onSessionReset?.();
    // Keep an un-transferred copy because emulators.js detaches ArrayBuffers via Worker postMessage.
    this.baseBundle = baseBundle.slice();
    this.pausedByIdle = false;
    this.pausedByModal = false;
    this.cb.onAutoPauseChange?.(false);
    this.setStuckState(false);

    // Load and strictly filter persisted delta to C:\WORK entries only.
    let workOnlyDelta: Uint8Array | null = null;
    try {
      const rawSaved = await idbGetBytes(workspaceDeltaKey(TC_VERSION));
      if (rawSaved && isZipHeader(rawSaved)) {
        const filtered = extractWorkOnlyDeltaZip(rawSaved);
        workOnlyDelta = filtered.deltaZip;
      }
    } catch (err) {
      console.warn("[persist] Failed to load C:\\WORK delta:", err);
      this.cb.onPersistenceNotice?.("Saved workspace could not be loaded - starting clean.");
    }

    if (this.isDisposed || this.bootAttemptId !== launchAttemptId) return;

    // Parse optional #share=... payload safely without auto-compiling/running or overwriting.
    let sharedToBoot: SharedFilePayload | null = null;
    if (window.location.hash.startsWith("#share=")) {
      try {
        const decoded = await decodeShareHash(window.location.hash);
        if (decoded) {
          const existingNames = collectExistingWorkNames(this.baseBundle, workOnlyDelta);
          const safeName = pickNonCollidingDosName(decoded.name, existingNames);
          sharedToBoot = { name: safeName, content: decoded.content };
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : "Invalid share link.";
        this.cb.onShareWarning?.(`Ignored invalid share link: ${msg}`);
      }
    }

    const overlay = createBootOverlay(sharedToBoot);
    const effectiveConf = buildActiveDosboxConf(sharedToBoot?.name ?? null);

    const initFs: Uint8Array[] = [this.baseBundle.slice()];
    if (workOnlyDelta) {
      initFs.push(workOnlyDelta.slice());
    }
    initFs.push(overlay);

    this.cb.onStatus({
      phase: "loading",
      message: "Booting DOSBox WebAssembly...",
      detail: sharedToBoot
        ? `Opening shared file C:\\WORK\\${sharedToBoot.name} (review only)`
        : `Launching ${ACTIVE_PROFILE.exePath} in C:\\${ACTIVE_PROFILE.workDir}`,
      percent: 82,
    });

    this.stageEl.innerHTML = "";
    const dosFn = window.Dos;
    if (!dosFn) {
      throw new Error("js-dos runtime unavailable");
    }

    const activeShareName = sharedToBoot?.name ?? null;
    this.bootStageLabel = "Starting DOSBox WebAssembly";

    this.dosProps = dosFn(this.stageEl, {
      pathPrefix: EMULATORS_PREFIX,
      pathSuffix: ASSET_SUFFIX,
      theme: "dark",
      dosboxConf: effectiveConf,
      jsdosConf: { version: "8" },
      initFs,
      workerThread: true,
      backend: "dosbox",
      renderBackend: "canvas",
      renderAspect: "Fit",
      imageRendering: "pixelated",
      kiosk: true,
      autoStart: true,
      noCloud: true,
      mouseCapture: false,
      volume: this.hasUserGesture && !this.isMuted ? 1 : 0,
      onEvent: (event, arg) => {
        if (this.isDisposed) return;
        if (event === "ci-ready" && arg && typeof arg === "object") {
          this.ci = arg;
          this.bootStageLabel = "Waiting for first DOSBox frame";
          this.applyAudioState();
          this.cb.onStatus({
            phase: "loading",
            message: `Starting ${ACTIVE_PROFILE.label}...`,
            detail: "Waiting for first video frame",
            percent: 95,
          });
          this.attachWatchdogListeners(arg, activeShareName);
          this.startAutosaveLoop();
          this.startWatchdogLoop();
          void this.checkStorageEstimate();
        } else if (event === "fullscreen-change" && typeof arg === "boolean") {
          this.cb.onFullscreenChange?.(arg);
        }
      },
    });
  }

  private attachWatchdogListeners(ci: CommandInterface, activeShareName: string | null): void {
    this.resetWatchdogClock();
    ci.events().onFrame((rgb, rgba) => {
      this.lastFrameAt = Date.now();
      this.pendingInputAt = null;
      if (this.stuckBannerShown) {
        this.setStuckState(false);
      }
      if (!this.hasRenderedFirstFrame && frameHasVisiblePixels(rgb, rgba)) {
        this.hasRenderedFirstFrame = true;
        this.clearBootWatchdog();
        this.cb.onStatus({
          phase: "running",
          message: `${ACTIVE_PROFILE.label} ready`,
          percent: 100,
        });
        if (activeShareName) {
          this.cb.onSharedFileLoaded?.(activeShareName);
        }
      }
    });
  }

  private resetWatchdogClock(): void {
    const now = Date.now();
    this.lastFrameAt = now;
    this.lastPingOkAt = now;
    this.pendingInputAt = null;
  }

  private setStuckState(stuck: boolean): void {
    if (this.stuckBannerShown === stuck) return;
    this.stuckBannerShown = stuck;
    this.cb.onStuckChange?.(stuck);
  }

  private startWatchdogLoop(): void {
    this.stopWatchdogLoop();
    this.watchdogTimer = window.setInterval(() => {
      if (!this.ci || this.isEffectivePaused() || document.visibilityState !== "visible") {
        return;
      }

      const now = Date.now();
      if (!this.pingInFlight) {
        this.pingInFlight = true;
        this.ci
          .asyncifyStats()
          .then(() => {
            this.lastPingOkAt = Date.now();
          })
          .catch(() => {
            // Worker error handled via timeout below
          })
          .finally(() => {
            this.pingInFlight = false;
          });
      }

      const workerTimedOut = now - this.lastPingOkAt >= STUCK_TIMEOUT_MS;
      const frameTimedOut = now - this.lastFrameAt >= STUCK_TIMEOUT_MS;
      const keyTimedOut =
        this.pendingInputAt !== null && now - this.pendingInputAt >= STUCK_TIMEOUT_MS;

      if (workerTimedOut || frameTimedOut || keyTimedOut) {
        this.setStuckState(true);
      }
    }, 2500);
  }

  private stopWatchdogLoop(): void {
    if (this.watchdogTimer !== null) {
      window.clearInterval(this.watchdogTimer);
      this.watchdogTimer = null;
    }
    this.pingInFlight = false;
  }

  private startAutosaveLoop(): void {
    this.stopAutosaveLoop();
    this.autosaveTimer = window.setInterval(() => {
      void this.saveWorkspace();
    }, 10_000);
  }

  private stopAutosaveLoop(): void {
    if (this.autosaveTimer !== null) {
      window.clearInterval(this.autosaveTimer);
      this.autosaveTimer = null;
    }
  }

  private async checkStorageEstimate(): Promise<void> {
    if (!navigator.storage?.estimate) return;
    try {
      const { usage, quota } = await navigator.storage.estimate();
      if (typeof usage === "number" && typeof quota === "number" && quota > 0) {
        const ratio = usage / quota;
        if (ratio >= STORAGE_WARN_RATIO) {
          this.cb.onPersistenceNotice?.(
            `Browser storage is ${Math.round(ratio * 100)}% full - download your files to avoid save failures.`
          );
        }
      }
    } catch {
      // Ignore storage estimate errors
    }
  }

  /**
   * Saves ONLY modified/created files inside C:\WORK to IndexedDB.
   * Enforces 100-file / 10 MB limits and degrades gracefully on storage failure.
   */
  async saveWorkspace(): Promise<boolean> {
    if (!this.ci) return false;
    if (this.saveInFlight) return this.saveInFlight;

    this.saveInFlight = (async () => {
      try {
        const rawDelta = await this.ci?.persist(true);
        if (!rawDelta || rawDelta.byteLength === 0) return false;

        const { deltaZip } = extractWorkOnlyDeltaZip(rawDelta);
        if (!deltaZip) {
          await idbDeleteKey(workspaceDeltaKey(TC_VERSION)).catch(() => {});
          return false;
        }

        await idbPutBytes(workspaceDeltaKey(TC_VERSION), deltaZip);
        this.cb.onPersistenceNotice?.(null);
        void this.checkStorageEstimate();
        return true;
      } catch (err) {
        const msg =
          err instanceof WorkspaceQuotaError
            ? `${err.message} Changes won't be saved.`
            : "Storage unavailable or quota exceeded - changes won't be saved.";
        console.warn("[persist]", err);
        this.cb.onPersistenceNotice?.(msg);
        return false;
      } finally {
        this.saveInFlight = null;
      }
    })();

    return this.saveInFlight;
  }

  async listWorkFiles(): Promise<WorkFileEntry[]> {
    if (!this.ci) return [];
    const tree = await this.ci.fsTree();
    const workNode = findChildNode(tree, ACTIVE_PROFILE.workDir);
    if (!workNode?.nodes) return [];

    const files: WorkFileEntry[] = [];
    for (const node of workNode.nodes) {
      if (node.nodes !== null) continue;
      if (node.name.startsWith(".")) continue;
      if (/^tc[0-9a-f]+\.swp$/i.test(node.name)) continue;
      const upper = node.name.toUpperCase();
      const dotIdx = upper.lastIndexOf(".");
      const ext = dotIdx >= 0 ? upper.slice(dotIdx) : "";
      files.push({
        name: node.name,
        path: `${workNode.name}/${node.name}`,
        size: node.size ?? 0,
        isSource: SOURCE_EXTS.has(ext),
      });
    }

    files.sort((a, b) => {
      if (a.isSource !== b.isSource) return a.isSource ? -1 : 1;
      return a.name.localeCompare(b.name);
    });
    return files;
  }

  async readWorkFile(entryPath: string): Promise<Uint8Array> {
    if (!this.ci) throw new Error("Emulator is not running yet.");
    return this.ci.fsReadFile(entryPath);
  }

  async checkUploadCandidate(
    rawFilename: string,
    byteLength: number
  ): Promise<{
    dosName: string;
    renamed: boolean;
    needsOverwriteConfirm: boolean;
    suggestedAlternative: string;
  }> {
    const { dosName, renamed } = sanitizeDosFilename(rawFilename, ALLOWED_UPLOAD_EXTS);
    const existing = await this.listWorkFiles();
    const { needsOverwriteConfirm } = validateWorkAddition(
      existing,
      dosName,
      byteLength,
      false
    );
    const suggestedAlternative = pickNonCollidingDosName(
      dosName,
      existing.map((f) => f.name)
    );
    return { dosName, renamed, needsOverwriteConfirm, suggestedAlternative };
  }

  async writeWorkFile(
    rawFilename: string,
    contents: Uint8Array,
    allowOverwrite = false
  ): Promise<{ dosName: string; renamed: boolean }> {
    if (!this.ci) throw new Error("Emulator is not running yet.");

    const { dosName, renamed } = sanitizeDosFilename(rawFilename, ALLOWED_UPLOAD_EXTS);
    const existing = await this.listWorkFiles();
    const { needsOverwriteConfirm } = validateWorkAddition(
      existing,
      dosName,
      contents.byteLength,
      allowOverwrite
    );
    if (needsOverwriteConfirm) {
      throw new Error(`File "${dosName}" already exists in C:\\WORK.`);
    }

    const tree = await this.ci.fsTree();
    const workNode = findChildNode(tree, ACTIVE_PROFILE.workDir);
    const workDirName = workNode?.name ?? ACTIVE_PROFILE.workDir;

    const ext = dosName.includes(".")
      ? dosName.slice(dosName.lastIndexOf(".")).toUpperCase()
      : "";
    const payload = SOURCE_EXTS.has(ext) ? toDosCrlf(contents) : contents;

    await this.ci.fsWriteFile(`${workDirName}/${dosName}`, payload.slice());
    await this.saveWorkspace();
    return { dosName, renamed };
  }

  /**
   * Hard-stops the emulator worker (with a short bounded wait for saving C:\WORK)
   * and reboots Turbo C++ 1.01 cleanly, restoring fresh C:\TC binaries.
   */
  async stopAndRestart(): Promise<void> {
    if (!this.baseBundle) return;
    if (this.ci) {
      await Promise.race([
        this.saveWorkspace().catch(() => false),
        new Promise<boolean>((resolve) => window.setTimeout(() => resolve(false), 800)),
      ]);
    }
    await this.launchBundle(this.baseBundle);
  }

  async reloadIdeWithWorkspace(): Promise<void> {
    if (!this.baseBundle) return;
    await this.saveWorkspace();
    if (window.location.hash.startsWith("#share=")) {
      history.replaceState(null, "", `${window.location.pathname}${window.location.search}`);
    }
    await this.launchBundle(this.baseBundle);
  }

  async resetWorkspace(): Promise<void> {
    if (!this.baseBundle) return;
    await idbDeleteKey(workspaceDeltaKey(TC_VERSION)).catch(() => {});
    this.cb.onPersistenceNotice?.(null);
    if (window.location.hash.startsWith("#share=")) {
      history.replaceState(null, "", `${window.location.pathname}${window.location.search}`);
    }
    await this.launchBundle(this.baseBundle);
  }

  private async stopEmulator(forceTerminate = false): Promise<void> {
    this.clearBootWatchdog();
    this.stopAutosaveLoop();
    this.stopWatchdogLoop();
    if (this.idlePauseTimer !== null) {
      window.clearTimeout(this.idlePauseTimer);
      this.idlePauseTimer = null;
    }
    this.activePointerButtons.clear();
    this.ci = null;

    if (this.dosProps) {
      try {
        if (forceTerminate) {
          await Promise.race([
            this.dosProps.stop(),
            new Promise<void>((resolve) => window.setTimeout(resolve, 1000)),
          ]);
        } else {
          await this.dosProps.stop();
        }
      } catch (err) {
        console.warn("[runner] Stop warning:", err);
      }
      this.dosProps = null;
    }

    if (forceTerminate) {
      terminateAllTrackedWorkers();
    }
  }

  async dispose(): Promise<void> {
    this.isDisposed = true;
    window.removeEventListener("pagehide", this.handleUnloadSave);
    document.removeEventListener("visibilitychange", this.handleVisibilityChange);
    document.removeEventListener("fullscreenchange", this.handleFullscreenChange);
    window.removeEventListener("blur", this.handleWindowBlur);
    window.removeEventListener("focus", this.handleWindowFocus);
    document.removeEventListener("pointerdown", this.handleFirstGesture, true);
    document.removeEventListener("keydown", this.handleFirstGesture, true);
    this.stageEl.removeEventListener("pointerdown", this.handleStagePointer, true);
    this.stageEl.removeEventListener("pointermove", this.handleStagePointer, true);
    this.stageEl.removeEventListener("pointerup", this.handleStagePointer, true);
    this.stageEl.removeEventListener("pointercancel", this.handleStagePointer, true);
    this.stageEl.removeEventListener("contextmenu", this.handleStageContextMenu);
    await this.stopEmulator(true);
  }
}

function findChildNode(root: FsNode, targetName: string): FsNode | null {
  const lower = targetName.toLowerCase();
  for (const child of root.nodes ?? []) {
    if (child.name.toLowerCase() === lower) {
      return child;
    }
  }
  return null;
}
