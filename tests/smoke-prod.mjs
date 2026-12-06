import assert from "node:assert/strict";
import fs from "node:fs";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);

function loadPlaywright() {
  const candidates = [
    "playwright",
    "/Users/rohitpandey/.npm/_npx/86170c4cd1c5da32/node_modules/playwright",
  ];
  for (const id of candidates) {
    try {
      if (id.startsWith("/") && !fs.existsSync(id)) continue;
      return require(id);
    } catch {
      // Try next candidate
    }
  }
  throw new Error("Playwright package not found");
}

const { chromium } = loadPlaywright();

const DEFAULT_URL = "https://turboc-three.vercel.app";
const targetUrl = process.argv[2] || process.env.SMOKE_URL || DEFAULT_URL;

async function sampleIdeBluePixels(page) {
  return page.evaluate(() => {
    const canvas = document.querySelector("#dos-stage canvas");
    if (!canvas) {
      return { exists: false, rectW: 0, rectH: 0, attrW: 0, attrH: 0, bluePixels: 0 };
    }
    const rect = canvas.getBoundingClientRect();
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    let bluePixels = 0;
    if (ctx && canvas.width > 0 && canvas.height > 0) {
      const data = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
      for (let i = 0; i < data.length; i += 4) {
        if (data[i] < 25 && data[i + 1] < 25 && data[i + 2] > 140) {
          bluePixels++;
        }
      }
    }
    return {
      exists: true,
      rectW: Math.round(rect.width),
      rectH: Math.round(rect.height),
      attrW: canvas.width,
      attrH: canvas.height,
      bluePixels,
    };
  });
}

async function waitForIdeBlue(page, timeoutMs = 15000) {
  const deadline = Date.now() + timeoutMs;
  let lastSample = await sampleIdeBluePixels(page);
  while (Date.now() < deadline) {
    if (lastSample.exists && lastSample.rectW > 0 && lastSample.rectH > 0 && lastSample.bluePixels >= 1000) {
      return lastSample;
    }
    await page.waitForTimeout(300);
    lastSample = await sampleIdeBluePixels(page);
  }
  return lastSample;
}

function attachCollectors(page) {
  const pageErrors = [];
  const consoleErrors = [];
  const failedRequests = [];

  page.on("pageerror", (err) => pageErrors.push(String(err)));
  page.on("console", (msg) => {
    if (msg.type() === "error") {
      consoleErrors.push(msg.text());
    }
  });
  page.on("requestfailed", (req) => {
    failedRequests.push(`${req.url()} (${req.failure()?.errorText ?? "failed"})`);
  });

  return { pageErrors, consoleErrors, failedRequests };
}

async function runNormalCheck(browser, url) {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  await context.addInitScript(() => {
    window.__cspViolations = [];
    document.addEventListener("securitypolicyviolation", (e) => {
      window.__cspViolations.push(`${e.violatedDirective}:${e.blockedURI}`);
    });
  });

  const page = await context.newPage();
  const { pageErrors, consoleErrors, failedRequests } = attachCollectors(page);

  await page.goto(url, { waitUntil: "domcontentloaded" });
  await page.waitForSelector('#app[data-status="running"]', { timeout: 30000 });

  const sample = await waitForIdeBlue(page, 15000);
  const cspViolations = await page.evaluate(() => window.__cspViolations ?? []);

  assert.deepEqual(pageErrors, [], `Page errors: ${pageErrors.join("; ")}`);
  assert.deepEqual(cspViolations, [], `CSP violations: ${cspViolations.join("; ")}`);
  assert.deepEqual(failedRequests, [], `Failed requests: ${failedRequests.join("; ")}`);
  assert.deepEqual(consoleErrors, [], `Console errors: ${consoleErrors.join("; ")}`);
  assert.equal(sample.exists, true, "Expected #dos-stage canvas to exist");
  assert.ok(sample.rectW > 0 && sample.rectH > 0, `Expected non-zero canvas rect, got ${JSON.stringify(sample)}`);
  assert.ok(sample.attrW > 0 && sample.attrH > 0, `Expected non-zero canvas buffer, got ${JSON.stringify(sample)}`);
  assert.ok(sample.bluePixels >= 1000, `Expected Turbo C++ #0000AA IDE blue pixels, got ${JSON.stringify(sample)}`);

  await context.close();
  return sample;
}

