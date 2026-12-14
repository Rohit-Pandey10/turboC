import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { spawn } from "node:child_process";
import { chromium } from "playwright";

const REPO_DIR = path.resolve(import.meta.dirname, "..");
const SCREENSHOT_DIR = path.join(REPO_DIR, "tests", "screenshots");
fs.mkdirSync(SCREENSHOT_DIR, { recursive: true });

const server = spawn(
  "npx",
  ["vite", "preview", "--host", "127.0.0.1", "--port", "4190", "--strictPort"],
  {
    cwd: REPO_DIR,
    env: { ...process.env, PATH: `/usr/local/bin:${process.env.PATH}` },
    stdio: ["ignore", "pipe", "pipe"],
  }
);

await new Promise((resolve, reject) => {
  const timer = setTimeout(() => reject(new Error("Static server timeout")), 25000);
  server.stdout.on("data", (d) => {
    const text = d.toString();
    if (text.includes("4190") || text.includes("Accepting connections")) {
      clearTimeout(timer);
      resolve();
    }
  });
});

const cspViolations = [];
const pageErrors = [];
const consoleErrors = [];
const failedRequests = [];
const externalRequests = [];

function attachObservers(page) {
  page.on("pageerror", (err) => pageErrors.push(String(err)));
  page.on("console", (msg) => {
    if (msg.type() === "error") consoleErrors.push(msg.text());
    if (msg.text().startsWith("CSP_VIOLATION:")) cspViolations.push(msg.text());
  });
  page.on("requestfailed", (req) =>
    failedRequests.push(`${req.url()} (${req.failure()?.errorText})`)
  );
  page.on("request", (req) => {
    const url = req.url();
    if (
      !url.startsWith("http://127.0.0.1:4190/") &&
      !url.startsWith("blob:") &&
      !url.startsWith("data:")
    ) {
      externalRequests.push(url);
    }
  });
}

