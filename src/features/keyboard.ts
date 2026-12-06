import type { CommandInterface } from "../types/js-dos";

/**
 * GLFW / DOSBox key codes expected by js-dos `ci.sendKeyEvent` (verified in js-dos 8.5.4).
 */
export const DOS_KEY = {
  SPACE: 32,
  QUOTE: 39,
  COMMA: 44,
  MINUS: 45,
  PERIOD: 46,
  SLASH: 47,
  DIGIT_0: 48,
  DIGIT_1: 49,
  DIGIT_2: 50,
  DIGIT_3: 51,
  DIGIT_4: 52,
  DIGIT_5: 53,
  DIGIT_6: 54,
  DIGIT_7: 55,
  DIGIT_8: 56,
  DIGIT_9: 57,
  SEMICOLON: 59,
  EQUALS: 61,
  KEY_A: 65,
  KEY_Z: 90,
  LEFT_BRACKET: 91,
  BACKSLASH: 92,
  RIGHT_BRACKET: 93,
  GRAVE: 96,

  ESC: 256,
  ENTER: 257,
  TAB: 258,
  BACKSPACE: 259,
  INSERT: 260,
  DELETE: 261,
  RIGHT: 262,
  LEFT: 263,
  DOWN: 264,
  UP: 265,
  PAGE_UP: 266,
  PAGE_DOWN: 267,
  HOME: 268,
  END: 269,

  CAPS_LOCK: 280,
  SCROLL_LOCK: 281,
  NUM_LOCK: 282,
  PRINT_SCREEN: 283,
  PAUSE: 284,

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
  F11: 300,
  F12: 301,

  KP_0: 320,
  KP_1: 321,
  KP_2: 322,
  KP_3: 323,
  KP_4: 324,
  KP_5: 325,
  KP_6: 326,
  KP_7: 327,
  KP_8: 328,
  KP_9: 329,
  KP_PERIOD: 330,
  KP_DIVIDE: 331,
  KP_MULTIPLY: 332,
  KP_MINUS: 333,
  KP_PLUS: 334,
  KP_ENTER: 335,

  SHIFT: 340,
  CTRL: 341,
  ALT: 342,
  RIGHT_SHIFT: 344,
  RIGHT_CTRL: 345,
  RIGHT_ALT: 346,
  EXTRA_LT_GT: 348,
} as const;

export interface KeyInputLike {
  key: string;
  code: string;
  keyCode: number;
  location: number;
  shiftKey: boolean;
  ctrlKey: boolean;
  altKey: boolean;
  metaKey: boolean;
  repeat?: boolean;
}

export type ResolvedDosKeyAction =
  | { kind: "ignore"; releaseAll?: boolean }
  | { kind: "capslock" }
  | { kind: "numlock" }
  | { kind: "modifier"; dosKey: number }
  | {
      kind: "key";
      dosKey: number;
      /**
       * When boolean, guarantees the DOS Shift state matches before sending `dosKey`
       * (e.g. Shift+9 for `(`, unshifted `=` on layouts where `=` differs, or Playwright type).
       */
      forceShift?: boolean | null;
      /**
       * True when non-US Option+key produced an ASCII punctuation symbol (`[ ] { } \ | ~`),
       * so Alt must not be held in DOSBox while typing the symbol.
       */
      releaseAlt?: boolean;
      /**
       * True for A-Z letters so CapsLock XOR Shift is matched against `ev.key` case.
       */
      isLetter?: boolean;
      letterUpper?: boolean;
      /** Digit/dot produced by Numpad0-9/NumpadDecimal when OS NumLock is active (always true on Mac). */
      numpadDigitChar?: string;
    };

