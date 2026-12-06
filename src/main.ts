import "./style.css";
import { ACTIVE_PROFILE, BYO_TURBO_C } from "./config";
import { TurboCRunner, type RunnerStatus, type WorkFileEntry } from "./emulator/runner";
import { downloadAllSourceFilesZip, downloadSingleWorkFile } from "./features/file-transfer";
import { buildShareUrl, decodeShareHash } from "./features/share";
import { TouchKeyBar } from "./features/touch-keys";

const HINT_STORAGE_KEY = "turboc_shortcut_hint_dismissed_v1";

function byId<T extends HTMLElement>(id: string): T {
  const el = document.getElementById(id);
  if (!el) throw new Error(`Missing required element #${id}`);
  return el as T;
}

const appShell = byId<HTMLDivElement>("app");
const statusDot = byId<HTMLSpanElement>("status-dot");
const brandLabel = byId<HTMLSpanElement>("brand-label");
const crtFrame = byId<HTMLDivElement>("crt-frame");
const dosStage = byId<HTMLDivElement>("dos-stage");

const retroLoader = byId<HTMLElement>("retro-loader");
const loaderMessage = byId<HTMLParagraphElement>("loader-message");
const loaderDetail = byId<HTMLParagraphElement>("loader-detail");
const loaderProgressFill = byId<HTMLDivElement>("loader-progress-fill");
const loaderProgressTrack = retroLoader.querySelector<HTMLElement>(".retro-progress-track");

const byoScreen = byId<HTMLElement>("byo-screen");
const byoTitle = byId<HTMLHeadingElement>("byo-title");
const byoDesc = byId<HTMLParagraphElement>("byo-desc");
const bundleRetryRow = byId<HTMLDivElement>("bundle-retry-row");
const btnRetryBundle = byId<HTMLButtonElement>("btn-retry-bundle");
const byoDropzone = byId<HTMLLabelElement>("byo-dropzone");
const byoZipInput = byId<HTMLInputElement>("byo-zip-input");
const byoError = byId<HTMLParagraphElement>("byo-error");

const uploadSourceInput = byId<HTMLInputElement>("upload-source-input");
const btnUpload = byId<HTMLButtonElement>("btn-upload");
const btnDownload = byId<HTMLButtonElement>("btn-download");
const btnShare = byId<HTMLButtonElement>("btn-share");
const btnSync = byId<HTMLButtonElement>("btn-sync");
const btnReset = byId<HTMLButtonElement>("btn-reset");
const btnKeys = byId<HTMLButtonElement>("btn-keys");
const btnFullscreen = byId<HTMLButtonElement>("btn-fullscreen");

const shortcutHint = byId<HTMLDivElement>("shortcut-hint");
const btnDismissHint = byId<HTMLButtonElement>("btn-dismiss-hint");
const touchBar = byId<HTMLDivElement>("touch-bar");
const toastEl = byId<HTMLDivElement>("toast");

const modalBackdrop = byId<HTMLDivElement>("modal-backdrop");
const modalTitle = byId<HTMLHeadingElement>("modal-title");
const modalBody = byId<HTMLDivElement>("modal-body");
const modalClose = byId<HTMLButtonElement>("modal-close");

brandLabel.textContent = ACTIVE_PROFILE.label.toUpperCase();

let toastTimer: number | null = null;
function showToast(msg: string, ms = 3200): void {
  toastEl.textContent = msg;
  toastEl.hidden = false;
  if (toastTimer !== null) window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => {
    toastEl.hidden = true;
  }, ms);
}

function focusEmulator(): void {
  dosStage.focus({ preventScroll: true });
}

function setEmulatorActionButtonsEnabled(enabled: boolean): void {
  btnUpload.disabled = !enabled;
  btnDownload.disabled = !enabled;
  btnShare.disabled = !enabled;
  btnSync.disabled = !enabled;
  btnReset.disabled = !enabled;
}

setEmulatorActionButtonsEnabled(false);

