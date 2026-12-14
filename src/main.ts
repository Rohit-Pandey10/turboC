import "./style.css";
import { ACTIVE_PROFILE } from "./config";
import { TurboCRunner, type RunnerStatus, type WorkFileEntry } from "./emulator/runner";
import { downloadAllSourceFilesZip, downloadSingleWorkFile } from "./features/file-transfer";
import { DosKeyboardController } from "./features/keyboard";
import { buildShareUrl, decodeShareHash } from "./features/share";
import { TouchKeyBar } from "./features/touch-keys";
import {
  ALLOWED_UPLOAD_EXTS,
  MAX_SHARE_DECODED_BYTES,
  MAX_SHARE_HASH_BYTES,
  MAX_UPLOAD_FILE_BYTES,
  MAX_WORK_FILES,
  MAX_WORK_TOTAL_BYTES,
  pickNonCollidingDosName,
} from "../shared/security-limits.mjs";

const HINT_STORAGE_KEY = "turboc_shortcut_hint_dismissed_v1";
const PROGRESS_BAR_WIDTH = 32;

function byId<T extends HTMLElement>(id: string): T {
  const el = document.getElementById(id);
  if (!el) throw new Error(`Missing required element #${id}`);
  return el as T;
}

function queryRequired<T extends HTMLElement>(root: ParentNode, selector: string): T {
  const el = root.querySelector<T>(selector);
  if (!el) throw new Error(`Missing required element ${selector}`);
  return el;
}