/** Printable non-letter US ASCII characters -> [dosKey, requiresShift]. */
const ASCII_PRINTABLE_MAP: Record<string, readonly [number, boolean]> = {
  " ": [DOS_KEY.SPACE, false],
  "!": [DOS_KEY.DIGIT_1, true],
  '"': [DOS_KEY.QUOTE, true],
  "#": [DOS_KEY.DIGIT_3, true],
  $: [DOS_KEY.DIGIT_4, true],
  "%": [DOS_KEY.DIGIT_5, true],
  "&": [DOS_KEY.DIGIT_7, true],
  "'": [DOS_KEY.QUOTE, false],
  "(": [DOS_KEY.DIGIT_9, true],
  ")": [DOS_KEY.DIGIT_0, true],
  "*": [DOS_KEY.DIGIT_8, true],
  "+": [DOS_KEY.EQUALS, true],
  ",": [DOS_KEY.COMMA, false],
  "-": [DOS_KEY.MINUS, false],
  ".": [DOS_KEY.PERIOD, false],
  "/": [DOS_KEY.SLASH, false],
  "0": [DOS_KEY.DIGIT_0, false],
  "1": [DOS_KEY.DIGIT_1, false],
  "2": [DOS_KEY.DIGIT_2, false],
  "3": [DOS_KEY.DIGIT_3, false],
  "4": [DOS_KEY.DIGIT_4, false],
  "5": [DOS_KEY.DIGIT_5, false],
  "6": [DOS_KEY.DIGIT_6, false],
  "7": [DOS_KEY.DIGIT_7, false],
  "8": [DOS_KEY.DIGIT_8, false],
  "9": [DOS_KEY.DIGIT_9, false],
  ":": [DOS_KEY.SEMICOLON, true],
  ";": [DOS_KEY.SEMICOLON, false],
  "<": [DOS_KEY.COMMA, true],
  "=": [DOS_KEY.EQUALS, false],
  ">": [DOS_KEY.PERIOD, true],
  "?": [DOS_KEY.SLASH, true],
  "@": [DOS_KEY.DIGIT_2, true],
  "[": [DOS_KEY.LEFT_BRACKET, false],
  "\\": [DOS_KEY.BACKSLASH, false],
  "]": [DOS_KEY.RIGHT_BRACKET, false],
  "^": [DOS_KEY.DIGIT_6, true],
  _: [DOS_KEY.MINUS, true],
  "`": [DOS_KEY.GRAVE, false],
  "{": [DOS_KEY.LEFT_BRACKET, true],
  "|": [DOS_KEY.BACKSLASH, true],
  "}": [DOS_KEY.RIGHT_BRACKET, true],
  "~": [DOS_KEY.GRAVE, true],
};

/** Physical DOM `KeyboardEvent.code` -> DOSBox key code. */
const CODE_TO_DOS_KEY: Record<string, number> = {
  Backspace: DOS_KEY.BACKSPACE,
  Tab: DOS_KEY.TAB,
  Enter: DOS_KEY.ENTER,
  Escape: DOS_KEY.ESC,
  Space: DOS_KEY.SPACE,
  PageUp: DOS_KEY.PAGE_UP,
  PageDown: DOS_KEY.PAGE_DOWN,
  End: DOS_KEY.END,
  Home: DOS_KEY.HOME,
  ArrowLeft: DOS_KEY.LEFT,
  ArrowUp: DOS_KEY.UP,
  ArrowRight: DOS_KEY.RIGHT,
  ArrowDown: DOS_KEY.DOWN,
  Insert: DOS_KEY.INSERT,
  Delete: DOS_KEY.DELETE,
  PrintScreen: DOS_KEY.PRINT_SCREEN,
  ScrollLock: DOS_KEY.SCROLL_LOCK,
  Pause: DOS_KEY.PAUSE,
  Minus: DOS_KEY.MINUS,
  Equal: DOS_KEY.EQUALS,
  BracketLeft: DOS_KEY.LEFT_BRACKET,
  BracketRight: DOS_KEY.RIGHT_BRACKET,
  Backslash: DOS_KEY.BACKSLASH,
  IntlBackslash: DOS_KEY.EXTRA_LT_GT,
  Semicolon: DOS_KEY.SEMICOLON,
  Quote: DOS_KEY.QUOTE,
  Backquote: DOS_KEY.GRAVE,
  Comma: DOS_KEY.COMMA,
  Period: DOS_KEY.PERIOD,
  Slash: DOS_KEY.SLASH,
  F1: DOS_KEY.F1,
  F2: DOS_KEY.F2,
  F3: DOS_KEY.F3,
  F4: DOS_KEY.F4,
  F5: DOS_KEY.F5,
  F6: DOS_KEY.F6,
  F7: DOS_KEY.F7,
  F8: DOS_KEY.F8,
  F9: DOS_KEY.F9,
  F10: DOS_KEY.F10,
  F11: DOS_KEY.F11,
  F12: DOS_KEY.F12,
};

