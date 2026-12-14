import assert from "node:assert/strict";
import { once } from "node:events";
import { mkdir, writeFile } from "node:fs/promises";
import { chromium } from "playwright";
import { createDemoServer } from "./server.mjs";

const output = new URL("../docs/gallery/", import.meta.url);
const timeline = 'section[aria-labelledby="log-title"]';
const captures = [
  ["timeline", timeline, "#station-log .gt-surface svg > g"],
  ["pie", 'section[aria-labelledby="inventory-title"]', "#sample-inventory .gp-chart svg > g > path"],
  ["network", "#frequency-exhibit", "#frequency-map .gn-map svg > g"],
  ["timeline-3d", timeline, "#station-log-3d .gt3d-overlay .gt-node-label:not([hidden])"],
  ["globe", "main", "#globe canvas", "/globe"],
].filter(([name]) => process.argv.length <= 2 || process.argv.slice(2).includes(name));
assert.ok(captures.length, "Provide one or more gallery names: timeline, pie, network, timeline-3d, globe");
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
  await mkdir(output, { recursive: true });
  let currentRoute;
  for (const [name, target, ready, path = "/"] of captures) {
    if (path !== currentRoute) {
      await page.goto(`${origin}${path}`);
      currentRoute = path;
    }
    if (name === "timeline-3d") {
      await page.getByRole("group", { name: "Station log timeline view" }).getByRole("button", { name: "3D" }).click();
      await page.locator(ready).first().waitFor();
    } else {
      await page.locator(ready).first().waitFor({ state: "attached" });
    }
    await page.evaluate(async () => {
      await document.fonts.ready;
      await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    });
    const png = await page.locator(target).screenshot({ animations: "disabled" });
    assert.deepEqual(errors, [], "Gallery must load without errors");
    await writeFile(new URL(`${name}.png`, output), png);
  }
  console.log(`Captured ${captures.length} synthetic gallery views with Chromium ${browser.version()}.`);
} finally {
  await browser?.close();
  server.close();
}