function readLocalStorageFlag(key: string): string | null {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

function writeLocalStorageFlag(key: string, val: string): void {
  try {
    window.localStorage.setItem(key, val);
  } catch {
    // Ignore storage failures in private browsing / sandboxed contexts
  }
}

function setCommandLabel(
  btn: HTMLButtonElement,
  prefix: string,
  hotkeyChar: string,
  suffix: string
): void {
  btn.textContent = "";
  if (prefix) btn.append(document.createTextNode(prefix));
  const hk = document.createElement("span");
  hk.className = "hk";
  hk.textContent = hotkeyChar;
  btn.append(hk);
  if (suffix) btn.append(document.createTextNode(suffix));
}

function renderAsciiProgressBar(percent: number): string {
  const clamped = Math.max(0, Math.min(100, Math.round(percent)));
  const filled = Math.round((clamped / 100) * PROGRESS_BAR_WIDTH);
  const empty = Math.max(0, PROGRESS_BAR_WIDTH - filled);
  return `[${"█".repeat(filled)}${"░".repeat(empty)}] ${String(clamped).padStart(3, " ")}%`;
}

const appShell = byId<HTMLDivElement>("app");
const brandLabel = byId<HTMLSpanElement>("brand-label");
const stageArea = queryRequired<HTMLElement>(appShell, ".stage-area");
const crtSlot = queryRequired<HTMLDivElement>(appShell, ".dos-monitor-wrap");
const crtFrame = byId<HTMLDivElement>("dos-monitor");
const dosStage = byId<HTMLDivElement>("dos-stage");

const pausedOverlay = byId<HTMLDivElement>("paused-overlay");
const btnResumePause = byId<HTMLButtonElement>("btn-resume-pause");

const sharedBanner = byId<HTMLDivElement>("shared-banner");
const sharedBannerText = byId<HTMLParagraphElement>("shared-banner-text");
const btnCloseShared = byId<HTMLButtonElement>("btn-close-shared");
const btnDismissShared = byId<HTMLButtonElement>("btn-dismiss-shared");

const stuckBanner = byId<HTMLDivElement>("stuck-banner");
const btnStuckRestart = byId<HTMLButtonElement>("btn-stuck-restart");
const btnDismissStuck = byId<HTMLButtonElement>("btn-dismiss-stuck");
const btnStuckDismiss = byId<HTMLButtonElement>("btn-stuck-dismiss");

const persistBanner = byId<HTMLDivElement>("persist-banner");
const persistBannerText = byId<HTMLParagraphElement>("persist-banner-text");
const btnClosePersist = byId<HTMLButtonElement>("btn-close-persist");
const btnDismissPersist = byId<HTMLButtonElement>("btn-dismiss-persist");

const retroLoader = byId<HTMLElement>("retro-loader");
const loaderMessage = byId<HTMLParagraphElement>("loader-message");
const loaderBar = byId<HTMLParagraphElement>("loader-bar");
const loaderDetail = byId<HTMLParagraphElement>("loader-detail");

const bootErrorScreen = byId<HTMLElement>("boot-error-screen");
const bootErrorMessage = byId<HTMLParagraphElement>("boot-error-message");
const bootErrorDetail = byId<HTMLParagraphElement>("boot-error-detail");
const btnRetryBoot = byId<HTMLButtonElement>("btn-retry-boot");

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
const btnStopRestart = byId<HTMLButtonElement>("btn-stop-restart");
const btnReset = byId<HTMLButtonElement>("btn-reset");
const btnAspect = byId<HTMLButtonElement>("btn-aspect");
const btnFullscreen = byId<HTMLButtonElement>("btn-fullscreen");
const btnMute = byId<HTMLButtonElement>("btn-mute");
const btnLimits = byId<HTMLButtonElement>("btn-limits");
const btnKeys = byId<HTMLButtonElement>("btn-keys");

const topbarButtons: HTMLButtonElement[] = [
  btnUpload,
  btnDownload,
  btnShare,
  btnSync,
  btnStopRestart,
  btnReset,
  btnAspect,
  btnFullscreen,
  btnMute,
  btnLimits,
  btnKeys,
];

const touchBar = byId<HTMLDivElement>("touch-bar");
const footerTip = byId<HTMLDivElement>("footer-tip");
const footerMain = byId<HTMLDivElement>("footer-main");
const toastEl = byId<HTMLDivElement>("toast");
const toastTitle = byId<HTMLSpanElement>("toast-title");
const toastBody = byId<HTMLDivElement>("toast-body");

const modalBackdrop = byId<HTMLDivElement>("modal-backdrop");
const modalCard = queryRequired<HTMLDivElement>(modalBackdrop, ".modal-card");
const modalTitle = byId<HTMLHeadingElement>("modal-title");
const modalBody = byId<HTMLDivElement>("modal-body");
const modalClose = byId<HTMLButtonElement>("modal-close");

brandLabel.textContent = ACTIVE_PROFILE.label.toUpperCase();

let toastTimer: number | null = null;
function showToast(msg: string, ms = 3600, isError = false): void {
  toastTitle.textContent = isError ? "Error" : "Notice";
  toastEl.classList.toggle("is-error", isError);
  toastBody.textContent = msg;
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
  btnStopRestart.disabled = !enabled;
  btnReset.disabled = !enabled;
}

setEmulatorActionButtonsEnabled(false);

function isFullscreenActive(): boolean {
  return document.fullscreenElement !== null || appShell.classList.contains("app-fullscreen");
}

function updateCrtFrameSize(): void {
  if (isFullscreenActive() || crtFrame.classList.contains("fill-stage")) {
    crtFrame.style.width = "";
    crtFrame.style.height = "";
    return;
  }
  const rect = stageArea.getBoundingClientRect();
  let availW = rect.width;
  let availH = rect.height;
  if (availW < 4 || availH < 3) {
    const slotRect = crtSlot.getBoundingClientRect();
    availW = slotRect.width;
    availH = slotRect.height;
  }
  if (availW < 4 || availH < 3) {
    crtFrame.style.width = "";
    crtFrame.style.height = "";
    return;
  }
  const unit = Math.floor(Math.min(availW / 4, availH / 3));
  if (unit > 0) {
    crtFrame.style.width = `${unit * 4}px`;
    crtFrame.style.height = `${unit * 3}px`;
  } else {
    crtFrame.style.width = "";
    crtFrame.style.height = "";
  }
}

const crtResizeObserver = new ResizeObserver(() => updateCrtFrameSize());
crtResizeObserver.observe(stageArea);
crtResizeObserver.observe(crtSlot);
window.addEventListener("resize", updateCrtFrameSize);
void document.fonts?.ready.then(() => updateCrtFrameSize());
updateCrtFrameSize();

let layoutVerifyTimer: number | null = null;
function scheduleCrtVisibilityCheck(): void {
  if (layoutVerifyTimer !== null) {
    window.clearTimeout(layoutVerifyTimer);
  }
  layoutVerifyTimer = window.setTimeout(() => {
    layoutVerifyTimer = null;
    if (appShell.dataset.status !== "running") return;
    updateCrtFrameSize();
    const frameRect = crtFrame.getBoundingClientRect();
    const canvas = dosStage.querySelector("canvas");
    const canvasRect = canvas?.getBoundingClientRect();
    const frameDisplay = window.getComputedStyle(crtFrame).display;
    const slotDisplay = window.getComputedStyle(crtSlot).display;
    if (frameRect.width < 10 || frameRect.height < 10) {
      // Fall back to natural full stage sizing if explicit pixel calculation stayed collapsed.
      crtFrame.style.width = "100%";
      crtFrame.style.height = "100%";
    }
    const afterRect = crtFrame.getBoundingClientRect();
    const afterCanvasRect = canvas?.getBoundingClientRect();
    if (
      afterRect.width < 10 ||
      afterRect.height < 10 ||
      !canvas ||
      !afterCanvasRect ||
      afterCanvasRect.width < 10 ||
      afterCanvasRect.height < 10
    ) {
      appShell.dataset.status = "error";
      bootErrorScreen.hidden = false;
      setEmulatorActionButtonsEnabled(false);
      bootErrorMessage.textContent = "Emulator viewport collapsed to 0x0.";
      bootErrorDetail.textContent =
        `slot(${slotDisplay}) frame(${frameDisplay}): ${Math.round(afterRect.width)}x${Math.round(afterRect.height)}, ` +
        `canvas: ${afterCanvasRect ? `${Math.round(afterCanvasRect.width)}x${Math.round(afterCanvasRect.height)}` : "missing"} ` +
        `(initial ${Math.round(frameRect.width)}x${Math.round(frameRect.height)} / ` +
        `${canvasRect ? `${Math.round(canvasRect.width)}x${Math.round(canvasRect.height)}` : "none"}).`;
      btnRetryBoot.focus({ preventScroll: true });
    }
  }, 600);
}

function handleStatus(status: RunnerStatus): void {
  if (status.phase !== "running" && layoutVerifyTimer !== null) {
    window.clearTimeout(layoutVerifyTimer);
    layoutVerifyTimer = null;
  }
  if (status.phase === "loading") {
    appShell.dataset.status = "loading";
    retroLoader.hidden = false;
    bootErrorScreen.hidden = true;
    byoScreen.hidden = true;
    loaderMessage.textContent = status.message;
    loaderDetail.textContent = status.detail ?? "";
    const pct = Math.max(5, Math.min(100, status.percent ?? 10));
    loaderBar.textContent = renderAsciiProgressBar(pct);
    loaderBar.setAttribute("aria-valuenow", String(pct));
    setEmulatorActionButtonsEnabled(false);
    return;
  }

  if (status.phase === "byo-required" || status.phase === "missing-bundle") {
    appShell.dataset.status = "byo";
    retroLoader.hidden = true;
    bootErrorScreen.hidden = true;
    byoScreen.hidden = false;
    byoError.hidden = true;
    setEmulatorActionButtonsEnabled(false);

    if (status.phase === "byo-required") {
      byoTitle.textContent = `Load Your ${ACTIVE_PROFILE.label} Archive`;
      byoDesc.textContent =
        `BYO_TURBO_C mode is enabled. Drop your local ${ACTIVE_PROFILE.label} .zip below. ` +
        `It is stored locally in IndexedDB and never sent to a server.`;
      bundleRetryRow.hidden = true;
      return;
    }

    byoTitle.textContent = `Could Not Load ${ACTIVE_PROFILE.label} Bundle`;
    byoDesc.textContent =
      (status.detail ? `${status.detail} ` : `Failed to fetch or verify ${ACTIVE_PROFILE.bundleUrl}. `) +
      `Click Retry Loading Bundle below, or load a local .zip archive.`;
    bundleRetryRow.hidden = false;
    return;
  }

  if (status.phase === "running") {
    appShell.dataset.status = "running";
    retroLoader.hidden = true;
    bootErrorScreen.hidden = true;
    byoScreen.hidden = true;
    setEmulatorActionButtonsEnabled(true);
    updateCrtFrameSize();
    window.requestAnimationFrame(updateCrtFrameSize);
    scheduleCrtVisibilityCheck();
    focusEmulator();
    return;
  }

  if (status.phase === "error") {
    appShell.dataset.status = "error";
    retroLoader.hidden = true;
    byoScreen.hidden = true;
    bootErrorScreen.hidden = false;
    bootErrorMessage.textContent = status.message;
    bootErrorDetail.textContent = status.detail ?? "Check browser console for details.";
    setEmulatorActionButtonsEnabled(false);
    btnRetryBoot.focus({ preventScroll: true });
  }
}

let keyboardController: DosKeyboardController;

const runner = new TurboCRunner(dosStage, {
  fullscreenEl: appShell,
  onStatus: handleStatus,
  onSessionReset: () => {
    keyboardController?.resetSessionState();
  },
  onFullscreenChange: (isFs) => {
    appShell.classList.toggle("app-fullscreen", isFs);
    btnFullscreen.setAttribute("aria-pressed", String(isFs));
    if (isFs) {
      setCommandLabel(btnFullscreen, "", "E", "xit Fullscreen");
    } else {
      setCommandLabel(btnFullscreen, "", "F", "ullscreen");
    }
    updateCrtFrameSize();
    window.requestAnimationFrame(updateCrtFrameSize);
    focusEmulator();
  },
  onAutoPauseChange: (paused) => {
    pausedOverlay.hidden = !paused;
    if (paused) keyboardController?.releaseAllKeys();
  },
  onStuckChange: (stuck) => {
    stuckBanner.hidden = !stuck;
  },
  onPersistenceNotice: (notice) => {
    if (notice) {
      persistBannerText.textContent = notice;
      persistBanner.hidden = false;
    } else {
      persistBanner.hidden = true;
    }
  },
  onSharedFileLoaded: (dosName) => {
    sharedBannerText.textContent =
      `Opened C:\\WORK\\${dosName} - This code came from a shared link. Review it before running.`;
    sharedBanner.hidden = false;
  },
  onShareWarning: (warning) => {
    showToast(warning, 5000, true);
  },
});

function isStageFocusEligible(): boolean {
  const active = document.activeElement;
  if (!active || active === document.body || active === document.documentElement) {
    return true;
  }
  return active === dosStage || dosStage.contains(active);
}

keyboardController = new DosKeyboardController({
  getCi: () => runner.getCommandInterface(),
  isEmulatorActive: () =>
    runner.isRunning() &&
    modalBackdrop.hidden &&
    pausedOverlay.hidden &&
    isStageFocusEligible(),
  onUserInput: () => runner.noteUserInput(),
});

const touchKeyBar = new TouchKeyBar(touchBar, () => {
  runner.noteUserInput();
  return runner.getCommandInterface();
});
void touchKeyBar;

const isTouchDevice =
  window.matchMedia("(pointer: coarse)").matches || navigator.maxTouchPoints > 0;

function setTouchBarVisible(visible: boolean): void {
  touchBar.hidden = !visible;
  appShell.classList.toggle("touch-open", visible);
  window.requestAnimationFrame(updateCrtFrameSize);
}

setTouchBarVisible(isTouchDevice);

btnMute.addEventListener("click", (e) => {
  const nextMuted = !runner.getMuted();
  runner.setMuted(nextMuted);
  btnMute.setAttribute("aria-pressed", String(nextMuted));
  if (nextMuted) {
    setCommandLabel(btnMute, "", "U", "nmute");
  } else {
    setCommandLabel(btnMute, "", "M", "ute");
  }
  if (e.detail > 0) {
    btnMute.blur();
    focusEmulator();
  }
});

btnResumePause.addEventListener("click", () => {
  runner.resumeFromAutoPause();
  focusEmulator();
});

function dismissSharedBanner(): void {
  sharedBanner.hidden = true;
  focusEmulator();
}
btnCloseShared.addEventListener("click", dismissSharedBanner);
btnDismissShared.addEventListener("click", dismissSharedBanner);

function dismissStuckBanner(): void {
  stuckBanner.hidden = true;
  focusEmulator();
}
btnDismissStuck.addEventListener("click", dismissStuckBanner);
btnStuckDismiss.addEventListener("click", dismissStuckBanner);

function dismissPersistBanner(): void {
  persistBanner.hidden = true;
  focusEmulator();
}
btnClosePersist.addEventListener("click", dismissPersistBanner);
btnDismissPersist.addEventListener("click", dismissPersistBanner);

btnStuckRestart.addEventListener("click", async () => {
  btnStuckRestart.blur();
  stuckBanner.hidden = true;
  await runner.stopAndRestart();
  showToast("Emulator restarted.");
});

// Single first-visit tip shown inside the bottom line for ~8s
let tipTimer: number | null = null;
function dismissBottomTip(): void {
  if (tipTimer !== null) {
    window.clearTimeout(tipTimer);
    tipTimer = null;
  }
  window.removeEventListener("keydown", dismissBottomTip, true);
  window.removeEventListener("pointerdown", dismissBottomTip, true);
  footerTip.hidden = true;
  footerMain.hidden = false;
  writeLocalStorageFlag(HINT_STORAGE_KEY, "1");
}

if (readLocalStorageFlag(HINT_STORAGE_KEY) !== "1") {
  footerTip.hidden = false;
  footerMain.hidden = true;
  tipTimer = window.setTimeout(dismissBottomTip, 8000);
  window.addEventListener("keydown", dismissBottomTip, { capture: true, once: true });
  window.addEventListener("pointerdown", dismissBottomTip, { capture: true, once: true });
}

// Modal dialog state & keyboard handling (Enter = OK, Esc = cancel, Tab cycles)
let activeModalCancel: (() => void) | null = null;
let lastFocusedBeforeModal: HTMLElement | null = null;

function getModalFocusables(): HTMLElement[] {
  const candidates = Array.from(
    modalCard.querySelectorAll<HTMLElement>(
      "button:not(:disabled), input:not([hidden]):not(:disabled), a[href], [tabindex]:not([tabindex='-1'])"
    )
  );
  return candidates.filter((el) => !el.hidden && el.offsetParent !== null);
}

function openModal(
  title: string,
  render: (body: HTMLElement) => void,
  onCancel?: () => void
): void {
  lastFocusedBeforeModal =
    document.activeElement instanceof HTMLElement ? document.activeElement : null;
  activeModalCancel = onCancel ?? null;
  keyboardController.releaseAllKeys();
  modalTitle.textContent = title;
  modalBody.innerHTML = "";
  render(modalBody);
  modalBackdrop.hidden = false;
  runner.setModalPaused(true);

  const okBtn = modalBody.querySelector<HTMLElement>("[data-modal-ok]");
  if (okBtn) {
    okBtn.focus({ preventScroll: true });
  } else {
    const focusables = getModalFocusables().filter((el) => el !== modalClose);
    (focusables[0] ?? modalClose).focus({ preventScroll: true });
  }
}

function closeModal(): void {
  if (modalBackdrop.hidden) return;
  modalBackdrop.hidden = true;
  modalBody.innerHTML = "";
  activeModalCancel = null;
  runner.setModalPaused(false);
  if (
    lastFocusedBeforeModal &&
    lastFocusedBeforeModal.isConnected &&
    topbarButtons.includes(lastFocusedBeforeModal as HTMLButtonElement)
  ) {
    lastFocusedBeforeModal.focus({ preventScroll: true });
  } else {
    focusEmulator();
  }
  lastFocusedBeforeModal = null;
}

function cancelActiveModal(): void {
  if (activeModalCancel) {
    const cb = activeModalCancel;
    activeModalCancel = null;
    cb();
    return;
  }
  closeModal();
}

modalClose.addEventListener("click", cancelActiveModal);
modalBackdrop.addEventListener("click", (e) => {
  if (e.target === modalBackdrop) cancelActiveModal();
});

// Top bar keyboard-only navigation (Tab + ArrowLeft/ArrowRight + Home/End + Escape)
function moveTopbarFocus(current: HTMLButtonElement, delta: number): void {
  const enabled = topbarButtons.filter((b) => !b.disabled);
  const idx = enabled.indexOf(current);
  if (idx === -1 || enabled.length === 0) return;
  const next = enabled[(idx + delta + enabled.length) % enabled.length];
  next.focus();
}

for (const btn of topbarButtons) {
  btn.addEventListener("keydown", (e) => {
    if (e.key === "ArrowRight") {
      e.preventDefault();
      moveTopbarFocus(btn, 1);
    } else if (e.key === "ArrowLeft") {
      e.preventDefault();
      moveTopbarFocus(btn, -1);
    } else if (e.key === "Home") {
      e.preventDefault();
      topbarButtons.find((b) => !b.disabled)?.focus();
    } else if (e.key === "End") {
      e.preventDefault();
      [...topbarButtons].reverse().find((b) => !b.disabled)?.focus();
    } else if (e.key === "Escape") {
      e.preventDefault();
      focusEmulator();
    }
  });
}

// Capture-phase keyboard routing (isolates UI/modals from js-dos & fixes macOS keys)
window.addEventListener(
  "keydown",
  (e) => {
    if (
      e.key === "Escape" &&
      e.shiftKey &&
      document.fullscreenElement === null &&
      appShell.classList.contains("app-fullscreen")
    ) {
      e.preventDefault();
      e.stopImmediatePropagation();
      runner.setFullscreen(false);
      return;
    }

    if (!modalBackdrop.hidden) {
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopImmediatePropagation();
        cancelActiveModal();
        return;
      }
      if (e.key === "Tab") {
        const focusables = getModalFocusables();
        if (focusables.length === 0) {
          e.preventDefault();
          e.stopImmediatePropagation();
          return;
        }
        const active = document.activeElement as HTMLElement | null;
        const idx = active ? focusables.indexOf(active) : -1;
        e.preventDefault();
        e.stopImmediatePropagation();
        const nextIdx = e.shiftKey
          ? (idx <= 0 ? focusables.length - 1 : idx - 1)
          : (idx === -1 || idx >= focusables.length - 1 ? 0 : idx + 1);
        focusables[nextIdx].focus();
        return;
      }
      if (e.key === "Enter") {
        const active = document.activeElement;
        if (!(active instanceof HTMLButtonElement) && !(active instanceof HTMLAnchorElement)) {
          const okBtn = modalBody.querySelector<HTMLButtonElement>("[data-modal-ok]");
          if (okBtn && !okBtn.disabled) {
            e.preventDefault();
            e.stopImmediatePropagation();
            okBtn.click();
          }
        }
      }
      return;
    }

    const active = document.activeElement;
    if (
      active instanceof HTMLInputElement ||
      active instanceof HTMLTextAreaElement ||
      active instanceof HTMLSelectElement
    ) {
      return;
    }

    // Floating alert dialogs: Esc dismisses cleanly
    if (
      active instanceof HTMLElement &&
      (sharedBanner.contains(active) || stuckBanner.contains(active) || persistBanner.contains(active))
    ) {
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopImmediatePropagation();
        if (sharedBanner.contains(active)) dismissSharedBanner();
        else if (stuckBanner.contains(active)) dismissStuckBanner();
        else dismissPersistBanner();
      }
      return;
    }

    if (!isStageFocusEligible()) {
      return;
    }

    keyboardController.handleKeyDown(e);
  },
  { capture: true }
);

