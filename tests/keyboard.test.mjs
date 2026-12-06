import assert from "node:assert/strict";
import test from "node:test";
import { DOS_KEY, resolveDosKeyAction } from "../src/features/keyboard.ts";

function ev(overrides) {
  return {
    key: "",
    code: "",
    keyCode: 0,
    location: 0,
    shiftKey: false,
    ctrlKey: false,
    altKey: false,
    metaKey: false,
    repeat: false,
    ...overrides,
  };
}

test("Meta / Command keys on macOS Chrome/Safari/Brave/Firefox never map to [ or ]", () => {
  assert.deepEqual(
    resolveDosKeyAction(ev({ key: "Meta", code: "MetaLeft", keyCode: 91, location: 1, metaKey: true })),
    { kind: "ignore", releaseAll: true }
  );
  assert.deepEqual(
    resolveDosKeyAction(ev({ key: "Meta", code: "MetaRight", keyCode: 93, location: 2, metaKey: true })),
    { kind: "ignore", releaseAll: true }
  );
  assert.deepEqual(
    resolveDosKeyAction(ev({ key: "Meta", code: "OSLeft", keyCode: 224, location: 1, metaKey: true })),
    { kind: "ignore", releaseAll: true }
  );
  // Cmd+S / Cmd+C / Cmd+W must be ignored so browser handles them and editor receives nothing
  assert.deepEqual(
    resolveDosKeyAction(ev({ key: "s", code: "KeyS", keyCode: 83, metaKey: true })),
    { kind: "ignore", releaseAll: true }
  );
  // Missing code/key fallback still blocks 91/93 when not BracketLeft/BracketRight
  assert.deepEqual(
    resolveDosKeyAction(ev({ key: "", code: "", keyCode: 91 })),
    { kind: "ignore", releaseAll: true }
  );
});

test("Brackets, braces, parens, quotes, semicolon, slashes, and angle brackets resolve accurately", () => {
  assert.deepEqual(
    resolveDosKeyAction(ev({ key: "[", code: "BracketLeft", keyCode: 219 })),
    { kind: "key", dosKey: DOS_KEY.LEFT_BRACKET, forceShift: false }
  );
  assert.deepEqual(
    resolveDosKeyAction(ev({ key: "]", code: "BracketRight", keyCode: 221 })),
    { kind: "key", dosKey: DOS_KEY.RIGHT_BRACKET, forceShift: false }
  );
  assert.deepEqual(
    resolveDosKeyAction(ev({ key: "{", code: "BracketLeft", keyCode: 219, shiftKey: true })),
    { kind: "key", dosKey: DOS_KEY.LEFT_BRACKET, forceShift: true }
  );
  assert.deepEqual(
    resolveDosKeyAction(ev({ key: "}", code: "BracketRight", keyCode: 221, shiftKey: true })),
    { kind: "key", dosKey: DOS_KEY.RIGHT_BRACKET, forceShift: true }
  );
  assert.deepEqual(
    resolveDosKeyAction(ev({ key: "(", code: "Digit9", keyCode: 57, shiftKey: true })),
    { kind: "key", dosKey: DOS_KEY.DIGIT_9, forceShift: true }
  );
  assert.deepEqual(
    resolveDosKeyAction(ev({ key: ")", code: "Digit0", keyCode: 48, shiftKey: true })),
    { kind: "key", dosKey: DOS_KEY.DIGIT_0, forceShift: true }
  );
  assert.deepEqual(
    resolveDosKeyAction(ev({ key: ";", code: "Semicolon", keyCode: 59 })), // Firefox keyCode 59
    { kind: "key", dosKey: DOS_KEY.SEMICOLON, forceShift: false }
  );
  assert.deepEqual(
    resolveDosKeyAction(ev({ key: '"', code: "Quote", keyCode: 222, shiftKey: true })),
    { kind: "key", dosKey: DOS_KEY.QUOTE, forceShift: true }
  );
  assert.deepEqual(
    resolveDosKeyAction(ev({ key: "'", code: "Quote", keyCode: 222 })),
    { kind: "key", dosKey: DOS_KEY.QUOTE, forceShift: false }
  );
  assert.deepEqual(
    resolveDosKeyAction(ev({ key: "\\", code: "Backslash", keyCode: 220 })),
    { kind: "key", dosKey: DOS_KEY.BACKSLASH, forceShift: false }
  );
  assert.deepEqual(
    resolveDosKeyAction(ev({ key: "|", code: "Backslash", keyCode: 220, shiftKey: true })),
    { kind: "key", dosKey: DOS_KEY.BACKSLASH, forceShift: true }
  );
  assert.deepEqual(
    resolveDosKeyAction(ev({ key: "<", code: "Comma", keyCode: 188, shiftKey: true })),
    { kind: "key", dosKey: DOS_KEY.COMMA, forceShift: true }
  );
  assert.deepEqual(
    resolveDosKeyAction(ev({ key: ">", code: "Period", keyCode: 190, shiftKey: true })),
    { kind: "key", dosKey: DOS_KEY.PERIOD, forceShift: true }
  );
  // Firefox '=' (keyCode 61)
  assert.deepEqual(
    resolveDosKeyAction(ev({ key: "=", code: "Equal", keyCode: 61 })),
    { kind: "key", dosKey: DOS_KEY.EQUALS, forceShift: false }
  );
});