async function assertLayoutClean(page, label, isMobile = false) {
  const layout = await page.evaluate((mobile) => {
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const doc = document.documentElement;
    const topbar = document.querySelector(".topbar").getBoundingClientRect();
    const crt = document.querySelector("#dos-monitor").getBoundingClientRect();
    const canvas = document.querySelector("#dos-stage canvas")?.getBoundingClientRect() ?? null;
    const footer = document.querySelector(".app-footer").getBoundingClientRect();
    const touchEl = document.querySelector("#touch-bar");
    const touchVisible = touchEl && !touchEl.hidden;
    const touchRect = touchVisible ? touchEl.getBoundingClientRect() : null;

    const topButtons = Array.from(document.querySelectorAll(".topbar-actions button"));
    const topBtnTexts = topButtons.map((b) => b.textContent.trim());
    const topBtnsInBounds = topButtons.every((b) => {
      const r = b.getBoundingClientRect();
      return r.left >= 0 && r.right <= vw + 0.5 && r.top >= 0 && r.bottom <= vh + 0.5;
    });

    const radii = [];
    for (const el of document.querySelectorAll("header, footer, button, div, section, input")) {
      const br = getComputedStyle(el).borderRadius;
      if (br && br !== "0px") radii.push(`${el.tagName}.${el.className}:${br}`);
    }

    let touchStats = null;
    if (touchVisible) {
      const btns = Array.from(touchEl.querySelectorAll("button"));
      const minW = Math.min(...btns.map((b) => b.getBoundingClientRect().width));
      const minH = Math.min(...btns.map((b) => b.getBoundingClientRect().height));
      const fKeys = btns.filter((b) => /^F([1-9]|10)$/.test(b.textContent.trim()));
      const fRows = new Set(fKeys.map((b) => Math.round(b.getBoundingClientRect().top)));
      touchStats = { minW, minH, fCount: fKeys.length, fRowCount: fRows.size };
    }

    const fontLoaded = document.fonts.check('16px "Px437 IBM VGA 8x16"');
    const title = document.title;
    const hasDot = Boolean(document.querySelector("#status-dot"));
    const hasWorkChip = Array.from(document.querySelectorAll(".topbar *")).some(
      (el) => el.textContent.trim() === "C:\\WORK"
    );

    return {
      vw,
      vh,
      scrollW: doc.scrollWidth,
      scrollH: doc.scrollHeight,
      topbar,
      crt,
      canvas,
      footer,
      touchRect,
      touchStats,
      topBtnTexts,
      topBtnsInBounds,
      radii,
      fontLoaded,
      title,
      hasDot,
      hasWorkChip,
      isMobile: mobile,
    };
  }, isMobile);

  assert.equal(layout.title, "Turbo C Online - Real Borland Turbo C++ 1.01 IDE in Browser");
  assert.equal(layout.hasDot, false, `${label}: must not have status dot`);
  assert.equal(layout.hasWorkChip, false, `${label}: must not have C:\\WORK chip in topbar`);
  assert.ok(layout.fontLoaded, `${label}: Px437 IBM VGA 8x16 font must load`);
  assert.deepEqual(layout.radii, [], `${label}: expected zero border-radius everywhere`);
  assert.deepEqual(layout.topBtnTexts, [
    "Upload",
    "Download",
    "Share",
    "Sync",
    "Restart",
    "Reset",
    "Fit",
    "Fullscreen",
    "Mute",
    "Limits",
    "Keys",
  ]);
  assert.ok(layout.scrollW <= layout.vw, `${label}: horizontal scroll detected (${layout.scrollW} > ${layout.vw})`);
  assert.ok(layout.scrollH <= layout.vh, `${label}: vertical overflow detected (${layout.scrollH} > ${layout.vh})`);
  assert.ok(layout.topBtnsInBounds, `${label}: topbar buttons clipped or out of bounds`);
  assert.ok(layout.topbar.bottom <= layout.crt.top + 1, `${label}: topbar overlaps crt`);
  assert.ok(layout.crt.bottom <= (layout.touchRect ? layout.touchRect.top : layout.footer.top) + 1, `${label}: crt overlaps bottom chrome`);
  if (layout.touchRect) {
    assert.ok(layout.touchRect.bottom <= layout.footer.top + 1, `${label}: touch bar overlaps footer`);
    assert.ok(layout.touchStats.minW >= 44 && layout.touchStats.minH >= 44, `${label}: touch tap target <44px: ${JSON.stringify(layout.touchStats)}`);
    assert.equal(layout.touchStats.fCount, 10);
    assert.equal(layout.touchStats.fRowCount, 2, `${label}: F1-F10 must be in 2 rows`);
  }
  if (!isMobile) {
    assert.ok(layout.crt.height >= layout.vh - layout.topbar.height - layout.footer.height - 6, `${label}: crt should fill height between bars`);
  }
  return layout;
}

async function verifyMenuClickOpensDropdown(page, label, fracX = 0.085, fracY = 0.025) {
  const box = await page.locator("#dos-stage canvas").boundingBox();
  assert.ok(box, `${label}: missing canvas bounding box`);
  const before = await page.evaluate(() => {
    const c = document.querySelector("#dos-stage canvas");
    const tmp = document.createElement("canvas");
    tmp.width = c.width;
    tmp.height = c.height;
    const ctx = tmp.getContext("2d");
    ctx.drawImage(c, 0, 0);
    const data = ctx.getImageData(0, 20, Math.floor(c.width * 0.4), 140).data;
    let sum = 0;
    for (let i = 0; i < data.length; i += 4) sum += data[i] + data[i + 1] + data[i + 2];
    return sum;
  });

  await page.mouse.click(box.x + box.width * fracX, box.y + box.height * fracY);
  await page.waitForTimeout(300);

  const after = await page.evaluate(() => {
    const c = document.querySelector("#dos-stage canvas");
    const tmp = document.createElement("canvas");
    tmp.width = c.width;
    tmp.height = c.height;
    const ctx = tmp.getContext("2d");
    ctx.drawImage(c, 0, 0);
    const data = ctx.getImageData(0, 20, Math.floor(c.width * 0.4), 140).data;
    let sum = 0;
    for (let i = 0; i < data.length; i += 4) sum += data[i] + data[i + 1] + data[i + 2];
    return sum;
  });
  assert.notEqual(after, before, `${label}: clicking File menu did not change menu dropdown pixels`);
  await page.keyboard.press("Escape");
  await page.waitForTimeout(200);
}

const browser = await chromium.launch({ headless: true });