window.addEventListener(
  "keyup",
  (e) => {
    if (!modalBackdrop.hidden) {
      return;
    }

    const active = document.activeElement;
    if (
      active instanceof HTMLInputElement ||
      active instanceof HTMLTextAreaElement ||
      active instanceof HTMLSelectElement ||
      !isStageFocusEligible()
    ) {
      return;
    }

    keyboardController.handleKeyUp(e);
  },
  { capture: true }
);

// Prevent js-dos's window bubble listener from capturing keys meant for UI controls / modals.
function blockJsDosBubbleForUi(e: KeyboardEvent): void {
  const active = document.activeElement;
  if (
    !modalBackdrop.hidden ||
    active instanceof HTMLInputElement ||
    active instanceof HTMLTextAreaElement ||
    active instanceof HTMLSelectElement ||
    !isStageFocusEligible()
  ) {
    e.stopPropagation();
  }
}

document.addEventListener("keydown", blockJsDosBubbleForUi);
document.addEventListener("keyup", blockJsDosBubbleForUi);

window.addEventListener("blur", () => {
  keyboardController.releaseAllKeys();
});

document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "hidden") {
    keyboardController.releaseAllKeys();
  }
});

dosStage.addEventListener("pointerdown", () => {
  runner.noteUserInput();
});