for (let i = 0; i <= 9; i++) {
  CODE_TO_DOS_KEY[`Digit${i}`] = DOS_KEY.DIGIT_0 + i;
}
for (let i = 0; i < 26; i++) {
  const ch = String.fromCharCode(65 + i);
  CODE_TO_DOS_KEY[`Key${ch}`] = DOS_KEY.KEY_A + i;
}

const KEY_TO_NAV_DOS_KEY: Record<string, number> = {
  Backspace: DOS_KEY.BACKSPACE,
  Tab: DOS_KEY.TAB,
  Enter: DOS_KEY.ENTER,
  Escape: DOS_KEY.ESC,
  PageUp: DOS_KEY.PAGE_UP,
  PageDown: DOS_KEY.PAGE_DOWN,
  End: DOS_KEY.END,
  Home: DOS_KEY.HOME,
  ArrowLeft: DOS_KEY.LEFT,
  ArrowUp: DOS_KEY.UP,
  ArrowRight: DOS_KEY.RIGHT,
  ArrowDown: DOS_KEY.DOWN,
  Insert: DOS_KEY.INSERT,
  Delete: DOS_KEY.DELETE,
  F1: DOS_KEY.F1,
  F2: DOS_KEY.F2,
  F3: DOS_KEY.F3,
  F4: DOS_KEY.F4,
  F5: DOS_KEY.F5,
  F6: DOS_KEY.F6,
  F7: DOS_KEY.F7,
  F8: DOS_KEY.F8,
  F9: DOS_KEY.F9,
  F10: DOS_KEY.F10,
  F11: DOS_KEY.F11,
  F12: DOS_KEY.F12,
};

/** Safe legacy `keyCode` fallback when neither `code` nor `key` matched (NEVER 91/93/224/64). */
const SAFE_KEYCODE_FALLBACK: Record<number, number> = {
  8: DOS_KEY.BACKSPACE,
  9: DOS_KEY.TAB,
  13: DOS_KEY.ENTER,
  19: DOS_KEY.PAUSE,
  27: DOS_KEY.ESC,
  32: DOS_KEY.SPACE,
  33: DOS_KEY.PAGE_UP,
  34: DOS_KEY.PAGE_DOWN,
  35: DOS_KEY.END,
  36: DOS_KEY.HOME,
  37: DOS_KEY.LEFT,
  38: DOS_KEY.UP,
  39: DOS_KEY.RIGHT,
  40: DOS_KEY.DOWN,
  45: DOS_KEY.INSERT,
  46: DOS_KEY.DELETE,
  59: DOS_KEY.SEMICOLON, // Firefox ';'
  61: DOS_KEY.EQUALS, // Firefox '='
  106: DOS_KEY.KP_MULTIPLY,
  107: DOS_KEY.KP_PLUS,
  109: DOS_KEY.KP_MINUS,
  110: DOS_KEY.KP_PERIOD,
  111: DOS_KEY.KP_DIVIDE,
  145: DOS_KEY.SCROLL_LOCK,
  173: DOS_KEY.MINUS, // Firefox '-'
  186: DOS_KEY.SEMICOLON,
  187: DOS_KEY.EQUALS,
  188: DOS_KEY.COMMA,
  189: DOS_KEY.MINUS,
  190: DOS_KEY.PERIOD,
  191: DOS_KEY.SLASH,
  192: DOS_KEY.GRAVE,
  219: DOS_KEY.LEFT_BRACKET,
  220: DOS_KEY.BACKSLASH,
  221: DOS_KEY.RIGHT_BRACKET,
  222: DOS_KEY.QUOTE,
  226: DOS_KEY.EXTRA_LT_GT,
};

const OPTION_PUNCT_KEYS = new Set(["[", "]", "{", "}", "\\", "|", "~", "@", "^"]);