async function runBlockedStorageCheck(browser, url) {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  await context.addInitScript(() => {
    window.__cspViolations = [];
    document.addEventListener("securitypolicyviolation", (e) => {
      window.__cspViolations.push(`${e.violatedDirective}:${e.blockedURI}`);
    });
    const blocked = () => {
      throw new DOMException("The operation is insecure.", "SecurityError");
    };
    Object.defineProperty(window, "localStorage", { get: blocked, configurable: true });
    Object.defineProperty(window, "indexedDB", { get: blocked, configurable: true });
  });

  const page = await context.newPage();
  const { pageErrors, failedRequests } = attachCollectors(page);

  await page.goto(url, { waitUntil: "domcontentloaded" });
  await page.waitForFunction(
    () => {
      const status = document.querySelector("#app")?.getAttribute("data-status");
      return status === "running" || status === "error" || status === "byo";
    },
    null,
    { timeout: 30000 }
  );

  const cspViolations = await page.evaluate(() => window.__cspViolations ?? []);
  const status = await page.getAttribute("#app", "data-status");

  assert.deepEqual(pageErrors, [], `Blocked-storage page errors: ${pageErrors.join("; ")}`);
  assert.deepEqual(cspViolations, [], `Blocked-storage CSP violations: ${cspViolations.join("; ")}`);
  assert.deepEqual(failedRequests, [], `Blocked-storage failed requests: ${failedRequests.join("; ")}`);

  if (status === "running") {
    const sample = await waitForIdeBlue(page, 15000);
    assert.ok(
      sample.exists && sample.rectW > 0 && sample.rectH > 0 && sample.bluePixels >= 1000,
      `Blocked-storage booted without visible IDE: ${JSON.stringify(sample)}`
    );
    await context.close();
    return { status, sample };
  }

  const visibleError = await page.evaluate(() => {
    const errScreen = document.querySelector("#boot-error-screen");
    const msg = document.querySelector("#boot-error-message")?.textContent?.trim() ?? "";
    const detail = document.querySelector("#boot-error-detail")?.textContent?.trim() ?? "";
    const retryVisible =
      errScreen instanceof HTMLElement &&
      !errScreen.hidden &&
      Boolean(document.querySelector("#btn-retry-boot")?.getBoundingClientRect().height);
    const byoScreen = document.querySelector("#byo-screen");
    const byoVisible = byoScreen instanceof HTMLElement && !byoScreen.hidden;
    const byoMsg = document.querySelector("#byo-desc")?.textContent?.trim() ?? "";
    return { retryVisible, msg, detail, byoVisible, byoMsg };
  });

  assert.ok(
    (visibleError.retryVisible && visibleError.msg.length > 0) ||
      (visibleError.byoVisible && visibleError.byoMsg.length > 0),
    `Expected visible DOS error window on blocked-storage failure, got ${JSON.stringify(visibleError)}`
  );

  await context.close();
  return { status, visibleError };
}

async function main() {
  const browser = await chromium.launch({ headless: true });
  try {
    console.log(`[smoke] Target URL: ${targetUrl}`);
    const normal = await runNormalCheck(browser, targetUrl);
    console.log(
      `[smoke] PASS normal: canvas=${normal.rectW}x${normal.rectH} buffer=${normal.attrW}x${normal.attrH} bluePixels=${normal.bluePixels}`
    );

    const blocked = await runBlockedStorageCheck(browser, targetUrl);
    console.log(`[smoke] PASS blocked-storage (${blocked.status}):`, JSON.stringify(blocked));
  } finally {
    await browser.close();
  }
}

main().catch((err) => {
  console.error("[smoke] FAIL:", err);
  process.exit(1);
});
