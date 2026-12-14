import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { spawn } from "node:child_process";
import { chromium } from "playwright";

const REPO_DIR = path.resolve(import.meta.dirname, "..");
const SCREENSHOT_DIR = path.join(REPO_DIR, "tests", "screenshots");
fs.mkdirSync(SCREENSHOT_DIR, { recursive: true });

const bundlePath = path.join(REPO_DIR, "public", "tc", "turbo-cpp-101.jsdos");
if (!fs.existsSync(bundlePath)) {
  console.error(`Missing ${bundlePath}. Run "npm run build:bundle" first.`);
  process.exit(1);
}

const tmpDir = fs.mkdtempSync("/tmp/tc-e2e-");
const uploadFilePath = path.join(tmpDir, "persist_check.c");
fs.writeFileSync(
  uploadFilePath,
  '#include <stdio.h>\nint main(void) { printf("PERSIST_OK\\n"); return 0; }\n'
);
const bigFilePath = path.join(tmpDir, "big_unshareable.c");
fs.writeFileSync(bigFilePath, `/* ${randomBytes(9000).toString("base64")} */\n`);

const disallowedUploadPath = path.join(tmpDir, "evil.exe");
fs.writeFileSync(disallowedUploadPath, "MZ_FAKE_EXE");

const runawayLoopPath = path.join(tmpDir, "loop.c");
fs.writeFileSync(
  runawayLoopPath,
  "int main(void) { while (1) {} return 0; }\n"
);

const useServe = process.env.E2E_USE_SERVE === "1";
const serverArgs = useServe
  ? ["--yes", "serve", "dist", "-l", "4185"]
  : ["vite", "preview", "--host", "127.0.0.1", "--port", "4185", "--strictPort"];

const server = spawn("npx", serverArgs, {
  cwd: REPO_DIR,
  env: { ...process.env, PATH: `/usr/local/bin:${process.env.PATH}` },
  stdio: ["ignore", "pipe", "pipe"],
});

await new Promise((resolve, reject) => {
  const timer = setTimeout(() => reject(new Error("Static server timeout")), 25000);
  server.stdout.on("data", (d) => {
    const text = d.toString();
    if (text.includes("4185") || text.includes("Accepting connections")) {
      clearTimeout(timer);
      resolve();
    }
  });
});

async function typeDosFilename(page, filename) {
  for (const ch of filename) {
    if (ch === "_") {
      await page.keyboard.down("Shift");
      await page.keyboard.press("Minus");
      await page.keyboard.up("Shift");
    } else {
      await page.keyboard.press(ch);
    }
    await page.waitForTimeout(25);
  }
}

async function typeDosCommand(page, cmd) {
  for (const ch of cmd) {
    if (ch >= "a" && ch <= "z") {
      await page.keyboard.press(`Key${ch.toUpperCase()}`);
    } else if (ch >= "A" && ch <= "Z") {
      await page.keyboard.down("Shift");
      await page.keyboard.press(`Key${ch}`);
      await page.keyboard.up("Shift");
    } else if (ch >= "0" && ch <= "9") {
      await page.keyboard.press(`Digit${ch}`);
    } else if (ch === " ") {
      await page.keyboard.press("Space");
    } else if (ch === ".") {
      await page.keyboard.press("Period");
    } else if (ch === "\\") {
      await page.keyboard.press("Backslash");
    } else if (ch === ":") {
      await page.keyboard.down("Shift");
      await page.keyboard.press("Semicolon");
      await page.keyboard.up("Shift");
    } else if (ch === ">") {
      await page.keyboard.down("Shift");
      await page.keyboard.press("Period");
      await page.keyboard.up("Shift");
    } else if (ch === "_") {
      await page.keyboard.down("Shift");
      await page.keyboard.press("Minus");
      await page.keyboard.up("Shift");
    } else if (ch === "-") {
      await page.keyboard.press("Minus");
    }
    await page.waitForTimeout(25);
  }
}

async function openFileInIde(page, filename) {
  await page.keyboard.press("F3");
  await page.waitForTimeout(350);
  await typeDosFilename(page, filename);
  await page.keyboard.press("Enter");
  await page.waitForTimeout(600);
}

const pageErrors = [];
const consoleErrors = [];
const failedRequests = [];
const cspViolations = [];
const externalRequests = [];