function isMetaOrSuperKey(ev: KeyInputLike): boolean {
  if (
    ev.code === "MetaLeft" ||
    ev.code === "MetaRight" ||
    ev.code === "OSLeft" ||
    ev.code === "OSRight" ||
    ev.code === "ContextMenu" ||
    ev.key === "Meta" ||
    ev.key === "OS" ||
    ev.key === "Super" ||
    ev.key === "ContextMenu"
  ) {
    return true;
  }
  // Chrome/Safari emit keyCode 91 (MetaLeft) and 93 (MetaRight) for Command on macOS;
  // Firefox emits 224. Guard against missing code/key while never blocking real '[' / ']'.
  if (
    (ev.keyCode === 91 || ev.keyCode === 93 || ev.keyCode === 224) &&
    ev.code !== "BracketLeft" &&
    ev.code !== "BracketRight" &&
    ev.key !== "[" &&
    ev.key !== "]"
  ) {
    return true;
  }
  return false;
}

/**
 * Pure cross-browser (Chrome/Brave/Safari/Firefox on macOS & PC) key resolver for DOSBox.
 * Fixes js-dos's Meta->`[`/`]` bug, missing CapsLock, missing Numpad +/-/./Enter/Equal,
 * Firefox `=` (`61`), macOS `Option+letter` shortcuts, and layout-aware punctuation.
 */