function handleStatus(status: RunnerStatus): void {
  statusDot.classList.remove("ready", "error");

  if (status.phase === "loading") {
    retroLoader.hidden = false;
    byoScreen.hidden = true;
    loaderMessage.textContent = status.message;
    loaderDetail.textContent = status.detail ?? "";
    const pct = Math.max(5, Math.min(100, status.percent ?? 15));
    loaderProgressFill.style.width = `${pct}%`;
    loaderProgressTrack?.setAttribute("aria-valuenow", String(pct));
    setEmulatorActionButtonsEnabled(false);
    return;
  }

  if (status.phase === "byo-required" || status.phase === "missing-bundle") {
    retroLoader.hidden = true;
    byoScreen.hidden = false;
    byoError.hidden = true;
    setEmulatorActionButtonsEnabled(false);

    if (status.phase === "byo-required") {
      byoTitle.textContent = `Load Your ${ACTIVE_PROFILE.label} Archive`;
      byoDesc.innerHTML =
        `<code>BYO_TURBO_C</code> mode is enabled. Drop your local ${ACTIVE_PROFILE.label} <code>.zip</code> below. ` +
        `It is stored locally in IndexedDB and never sent to a server.`;
      bundleRetryRow.hidden = true;
      return;
    }

    byoTitle.textContent = `Could Not Load ${ACTIVE_PROFILE.label} Bundle`;
    byoDesc.innerHTML =
      `Failed to fetch or verify <code>${ACTIVE_PROFILE.bundleUrl}</code>. ` +
      `Click <strong>Retry Loading Bundle</strong> below, or optionally load a local <code>.zip</code> archive.`;
    bundleRetryRow.hidden = false;
    return;
  }

  if (status.phase === "running") {
    statusDot.classList.add("ready");
    retroLoader.hidden = true;
    byoScreen.hidden = true;
    setEmulatorActionButtonsEnabled(true);
    focusEmulator();
    return;
  }

  if (status.phase === "error") {
    statusDot.classList.add("error");
    retroLoader.hidden = false;
    byoScreen.hidden = true;
    loaderMessage.textContent = status.message;
    loaderDetail.textContent = status.detail ?? "Check console for details.";
    setEmulatorActionButtonsEnabled(false);
  }
}

const runner = new TurboCRunner(dosStage, handleStatus, (isFs) => {
  btnFullscreen.textContent = isFs ? "Exit Fullscreen" : "Fullscreen";
  if (!isFs) focusEmulator();
});

const touchKeyBar = new TouchKeyBar(touchBar, () => runner.getCommandInterface());
void touchKeyBar;

// Auto-show on-screen key bar on touch/coarse-pointer devices
const isTouchDevice =
  window.matchMedia("(pointer: coarse)").matches || navigator.maxTouchPoints > 0;

function setTouchBarVisible(visible: boolean): void {
  touchBar.hidden = !visible;
  btnKeys.setAttribute("aria-pressed", String(visible));
  appShell.classList.toggle("touch-open", visible);
}

setTouchBarVisible(isTouchDevice);

btnKeys.addEventListener("click", () => {
  setTouchBarVisible(touchBar.hidden);
  btnKeys.blur();
  focusEmulator();
});

// One-time browser-reserved key hint
if (!localStorage.getItem(HINT_STORAGE_KEY)) {
  shortcutHint.hidden = false;
}
btnDismissHint.addEventListener("click", () => {
  localStorage.setItem(HINT_STORAGE_KEY, "1");
  shortcutHint.hidden = true;
  focusEmulator();
});

// Modal helpers (capture-phase keyboard guard stops js-dos from eating dialog keys)
function openModal(title: string, render: (body: HTMLElement) => void): void {
  modalTitle.textContent = title;
  modalBody.innerHTML = "";
  render(modalBody);
  modalBackdrop.hidden = false;
  runner.setPaused(true);
}

