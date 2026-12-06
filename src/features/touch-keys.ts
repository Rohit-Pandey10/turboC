import type { CommandInterface } from "../types/js-dos";

/**
 * GLFW / DOSBox key codes expected by js-dos `ci.sendKeyEvent` (verified in js-dos 8.5.4).
 */
export const DOS_KEY = {
  ESC: 256,
  ENTER: 257,
  TAB: 258,
  BACKSPACE: 259,
  RIGHT: 262,
  LEFT: 263,
  DOWN: 264,
  UP: 265,
  F1: 290,
  F2: 291,
  F3: 292,
  F4: 293,
  F5: 294,
  F6: 295,
  F7: 296,
  F8: 297,
  F9: 298,
  F10: 299,
  SHIFT: 340,
  CTRL: 341,
  ALT: 342,
} as const;

export interface VirtualKeyDef {
  label: string;
  code: number;
  kind?: "modifier" | "action";
  title?: string;
}

export const TOUCH_KEY_ROWS: VirtualKeyDef[][] = [
  [
    { label: "Ctrl", code: DOS_KEY.CTRL, kind: "modifier", title: "Sticky Ctrl" },
    { label: "Alt", code: DOS_KEY.ALT, kind: "modifier", title: "Sticky Alt" },
    { label: "Esc", code: DOS_KEY.ESC },
    { label: "Tab", code: DOS_KEY.TAB },
    { label: "Enter", code: DOS_KEY.ENTER },
    { label: "←", code: DOS_KEY.LEFT },
    { label: "↑", code: DOS_KEY.UP },
    { label: "↓", code: DOS_KEY.DOWN },
    { label: "→", code: DOS_KEY.RIGHT },
  ],
  [
    { label: "F1", code: DOS_KEY.F1, title: "Help" },
    { label: "F2", code: DOS_KEY.F2, title: "Save" },
    { label: "F3", code: DOS_KEY.F3, title: "Open" },
    { label: "F4", code: DOS_KEY.F4, title: "Go to cursor" },
    { label: "F5", code: DOS_KEY.F5, title: "Zoom" },
    { label: "F6", code: DOS_KEY.F6, title: "Next window" },
    { label: "F7", code: DOS_KEY.F7, title: "Trace into" },
    { label: "F8", code: DOS_KEY.F8, title: "Step over" },
    { label: "F9", code: DOS_KEY.F9, title: "Make / Compile" },
    { label: "F10", code: DOS_KEY.F10, title: "Menu bar" },
  ],
];

/**
 * Renders the mobile / touch virtual key bar with sticky Alt/Ctrl modifiers
 * so chords like Ctrl+F9 (Run) and Alt+F5 (User Screen) work reliably on touchscreens
 * and also provide a fallback for browser-reserved keys on desktop.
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

    // Quick-combo strip for the most frequent Turbo C chords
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

    for (const row of TOUCH_KEY_ROWS) {
      const rowEl = document.createElement("div");
      rowEl.className = "touch-row";

      for (const def of row) {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = def.kind === "modifier" ? "key-btn key-btn-mod" : "key-btn";
        btn.textContent = def.label;
        if (def.title) btn.title = def.title;
        btn.dataset.keycode = String(def.code);

        // Prevent button from stealing focus from the emulator stage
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
      this.getCi()?.sendKeyEvent(code, false);
    } else {
      this.stickyModifiers.add(code);
      btn?.classList.add("active");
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

    // Stagger modifier press -> key press -> key release -> modifier release
    // so DOSBox INT 9h sees the modifier flags active when the key arrives.
    window.setTimeout(() => {
      ci.sendKeyEvent(code, true);
      window.setTimeout(() => {
        ci.sendKeyEvent(code, false);
        window.setTimeout(() => {
          for (const mod of activeMods) {
            ci.sendKeyEvent(mod, false);
            this.stickyModifiers.delete(mod);
            this.modButtons.get(mod)?.classList.remove("active");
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