export function resolveDosKeyAction(ev: KeyInputLike): ResolvedDosKeyAction {
  if (isMetaOrSuperKey(ev) || ev.metaKey) {
    return { kind: "ignore", releaseAll: true };
  }

  if (ev.keyCode === 229 || ev.key === "Process" || ev.key === "Dead") {
    return { kind: "ignore" };
  }

  if (ev.code === "CapsLock" || ev.key === "CapsLock" || ev.keyCode === 20) {
    return { kind: "capslock" };
  }

  // Mac extended keyboards have "Clear" (keyCode 12) in the NumLock position; never toggle DOS NumLock off on Clear.
  if (ev.key === "Clear" || ev.keyCode === 12) {
    return { kind: "ignore" };
  }
  if (ev.code === "NumLock" || ev.key === "NumLock" || ev.keyCode === 144) {
    return { kind: "numlock" };
  }

  // Physical modifiers
  if (ev.code === "ShiftLeft" || ev.code === "ShiftRight" || ev.key === "Shift" || ev.keyCode === 16) {
    const isRight = ev.code === "ShiftRight" || ev.location === 2;
    return { kind: "modifier", dosKey: isRight ? DOS_KEY.RIGHT_SHIFT : DOS_KEY.SHIFT };
  }
  if (
    ev.code === "ControlLeft" ||
    ev.code === "ControlRight" ||
    ev.key === "Control" ||
    ev.keyCode === 17
  ) {
    const isRight = ev.code === "ControlRight" || ev.location === 2;
    return { kind: "modifier", dosKey: isRight ? DOS_KEY.RIGHT_CTRL : DOS_KEY.CTRL };
  }
  if (ev.code === "AltLeft" || ev.code === "AltRight" || ev.key === "Alt" || ev.keyCode === 18) {
    const isRight = ev.code === "AltRight" || ev.location === 2;
    return { kind: "modifier", dosKey: isRight ? DOS_KEY.RIGHT_ALT : DOS_KEY.ALT };
  }

  // Numeric keypad (location 3 or Numpad* code or keypad operator keyCodes)
  const isNumpad =
    ev.code.startsWith("Numpad") ||
    ev.location === 3 ||
    (ev.keyCode >= 96 && ev.keyCode <= 111);

  if (isNumpad) {
    if (ev.code === "NumpadEnter" || (ev.location === 3 && (ev.key === "Enter" || ev.keyCode === 13))) {
      return { kind: "key", dosKey: DOS_KEY.KP_ENTER };
    }
    if (ev.code === "NumpadEqual") {
      return { kind: "key", dosKey: DOS_KEY.EQUALS, forceShift: false };
    }
    if (ev.code === "NumpadAdd" || ev.keyCode === 107) {
      return { kind: "key", dosKey: DOS_KEY.KP_PLUS };
    }
    if (ev.code === "NumpadSubtract" || ev.keyCode === 109) {
      return { kind: "key", dosKey: DOS_KEY.KP_MINUS };
    }
    if (ev.code === "NumpadMultiply" || ev.keyCode === 106) {
      return { kind: "key", dosKey: DOS_KEY.KP_MULTIPLY };
    }
    if (ev.code === "NumpadDivide" || ev.keyCode === 111) {
      return { kind: "key", dosKey: DOS_KEY.KP_DIVIDE };
    }
    if (ev.code === "NumpadDecimal" || ev.keyCode === 110) {
      if (ev.key === "Delete") {
        return { kind: "key", dosKey: DOS_KEY.DELETE };
      }
      return { kind: "key", dosKey: DOS_KEY.KP_PERIOD, numpadDigitChar: "." };
    }
    // Numpad0-9: inspect `ev.key` so Mac/NumLock-on types digits and NumLock-off acts as navigation.
    if (ev.key >= "0" && ev.key <= "9") {
      return {
        kind: "key",
        dosKey: DOS_KEY.KP_0 + Number(ev.key),
        numpadDigitChar: ev.key,
      };
    }
    if (ev.key && KEY_TO_NAV_DOS_KEY[ev.key] !== undefined) {
      return { kind: "key", dosKey: KEY_TO_NAV_DOS_KEY[ev.key] };
    }
    const kpDigitMatch = /^Numpad([0-9])$/.exec(ev.code);
    if (kpDigitMatch) {
      const d = kpDigitMatch[1];
      return {
        kind: "key",
        dosKey: DOS_KEY.KP_0 + Number(d),
        numpadDigitChar: d,
      };
    }
    if (ev.keyCode >= 96 && ev.keyCode <= 105) {
      const d = String(ev.keyCode - 96);
      return {
        kind: "key",
        dosKey: DOS_KEY.KP_0 + Number(d),
        numpadDigitChar: d,
      };
    }
  }

  // Navigation, editing & function keys (check `ev.key` first so Mac Fn+Arrows always work even if `code` varies)
  if (ev.key && KEY_TO_NAV_DOS_KEY[ev.key] !== undefined) {
    return { kind: "key", dosKey: KEY_TO_NAV_DOS_KEY[ev.key] };
  }
  if (
    ev.code &&
    (ev.code === "Backspace" ||
      ev.code === "Delete" ||
      ev.code === "Insert" ||
      ev.code === "Enter" ||
      ev.code === "Tab" ||
      ev.code === "Escape" ||
      ev.code === "Home" ||
      ev.code === "End" ||
      ev.code === "PageUp" ||
      ev.code === "PageDown" ||
      ev.code.startsWith("Arrow") ||
      /^F([1-9]|1[0-2])$/.test(ev.code) ||
      ev.code === "PrintScreen" ||
      ev.code === "ScrollLock" ||
      ev.code === "Pause")
  ) {
    return { kind: "key", dosKey: CODE_TO_DOS_KEY[ev.code] };
  }

  // Shortcut chords (`Ctrl+*`, `Alt+*`): use physical `code` so macOS Option+F ("ƒ") still sends Alt+F.
  if (ev.ctrlKey || ev.altKey) {
    if (ev.altKey && !ev.ctrlKey && OPTION_PUNCT_KEYS.has(ev.key)) {
      const punct = ASCII_PRINTABLE_MAP[ev.key];
      if (punct) {
        return { kind: "key", dosKey: punct[0], forceShift: punct[1], releaseAlt: true };
      }
    }
    if (ev.code && CODE_TO_DOS_KEY[ev.code] !== undefined) {
      return { kind: "key", dosKey: CODE_TO_DOS_KEY[ev.code] };
    }
    if (ev.keyCode >= 65 && ev.keyCode <= 90) {
      return { kind: "key", dosKey: ev.keyCode };
    }
    if (ev.keyCode >= 48 && ev.keyCode <= 57) {
      return { kind: "key", dosKey: ev.keyCode };
    }
    if (SAFE_KEYCODE_FALLBACK[ev.keyCode] !== undefined) {
      return { kind: "key", dosKey: SAFE_KEYCODE_FALLBACK[ev.keyCode] };
    }
    return { kind: "ignore" };
  }

  // Normal typing (`!ctrlKey && !altKey && !metaKey`)
  if (ev.key && /^[a-zA-Z]$/.test(ev.key)) {
    const ch = ev.key;
    return {
      kind: "key",
      dosKey: ch.toUpperCase().charCodeAt(0),
      isLetter: true,
      letterUpper: ch >= "A" && ch <= "Z",
    };
  }

  if (ev.key && ASCII_PRINTABLE_MAP[ev.key] !== undefined) {
    const [dosKey, needsShift] = ASCII_PRINTABLE_MAP[ev.key];
    return { kind: "key", dosKey, forceShift: needsShift };
  }

  if (ev.code && CODE_TO_DOS_KEY[ev.code] !== undefined) {
    return { kind: "key", dosKey: CODE_TO_DOS_KEY[ev.code] };
  }

  if (ev.keyCode >= 65 && ev.keyCode <= 90) {
    return { kind: "key", dosKey: ev.keyCode, isLetter: true };
  }
  if (ev.keyCode >= 48 && ev.keyCode <= 57) {
    return { kind: "key", dosKey: ev.keyCode };
  }
  if (SAFE_KEYCODE_FALLBACK[ev.keyCode] !== undefined) {
    return { kind: "key", dosKey: SAFE_KEYCODE_FALLBACK[ev.keyCode] };
  }

  return { kind: "ignore" };
}

