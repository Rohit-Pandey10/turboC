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
import { decodeShareHash, normalizeDosFilename, type SharedFilePayload } from "../features/share";
import { toDosCrlf } from "../../shared/bundle-normalize.mjs";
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

export interface WorkFileEntry {
  name: string;
  path: string;
  size: number;
  isSource: boolean;
}

const SOURCE_EXTS = new Set([".C", ".CPP", ".H", ".HPP", ".TXT"]);
const ASSET_SUFFIX = `?v=${typeof __JSDOS_ASSET_TAG__ !== "undefined" ? __JSDOS_ASSET_TAG__ : "dev"}`;
const BUNDLE_SUFFIX = `?v=${typeof __BUNDLE_HASH__ !== "undefined" ? __BUNDLE_HASH__ : "dev"}`;
const JSDOS_CSS_PATH = `/vendor/js-dos/js-dos.css${ASSET_SUFFIX}`;
const JSDOS_JS_PATH = `/vendor/js-dos/js-dos.js${ASSET_SUFFIX}`;
const EMULATORS_PREFIX = "/vendor/js-dos/emulators/";

let jsDosLoadPromise: Promise<void> | null = null;

function loadJsDosRuntime(): Promise<void> {
  if (window.Dos) return Promise.resolve();
  if (jsDosLoadPromise) return jsDosLoadPromise;

  jsDosLoadPromise = new Promise((resolve, reject) => {
    if (!document.querySelector(`link[data-jsdos-css]`)) {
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

  // Vite dev server returns index.html (200 OK) when a public file is absent.
  return isZipHeader(combined) ? combined : null;
}

export class TurboCRunner {
  private stageEl: HTMLElement;
  private onStatus: (status: RunnerStatus) => void;
  private onFullscreenChange?: (isFullscreen: boolean) => void;

  private dosProps: DosProps | null = null;
  private ci: CommandInterface | null = null;
  private baseBundle: Uint8Array | null = null;
  private autosaveTimer: number | null = null;
  private saveInFlight: Promise<boolean> | null = null;
  private isDisposed = false;

  constructor(
    stageEl: HTMLElement,
    onStatus: (status: RunnerStatus) => void,
    onFullscreenChange?: (isFullscreen: boolean) => void
  ) {
    this.stageEl = stageEl;
    this.onStatus = onStatus;
    this.onFullscreenChange = onFullscreenChange;

    window.addEventListener("pagehide", this.handleUnloadSave);
    document.addEventListener("visibilitychange", this.handleVisibilitySave);
  }

  private handleUnloadSave = (): void => {
    void this.saveWorkspace();
  };

  private handleVisibilitySave = (): void => {
    if (document.visibilityState === "hidden") {
      void this.saveWorkspace();
    }
  };

  getCommandInterface(): CommandInterface | null {
    return this.ci;
  }

  isRunning(): boolean {
    return this.ci !== null;
  }

  setPaused(paused: boolean): void {
    if (!this.dosProps) return;
    this.dosProps.setPaused(paused);
  }

  setFullscreen(fullscreen: boolean): void {
    if (!this.dosProps) return;
    this.dosProps.setFullScreen(fullscreen);
  }

  async boot(): Promise<void> {
    this.onStatus({
      phase: "loading",
      message: `Loading ${ACTIVE_PROFILE.label} runtime...`,
      percent: 10,
    });

    try {
      await loadJsDosRuntime();
    } catch (err) {
      this.onStatus({
        phase: "error",
        message: "Failed to load js-dos v8 engine",
        detail: err instanceof Error ? err.message : String(err),
      });
      return;
    }

    let bundleBytes: Uint8Array | null = null;
    const storedByo = await idbGetBytes(byoBundleKey(TC_VERSION));

    if (BYO_TURBO_C) {
      if (!storedByo) {
        this.onStatus({
          phase: "byo-required",
          message: `Upload your ${ACTIVE_PROFILE.label} .zip archive`,
          detail: "Stored locally in IndexedDB inside your browser — never sent to any server.",
        });
        return;
      }
      bundleBytes = storedByo;
    } else {
      this.onStatus({
        phase: "loading",
        message: `Fetching ${ACTIVE_PROFILE.bundleFile}...`,
        percent: 25,
      });

      try {
        bundleBytes = await fetchBundleWithProgress(
          `${ACTIVE_PROFILE.bundleUrl}${BUNDLE_SUFFIX}`,
          (pct, loaded, total) => {
            const mbLoaded = (loaded / (1024 * 1024)).toFixed(2);
            const mbTotal = total > 0 ? ` / ${(total / (1024 * 1024)).toFixed(2)} MB` : " MB";
            this.onStatus({
              phase: "loading",
              message: `Downloading ${ACTIVE_PROFILE.label}...`,
              detail: `${mbLoaded}${mbTotal}`,
              percent: Math.round(25 + pct * 0.45),
            });
          }
        );
      } catch (err) {
        console.warn("[bundle] Fetch failed:", err);
        bundleBytes = null;
      }

      if (!bundleBytes && storedByo) {
        bundleBytes = storedByo;
      }

      if (!bundleBytes) {
        this.onStatus({
          phase: "missing-bundle",
          message: `Failed to load ${ACTIVE_PROFILE.label} bundle`,
          detail:
            `Could not download or verify ${ACTIVE_PROFILE.bundleUrl}. Check your connection and retry, or load a local .zip archive below.`,
        });
        return;
      }
    }

    await this.launchBundle(bundleBytes);
  }

  async installByoZipAndBoot(file: File): Promise<void> {
    this.onStatus({
      phase: "loading",
      message: `Preparing ${file.name}...`,
      detail: "Validating TC.EXE layout and packaging C:\\WORK samples...",
      percent: 40,
    });

    const rawBytes = new Uint8Array(await file.arrayBuffer());
    const normalizedBundle = normalizeByoZipToJsdos(rawBytes);
    await idbPutBytes(byoBundleKey(TC_VERSION), normalizedBundle);

    if (!window.Dos) {
      await loadJsDosRuntime();
    }
    await this.launchBundle(normalizedBundle);
  }

  async clearByoBundleAndReload(): Promise<void> {
    await this.stopEmulator();
    await idbDeleteKey(byoBundleKey(TC_VERSION));
    await idbDeleteKey(workspaceDeltaKey(TC_VERSION));
    await this.boot();
  }

  async hasStoredByoBundle(): Promise<boolean> {
    return (await idbGetBytes(byoBundleKey(TC_VERSION))) !== null;
  }

  private async launchBundle(baseBundle: Uint8Array): Promise<void> {
    await this.stopEmulator();
    // Keep an un-transferred copy because emulators.js detaches ArrayBuffers via Worker postMessage.
    this.baseBundle = baseBundle.slice();

    let sharedFile: SharedFilePayload | null = null;
    if (window.location.hash.startsWith("#share=")) {
      try {
        sharedFile = await decodeShareHash(window.location.hash);
      } catch (err) {
        console.warn("[share] Failed to decode share link:", err);
      }
    }

    const savedDelta = await idbGetBytes(workspaceDeltaKey(TC_VERSION));
    const overlay = createBootOverlay(sharedFile);
    const effectiveConf = buildActiveDosboxConf(sharedFile?.name ?? null);

    const initFs: Uint8Array[] = [this.baseBundle.slice()];
    if (savedDelta && isZipHeader(savedDelta)) {
      initFs.push(savedDelta.slice());
    }
    initFs.push(overlay);

    this.onStatus({
      phase: "loading",
      message: "Booting DOSBox WebAssembly...",
      detail: sharedFile
        ? `Opening shared file C:\\WORK\\${sharedFile.name}`
        : `Launching ${ACTIVE_PROFILE.exePath} in C:\\${ACTIVE_PROFILE.workDir}`,
      percent: 82,
    });

    this.stageEl.innerHTML = "";
    const dosFn = window.Dos;
    if (!dosFn) {
      throw new Error("js-dos runtime unavailable");
    }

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
      renderAspect: "4/3",
      imageRendering: "pixelated",
      kiosk: true,
      autoStart: true,
      noCloud: true,
      mouseCapture: false,
      onEvent: (event, arg) => {
        if (this.isDisposed) return;
        if (event === "ci-ready" && arg && typeof arg === "object") {
          this.ci = arg;
          this.startAutosaveLoop();
          this.onStatus({
            phase: "running",
            message: `${ACTIVE_PROFILE.label} ready`,
            percent: 100,
          });
        } else if (event === "fullscreen-change" && typeof arg === "boolean") {
          this.onFullscreenChange?.(arg);
        }
      },
    });
  }

  private startAutosaveLoop(): void {
    this.stopAutosaveLoop();
    this.autosaveTimer = window.setInterval(() => {
      void this.saveWorkspace();
    }, 10000);
  }

  private stopAutosaveLoop(): void {
    if (this.autosaveTimer !== null) {
      window.clearInterval(this.autosaveTimer);
      this.autosaveTimer = null;
    }
  }

  async saveWorkspace(): Promise<boolean> {
    if (!this.ci) return false;
    if (this.saveInFlight) return this.saveInFlight;

    this.saveInFlight = (async () => {
      try {
        const delta = await this.ci?.persist(true);
        if (delta && delta.byteLength > 0) {
          await idbPutBytes(workspaceDeltaKey(TC_VERSION), delta);
          return true;
        }
        return false;
      } catch (err) {
        console.warn("[persist] Failed to save workspace delta:", err);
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

  async writeWorkFile(
    rawFilename: string,
    contents: Uint8Array
  ): Promise<{ dosName: string; renamed: boolean }> {
    if (!this.ci) throw new Error("Emulator is not running yet.");

    const { dosName, renamed } = normalizeDosFilename(rawFilename);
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

  async reloadIdeWithWorkspace(): Promise<void> {
    if (!this.baseBundle) return;
    await this.saveWorkspace();
    // Clear #share hash if we are manually reloading so normal workspace boots.
    if (window.location.hash.startsWith("#share=")) {
      history.replaceState(null, "", `${window.location.pathname}${window.location.search}`);
    }
    await this.launchBundle(this.baseBundle);
  }

  async resetWorkspace(): Promise<void> {
    if (!this.baseBundle) return;
    await idbDeleteKey(workspaceDeltaKey(TC_VERSION));
    if (window.location.hash.startsWith("#share=")) {
      history.replaceState(null, "", `${window.location.pathname}${window.location.search}`);
    }
    await this.launchBundle(this.baseBundle);
  }

  private async stopEmulator(): Promise<void> {
    this.stopAutosaveLoop();
    this.ci = null;
    if (this.dosProps) {
      try {
        await this.dosProps.stop();
      } catch (err) {
        console.warn("[runner] Stop warning:", err);
      }
      this.dosProps = null;
    }
  }

  async dispose(): Promise<void> {
    this.isDisposed = true;
    window.removeEventListener("pagehide", this.handleUnloadSave);
    document.removeEventListener("visibilitychange", this.handleVisibilitySave);
    await this.stopEmulator();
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