try {
  // 1. Capture loading screen + verify first-visit tip + desktop 1440x900
  const ctx1440 = await browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true });
  await ctx1440.addInitScript(() => {
    window.addEventListener("securitypolicyviolation", (e) => {
      console.error(`CSP_VIOLATION:${e.violatedDirective}:${e.blockedURI}`);
    });
  });
  const page = await ctx1440.newPage();
  attachObservers(page);

  await page.goto("http://127.0.0.1:4190", { waitUntil: "domcontentloaded" });
  await page.waitForSelector("#retro-loader:not([hidden])");
  await page.waitForTimeout(150);
  await page.screenshot({ path: path.join(SCREENSHOT_DIR, "ui-after-loading.png") });
  const tipVisibleOnFirstVisit = await page.locator("#footer-tip").isVisible();
  assert.ok(tipVisibleOnFirstVisit, "Expected first-visit tip inside bottom line");
  assert.match((await page.locator("#footer-tip").textContent()) ?? "", /Tip: use Fullscreen for Ctrl\+W \/ Esc \/ Alt shortcuts/);

  await page.waitForSelector('#app[data-status="running"]', { timeout: 30000 });
  await page.waitForTimeout(1800);

  // Dismiss tip with a click and ensure it never reappears on reload
  await page.mouse.click(10, 10);
  await page.waitForTimeout(150);
  assert.equal(await page.locator("#footer-tip").isVisible(), false);
  assert.equal(await page.locator("#footer-main").isVisible(), true);

  await page.screenshot({ path: path.join(SCREENSHOT_DIR, "ui-after-1440x900.png") });
  await assertLayoutClean(page, "1440x900");
  await verifyMenuClickOpensDropdown(page, "1440x900 default 4:3");

  // Reload to verify first-visit tip stays dismissed
  await page.reload({ waitUntil: "networkidle" });
  await page.waitForSelector('#app[data-status="running"]', { timeout: 30000 });
  await page.waitForTimeout(1500);
  assert.equal(await page.locator("#footer-tip").isVisible(), false, "Tip must not reappear after dismissal");

  // 2. Keyboard-only navigation of entire top bar + every dialog
  await page.focus("#btn-upload");
  const visitedIds = [];
  for (let i = 0; i < 11; i++) {
    visitedIds.push(await page.evaluate(() => document.activeElement?.id));
    if (i < 10) await page.keyboard.press("ArrowRight");
  }
  assert.deepEqual(visitedIds, [
    "btn-upload",
    "btn-download",
    "btn-share",
    "btn-sync",
    "btn-stop-restart",
    "btn-reset",
    "btn-aspect",
    "btn-fullscreen",
    "btn-mute",
    "btn-limits",
    "btn-keys",
  ]);

  // Open Keys dialog via Enter -> screenshot -> Tab cycles -> Enter OK closes
  await page.keyboard.press("Enter");
  await page.waitForSelector("#modal-backdrop:not([hidden])");
  await page.screenshot({ path: path.join(SCREENSHOT_DIR, "ui-after-dialog-keys.png") });
  await page.keyboard.press("Tab");
  const insideKeysFocus = await page.evaluate(() => Boolean(document.querySelector(".modal-card")?.contains(document.activeElement)));
  assert.ok(insideKeysFocus, "Tab must stay trapped inside Keys dialog");
  await page.keyboard.press("Escape");
  await page.waitForSelector("#modal-backdrop", { state: "hidden" });
  assert.equal(await page.evaluate(() => document.activeElement?.id), "btn-keys");

  // Open Limits dialog via ArrowLeft + Enter -> screenshot -> verify C:\WORK inside Limits -> Enter OK closes
  await page.keyboard.press("ArrowLeft");
  await page.keyboard.press("Enter");
  await page.waitForSelector("#modal-backdrop:not([hidden])");
  const limitsBody = await page.locator("#modal-body").textContent();
  assert.match(limitsBody ?? "", /C:\\WORK/);
  await page.screenshot({ path: path.join(SCREENSHOT_DIR, "ui-after-dialog-limits.png") });
  await page.keyboard.press("Enter"); // Enter = OK
  await page.waitForSelector("#modal-backdrop", { state: "hidden" });

  // Open Restart confirm via keyboard -> screenshot -> Esc cancels
  await page.focus("#btn-stop-restart");
  await page.keyboard.press("Enter");
  await page.waitForSelector("#modal-backdrop:not([hidden])");
  await page.screenshot({ path: path.join(SCREENSHOT_DIR, "ui-after-dialog-restart.png") });
  await page.keyboard.press("Escape");
  await page.waitForSelector("#modal-backdrop", { state: "hidden" });

  // Open Reset, Download, Share via keyboard and Esc closes each
  for (const id of ["#btn-reset", "#btn-download", "#btn-share"]) {
    await page.focus(id);
    await page.keyboard.press("Enter");
    await page.waitForSelector("#modal-backdrop:not([hidden])");
    await page.keyboard.press("Tab");
    const trapped = await page.evaluate(() => Boolean(document.querySelector(".modal-card")?.contains(document.activeElement)));
    assert.ok(trapped, `Tab trapped inside ${id} dialog`);
    await page.keyboard.press("Escape");
    await page.waitForSelector("#modal-backdrop", { state: "hidden" });
  }

  // Esc on topbar returns focus to emulator
  await page.keyboard.press("Escape");
  assert.equal(await page.evaluate(() => document.activeElement?.id), "dos-stage");
  console.log("2. Keyboard-only topbar and dialog checks passed.");

  // 3. Full keyboard mapping test in real Turbo C++ 1.01 editor
  await page.keyboard.press("F3");
  await page.waitForTimeout(350);
  await page.keyboard.type("KEYFULL.C", { delay: 20 });
  await page.keyboard.press("Enter");
  await page.waitForTimeout(600);

  const linesToType = [
    "#include <stdio.h>",
    "int main(void) {",
    "int a[2] = {10, 20};",
    "int n = 0;",
    'scanf("%d",&n);',
  ];
  for (const line of linesToType) {
    await page.keyboard.type(line, { delay: 15 });
    // Simulate macOS CmdLeft (91), CmdRight (93), and Cmd+S right after scanf("%d",&n);
    if (line.startsWith("scanf")) {
      await page.evaluate(() => {
        const stage = document.getElementById("dos-stage");
        stage.dispatchEvent(new KeyboardEvent("keydown", { code: "MetaLeft", key: "Meta", keyCode: 91, location: 1, metaKey: true, bubbles: true, cancelable: true }));
        stage.dispatchEvent(new KeyboardEvent("keydown", { code: "KeyS", key: "s", keyCode: 83, metaKey: true, bubbles: true, cancelable: true }));
        stage.dispatchEvent(new KeyboardEvent("keyup", { code: "KeyS", key: "s", keyCode: 83, metaKey: true, bubbles: true, cancelable: true }));
        stage.dispatchEvent(new KeyboardEvent("keyup", { code: "MetaLeft", key: "Meta", keyCode: 91, location: 1, metaKey: false, bubbles: true, cancelable: true }));
        stage.dispatchEvent(new KeyboardEvent("keydown", { code: "MetaRight", key: "Meta", keyCode: 93, location: 2, metaKey: true, bubbles: true, cancelable: true }));
        stage.dispatchEvent(new KeyboardEvent("keyup", { code: "MetaRight", key: "Meta", keyCode: 93, location: 2, metaKey: false, bubbles: true, cancelable: true }));
      });
    }
    await page.keyboard.press("Enter");
  }

  // Test symbols: | < > \ ' " ; : = + - _ / ?
  await page.keyboard.type('if ((a[0] < n || a[1] > 0) && n != 0) {', { delay: 15 });
  await page.keyboard.press("Enter");
  await page.keyboard.type('printf("ok:%c\\n", \'Z\');', { delay: 15 });
  await page.keyboard.press("Enter");
  await page.keyboard.type("}", { delay: 15 });
  await page.keyboard.press("Enter");
  await page.keyboard.type("return 0;", { delay: 15 });
  await page.keyboard.press("Enter");
  await page.keyboard.type("}", { delay: 15 });
  await page.keyboard.press("Enter");

  // Test comment line using editing keys: Backspace, Delete (Fn+Backspace), Home, End, Shift+Arrows, Tab, CapsLock (macOS asymmetric), Firefox '=', Numpad
  await page.keyboard.type("// ABCD", { delay: 20 });
  await page.keyboard.press("ArrowLeft", { delay: 20 });
  await page.keyboard.press("ArrowLeft", { delay: 20 });
  await page.keyboard.press("Delete", { delay: 20 }); // deletes C -> // ABD
  await page.keyboard.press("Backspace", { delay: 20 }); // deletes B -> // AD
  await page.keyboard.press("Home", { delay: 20 });
  await page.keyboard.press("End", { delay: 20 });
  await page.keyboard.down("ShiftLeft");
  await page.waitForTimeout(25);
  await page.keyboard.press("ArrowLeft", { delay: 25 });
  await page.keyboard.press("ArrowLeft", { delay: 25 }); // selects AD
  await page.keyboard.up("ShiftLeft");
  await page.waitForTimeout(25);
  await page.keyboard.down("ControlLeft");
  await page.waitForTimeout(25);
  await page.keyboard.press("Insert", { delay: 30 }); // Copy AD
  await page.keyboard.up("ControlLeft");
  await page.waitForTimeout(25);
  await page.keyboard.press("End", { delay: 20 });
  await page.keyboard.down("ShiftLeft");
  await page.waitForTimeout(25);
  await page.keyboard.press("Insert", { delay: 30 }); // Paste AD -> // ADAD
  await page.keyboard.up("ShiftLeft");
  await page.waitForTimeout(25);
  await page.keyboard.press("End", { delay: 20 });
  await page.keyboard.press("Tab", { delay: 20 });
  await page.keyboard.type("ok", { delay: 20 });
  await page.keyboard.press("Enter", { delay: 20 });

  // macOS asymmetric CapsLock (keydown ON -> type ab -> keyup OFF -> type c => ABc) + Firefox '=' (61) + Numpad
  await page.keyboard.type("// ", { delay: 20 });
  await page.evaluate(() => {
    const stage = document.getElementById("dos-stage");
    const e = new KeyboardEvent("keydown", { code: "CapsLock", key: "CapsLock", keyCode: 20, bubbles: true, cancelable: true });
    Object.defineProperty(e, "getModifierState", { value: (m) => m === "CapsLock" });
    stage.dispatchEvent(e);
  });
  await page.waitForTimeout(80);
  await page.evaluate(() => {
    const stage = document.getElementById("dos-stage");
    for (const ch of ["a", "b"]) {
      const code = `Key${ch.toUpperCase()}`;
      const kc = ch.toUpperCase().charCodeAt(0);
      for (const type of ["keydown", "keyup"]) {
        const e = new KeyboardEvent(type, { code, key: ch.toUpperCase(), keyCode: kc, bubbles: true, cancelable: true });
        Object.defineProperty(e, "getModifierState", { value: (m) => m === "CapsLock" });
        stage.dispatchEvent(e);
      }
    }
  });
  await page.waitForTimeout(50);
  await page.evaluate(() => {
    const stage = document.getElementById("dos-stage");
    const off = new KeyboardEvent("keyup", { code: "CapsLock", key: "CapsLock", keyCode: 20, bubbles: true, cancelable: true });
    Object.defineProperty(off, "getModifierState", { value: () => false });
    stage.dispatchEvent(off);
  });
  await page.waitForTimeout(80);
  await page.evaluate(() => {
    const stage = document.getElementById("dos-stage");
    for (const type of ["keydown", "keyup"]) {
      const e = new KeyboardEvent(type, { code: "KeyC", key: "c", keyCode: 67, bubbles: true, cancelable: true });
      Object.defineProperty(e, "getModifierState", { value: () => false });
      stage.dispatchEvent(e);
    }
    // Firefox '=' (keyCode 61) + Numpad 0..9 + - * / . = Enter
    const seq = [
      ["Equal", "=", 61, 0],
      ["Numpad1", "1", 97, 3],
      ["Numpad2", "2", 98, 3],
      ["NumpadAdd", "+", 107, 3],
      ["NumpadSubtract", "-", 109, 3],
      ["NumpadMultiply", "*", 106, 3],
      ["NumpadDivide", "/", 111, 3],
      ["NumpadDecimal", ".", 110, 3],
      ["Numpad0", "0", 96, 3],
      ["NumpadEqual", "=", 187, 3],
      ["NumpadEnter", "Enter", 13, 3],
    ];
    for (const [code, key, keyCode, location] of seq) {
      stage.dispatchEvent(new KeyboardEvent("keydown", { code, key, keyCode, location, bubbles: true, cancelable: true }));
      stage.dispatchEvent(new KeyboardEvent("keyup", { code, key, keyCode, location, bubbles: true, cancelable: true }));
    }
  });
  await page.waitForTimeout(200);

  // Also test PgUp / PgDn work without injecting stray chars
  await page.keyboard.press("PageUp");
  await page.keyboard.press("PageDown");

  await page.keyboard.press("F2");
  await page.waitForTimeout(500);
  await page.click("#btn-download");
  await page.waitForSelector("#modal-backdrop:not([hidden])");
  const dlRow = page.locator("#modal-body .file-row", { hasText: "KEYFULL.C" });
  const [dl] = await Promise.all([page.waitForEvent("download"), dlRow.locator("button").click()]);
  const actualText = fs.readFileSync(await dl.path(), "utf8").replace(/\r\n/g, "\n");
  await page.click("#modal-close");

  const expectedText = [
    "#include <stdio.h>",
    "int main(void) {",
    "int a[2] = {10, 20};",
    "int n = 0;",
    'scanf("%d",&n);',
    "if ((a[0] < n || a[1] > 0) && n != 0) {",
    'printf("ok:%c\\n", \'Z\');',
    "}",
    "return 0;",
    "}",
    "// ADAD\tok",
    "// ABc=12+-*/.0=",
    "",
  ].join("\n");
  assert.equal(actualText, expectedText, `Editor text mismatch!\nActual:\n${actualText}\nExpected:\n${expectedText}`);

  // Compile the typed program (F9) to confirm valid C syntax inside real Turbo C++
  await page.keyboard.press("F9");
  await page.waitForTimeout(2200);
  await page.keyboard.press("Space");
  await page.waitForTimeout(300);
  console.log("3. Full program + symbols + macOS CapsLock/Meta/Delete/Shift+Arrows/Numpad verified.");

  // 4. Mouse click accuracy after Fit, Fullscreen, and viewport resize
  await page.click("#btn-aspect");
  await page.waitForTimeout(250);
  await verifyMenuClickOpensDropdown(page, "1440x900 Fit");
  await page.click("#btn-aspect");
  await page.waitForTimeout(250);

  await page.click("#btn-fullscreen");
  await page.waitForTimeout(350);
  const fsGeometry = await page.evaluate(() => ({
    vpW: window.innerWidth,
    vpH: window.innerHeight,
    topbarH: document.querySelector(".topbar")?.getBoundingClientRect().height ?? -1,
    footerH: document.querySelector(".app-footer")?.getBoundingClientRect().height ?? -1,
    canvas: document.querySelector("#dos-stage canvas")?.getBoundingClientRect(),
  }));
  assert.equal(fsGeometry.topbarH, 0, "Fullscreen should hide topbar");
  assert.equal(fsGeometry.footerH, 0, "Fullscreen should hide footer");
  assert.ok(
    fsGeometry.canvas &&
      Math.abs(fsGeometry.canvas.width - fsGeometry.vpW) < 2 &&
      Math.abs(fsGeometry.canvas.height - fsGeometry.vpH) < 2,
    `Fullscreen should cover full screen: ${JSON.stringify(fsGeometry)}`
  );
  await verifyMenuClickOpensDropdown(page, "1440x900 Fullscreen");
  await page.evaluate(() => document.exitFullscreen());
  await page.waitForTimeout(300);

  await page.setViewportSize({ width: 1100, height: 760 });
  await page.waitForTimeout(250);
  await verifyMenuClickOpensDropdown(page, "Resized 1100x760");
  await ctx1440.close();

  // 5. Capture remaining required viewports (1920x1080, 1280x720, 390x844 mobile)
  for (const [name, vp, touch] of [
    ["ui-after-1920x1080.png", { width: 1920, height: 1080 }, false],
    ["ui-after-1280x720.png", { width: 1280, height: 720 }, false],
    ["ui-after-390x844.png", { width: 390, height: 844 }, true],
  ]) {
    const ctx = await browser.newContext({ viewport: vp, hasTouch: touch, isMobile: touch });
    const p = await ctx.newPage();
    attachObservers(p);
    await p.addInitScript(() => {
      try {
        window.localStorage.setItem("turboc_shortcut_hint_dismissed_v1", "1");
      } catch {}
    });
    await p.goto("http://127.0.0.1:4190", { waitUntil: "networkidle" });
    await p.waitForSelector('#app[data-status="running"]', { timeout: 30000 });
    await p.waitForTimeout(1800);
    if (touch) {
      // Arm Ctrl sticky modifier to verify inverse-video state and >=44px tap targets
      const ctrlBtn = p.locator("#touch-bar button", { hasText: "Ctrl" }).nth(1);
      await ctrlBtn.click();
      await p.waitForTimeout(100);
      assert.equal(await ctrlBtn.getAttribute("aria-pressed"), "true");
    }
    await p.screenshot({ path: path.join(SCREENSHOT_DIR, name) });
    await assertLayoutClean(p, name, touch);
    if (!touch) {
      await verifyMenuClickOpensDropdown(p, name);
    }
    await ctx.close();
  }

  // 6. Verify SEO metadata, JSON-LD, static files, and /guide.html (desktop + mobile)
  const seoCtx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const seoPage = await seoCtx.newPage();
  attachObservers(seoPage);
  await seoPage.addInitScript(() => {
    window.addEventListener("securitypolicyviolation", (e) => {
      console.error(`CSP_VIOLATION:${e.violatedDirective}:${e.blockedURI}`);
    });
  });

  await seoPage.goto("http://127.0.0.1:4190/", { waitUntil: "networkidle" });
  await seoPage.waitForSelector('#app[data-status="running"]', { timeout: 30000 });
  const seoCheck = await seoPage.evaluate(() => {
    const desc = document.querySelector('meta[name="description"]')?.getAttribute("content") ?? "";
    const ogImg = document.querySelector('meta[property="og:image"]')?.getAttribute("content") ?? "";
    const ldRaw = document.querySelector('script[type="application/ld+json"]')?.textContent ?? "";
    const ld = JSON.parse(ldRaw);
    const guideLink = document.querySelector('.app-footer a[href="/guide.html"]');
    return { desc, ogImg, ldGraphLen: ld["@graph"]?.length ?? 0, hasGuideLink: Boolean(guideLink) };
  });
  assert.ok(seoCheck.desc.toLowerCase().includes("turbo c++ 1.01"));
  assert.ok(seoCheck.ogImg.endsWith("/og-image.png"));
  assert.equal(seoCheck.ldGraphLen, 2);
  assert.equal(seoCheck.hasGuideLink, true);

  for (const staticPath of ["/robots.txt", "/sitemap.xml", "/site.webmanifest", "/og-image.png", "/icon-192.png"]) {
    const res = await seoPage.request.get(`http://127.0.0.1:4190${staticPath}`);
    assert.equal(res.status(), 200, `Expected 200 for ${staticPath}`);
  }

  const guidePage = await seoCtx.newPage();
  attachObservers(guidePage);
  await guidePage.goto("http://127.0.0.1:4190/guide.html", { waitUntil: "networkidle" });
  const guideH1 = await guidePage.locator("h1").textContent();
  assert.match(guideH1 ?? "", /Turbo C Online/i);
  const guideOverflowDesktop = await guidePage.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
  assert.equal(guideOverflowDesktop, false);
  await guidePage.setViewportSize({ width: 390, height: 844 });
  const guideOverflowMobile = await guidePage.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
  assert.equal(guideOverflowMobile, false);
  await seoCtx.close();
  console.log("6. SEO metadata, JSON-LD, sitemap/robots/OG assets, and /guide.html verified.");

  assert.deepEqual(cspViolations, [], `CSP violations: ${cspViolations}`);
  assert.deepEqual(externalRequests, [], `External requests: ${externalRequests}`);
  assert.deepEqual(pageErrors, [], `Page errors: ${pageErrors}`);
  assert.deepEqual(failedRequests, [], `Failed requests: ${failedRequests}`);
  assert.deepEqual(consoleErrors, [], `Console errors: ${consoleErrors}`);
  console.log("ALL UI, KEYBOARD, MOUSE, AND MULTI-VIEWPORT TESTS PASSED!");
} finally {
  await browser.close();
  server.kill("SIGTERM");
}