interface ActiveKeyPress {
  dosKey: number;
  syntheticShiftAdded?: boolean;
  suppressedShifts?: number[];
  suppressedAlts?: number[];
}

/**
 * Capture-phase keyboard router replacing js-dos's buggy `domToKeyCode` listener.
 * Routes keys to DOSBox only when the emulator stage has focus (or body fallback),
 * leaves topbar/dialog/footer keyboard navigation untouched, and blocks js-dos's
 * window bubble listener via `stopImmediatePropagation()`.
 */
export class DosKeyboardController {
  private getCi: () => CommandInterface | null;
  private isEmulatorActive: () => boolean;
  private onUserInput: () => void;

  private pressedDosKeys = new Set<number>();
  private activeByEventId = new Map<string, ActiveKeyPress>();
  private syntheticShiftHolders = new Set<string>();
  private dosCapsLock = false;
  private dosNumLock = false;
  private pulseTimers = new Set<number>();

  constructor(options: {
    getCi: () => CommandInterface | null;
    isEmulatorActive: () => boolean;
    onUserInput: () => void;
  }) {
    this.getCi = options.getCi;
    this.isEmulatorActive = options.isEmulatorActive;
    this.onUserInput = options.onUserInput;
  }

  resetSessionState(): void {
    this.pressedDosKeys.clear();
    this.activeByEventId.clear();
    this.syntheticShiftHolders.clear();
    this.dosCapsLock = false;
    this.dosNumLock = false;
    for (const t of this.pulseTimers) {
      window.clearTimeout(t);
    }
    this.pulseTimers.clear();
  }

  releaseAllKeys(): void {
    const ci = this.getCi();
    for (const code of Array.from(this.pressedDosKeys)) {
      ci?.sendKeyEvent(code, false);
    }
    this.pressedDosKeys.clear();
    this.activeByEventId.clear();
    this.syntheticShiftHolders.clear();
  }

  private setDosKey(ci: CommandInterface, code: number, pressed: boolean): void {
    if (pressed) {
      this.pressedDosKeys.add(code);
      ci.sendKeyEvent(code, true);
    } else {
      this.pressedDosKeys.delete(code);
      ci.sendKeyEvent(code, false);
    }
  }

  private pulseDosKey(ci: CommandInterface, code: number): void {
    ci.sendKeyEvent(code, true);
    this.pressedDosKeys.add(code);
    const timer = window.setTimeout(() => {
      this.pulseTimers.delete(timer);
      this.pressedDosKeys.delete(code);
      this.getCi()?.sendKeyEvent(code, false);
    }, 35);
    this.pulseTimers.add(timer);
  }