function createDosButton(label: string, isOk = false): HTMLButtonElement {
  const btn = document.createElement("button");
  btn.type = "button";
  btn.className = "dos-btn";
  btn.textContent = label;
  if (isOk) btn.setAttribute("data-modal-ok", "1");
  return btn;
}

function promptOverwriteChoice(
  dosName: string,
  alternativeName: string
): Promise<"overwrite" | "rename" | "cancel"> {
  return new Promise((resolve) => {
    let settled = false;
    const finish = (choice: "overwrite" | "rename" | "cancel") => {
      if (settled) return;
      settled = true;
      closeModal();
      resolve(choice);
    };

    openModal(
      "File Exists",
      (body) => {
        const p = document.createElement("p");
        p.className = "dos-copy";
        p.textContent = `C:\\WORK\\${dosName} already exists. Replace it, save under ${alternativeName}, or cancel?`;
        body.appendChild(p);

        const actions = document.createElement("div");
        actions.className = "modal-actions";

        const cancelBtn = createDosButton("Cancel");
        cancelBtn.addEventListener("click", () => finish("cancel"));

        const renameBtn = createDosButton(`Save as ${alternativeName}`, true);
        renameBtn.addEventListener("click", () => finish("rename"));

        const overwriteBtn = createDosButton("Overwrite");
        overwriteBtn.addEventListener("click", () => finish("overwrite"));

        actions.append(cancelBtn, renameBtn, overwriteBtn);
        body.appendChild(actions);
      },
      () => finish("cancel")
    );
  });
}

