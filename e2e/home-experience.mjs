import assert from "node:assert/strict";
import { build } from "esbuild";
import { mkdir, readFile } from "node:fs/promises";
import { createServer } from "node:http";
import { chromium } from "playwright";
import { imageConfigDefault } from "next/dist/shared/lib/image-config.js";

const out = "test-results/home-experience";
await mkdir(out, { recursive: true });
await build({ entryPoints: ["e2e/home-experience.fixture.tsx"], bundle: true, platform: "browser", format: "iife",
  outfile: out + "/fixture.js", define: {
    "process.env.NODE_ENV": '"production"',
    "process.env.__NEXT_IMAGE_OPTS": JSON.stringify({ ...imageConfigDefault, unoptimized: true }),
  }, jsx: "automatic", logLevel: "warning" });
const js = await readFile(out + "/fixture.js");
const css = (await Promise.all(["app/globals.css", "app/settings.css", "app/native-theme.css"].map((p) => readFile(p, "utf8"))))
  .map((text) => text.replace(/^@import[^;]*;/gm, "")).join("\n") +
  "\n*{box-sizing:border-box}body{margin:0}main{padding:16px;max-width:900px;margin:auto}.home-fixture-stage{position:relative;display:flex;height:470px;overflow:hidden}.home-fixture-composer{position:relative;margin:40px auto 0;max-width:820px}textarea{width:100%;height:70px;background:var(--surface);color:var(--text);border:1px solid var(--border);border-radius:16px}";
const server = createServer(async (req, res) => {
  const pixelFont = req.url === "/claude-companion/ClaudeStylePixel.woff2";
  const companionImage = /^\/claude-companion\/[a-z-]+\.png$/.test(req.url ?? "");
  if (pixelFont || companionImage || req.url === "/icons/home-pi.png") {
    try { res.setHeader("Content-Type", pixelFont ? "font/woff2" : "image/png"); res.end(await readFile("public" + req.url)); }
    catch { res.statusCode = 404; res.end(); }
    return;
  }
  res.setHeader("Content-Type", req.url === "/fixture.js" ? "text/javascript" : req.url === "/style.css" ? "text/css" : "text/html; charset=utf-8");
  res.end(req.url === "/fixture.js" ? js : req.url === "/style.css" ? css : '<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/style.css"></head><body><div id="root"></div><script src="/fixture.js"></script></body></html>');
});
await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
const browser = await chromium.launch({ headless: true, channel: process.env.PLAYWRIGHT_CHANNEL || "chrome" });
const data = { sessions: 12, messages: 50, tokens: 12340, costUsd: 12.34, unpricedRecords: 1, unpricedTokens: 340, activeDays: 4, peakHour: 8,
  favoriteModel: "provider/example-model", days: [{ date: "2026-10-29", messages: 50, tokens: 12340, models: { "provider/example-model": 12340 } }],
  models: [{ name: "provider/example-model", tokens: 12340, costUsd: 12.34, unpricedRecords: 1 }], usageRecords: 25, skippedFiles: 0, generatedAt: "2026-10-30T12:00:00Z",
  breakdown: { input: 1000, output: 340, cacheRead: 10000, cacheWrite: 1000 }, scannedFiles: 12, duplicates: 2,
  providers: [{ name: "provider", tokens: 12340, costUsd: 12.34, usageRecords: 25 }] };