test("Editing, navigation, CapsLock, and Mac Option+letter shortcuts resolve accurately", () => {
  assert.deepEqual(
    resolveDosKeyAction(ev({ key: "Backspace", code: "Backspace", keyCode: 8 })),
    { kind: "key", dosKey: DOS_KEY.BACKSPACE }
  );
  // Fn+Backspace on Mac
  assert.deepEqual(
    resolveDosKeyAction(ev({ key: "Delete", code: "Delete", keyCode: 46 })),
    { kind: "key", dosKey: DOS_KEY.DELETE }
  );
  assert.deepEqual(
    resolveDosKeyAction(ev({ key: "Enter", code: "Enter", keyCode: 13 })),
    { kind: "key", dosKey: DOS_KEY.ENTER }
  );
  assert.deepEqual(
    resolveDosKeyAction(ev({ key: "Home", code: "Home", keyCode: 36 })),
    { kind: "key", dosKey: DOS_KEY.HOME }
  );
  assert.deepEqual(
    resolveDosKeyAction(ev({ key: "End", code: "End", keyCode: 35 })),
    { kind: "key", dosKey: DOS_KEY.END }
  );
  assert.deepEqual(
    resolveDosKeyAction(ev({ key: "PageUp", code: "PageUp", keyCode: 33 })),
    { kind: "key", dosKey: DOS_KEY.PAGE_UP }
  );
  assert.deepEqual(
    resolveDosKeyAction(ev({ key: "PageDown", code: "PageDown", keyCode: 34 })),
    { kind: "key", dosKey: DOS_KEY.PAGE_DOWN }
  );
  assert.deepEqual(
    resolveDosKeyAction(ev({ key: "Tab", code: "Tab", keyCode: 9 })),
    { kind: "key", dosKey: DOS_KEY.TAB }
  );
  assert.deepEqual(
    resolveDosKeyAction(ev({ key: "CapsLock", code: "CapsLock", keyCode: 20 })),
    { kind: "capslock" }
  );
  assert.deepEqual(
    resolveDosKeyAction(ev({ key: "Z", code: "KeyZ", keyCode: 90 })),
    { kind: "key", dosKey: 90, isLetter: true, letterUpper: true }
  );
  assert.deepEqual(
    resolveDosKeyAction(ev({ key: "a", code: "KeyA", keyCode: 65 })),
    { kind: "key", dosKey: 65, isLetter: true, letterUpper: false }
  );
  // Mac Option+F emits e.key="ƒ", e.code="KeyF" -> must still resolve to KeyF for Alt+F
  assert.deepEqual(
    resolveDosKeyAction(ev({ key: "ƒ", code: "KeyF", keyCode: 70, altKey: true })),
    { kind: "key", dosKey: 70 }
  );
  // Non-US Mac Option+5="[", Option+8="{", Option+7="|" release Alt cleanly
  assert.deepEqual(
    resolveDosKeyAction(ev({ key: "[", code: "Digit5", keyCode: 53, altKey: true })),
    { kind: "key", dosKey: DOS_KEY.LEFT_BRACKET, forceShift: false, releaseAlt: true }
  );
});

test("Numeric keypad operators, Enter, Equal, digits, nav, and Mac Clear resolve accurately", () => {
  assert.deepEqual(
    resolveDosKeyAction(ev({ key: "+", code: "NumpadAdd", keyCode: 107, location: 3 })),
    { kind: "key", dosKey: DOS_KEY.KP_PLUS }
  );
  assert.deepEqual(
    resolveDosKeyAction(ev({ key: "-", code: "NumpadSubtract", keyCode: 109, location: 3 })),
    { kind: "key", dosKey: DOS_KEY.KP_MINUS }
  );
  assert.deepEqual(
    resolveDosKeyAction(ev({ key: "*", code: "NumpadMultiply", keyCode: 106, location: 3 })),
    { kind: "key", dosKey: DOS_KEY.KP_MULTIPLY }
  );
  assert.deepEqual(
    resolveDosKeyAction(ev({ key: "/", code: "NumpadDivide", keyCode: 111, location: 3 })),
    { kind: "key", dosKey: DOS_KEY.KP_DIVIDE }
  );
  assert.deepEqual(
    resolveDosKeyAction(ev({ key: ".", code: "NumpadDecimal", keyCode: 110, location: 3 })),
    { kind: "key", dosKey: DOS_KEY.KP_PERIOD, numpadDigitChar: "." }
  );
  assert.deepEqual(
    resolveDosKeyAction(ev({ key: "Enter", code: "NumpadEnter", keyCode: 13, location: 3 })),
    { kind: "key", dosKey: DOS_KEY.KP_ENTER }
  );
  assert.deepEqual(
    resolveDosKeyAction(ev({ key: "=", code: "NumpadEqual", keyCode: 187, location: 3 })),
    { kind: "key", dosKey: DOS_KEY.EQUALS, forceShift: false }
  );
  assert.deepEqual(
    resolveDosKeyAction(ev({ key: "7", code: "Numpad7", keyCode: 103, location: 3 })),
    { kind: "key", dosKey: DOS_KEY.KP_7, numpadDigitChar: "7" }
  );
  assert.deepEqual(
    resolveDosKeyAction(ev({ key: "Home", code: "Numpad7", keyCode: 36, location: 3 })),
    { kind: "key", dosKey: DOS_KEY.HOME }
  );
  assert.deepEqual(
    resolveDosKeyAction(ev({ key: "Clear", code: "NumLock", keyCode: 12, location: 3 })),
    { kind: "ignore" }
  );
});
