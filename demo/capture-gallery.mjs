import assert from "node:assert/strict";
import { once } from "node:events";
import { mkdir, writeFile } from "node:fs/promises";
import { chromium } from "playwright";
import { createDemoServer } from "./server.mjs";

const output = new URL("../docs/gallery/", import.meta.url);
const captures = [
  ["timeline", 'section[aria-labelledby="log-title"]', "#station-log .gt-surface svg > g"],
  ["pie", 'section[aria-labelledby="inventory-title"]', "#sample-inventory .gp-chart svg > g > path"],
  ["network", "#frequency-exhibit", "#frequency-map .gn-map svg > g"],
  ["bars", "#bars-exhibit", "#observation-bars .gb-track"],
  ["lineage", "#lineage-exhibit", "#program-lineage [data-lineage-node]"],
];
const requested = process.argv[2] ?? process.env.GRAPHITI_CAPTURE;
const selected = captures.filter(([name]) => !requested || name === requested);
const capture3D = !requested || requested === "timeline-3d";
const capturePie3D = !requested || requested === "pie-3d";
assert.ok(selected.length || capture3D || capturePie3D, "Unknown gallery exhibit.");
const server = createDemoServer().listen(0, "127.0.0.1");
let browser;

try {
  await once(server, "listening");
  const origin = `http://127.0.0.1:${server.address().port}`;
  browser = await chromium.launch({ args: ["--enable-unsafe-swiftshader"] });
  const page = await browser.newPage({
    viewport: { width: 1280, height: 900 },
    deviceScaleFactor: 1,
    colorScheme: "light",
    reducedMotion: "reduce",
  });
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("requestfailed", (request) => errors.push(`${request.url()}: ${request.failure().errorText}`));
  page.on("response", (response) => {
    if (!response.ok()) errors.push(`${response.status()} ${response.url()}`);
  });
  await page.route("**/*", (route) => {
    if (new URL(route.request().url()).origin === origin) return route.continue();
    return route.abort();
  });
  await page.goto(origin);
  for (const [, , ready] of selected) {
    await page.locator(ready).first().waitFor({ state: "attached" });
  }
  await page.evaluate(async () => {
    await document.fonts.ready;
    await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  });
  await mkdir(output, { recursive: true });
  for (const [name, target] of selected) {
    if (name === "lineage") await page.locator("#program-lineage").getByRole("button", { name: "Fit lineage", exact: true }).click();
    const png = await page.locator(target).screenshot({ animations: "disabled" });
    assert.deepEqual(errors, [], "Gallery must load without errors");
    await writeFile(new URL(`${name}.png`, output), png);
  }
  if (capture3D) {
    await page.getByRole("group", { name: "Station log timeline view" }).getByRole("button", { name: "3D" }).click();
    await page.locator("#station-log-3d .gt3d-overlay .gt-node-label:not([hidden])").first().waitFor();
    await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    const spatial = await page.locator(captures[0][1]).screenshot({ animations: "disabled" });
    assert.deepEqual(errors, [], "3D timeline must render without errors");
    await writeFile(new URL("timeline-3d.png", output), spatial);
  }
  if (capturePie3D) {
    await page.locator("#sample-3d").click();
    await page.locator("#sample-inventory .gp3d-stage").waitFor();
    const pieTarget = page.locator('section[aria-labelledby="inventory-title"]');
    await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    await writeFile(new URL("pie-3d.png", output), await pieTarget.screenshot({ animations: "disabled" }));
    await page.locator("#sample-inventory").getByRole("button", { name: "Orbit right", exact: true }).click({ clickCount: 3 });
    await page.locator("#sample-variant").click();
    await writeFile(new URL("pie-3d-rotated.png", output), await pieTarget.screenshot({ animations: "disabled" }));
    assert.deepEqual(errors, [], "3D pie must render without errors");
  }
  console.log(`Captured ${selected.length + Number(capture3D) + 2 * Number(capturePie3D)} synthetic gallery views with Chromium ${browser.version()}.`);
} finally {
  await browser?.close();
  server.close();
}