  private syncExternalModifiers(ci: CommandInterface, ev: KeyboardEvent): void {
    if (!ev.ctrlKey) {
      if (this.pressedDosKeys.has(DOS_KEY.CTRL)) this.setDosKey(ci, DOS_KEY.CTRL, false);
      if (this.pressedDosKeys.has(DOS_KEY.RIGHT_CTRL)) this.setDosKey(ci, DOS_KEY.RIGHT_CTRL, false);
    }
    if (!ev.altKey) {
      if (this.pressedDosKeys.has(DOS_KEY.ALT)) this.setDosKey(ci, DOS_KEY.ALT, false);
      if (this.pressedDosKeys.has(DOS_KEY.RIGHT_ALT)) this.setDosKey(ci, DOS_KEY.RIGHT_ALT, false);
    }
    if (!ev.shiftKey) {
      if (this.pressedDosKeys.has(DOS_KEY.SHIFT)) this.setDosKey(ci, DOS_KEY.SHIFT, false);
      if (this.pressedDosKeys.has(DOS_KEY.RIGHT_SHIFT)) this.setDosKey(ci, DOS_KEY.RIGHT_SHIFT, false);
    }
  }

  private eventId(ev: KeyboardEvent): string {
    return ev.code || `${ev.key}:${ev.location}`;
  }

  handleKeyDown(ev: KeyboardEvent): void {
    const ci = this.getCi();
    if (!ci || !this.isEmulatorActive()) return;

    const action = resolveDosKeyAction(ev);
    if (action.kind === "ignore") {
      if (action.releaseAll) {
        this.releaseAllKeys();
      }
      // Always block js-dos's bubble listener so Meta (keyCode 91/93) never types '[' / ']'.
      ev.stopImmediatePropagation();
      return;
    }

    this.onUserInput();
    ev.stopImmediatePropagation();
    ev.preventDefault();

    if (action.kind === "capslock") {
      const osCaps = ev.getModifierState?.("CapsLock");
      if (typeof osCaps === "boolean") {
        if (osCaps !== this.dosCapsLock) {
          this.dosCapsLock = osCaps;
          this.pulseDosKey(ci, DOS_KEY.CAPS_LOCK);
        }
      } else if (!ev.repeat) {
        this.dosCapsLock = !this.dosCapsLock;
        this.pulseDosKey(ci, DOS_KEY.CAPS_LOCK);
      }
      return;
    }

    if (action.kind === "numlock") {
      if (!ev.repeat) {
        this.dosNumLock = !this.dosNumLock;
        this.pulseDosKey(ci, DOS_KEY.NUM_LOCK);
      }
      return;
    }

    if (action.kind === "modifier") {
      this.setDosKey(ci, action.dosKey, true);
      this.activeByEventId.set(this.eventId(ev), { dosKey: action.dosKey });
      return;
    }

    this.syncExternalModifiers(ci, ev);

    // Keep CapsLock synced when entering letters if toggled while tab was unfocused
    if (action.isLetter) {
      const osCaps = ev.getModifierState?.("CapsLock");
      if (typeof osCaps === "boolean" && osCaps !== this.dosCapsLock) {
        this.dosCapsLock = osCaps;
        ci.sendKeyEvent(DOS_KEY.CAPS_LOCK, true);
        ci.sendKeyEvent(DOS_KEY.CAPS_LOCK, false);
      }
    }

    // Ensure physical Shift state matches `ev.shiftKey` if Shift was held before focus entered stage
    if (ev.shiftKey && !this.pressedDosKeys.has(DOS_KEY.SHIFT) && !this.pressedDosKeys.has(DOS_KEY.RIGHT_SHIFT)) {
      this.setDosKey(ci, DOS_KEY.SHIFT, true);
    }

    const evId = this.eventId(ev);
    const prevActive = this.activeByEventId.get(evId);
    let targetDosKey = action.dosKey;
    let forceShift = action.forceShift ?? null;

    // Match letter Shift state to (desiredCase XOR dosCapsLock) so Playwright `keyboard.type("Z")`,
    // real Shift+Key, and CapsLock all produce exact expected case.
    if (action.isLetter && action.letterUpper !== undefined) {
      forceShift = action.letterUpper !== this.dosCapsLock;
    }

    // Numpad digit/dot: if DOS NumLock is off or Shift is held (macOS), route via main digit/dot key with unshifted state.
    if (action.numpadDigitChar !== undefined) {
      if (!this.dosNumLock || ev.shiftKey) {
        targetDosKey =
          action.numpadDigitChar === "."
            ? DOS_KEY.PERIOD
            : DOS_KEY.DIGIT_0 + Number(action.numpadDigitChar);
        forceShift = false;
      }
    }

    const activePress: ActiveKeyPress = { dosKey: targetDosKey };

    if (action.releaseAlt) {
      const suppressedAlts: number[] = [];
      for (const altKey of [DOS_KEY.ALT, DOS_KEY.RIGHT_ALT]) {
        if (this.pressedDosKeys.has(altKey)) {
          this.setDosKey(ci, altKey, false);
          suppressedAlts.push(altKey);
        }
      }
      if (suppressedAlts.length > 0) activePress.suppressedAlts = suppressedAlts;
    }

    if (forceShift === true) {
      this.syntheticShiftHolders.add(evId);
      if (!this.pressedDosKeys.has(DOS_KEY.SHIFT) && !this.pressedDosKeys.has(DOS_KEY.RIGHT_SHIFT)) {
        this.setDosKey(ci, DOS_KEY.SHIFT, true);
      }
      activePress.syntheticShiftAdded = true;
    } else if (forceShift === false) {
      this.syntheticShiftHolders.delete(evId);
      const suppressedShifts: number[] = [];
      for (const shiftKey of [DOS_KEY.SHIFT, DOS_KEY.RIGHT_SHIFT]) {
        if (this.pressedDosKeys.has(shiftKey)) {
          this.setDosKey(ci, shiftKey, false);
          suppressedShifts.push(shiftKey);
        }
      }
      if (suppressedShifts.length > 0) activePress.suppressedShifts = suppressedShifts;
    } else {
      this.syntheticShiftHolders.delete(evId);
    }

    if (prevActive && prevActive.dosKey !== targetDosKey) {
      this.setDosKey(ci, prevActive.dosKey, false);
    }

    this.activeByEventId.set(evId, activePress);
    this.setDosKey(ci, targetDosKey, true);
  }