function closeModal(): void {
  if (modalBackdrop.hidden) return;
  modalBackdrop.hidden = true;
  modalBody.innerHTML = "";
  runner.setPaused(false);
  focusEmulator();
}

modalClose.addEventListener("click", closeModal);
modalBackdrop.addEventListener("click", (e) => {
  if (e.target === modalBackdrop) closeModal();
});

// Capture-phase keyboard routing:
// 1. When modal is open, keep keystrokes out of js-dos (Esc closes modal).
// 2. When emulator is active, prevent browser defaults for F1-F10 / Ctrl+F9 / Alt combos.
window.addEventListener(
  "keydown",
  (e) => {
    if (!modalBackdrop.hidden) {
      if (e.key === "Escape") {
        e.preventDefault();
        closeModal();
      }
      e.stopPropagation();
      return;
    }

    const active = document.activeElement;
    if (
      active instanceof HTMLInputElement ||
      active instanceof HTMLTextAreaElement ||
      active instanceof HTMLSelectElement
    ) {
      e.stopPropagation();
      return;
    }

    if (runner.isRunning()) {
      const isFnKey = /^F([1-9]|10)$/.test(e.key);
      if (isFnKey || e.key === "Tab" || e.altKey || (e.ctrlKey && isFnKey)) {
        e.preventDefault();
      }
    }
  },
  { capture: true }
);

window.addEventListener(
  "keyup",
  (e) => {
    if (!modalBackdrop.hidden) {
      e.stopPropagation();
    }
  },
  { capture: true }
);

// Upload .c/.cpp/.h files into C:\WORK
async function uploadFilesIntoWorkspace(fileList: FileList | File[]): Promise<void> {
  const files = Array.from(fileList);
  if (files.length === 0) return;

  const uploadedNames: string[] = [];
  for (const file of files) {
    const bytes = new Uint8Array(await file.arrayBuffer());
    const { dosName, renamed } = await runner.writeWorkFile(file.name, bytes);
    uploadedNames.push(renamed ? `${dosName} (from ${file.name})` : dosName);
  }

  showToast(
    `Uploaded ${uploadedNames.join(", ")} to C:\\WORK. Use Sync IDE if F3 doesn't list it yet.`,
    5000
  );
  focusEmulator();
}

btnUpload.addEventListener("click", () => {
  btnUpload.blur();
  uploadSourceInput.click();
});

uploadSourceInput.addEventListener("change", () => {
  if (uploadSourceInput.files) {
    void uploadFilesIntoWorkspace(uploadSourceInput.files);
  }
  uploadSourceInput.value = "";
});

// Drag-and-drop source files directly onto the emulator stage
crtFrame.addEventListener("dragover", (e) => {
  if (!runner.isRunning()) return;
  e.preventDefault();
  crtFrame.classList.add("drag-over");
});

crtFrame.addEventListener("dragleave", () => {
  crtFrame.classList.remove("drag-over");
});

crtFrame.addEventListener("drop", (e) => {
  if (!runner.isRunning()) return;
  e.preventDefault();
  crtFrame.classList.remove("drag-over");
  if (e.dataTransfer?.files?.length) {
    void uploadFilesIntoWorkspace(e.dataTransfer.files);
  }
});