// Upload .c/.cpp/.h/.txt files into C:\WORK with validation and collision prompts
async function uploadFilesIntoWorkspace(fileList: FileList | File[]): Promise<void> {
  const files = Array.from(fileList);
  if (files.length === 0) return;

  const uploadedNames: string[] = [];
  for (const file of files) {
    try {
      const bytes = new Uint8Array(await file.arrayBuffer());
      const check = await runner.checkUploadCandidate(file.name, bytes.byteLength);

      let targetName = check.dosName;
      let allowOverwrite = false;

      if (check.needsOverwriteConfirm) {
        const choice = await promptOverwriteChoice(check.dosName, check.suggestedAlternative);
        if (choice === "cancel") continue;
        if (choice === "rename") targetName = check.suggestedAlternative;
        if (choice === "overwrite") allowOverwrite = true;
      }

      const { dosName, renamed } = await runner.writeWorkFile(
        targetName,
        bytes,
        allowOverwrite
      );
      uploadedNames.push(renamed ? `${dosName} (from ${file.name})` : dosName);
    } catch (err) {
      showToast(err instanceof Error ? err.message : `Rejected ${file.name}`, 5000, true);
    }
  }

  if (uploadedNames.length > 0) {
    showToast(
      `Uploaded ${uploadedNames.join(", ")} to C:\\WORK. Use Sync if F3 does not list it.`,
      5000
    );
  }
  focusEmulator();
}