  handleKeyUp(ev: KeyboardEvent): void {
    const ci = this.getCi();
    if (!ci || !this.isEmulatorActive()) return;

    const action = resolveDosKeyAction(ev);
    if (action.kind === "ignore") {
      if (action.releaseAll) {
        this.releaseAllKeys();
      }
      ev.stopImmediatePropagation();
      return;
    }

    ev.stopImmediatePropagation();
    ev.preventDefault();

    // macOS Chrome/Safari emits ONLY `keyup` (no `keydown`) when turning CapsLock OFF.
    if (action.kind === "capslock") {
      const osCaps = ev.getModifierState?.("CapsLock");
      if (typeof osCaps === "boolean" && osCaps !== this.dosCapsLock) {
        this.dosCapsLock = osCaps;
        this.pulseDosKey(ci, DOS_KEY.CAPS_LOCK);
      }
      return;
    }

    if (action.kind === "numlock") {
      return;
    }

    const evId = this.eventId(ev);
    const activePress = this.activeByEventId.get(evId);
    if (activePress) {
      this.activeByEventId.delete(evId);
      this.syntheticShiftHolders.delete(evId);
      this.setDosKey(ci, activePress.dosKey, false);

      if (activePress.syntheticShiftAdded && !ev.shiftKey && this.syntheticShiftHolders.size === 0) {
        this.setDosKey(ci, DOS_KEY.SHIFT, false);
      }
      if (activePress.suppressedShifts && ev.shiftKey) {
        for (const s of activePress.suppressedShifts) {
          this.setDosKey(ci, s, true);
        }
      }
      if (activePress.suppressedAlts && ev.altKey) {
        for (const a of activePress.suppressedAlts) {
          this.setDosKey(ci, a, true);
        }
      }
      return;
    }

    if (action.kind === "modifier") {
      this.setDosKey(ci, action.dosKey, false);
    } else if (action.kind === "key") {
      this.setDosKey(ci, action.dosKey, false);
    }
  }
}