// Download file(s) from C:\WORK
btnDownload.addEventListener("click", async () => {
  btnDownload.blur();
  try {
    await runner.saveWorkspace();
    const files = await runner.listWorkFiles();
    openModal("Download from C:\\WORK", (body) => {
      if (files.length === 0) {
        const empty = document.createElement("p");
        empty.textContent = "No files found in C:\\WORK yet. Press F2 in Turbo C to save a file.";
        body.appendChild(empty);
        return;
      }

      const list = document.createElement("div");
      list.className = "file-list";

      for (const entry of files) {
        const row = document.createElement("div");
        row.className = "file-row";

        const meta = document.createElement("div");
        meta.className = "file-meta";
        const nameSpan = document.createElement("span");
        nameSpan.className = "file-name";
        nameSpan.textContent = entry.name;
        const sizeSpan = document.createElement("span");
        sizeSpan.className = "file-size";
        sizeSpan.textContent = `${entry.size} B`;
        meta.append(nameSpan, sizeSpan);

        const dlBtn = document.createElement("button");
        dlBtn.type = "button";
        dlBtn.className = "tb-btn";
        dlBtn.textContent = "Download";
        dlBtn.addEventListener("click", async () => {
          await downloadSingleWorkFile(runner, entry);
          showToast(`Downloaded ${entry.name}`);
        });

        row.append(meta, dlBtn);
        list.appendChild(row);
      }

      body.appendChild(list);

      const actions = document.createElement("div");
      actions.className = "modal-actions";
      const allBtn = document.createElement("button");
      allBtn.type = "button";
      allBtn.className = "tb-btn tb-btn-primary";
      allBtn.textContent = "Download All Sources (.zip)";
      allBtn.addEventListener("click", async () => {
        const count = await downloadAllSourceFilesZip(runner, files);
        showToast(`Downloaded ${count} file(s) in turboc-work.zip`);
      });
      actions.appendChild(allBtn);
      body.appendChild(actions);
    });
  } catch (err) {
    showToast(err instanceof Error ? err.message : "Failed to list C:\\WORK files");
  }
});

// Share a file from C:\WORK via compressed URL hash
btnShare.addEventListener("click", async () => {
  btnShare.blur();
  try {
    await runner.saveWorkspace();
    const files: WorkFileEntry[] = (await runner.listWorkFiles()).filter((f) => f.isSource);

    openModal("Share a Source File", (body) => {
      if (files.length === 0) {
        const empty = document.createElement("p");
        empty.textContent = "Save a .C or .CPP file in C:\\WORK (F2) before sharing.";
        body.appendChild(empty);
        return;
      }

      const intro = document.createElement("p");
      intro.style.margin = "0";
      intro.style.color = "var(--text-muted)";
      intro.textContent =
        "Pick a file from C:\\WORK to encode into a self-contained #share= URL (remember to press F2 in Turbo C first to save unsaved editor edits).";
      body.appendChild(intro);

      const warningBox = document.createElement("p");
      warningBox.className = "share-warning";
      warningBox.hidden = true;

      const urlBox = document.createElement("input");
      urlBox.type = "text";
      urlBox.readOnly = true;
      urlBox.className = "share-url-input";
      urlBox.hidden = true;

      const list = document.createElement("div");
      list.className = "file-list";

      for (const entry of files) {
        const row = document.createElement("div");
        row.className = "file-row";

        const meta = document.createElement("div");
        meta.className = "file-meta";
        const nameSpan = document.createElement("span");
        nameSpan.className = "file-name";
        nameSpan.textContent = entry.name;
        const sizeSpan = document.createElement("span");
        sizeSpan.className = "file-size";
        sizeSpan.textContent = `${entry.size} B`;
        meta.append(nameSpan, sizeSpan);

        const shareBtn = document.createElement("button");
        shareBtn.type = "button";
        shareBtn.className = "tb-btn tb-btn-primary";
        shareBtn.textContent = "Copy Link";
        shareBtn.addEventListener("click", async () => {
          warningBox.hidden = true;
          try {
            const bytes = await runner.readWorkFile(entry.path);
            const content = new TextDecoder("utf-8", { fatal: false }).decode(bytes);
            const shareUrl = await buildShareUrl(entry.name, content);
            urlBox.value = shareUrl;
            urlBox.hidden = false;
            urlBox.select();
            try {
              await navigator.clipboard.writeText(shareUrl);
              showToast(`Copied share link for ${entry.name}`);
            } catch {
              showToast(`Share link generated for ${entry.name}`);
            }
          } catch (err) {
            urlBox.hidden = true;
            warningBox.textContent =
              err instanceof Error ? err.message : "Failed to generate share link.";
            warningBox.hidden = false;
          }
        });

        row.append(meta, shareBtn);
        list.appendChild(row);
      }

      body.append(list, warningBox, urlBox);
    });
  } catch (err) {
    showToast(err instanceof Error ? err.message : "Failed to prepare share link");
  }
});

