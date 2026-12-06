import type { CommandInterface } from "../types/js-dos";
import { DOS_KEY } from "./keyboard";

export interface VirtualKeyDef {
  label: string;
  code: number;
  kind?: "modifier" | "action";
  title?: string;
}

export const TOUCH_MOD_AND_NAV_ROWS: Array<{ rowClass: string; keys: VirtualKeyDef[] }> = [
  {
    rowClass: "touch-row touch-row-5",
    keys: [
      { label: "Ctrl", code: DOS_KEY.CTRL, kind: "modifier", title: "Sticky Ctrl" },
      { label: "Alt", code: DOS_KEY.ALT, kind: "modifier", title: "Sticky Alt" },
      { label: "Esc", code: DOS_KEY.ESC },
      { label: "Tab", code: DOS_KEY.TAB },
      { label: "Enter", code: DOS_KEY.ENTER },
    ],
  },
  {
    rowClass: "touch-row touch-row-4",
    keys: [
      { label: "←", code: DOS_KEY.LEFT, title: "Left arrow" },
      { label: "↑", code: DOS_KEY.UP, title: "Up arrow" },
      { label: "↓", code: DOS_KEY.DOWN, title: "Down arrow" },
      { label: "→", code: DOS_KEY.RIGHT, title: "Right arrow" },
    ],
  },
  {
    rowClass: "touch-row touch-row-5",
    keys: [
      { label: "F1", code: DOS_KEY.F1, title: "Help" },
      { label: "F2", code: DOS_KEY.F2, title: "Save" },
      { label: "F3", code: DOS_KEY.F3, title: "Open" },
      { label: "F4", code: DOS_KEY.F4, title: "Go to cursor" },
      { label: "F5", code: DOS_KEY.F5, title: "Zoom" },
    ],
  },
  {
    rowClass: "touch-row touch-row-5",
    keys: [
      { label: "F6", code: DOS_KEY.F6, title: "Next window" },
      { label: "F7", code: DOS_KEY.F7, title: "Trace into" },
      { label: "F8", code: DOS_KEY.F8, title: "Step over" },
      { label: "F9", code: DOS_KEY.F9, title: "Make / Compile" },
      { label: "F10", code: DOS_KEY.F10, title: "Menu bar" },
    ],
  },
];

/**
 * Renders the mobile / touch virtual key bar with sticky Alt/Ctrl modifiers
 * and F1-F10 in two 5-key rows, using square VGA-styled >=44px tap targets.
 */
export class TouchKeyBar {
  private container: HTMLElement;
  private getCi: () => CommandInterface | null;
  private stickyModifiers = new Set<number>();
  private modButtons = new Map<number, HTMLButtonElement>();

  constructor(container: HTMLElement, getCi: () => CommandInterface | null) {
    this.container = container;
    this.getCi = getCi;
    this.render();
  }

  private render(): void {
    this.container.innerHTML = "";
    this.modButtons.clear();

    const chordRow = document.createElement("div");
    chordRow.className = "touch-row touch-row-chords";
    const quickChords: Array<{ label: string; keys: number[]; title: string }> = [
      { label: "F9 Compile", keys: [DOS_KEY.F9], title: "Compile / Make (F9)" },
      { label: "Ctrl+F9 Run", keys: [DOS_KEY.CTRL, DOS_KEY.F9], title: "Run program (Ctrl+F9)" },
      { label: "Alt+F5 Screen", keys: [DOS_KEY.ALT, DOS_KEY.F5], title: "User screen (Alt+F5)" },
      { label: "Alt+F3 Close", keys: [DOS_KEY.ALT, DOS_KEY.F3], title: "Close window (Alt+F3)" },
      { label: "Alt+X Exit", keys: [DOS_KEY.ALT, 88], title: "Exit Turbo C (Alt+X)" },
    ];

    for (const chord of quickChords) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "key-btn key-btn-chord";
      btn.textContent = chord.label;
      btn.title = chord.title;
      btn.addEventListener("pointerdown", (e) => e.preventDefault());
      btn.addEventListener("click", () => {
        this.sendChord(chord.keys);
        btn.blur();
      });
      chordRow.appendChild(btn);
    }
    this.container.appendChild(chordRow);

    for (const row of TOUCH_MOD_AND_NAV_ROWS) {
      const rowEl = document.createElement("div");
      rowEl.className = row.rowClass;

      for (const def of row.keys) {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = def.kind === "modifier" ? "key-btn key-btn-mod" : "key-btn";
        btn.textContent = def.label;
        if (def.title) btn.title = def.title;
        btn.dataset.keycode = String(def.code);
        if (def.kind === "modifier") {
          btn.setAttribute("aria-pressed", "false");
        }

        btn.addEventListener("pointerdown", (e) => e.preventDefault());
        btn.addEventListener("click", () => {
          if (def.kind === "modifier") {
            this.toggleModifier(def.code);
          } else {
            this.tapKey(def.code);
          }
          btn.blur();
        });

        if (def.kind === "modifier") {
          this.modButtons.set(def.code, btn);
        }
        rowEl.appendChild(btn);
      }

      this.container.appendChild(rowEl);
    }
  }

  private toggleModifier(code: number): void {
    const btn = this.modButtons.get(code);
    if (this.stickyModifiers.has(code)) {
      this.stickyModifiers.delete(code);
      btn?.classList.remove("active");
      btn?.setAttribute("aria-pressed", "false");
      this.getCi()?.sendKeyEvent(code, false);
    } else {
      this.stickyModifiers.add(code);
      btn?.classList.add("active");
      btn?.setAttribute("aria-pressed", "true");
    }
  }

  private tapKey(code: number): void {
    const ci = this.getCi();
    if (!ci) return;

    const activeMods = Array.from(this.stickyModifiers);
    if (activeMods.length === 0) {
      ci.sendKeyEvent(code, true);
      window.setTimeout(() => ci.sendKeyEvent(code, false), 45);
      return;
    }

    for (const mod of activeMods) {
      ci.sendKeyEvent(mod, true);
    }

    window.setTimeout(() => {
      ci.sendKeyEvent(code, true);
      window.setTimeout(() => {
        ci.sendKeyEvent(code, false);
        window.setTimeout(() => {
          for (const mod of activeMods) {
            ci.sendKeyEvent(mod, false);
            this.stickyModifiers.delete(mod);
            const btn = this.modButtons.get(mod);
            btn?.classList.remove("active");
            btn?.setAttribute("aria-pressed", "false");
          }
        }, 16);
      }, 45);
    }, 16);
  }

  sendChord(codes: number[]): void {
    const ci = this.getCi();
    if (!ci || codes.length === 0) return;

    if (codes.length === 1) {
      ci.sendKeyEvent(codes[0], true);
      window.setTimeout(() => ci.sendKeyEvent(codes[0], false), 45);
      return;
    }

    const modifiers = codes.slice(0, -1);
    const primary = codes[codes.length - 1];

    for (const mod of modifiers) {
      ci.sendKeyEvent(mod, true);
    }
    window.setTimeout(() => {
      ci.sendKeyEvent(primary, true);
      window.setTimeout(() => {
        ci.sendKeyEvent(primary, false);
        window.setTimeout(() => {
          for (let i = modifiers.length - 1; i >= 0; i--) {
            ci.sendKeyEvent(modifiers[i], false);
          }
        }, 16);
      }, 45);
    }, 16);
  }
}