try {
  for (const theme of ["light", "dark"]) {
    const page = await browser.newPage({ locale: "en-US", viewport: { width: 1280, height: 1000 }, deviceScaleFactor: theme === "light" ? 1.25 : 1.5 });
    const errors = []; page.on("pageerror", (e) => errors.push(e.message));
    let requests = 0, fail = false;
    await page.route("**/api/home-usage?*", async (route) => {
      requests++;
      await route.fulfill({ status: fail ? 500 : 200, contentType: "application/json", body: JSON.stringify(data) });
    });
    await page.goto("http://127.0.0.1:" + server.address().port);
    await page.evaluate((theme) => document.documentElement.classList.toggle("dark", theme === "dark"), theme);
    await page.getByRole("switch", { name: "Pixel crab companion" }).waitFor();
    await page.getByText("12,340", { exact: true }).waitFor();
    await page.getByText("$12.34", { exact: true }).waitFor();
    await page.getByText("Recorded-price estimate", { exact: true }).waitFor();
    await page.locator(".home-usage-pricing summary").click();
    await page.getByText("Cache read", { exact: true }).waitFor();
    await page.getByText("Scanned 12 session files · 2 copied usage records deduplicated · 25 usage records", { exact: true }).waitFor();
    assert.equal(await page.locator(".home-pricing-links a").count(), 0);
    await page.locator(".home-usage-pricing summary").click();
    assert.equal(await page.getByRole("switch", { name: "Pixel crab companion" }).getAttribute("aria-checked"), "true", "reference experience enabled by default");
    await page.getByRole("switch", { name: "Pixel crab companion" }).click();
    await page.getByRole("switch", { name: "Home usage dashboard" }).click();
    requests = 0;
    assert.equal(requests, 0, "disabled dashboard does not read session history");
    assert.equal(await page.locator(".composer-companion").count(), 0);
    await page.getByRole("switch", { name: "Pixel crab companion" }).click();
    const companion = page.locator('.composer-companion[data-state="idle"]');
    await companion.hover();
    const cost = page.locator(".companion-cost");
    assert.equal(await cost.count(), 0, "no tooltip without recorded cost");
    await page.getByRole("button", { name: "Record session cost" }).click();
    assert.equal(await cost.isVisible(), false, "amount is hidden outside hover and keyboard focus");
    await companion.hover();
    await page.getByRole("tooltip").waitFor();
    assert.equal(await cost.textContent(), "$0.0123");
    const bubbleStyle = await cost.evaluate(async (element) => {
      const [font] = await document.fonts.load('12px "Claude Style Pixel"', element.textContent);
      const { borderRadius, boxShadow } = getComputedStyle(element);
      const tail = getComputedStyle(element, "::after");
      return { font: font?.status, borderRadius, outlines: boxShadow.split(/,(?![^()]*\))/).length, tail: tail.width };
    });
    assert.deepEqual(bubbleStyle, { font: "loaded", borderRadius: "0px", outlines: 4, tail: "2px" });
    const bubble = await cost.boundingBox();
    const crab = await companion.boundingBox();
    const x = Math.min(bubble.x, crab.x) - 4;
    const y = bubble.y - 4;
    await page.screenshot({ path: `${out}/${theme}-crab-cost.png`, clip: {
      x, y, width: Math.max(bubble.x + bubble.width, crab.x + crab.width) - x + 4, height: crab.y + crab.height - y + 4,
    } });
    await page.mouse.move(2, 2);
    await cost.waitFor({ state: "hidden" });
    await page.getByRole("textbox", { name: "Composer" }).focus();
    await page.keyboard.press("Shift+Tab");
    await page.getByRole("tooltip").waitFor();
    await page.keyboard.press("Tab");
    await cost.waitFor({ state: "hidden" });
    const sprite = await page.locator('.companion-sprite').evaluate((el) => getComputedStyle(el).backgroundImage);
    assert.match(sprite, /claude-companion\/idle.png/);
    assert.equal((await page.request.get('http://127.0.0.1:' + server.address().port + '/claude-companion/idle.png')).status(), 200);
    await page.locator('.composer-companion').click({ position: { x: 8, y: 16 } });
    await page.locator('.composer-companion[data-animation="poke-left"]').waitFor();
    await page.locator('.composer-companion').click({ position: { x: 40, y: 16 } });
    await page.locator('.composer-companion[data-animation="poke-right"]').waitFor();
    await page.locator('.composer-companion').click();
    await page.locator('.composer-companion').click();
    await page.locator('.composer-companion[data-animation="tickle"]').waitFor();
    await page.locator('.composer-companion[data-animation="idle"]').waitFor();
    const crabBox = await page.locator('.composer-companion').boundingBox();
    await page.mouse.move(crabBox.x + 24, crabBox.y + 16);
    await page.mouse.down();
    await page.mouse.move(crabBox.x - 50, crabBox.y + 16, { steps: 5 });
    await page.locator('.composer-companion[data-animation="drag"]').waitFor();
    await page.mouse.up();
    await page.locator('.composer-companion[data-animation="idle"]').waitFor();
    assert.ok((await page.locator('.composer-companion').boundingBox()).x < crabBox.x, 'drag repositions companion');
    for (const state of ["thinking", "working", "attention", "error", "typing", "compacting"]) {
      await page.getByRole("button", { name: state, exact: true }).click();
      await page.locator('.composer-companion[data-state="' + state + '"]').waitFor();
      const animation = state === "working" ? "building" : state === "attention" ? "notification" : state;
      await page.locator('.composer-companion[data-animation="' + animation + '"]').waitFor();
      await page.locator('.companion-art').screenshot({ path: out + '/' + theme + '-crab-' + state + '.png' });
    }
    await page.getByRole("button", { name: "working", exact: true }).click();
    const selectSubagents = (count) => page.getByRole("button", { name: `Running subagents: ${count}`, exact: true }).click();
    const waitForAnimation = (animation) => page.locator(`.composer-companion[data-animation="${animation}"]`).waitFor();
    await selectSubagents(1);
    await waitForAnimation("music");
    assert.match(await page.locator(".companion-sprite").evaluate((el) => getComputedStyle(el).backgroundImage), /music\.png/);
    await page.locator(".companion-art").screenshot({ path: `${out}/${theme}-crab-music.png` });
    const musicians = page.locator(".companion-musicians .companion-sprite-window");
    assert.equal(await musicians.count(), 0);
    await selectSubagents(2);
    await waitForAnimation("conducting");
    assert.equal(await musicians.count(), 2);
    for (const musician of await musicians.all()) {
      assert.match(await musician.locator(".companion-sprite").evaluate((el) => getComputedStyle(el).backgroundImage), /music\.png/);
    }
    await page.locator(".companion-art").screenshot({ path: `${out}/${theme}-crab-conducting.png` });
    const viewport = page.viewportSize();
    await page.setViewportSize({ width: 320, height: viewport.height });
    await selectSubagents(4);
    assert.equal(await musicians.count(), 3);
    for (const musician of await musicians.all()) {
      const box = await musician.boundingBox();
      assert.ok(box && box.x >= 0 && box.x + box.width <= 320, "the musicians fit in the narrow viewport");
    }
    await page.setViewportSize(viewport);
    await selectSubagents(2);
    await page.getByRole("button", { name: "attention", exact: true }).click();
    await waitForAnimation("notification");
    assert.equal(await musicians.count(), 0);
    await page.getByRole("button", { name: "compacting", exact: true }).click();
    await waitForAnimation("compacting");
    assert.equal(await musicians.count(), 0);
    await page.getByRole("button", { name: "working", exact: true }).click();
    await waitForAnimation("conducting");
    assert.equal(await musicians.count(), 2);
    await selectSubagents(1);
    await waitForAnimation("music");
    assert.equal(await musicians.count(), 0);
    await selectSubagents(0);
    await waitForAnimation("building");
    await page.getByRole("button", { name: "idle", exact: true }).click();
    await page.locator('.composer-companion[data-state="done"]').waitFor();
    await page.emulateMedia({ reducedMotion: "reduce" });
    assert.equal(await page.locator(".composer-companion").evaluate((el) => getComputedStyle(el).animationName), "none");
    // Media-query change listeners are delivered after emulateMedia resolves.
    await page.waitForTimeout(120);
    const still = await page.locator('.companion-sprite').evaluate((el) => getComputedStyle(el).transform);
    const rippleStill = await page.locator('.home-ripple-canvas').screenshot();
    await page.waitForTimeout(200);
    assert.equal(await page.locator('.companion-sprite').evaluate((el) => getComputedStyle(el).transform), still, 'reduced motion freezes sprite frames');
    assert.ok(rippleStill.equals(await page.locator('.home-ripple-canvas').screenshot()), 'reduced motion freezes background glyphs');
    await page.emulateMedia({ reducedMotion: "no-preference" });
    const field = page.locator('.home-ripple-canvas');
    assert.equal(await field.evaluate((el) => getComputedStyle(el).pointerEvents), 'none');
    const initialField = await field.screenshot();
    const fieldBox = await field.boundingBox();
    await page.mouse.click(fieldBox.x + fieldBox.width - 15, fieldBox.y + 100);
    await page.waitForTimeout(180);
    assert.ok(!initialField.equals(await field.screenshot()), 'blank home clicks reveal animated glyph waves');
    await page.getByRole("switch", { name: "Home usage dashboard" }).click();
    await page.getByText("12,340", { exact: true }).waitFor();
    for (const width of [1280, 390, 320]) {
      await page.setViewportSize({ width, height: 1000 });
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
      assert.equal(await page.locator(".home-usage").evaluate((el) => el.scrollWidth > el.clientWidth + 1), false);
      await page.locator(".composer-companion").hover();
      await cost.waitFor();
      const costBox = await cost.boundingBox();
      assert.ok(costBox && costBox.x >= 0 && costBox.x + costBox.width <= width, "tooltip fits in the viewport");
      await page.screenshot({ path: out + "/" + theme + "-" + width + ".png" });
      await page.locator(".home-usage-pricing summary").click();
      await page.getByText("Cache read", { exact: true }).scrollIntoViewIfNeeded();
      assert.equal(await page.locator(".home-usage").evaluate((el) => el.scrollWidth > el.clientWidth + 1), false);
      await page.screenshot({ path: out + "/" + theme + "-" + width + "-usage.png" });
      await page.locator(".home-usage-pricing summary").click();
    }
    await page.getByRole("button", { name: "Models", exact: true }).click();
    await page.getByRole("meter", { name: "provider/example-model" }).waitFor();
    assert.ok(await page.locator('.home-model-chart-day > span').count() > 0);
    await page.screenshot({ path: out + '/' + theme + '-models.png' });
    fail = true;
    await page.getByRole("button", { name: "7 days", exact: true }).click();
    await page.getByRole("alert").waitFor();
    fail = false;
    await page.getByRole("button", { name: "Retry", exact: true }).click();
    await page.getByRole("meter").waitFor();
    await page.reload();
    await page.getByText("12,340", { exact: true }).waitFor();
    assert.equal(await page.getByRole("switch", { name: "Home usage dashboard" }).getAttribute("aria-checked"), "true");
    await page.getByRole("switch", { name: "Home usage dashboard" }).click();
    await page.locator(".home-usage").waitFor({ state: "detached" });
    await page.getByRole("button", { name: "idle", exact: true }).click();
    await page.clock.install();
    await page.clock.runFor(3000);
    await page.mouse.move(2, 2);
    await page.clock.runFor(60001);
    await page.locator('.composer-companion[data-animation="sleeping"]').waitFor();
    await page.mouse.move(4, 4);
    await page.locator('.composer-companion[data-animation="waking"]').waitFor();
    await page.clock.runFor(1000);
    await page.locator('.composer-companion[data-animation="idle"]').waitFor();
    assert.deepEqual(errors, []);
    await page.close();
  }
  console.log("PASS home experience: default-on and opt-out, reference sprites, click interaction, local preferences, light/dark, 320–1280px, states, reduced motion, metrics, models and error/retry.");
} finally { await browser.close(); await new Promise((resolve) => server.close(resolve)); }