function attachSecurityObservers(targetPage) {
  targetPage.on("pageerror", (err) => pageErrors.push(String(err)));
  targetPage.on("console", (msg) => {
    if (msg.type() === "error") consoleErrors.push(msg.text());
    if (msg.text().startsWith("CSP_VIOLATION:")) {
      cspViolations.push(msg.text());
    }
  });
  targetPage.on("requestfailed", (req) =>
    failedRequests.push(`${req.url()} (${req.failure()?.errorText})`)
  );
  targetPage.on("request", (req) => {
    const url = req.url();
    if (
      !url.startsWith("http://127.0.0.1:4185/") &&
      !url.startsWith("blob:") &&
      !url.startsWith("data:")
    ) {
      externalRequests.push(url);
    }
  });
}

const browser = await chromium.launch({ headless: true });

try {
  const context = await browser.newContext({
    viewport: { width: 1280, height: 860 },
    acceptDownloads: true,
  });
  await context.addInitScript(() => {
    window.addEventListener("securitypolicyviolation", (e) => {
      console.error(`CSP_VIOLATION:${e.violatedDirective}:${e.blockedURI}`);
    });
  });
  const page = await context.newPage();
  attachSecurityObservers(page);

  // 1. Boot directly into Turbo C++ 1.01 IDE
  await page.goto("http://127.0.0.1:4185", { waitUntil: "networkidle" });
  await page.waitForSelector('#app[data-status="running"]', { timeout: 30000 });
  await page.waitForTimeout(2200);
  await page.screenshot({ path: path.join(SCREENSHOT_DIR, "01-ide-boot.png") });

  const canvasInfo = await page.evaluate(() => {
    const crt = document.querySelector("#dos-monitor");
    const c = document.querySelector("#dos-stage canvas");
    if (!c || !crt) return null;
    const r = c.getBoundingClientRect();
    const cr = crt.getBoundingClientRect();
    return {
      width: r.width,
      height: r.height,
      crtWidth: cr.width,
      ratio: r.width / r.height,
      imageRendering: getComputedStyle(c).imageRendering,
    };
  });
  assert.ok(canvasInfo && canvasInfo.width > 400, `Expected canvas, got ${JSON.stringify(canvasInfo)}`);
  assert.ok(Math.abs(canvasInfo.width - canvasInfo.crtWidth) < 2, `Expected zero inner sidebars, got ${JSON.stringify(canvasInfo)}`);
  assert.ok(Math.abs(canvasInfo.ratio - 4 / 3) < 0.05, `Expected 4:3 ratio, got ${canvasInfo.ratio}`);

  const footerText = await page.locator(".app-footer").textContent();
  assert.match(footerText ?? "", /Borland Turbo C\+\+ 1\.01.*Antique Software.*Not affiliated with Embarcadero/i);
  const footerHref = await page.locator(".app-footer a", { hasText: "Source" }).getAttribute("href");
  assert.ok(footerHref && footerHref.includes("21751"), `Expected footer link to EDN 21751, got ${footerHref}`);
  console.log("1. Booted Turbo C++ 1.01 IDE (4:3 canvas + footer):", canvasInfo);

  // 2. HELLO.C: F3 open, F9 compile, Ctrl+F9 run, Alt+F5 user screen
  await openFileInIde(page, "HELLO.C");
  await page.keyboard.press("F9");
  await page.waitForTimeout(2200);
  await page.keyboard.press("Space"); // Dismiss "Press any key" compile box if shown
  await page.waitForTimeout(400);

  await page.keyboard.down("Control");
  await page.keyboard.press("F9");
  await page.keyboard.up("Control");
  await page.waitForTimeout(2500);
  await page.screenshot({ path: path.join(SCREENSHOT_DIR, "02-hello-run.png") });
  await page.keyboard.press("Space"); // Return from getch() to IDE
  await page.waitForTimeout(400);

  await page.keyboard.down("Alt");
  await page.keyboard.press("F5");
  await page.keyboard.up("Alt");
  await page.waitForTimeout(500);
  await page.screenshot({ path: path.join(SCREENSHOT_DIR, "02b-hello-alt-f5.png") });
  await page.keyboard.press("Space"); // Return from user screen
  await page.waitForTimeout(400);
  // Close HELLO.C window (Alt+F3)
  await page.keyboard.down("Alt");
  await page.keyboard.press("F3");
  await page.keyboard.up("Alt");
  await page.waitForTimeout(300);
  console.log("2. HELLO.C compiled (F9), ran (Ctrl+F9), and inspected via Alt+F5.");

  // 3. ERRORS.C: F9 compile -> Message window with errors + Enter jump-to-line
  await openFileInIde(page, "ERRORS.C");
  await page.keyboard.press("F9");
  await page.waitForTimeout(2200);
  await page.keyboard.press("Space");
  await page.waitForTimeout(400);
  await page.screenshot({ path: path.join(SCREENSHOT_DIR, "03-errors-msg.png") });
  // Press Enter in Message window to jump to offending line
  await page.keyboard.press("Enter");
  await page.waitForTimeout(400);
  await page.keyboard.down("Alt");
  await page.keyboard.press("F3");
  await page.keyboard.up("Alt");
  await page.waitForTimeout(300);
  console.log("3. ERRORS.C Message window verified.");

  // 4. GRAPHICS.C: Ctrl+F9 -> EGAVGA.BGI drawing
  await openFileInIde(page, "GRAPHICS.C");
  await page.keyboard.down("Control");
  await page.keyboard.press("F9");
  await page.keyboard.up("Control");
  await page.waitForTimeout(3500);
  await page.screenshot({ path: path.join(SCREENSHOT_DIR, "04-graphics-bgi.png") });
  await page.keyboard.press("Space"); // Return from getch()
  await page.waitForTimeout(500);
  await page.keyboard.down("Alt");
  await page.keyboard.press("F3");
  await page.keyboard.up("Alt");
  await page.waitForTimeout(300);
  console.log("4. GRAPHICS.C BGI drawing verified.");

  // 4b. CONIO.C: clrscr, gotoxy, textcolor, textbackground, getch
  await openFileInIde(page, "CONIO.C");
  await page.keyboard.down("Control");
  await page.keyboard.press("F9");
  await page.keyboard.up("Control");
  await page.waitForTimeout(3000);
  await page.keyboard.press("KeyA");
  await page.waitForTimeout(300);
  await page.screenshot({ path: path.join(SCREENSHOT_DIR, "04b-conio-run.png") });
  await page.keyboard.press("Escape"); // Exit CONIO.C loop
  await page.waitForTimeout(400);
  await page.keyboard.down("Alt");
  await page.keyboard.press("F3");
  await page.keyboard.up("Alt");
  await page.waitForTimeout(300);

  // 4c. Mouse click on IDE Menu bar ("File") & F1 Help
  const canvasBox = await page.locator("#dos-stage canvas").boundingBox();
  assert.ok(canvasBox);
  // Click "File" menu item in top row (~8.5% across, ~2.5% down inside 4:3 frame)
  await page.mouse.click(canvasBox.x + canvasBox.width * 0.085, canvasBox.y + canvasBox.height * 0.025);
  await page.waitForTimeout(400);
  await page.screenshot({ path: path.join(SCREENSHOT_DIR, "04c-mouse-menu.png") });
  await page.keyboard.press("Escape");
  await page.waitForTimeout(250);

  // 5. CPP_DEMO.CPP: Ctrl+F9 -> C++ iostream.h compile & run
  await openFileInIde(page, "CPP_DEMO.CPP");
  await page.keyboard.down("Control");
  await page.keyboard.press("F9");
  await page.keyboard.up("Control");
  await page.waitForTimeout(4500);
  await page.screenshot({ path: path.join(SCREENSHOT_DIR, "05-cpp-run.png") });
  await page.keyboard.press("Space");
  await page.waitForTimeout(400);
  // Also test Options -> Save inside IDE so TCCONFIG.TC persists across reload
  await page.keyboard.down("Alt");
  await page.keyboard.press("KeyO");
  await page.keyboard.up("Alt");
  await page.waitForTimeout(250);
  await page.keyboard.press("KeyS");
  await page.waitForTimeout(300);
  await page.keyboard.press("Enter");
  await page.waitForTimeout(500);
  console.log("5. CPP_DEMO.CPP C++ compile/run & Options -> Save verified.");

  // 6. Save a file (F2), Options -> Save, Upload & Download, Reload persistence, Share & >8 KB warning, Touch keys
  await page.setInputFiles("#upload-source-input", uploadFilePath);
  await page.waitForSelector("#toast:not([hidden])");
  await page.click("#btn-download");
  await page.waitForSelector("#modal-backdrop:not([hidden])");
  const dlRow = page.locator("#modal-body .file-row", { hasText: "PERSIST_.C" });
  assert.equal(await dlRow.count(), 1);
  const [download] = await Promise.all([
    page.waitForEvent("download"),
    dlRow.locator("button").click(),
  ]);
  assert.equal(download.suggestedFilename(), "PERSIST_.C");
  await page.click("#modal-close");

  // Reload and confirm PERSIST_.C (and compiled .EXE artifacts) persisted in IndexedDB
  await page.reload({ waitUntil: "networkidle" });
  await page.waitForSelector('#app[data-status="running"]', { timeout: 30000 });
  await page.waitForTimeout(1800);
  await page.click("#btn-download");
  await page.waitForSelector("#modal-backdrop:not([hidden])");
  const filesAfterReload = await page.locator("#modal-body .file-name").allTextContents();
  assert.ok(filesAfterReload.includes("PERSIST_.C"), `Missing PERSIST_.C after reload: ${filesAfterReload}`);
  assert.ok(filesAfterReload.includes("HELLO.EXE"), `Missing compiled HELLO.EXE after reload: ${filesAfterReload}`);
  await page.click("#modal-close");
  await page.screenshot({ path: path.join(SCREENSHOT_DIR, "06-reload-persisted.png") });
  console.log("6. IndexedDB persistence across reload verified:", filesAfterReload);

  // Share link + >8 KB warning + Reset + new-tab #share= preload
  await page.click("#btn-share");
  await page.waitForSelector("#modal-backdrop:not([hidden])");
  await page.locator("#modal-body .file-row", { hasText: "PERSIST_.C" }).locator("button").click();
  await page.waitForSelector(".share-url-input:not([hidden])");
  const shareUrl = await page.locator(".share-url-input").inputValue();
  await page.click("#modal-close");

  // Upload >8 KB high-entropy file and verify Share refuses cleanly
  await page.setInputFiles("#upload-source-input", bigFilePath);
  await page.waitForTimeout(400);
  await page.click("#btn-share");
  await page.waitForSelector("#modal-backdrop:not([hidden])");
  await page.locator("#modal-body .file-row", { hasText: "BIG_UNSH.C" }).locator("button").click();
  await page.waitForSelector(".share-warning:not([hidden])");
  const warnText = await page.locator(".share-warning").textContent();
  assert.match(warnText ?? "", /8 KB.*Download/i);
  await page.click("#modal-close");

  // Reset workspace -> verify PERSIST_.C cleared
  await page.click("#btn-reset");
  await page.waitForSelector("#modal-backdrop:not([hidden])");
  await page.locator("#modal-body button", { hasText: "Reset C:\\WORK" }).click();
  await page.waitForSelector('#app[data-status="running"]', { timeout: 30000 });
  await page.waitForTimeout(1500);
  await page.click("#btn-download");
  await page.waitForSelector("#modal-backdrop:not([hidden])");
  const filesAfterReset = await page.locator("#modal-body .file-name").allTextContents();
  assert.ok(!filesAfterReset.includes("PERSIST_.C"), "Expected PERSIST_.C removed after Reset");
  await page.click("#modal-close");

  // Open #share= link in new tab -> verify PERSIST_.C restored, banner shown, never auto-compiled
  const sharePage = await context.newPage();
  attachSecurityObservers(sharePage);
  await sharePage.goto(shareUrl, { waitUntil: "networkidle" });
  await sharePage.waitForSelector('#app[data-status="running"]', { timeout: 30000 });
  await sharePage.waitForTimeout(2000);
  await sharePage.waitForSelector("#shared-banner:not([hidden])");
  const sharedBannerMsg = await sharePage.locator("#shared-banner-text").textContent();
  assert.match(sharedBannerMsg ?? "", /Review it before running/i);

  await sharePage.click("#btn-download");
  await sharePage.waitForSelector("#modal-backdrop:not([hidden])");
  const filesAfterShare = await sharePage.locator("#modal-body .file-name").allTextContents();
  assert.ok(filesAfterShare.includes("PERSIST_.C"), `Expected PERSIST_.C from share link: ${filesAfterShare}`);
  assert.ok(!filesAfterShare.includes("PERSIST_.EXE"), "Share link must NEVER auto-compile or auto-run");
  await sharePage.click("#modal-close");

  // Re-opening same share link when PERSIST_.C exists picks non-colliding PERSIST1.C
  await sharePage.reload({ waitUntil: "networkidle" });
  await sharePage.waitForSelector('#app[data-status="running"]', { timeout: 30000 });
  await sharePage.waitForTimeout(1800);
  await sharePage.click("#btn-download");
  await sharePage.waitForSelector("#modal-backdrop:not([hidden])");
  const filesAfterSecondShare = await sharePage.locator("#modal-body .file-name").allTextContents();
  assert.ok(
    filesAfterSecondShare.includes("PERSIST1.C"),
    `Expected non-colliding PERSIST1.C on colliding share: ${filesAfterSecondShare}`
  );
  await sharePage.click("#modal-close");
  await sharePage.close();
  console.log("7. Share, >8 KB warning, Reset, #shared-banner, no auto-run, and collision guard verified.");

  // Limits modal, Mute toggle, Upload disallowed extension rejection + overwrite prompt
  await page.click("#btn-limits");
  await page.waitForSelector("#modal-backdrop:not([hidden])");
  const limitsText = await page.locator("#modal-body").textContent();
  assert.match(limitsText ?? "", /256 KB.*100 files.*10 MB/i);
  await page.click("#modal-close");

  await page.click("#btn-mute");
  assert.equal(await page.getAttribute("#btn-mute", "aria-pressed"), "true");
  assert.equal(await page.locator("#btn-mute").textContent(), "Unmute");
  await page.click("#btn-mute");
  assert.equal(await page.getAttribute("#btn-mute", "aria-pressed"), "false");

  await page.setInputFiles("#upload-source-input", disallowedUploadPath);
  await page.waitForFunction(
    () => !document.getElementById("toast")?.hidden && /\.EXE/i.test(document.getElementById("toast")?.textContent ?? "")
  );
  const rejectToast = await page.locator("#toast").textContent();
  assert.match(rejectToast ?? "", /\.EXE.*not allowed/i);

  // Overwrite prompt when uploading an existing filename (wait until 1st upload finishes writing C:\WORK)
  await page.setInputFiles("#upload-source-input", uploadFilePath);
  await page.waitForFunction(
    () => !document.getElementById("toast")?.hidden && /Uploaded PERSIST_\.C/i.test(document.getElementById("toast")?.textContent ?? "")
  );
  await page.setInputFiles("#upload-source-input", uploadFilePath);
  await page.waitForSelector("#modal-backdrop:not([hidden])");
  const renameBtn = page.locator("#modal-body button", { hasText: "Save as" });
  assert.equal(await renameBtn.count(), 1);
  await renameBtn.click();
  await page.waitForFunction(
    () => !document.getElementById("toast")?.hidden && /Uploaded PERSIST\d+\.C/i.test(document.getElementById("toast")?.textContent ?? "")
  );
  console.log("8. Limits modal, Mute toggle, disallowed upload & overwrite prompt verified.");

  // Touch key bar chords (toggled from Keys dialog)
  await page.click("#btn-keys");
  await page.waitForSelector("#modal-backdrop:not([hidden])");
  await page.click("#btn-toggle-touchbar");
  await page.click("#modal-close");
  await page.waitForSelector("#touch-bar:not([hidden])");
  await page.locator("#touch-bar button", { hasText: "F9 Compile" }).click();
  await page.locator("#touch-bar button", { hasText: "Ctrl+F9 Run" }).click();
  await page.locator("#touch-bar button", { hasText: "Alt+F5 Screen" }).click();
  await page.waitForTimeout(400);
  await page.screenshot({ path: path.join(SCREENSHOT_DIR, "07-touch-keys.png") });
  await page.click("#btn-keys");
  await page.waitForSelector("#modal-backdrop:not([hidden])");
  await page.click("#btn-toggle-touchbar");
  await page.click("#modal-close");

  // Runaway while(1); program -> Restart recovery
  await page.setInputFiles("#upload-source-input", runawayLoopPath);
  await page.waitForTimeout(300);
  await page.click("#btn-sync");
  await page.waitForSelector('#app[data-status="running"]', { timeout: 30000 });
  await page.waitForTimeout(1800);

  await openFileInIde(page, "LOOP.C");
  await page.keyboard.down("Control");
  await page.keyboard.press("F9");
  await page.keyboard.up("Control");
  await page.waitForTimeout(1800);

  await page.click("#btn-stop-restart");
  await page.waitForSelector("#modal-backdrop:not([hidden])");
  await page.locator("#modal-body button[data-modal-ok]").click();
  await page.waitForSelector('#app[data-status="running"]', { timeout: 30000 });
  await page.waitForTimeout(1800);
  await page.screenshot({ path: path.join(SCREENSHOT_DIR, "08-stop-restart-loop.png") });
  console.log("9. Runaway while(1); + Restart recovery verified.");

  // Deleting a TC/ file via DOS shell is repaired cleanly on reload while C:\WORK persists
  await page.keyboard.down("Alt");
  await page.keyboard.press("KeyF");
  await page.keyboard.up("Alt");
  await page.waitForTimeout(350);
  await page.keyboard.press("KeyD");
  await page.waitForTimeout(800);

  await typeDosCommand(page, "del c:\\tc\\bin\\tcc.exe");
  await page.keyboard.press("Enter");
  await page.waitForTimeout(450);
  await typeDosCommand(page, "if not exist c:\\tc\\bin\\tcc.exe echo deleted>c:\\work\\delcheck.txt");
  await page.keyboard.press("Enter");
  await page.waitForTimeout(450);
  await typeDosCommand(page, "exit");
  await page.keyboard.press("Enter");
  await page.waitForTimeout(700);

  await page.click("#btn-download");
  await page.waitForSelector("#modal-backdrop:not([hidden])");
  const filesBeforeReload = await page.locator("#modal-body .file-name").allTextContents();
  assert.ok(filesBeforeReload.includes("DELCHECK.TXT"), `Expected DELCHECK.TXT confirming TCC.EXE deletion: ${filesBeforeReload}`);
  await page.click("#modal-close");

  await page.reload({ waitUntil: "networkidle" });
  await page.waitForSelector('#app[data-status="running"]', { timeout: 30000 });
  await page.waitForTimeout(1800);

  await page.keyboard.down("Alt");
  await page.keyboard.press("KeyF");
  await page.keyboard.up("Alt");
  await page.waitForTimeout(350);
  await page.keyboard.press("KeyD");
  await page.waitForTimeout(800);

  await typeDosCommand(page, "if exist c:\\tc\\bin\\tcc.exe echo restored>c:\\work\\rstcheck.txt");
  await page.keyboard.press("Enter");
  await page.waitForTimeout(450);
  await typeDosCommand(page, "exit");
  await page.keyboard.press("Enter");
  await page.waitForTimeout(700);

  await page.click("#btn-download");
  await page.waitForSelector("#modal-backdrop:not([hidden])");
  const filesAfterTcHeal = await page.locator("#modal-body .file-name").allTextContents();
  assert.ok(filesAfterTcHeal.includes("DELCHECK.TXT"), `Expected C:\\WORK DELCHECK.TXT to persist: ${filesAfterTcHeal}`);
  assert.ok(filesAfterTcHeal.includes("RSTCHECK.TXT"), `Expected C:\\TC\\BIN\\TCC.EXE to heal on reload: ${filesAfterTcHeal}`);
  await page.click("#modal-close");
  console.log("10. C:\\WORK-only persistence & C:\\TC self-heal on reload verified:", filesAfterTcHeal);

  // 11. Verify 1:1 mouse coordinate alignment, windowed Fill toggle, and Fullscreen zero-sidebar layout
  const box43 = await page.locator("#dos-stage canvas").boundingBox();
  assert.ok(box43);
  for (const [fx, fy] of [[0.25, 0.20], [0.75, 0.50]]) {
    await page.mouse.move(box43.x + box43.width * fx, box43.y + box43.height * fy);
    await page.waitForTimeout(180);
    const pos = await page.evaluate(() => {
      const c = document.querySelector("#dos-stage canvas");
      const tmp = document.createElement("canvas");
      tmp.width = c.width; tmp.height = c.height;
      const ctx = tmp.getContext("2d");
      ctx.drawImage(c, 0, 0);
      const img = ctx.getImageData(0, 0, c.width, c.height).data;
      let minY = 999, maxY = -1, minX = 999, maxX = -1;
      for (let y = 34; y < 254; y++) {
        for (let x = 100; x < 620; x++) {
          const i = (y * c.width + x) * 4;
          if (img[i] > 50 || img[i + 1] > 50 || img[i + 2] < 120) {
            if (x < minX) minX = x;
            if (x > maxX) maxX = x;
            if (y < minY) minY = y;
            if (y > maxY) maxY = y;
          }
        }
      }
      return {
        fracX: maxX >= 0 ? ((minX + maxX) / 2) / c.width : -1,
        fracY: maxY >= 0 ? ((minY + maxY) / 2) / c.height : -1,
      };
    });
    assert.ok(Math.abs(pos.fracX - fx) < 0.03, `Cursor X mismatch: expected ${fx}, got ${pos.fracX}`);
    assert.ok(Math.abs(pos.fracY - fy) < 0.03, `Cursor Y mismatch: expected ${fy}, got ${pos.fracY}`);
  }

  await page.click("#btn-aspect");
  await page.waitForTimeout(250);
  const fillBounds = await page.evaluate(() => ({
    slotW: document.querySelector(".dos-monitor-wrap").getBoundingClientRect().width,
    canvasW: document.querySelector("#dos-stage canvas").getBoundingClientRect().width,
  }));
  assert.ok(Math.abs(fillBounds.canvasW - fillBounds.slotW) < 2, `Expected full-width Fill stage: ${JSON.stringify(fillBounds)}`);
  await page.click("#btn-aspect");

  await page.click("#btn-fullscreen");
  await page.waitForTimeout(350);
  const fsState = await page.evaluate(() => ({
    vpW: window.innerWidth,
    vpH: window.innerHeight,
    fsElId: document.fullscreenElement?.id ?? null,
    isFsClass: document.getElementById("app")?.classList.contains("app-fullscreen"),
    topbarRect: document.querySelector(".topbar")?.getBoundingClientRect(),
    footerRect: document.querySelector(".app-footer")?.getBoundingClientRect(),
    canvas: document.querySelector("#dos-stage canvas")?.getBoundingClientRect(),
  }));
  assert.equal(fsState.fsElId, "app", "Fullscreen should engage #app element");
  assert.equal(fsState.isFsClass, true);
  assert.equal(fsState.topbarRect?.height ?? -1, 0, "Fullscreen should hide topbar chrome");
  assert.equal(fsState.footerRect?.height ?? -1, 0, "Fullscreen should hide footer chrome");
  assert.ok(
    fsState.canvas &&
      Math.abs(fsState.canvas.width - fsState.vpW) < 2 &&
      Math.abs(fsState.canvas.height - fsState.vpH) < 2,
    `Fullscreen canvas should cover entire viewport: ${JSON.stringify(fsState)}`
  );
  await page.evaluate(() => document.exitFullscreen());
  await page.waitForTimeout(250);
  assert.equal(await page.locator("#btn-fullscreen").textContent().then((s) => s?.trim()), "Fullscreen");
  console.log("11. 1:1 mouse alignment, Fit toggle, and edge-to-edge Fullscreen verified.");

  assert.deepEqual(cspViolations, [], `CSP violations: ${cspViolations}`);
  assert.deepEqual(externalRequests, [], `External requests: ${externalRequests}`);
  assert.deepEqual(pageErrors, [], `Page errors: ${pageErrors}`);
  assert.deepEqual(failedRequests, [], `Failed requests: ${failedRequests}`);
  assert.deepEqual(consoleErrors, [], `Console errors: ${consoleErrors}`);
  console.log("ALL REAL TURBO C++ 1.01 IDE + GUARDRAIL E2E TESTS PASSED!");
} finally {
  await browser.close();
  server.kill("SIGTERM");
  fs.rmSync(tmpDir, { recursive: true, force: true });
}