btnSync.addEventListener("click", async () => {
  btnSync.blur();
  await runner.reloadIdeWithWorkspace();
  showToast("Workspace synced and IDE reloaded.");
});

btnReset.addEventListener("click", async () => {
  btnReset.blur();
  const hasByo = await runner.hasStoredByoBundle();
  openModal("Reset Workspace", (body) => {
    const p = document.createElement("p");
    p.style.margin = "0";
    p.textContent =
      "This clears your saved C:\\WORK changes in IndexedDB and restores the original sample programs. Continue?";
    body.appendChild(p);

    const actions = document.createElement("div");
    actions.className = "modal-actions";

    const cancel = document.createElement("button");
    cancel.type = "button";
    cancel.className = "tb-btn";
    cancel.textContent = "Cancel";
    cancel.addEventListener("click", closeModal);

    if (BYO_TURBO_C || hasByo) {
      const clearByo = document.createElement("button");
      clearByo.type = "button";
      clearByo.className = "tb-btn";
      clearByo.textContent = "Replace BYO Zip";
      clearByo.addEventListener("click", async () => {
        closeModal();
        await runner.clearByoBundleAndReload();
      });
      actions.appendChild(clearByo);
    }

    const confirm = document.createElement("button");
    confirm.type = "button";
    confirm.className = "tb-btn tb-btn-danger";
    confirm.textContent = "Reset C:\\WORK";
    confirm.addEventListener("click", async () => {
      closeModal();
      await runner.resetWorkspace();
      showToast("Workspace reset to default samples.");
    });

    actions.append(cancel, confirm);
    body.appendChild(actions);
  });
});

btnFullscreen.addEventListener("click", () => {
  btnFullscreen.blur();
  const isCurrentlyFs = document.fullscreenElement !== null;
  runner.setFullscreen(!isCurrentlyFs);
  focusEmulator();
});

// BYO / Fallback zip upload handlers
async function handleByoZip(file: File): Promise<void> {
  byoError.hidden = true;
  try {
    await runner.installByoZipAndBoot(file);
  } catch (err) {
    handleStatus({
      phase: BYO_TURBO_C ? "byo-required" : "missing-bundle",
      message: "Invalid Turbo C archive",
    });
    byoError.textContent = err instanceof Error ? err.message : String(err);
    byoError.hidden = false;
  }
}

btnRetryBundle.addEventListener("click", () => {
  btnRetryBundle.blur();
  void runner.boot();
});

byoZipInput.addEventListener("change", () => {
  const file = byoZipInput.files?.[0];
  if (file) void handleByoZip(file);
  byoZipInput.value = "";
});

byoDropzone.addEventListener("dragover", (e) => {
  e.preventDefault();
  byoDropzone.classList.add("drag-over");
});

byoDropzone.addEventListener("dragleave", () => {
  byoDropzone.classList.remove("drag-over");
});

byoDropzone.addEventListener("drop", (e) => {
  e.preventDefault();
  byoDropzone.classList.remove("drag-over");
  const file = e.dataTransfer?.files?.[0];
  if (file) void handleByoZip(file);
});

window.addEventListener("hashchange", async () => {
  if (!window.location.hash.startsWith("#share=") || !runner.isRunning()) return;
  try {
    const shared = await decodeShareHash(window.location.hash);
    if (shared) {
      await runner.writeWorkFile(shared.name, new TextEncoder().encode(shared.content));
      await runner.reloadIdeWithWorkspace();
      showToast(`Loaded shared file C:\\WORK\\${shared.name}`);
    }
  } catch (err) {
    showToast(err instanceof Error ? err.message : "Failed to load shared URL");
  }
});

void runner.boot();