btnUpload.addEventListener("click", (e) => {
  if (e.detail > 0) btnUpload.blur();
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
btnDownload.addEventListener("click", async (e) => {
  if (e.detail > 0) btnDownload.blur();
  try {
    await runner.saveWorkspace();
    const files = await runner.listWorkFiles();
    openModal("Download from C:\\WORK", (body) => {
      if (files.length === 0) {
        const empty = document.createElement("p");
        empty.className = "dos-copy";
        empty.textContent = "No files found in C:\\WORK. Press F2 in Turbo C to save a file.";
        body.appendChild(empty);

        const actions = document.createElement("div");
        actions.className = "modal-actions";
        const okBtn = createDosButton("OK", true);
        okBtn.addEventListener("click", closeModal);
        actions.appendChild(okBtn);
        body.appendChild(actions);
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

        const dlBtn = createDosButton("Download");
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

      const allBtn = createDosButton("Download All (.zip)");
      allBtn.addEventListener("click", async () => {
        try {
          const count = await downloadAllSourceFilesZip(runner, files);
          showToast(`Downloaded ${count} file(s) in turboc-work.zip`);
        } catch (err) {
          showToast(err instanceof Error ? err.message : "Download failed", 5000, true);
        }
      });

      const okBtn = createDosButton("OK", true);
      okBtn.addEventListener("click", closeModal);

      actions.append(allBtn, okBtn);
      body.appendChild(actions);
    });
  } catch (err) {
    showToast(err instanceof Error ? err.message : "Failed to list C:\\WORK files", 5000, true);
  }
});

// Share a file from C:\WORK via compressed URL hash
btnShare.addEventListener("click", async (e) => {
  if (e.detail > 0) btnShare.blur();
  try {
    await runner.saveWorkspace();
    const files: WorkFileEntry[] = (await runner.listWorkFiles()).filter((f) => f.isSource);

    openModal("Share Source File", (body) => {
      if (files.length === 0) {
        const empty = document.createElement("p");
        empty.className = "dos-copy";
        empty.textContent = "Save a .C or .CPP file in C:\\WORK (F2) before sharing.";
        body.appendChild(empty);

        const actions = document.createElement("div");
        actions.className = "modal-actions";
        const okBtn = createDosButton("OK", true);
        okBtn.addEventListener("click", closeModal);
        actions.appendChild(okBtn);
        body.appendChild(actions);
        return;
      }

      const intro = document.createElement("p");
      intro.className = "dos-copy";
      intro.textContent =
        "Pick a file from C:\\WORK to encode into a #share= URL (press F2 first to save editor changes).";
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

        const shareBtn = createDosButton("Copy Link");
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

      const actions = document.createElement("div");
      actions.className = "modal-actions";
      const okBtn = createDosButton("OK", true);
      okBtn.addEventListener("click", closeModal);
      actions.appendChild(okBtn);

      body.append(list, warningBox, urlBox, actions);
    });
  } catch (err) {
    showToast(err instanceof Error ? err.message : "Failed to prepare share link", 5000, true);
  }
});

btnSync.addEventListener("click", async (e) => {
  if (e.detail > 0) btnSync.blur();
  await runner.reloadIdeWithWorkspace();
  showToast("Workspace synced and IDE reloaded.");
});

// Restart confirmation dialog
btnStopRestart.addEventListener("click", (e) => {
  if (e.detail > 0) btnStopRestart.blur();
  openModal("Restart IDE", (body) => {
    const p = document.createElement("p");
    p.className = "dos-copy";
    p.textContent =
      "Stop the emulator worker and reboot Turbo C++? Unsaved editor edits will be lost; saved files in C:\\WORK persist.";
    body.appendChild(p);

    const actions = document.createElement("div");
    actions.className = "modal-actions";

    const cancel = createDosButton("Cancel");
    cancel.addEventListener("click", closeModal);

    const confirm = createDosButton("OK", true);
    confirm.addEventListener("click", async () => {
      closeModal();
      await runner.stopAndRestart();
      showToast("IDE restarted.");
    });

    actions.append(cancel, confirm);
    body.appendChild(actions);
  });
});

btnReset.addEventListener("click", (e) => {
  if (e.detail > 0) btnReset.blur();
  openModal("Reset Workspace", (body) => {
    const p = document.createElement("p");
    p.className = "dos-copy";
    p.textContent =
      "This clears saved C:\\WORK changes in IndexedDB, restores Turbo C++ 1.01, and resets C:\\WORK to default samples. Continue?";
    body.appendChild(p);

    const actions = document.createElement("div");
    actions.className = "modal-actions";

    const cancel = createDosButton("Cancel");
    cancel.addEventListener("click", closeModal);

    const confirm = createDosButton("Reset C:\\WORK", true);
    confirm.addEventListener("click", async () => {
      closeModal();
      await runner.resetWorkspace();
      showToast("Workspace reset to default samples.");
    });

    actions.append(cancel, confirm);
    body.appendChild(actions);
  });
});

btnLimits.addEventListener("click", (e) => {
  if (e.detail > 0) btnLimits.blur();
  openModal("Limits", (body) => {
    const folder = document.createElement("div");
    folder.className = "dos-kv-row";
    folder.textContent = `Working folder: C:\\${ACTIVE_PROFILE.workDir}`;
    body.appendChild(folder);

    const list = document.createElement("ul");
    list.className = "limits-list";

    const items = [
      "Client-only execution: C/C++ code compiles and runs locally in your browser DOSBox WebAssembly worker - nothing is sent to a server.",
      `Allowed uploads: ${ALLOWED_UPLOAD_EXTS.join(", ")} (DOS 8.3 uppercase, max ${Math.round(MAX_UPLOAD_FILE_BYTES / 1024)} KB per file).`,
      `Workspace quota: max ${MAX_WORK_FILES} files and ${Math.round(MAX_WORK_TOTAL_BYTES / (1024 * 1024))} MB total in C:\\WORK. Only C:\\WORK persists in IndexedDB; C:\\TC restores clean from bundle.`,
      `Share links: max ${Math.round(MAX_SHARE_HASH_BYTES / 1024)} KB encoded hash (${Math.round(MAX_SHARE_DECODED_BYTES / 1024)} KB decoded). Shared code opens in editor only and never auto-runs.`,
      "Runaway programs: use Restart in the menu bar anytime to stop DOSBox and reboot Turbo C++.",
    ];

    for (const text of items) {
      const li = document.createElement("li");
      li.textContent = text;
      list.appendChild(li);
    }
    body.appendChild(list);

    const actions = document.createElement("div");
    actions.className = "modal-actions";
    const okBtn = createDosButton("OK", true);
    okBtn.addEventListener("click", closeModal);
    actions.appendChild(okBtn);
    body.appendChild(actions);
  });
});

btnKeys.addEventListener("click", (e) => {
  if (e.detail > 0) btnKeys.blur();
  openModal("Keys", (body) => {
    const list = document.createElement("ul");
    list.className = "keys-list";

    const items = [
      "F1 Help | F2 Save | F3 Open | F5 Zoom | F6 Next window",
      "F9 Compile / Make | Ctrl+F9 Run | Alt+F5 User screen",
      "Alt+F3 Close window | Alt+X Exit | F10 Menu bar",
      "Shift+Arrows Select | Ctrl+Ins Copy | Shift+Ins Paste | Shift+Del Cut",
      "Browser-reserved keys outside Fullscreen (Ctrl+W, Ctrl+T, Ctrl+N, Alt+F4, Cmd+*) cannot be intercepted - use Fullscreen or the on-screen key bar.",
    ];

    for (const text of items) {
      const li = document.createElement("li");
      li.textContent = text;
      list.appendChild(li);
    }
    body.appendChild(list);

    const actions = document.createElement("div");
    actions.className = "modal-actions";

    const toggleBarBtn = createDosButton(
      touchBar.hidden ? "Show On-Screen Keys" : "Hide On-Screen Keys"
    );
    toggleBarBtn.id = "btn-toggle-touchbar";
    toggleBarBtn.addEventListener("click", () => {
      const nextVisible = touchBar.hidden;
      setTouchBarVisible(nextVisible);
      toggleBarBtn.textContent = nextVisible ? "Hide On-Screen Keys" : "Show On-Screen Keys";
    });

    const okBtn = createDosButton("OK", true);
    okBtn.addEventListener("click", closeModal);

    actions.append(toggleBarBtn, okBtn);
    body.appendChild(actions);
  });
});

btnAspect.addEventListener("click", (e) => {
  const isFit = crtFrame.classList.toggle("fill-stage");
  btnAspect.setAttribute("aria-pressed", String(isFit));
  if (isFit) {
    setCommandLabel(btnAspect, "", "4", ":3");
  } else {
    setCommandLabel(btnAspect, "F", "i", "t");
  }
  updateCrtFrameSize();
  if (e.detail > 0) {
    btnAspect.blur();
    focusEmulator();
  }
});

btnFullscreen.addEventListener("click", (e) => {
  if (e.detail > 0) btnFullscreen.blur();
  const isCurrentlyFs =
    document.fullscreenElement !== null || appShell.classList.contains("app-fullscreen");
  runner.setFullscreen(!isCurrentlyFs);
  if (e.detail > 0) focusEmulator();
});

btnRetryBundle.addEventListener("click", () => {
  btnRetryBundle.blur();
  void runner.boot();
});

btnRetryBoot.addEventListener("click", () => {
  btnRetryBoot.blur();
  void runner.boot();
});

async function handleByoZip(file: File): Promise<void> {
  byoError.hidden = true;
  try {
    await runner.installByoZipAndBoot(file);
  } catch (err) {
    byoError.textContent = err instanceof Error ? err.message : String(err);
    byoError.hidden = false;
  }
}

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
    if (!shared) return;
    const existing = await runner.listWorkFiles();
    const safeName = pickNonCollidingDosName(
      shared.name,
      existing.map((f) => f.name)
    );
    await runner.writeWorkFile(safeName, new TextEncoder().encode(shared.content), false);
    await runner.reloadIdeWithWorkspace();
    sharedBannerText.textContent =
      `Opened C:\\WORK\\${safeName} - This code came from a shared link. Review it before running.`;
    sharedBanner.hidden = false;
  } catch (err) {
    showToast(err instanceof Error ? err.message : "Failed to load shared URL", 5000, true);
  }
});

void runner.boot();
