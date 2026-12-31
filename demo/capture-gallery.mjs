import assert from "node:assert/strict";
import { once } from "node:events";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";
import { mountChurchHistory, scrollToTrack } from "./church-history-capture-fixture.mjs";
import { createDemoServer } from "./server.mjs";

const output = process.env.GRAPHITI_CAPTURE_DIR || fileURLToPath(new URL("../docs/gallery/", import.meta.url));
const timeline = 'section[aria-labelledby="log-title"]';
const pie = 'section[aria-labelledby="inventory-title"]';
const observatory = "#production-timeline-exhibit";
const observatoryReady = "#production-timeline .gt-surface svg > g";
const churchHistory = "#church-history-probe";
const requested = process.argv.slice(2);
if (requested.length === 0 && process.env.GRAPHITI_CAPTURE) requested.push(process.env.GRAPHITI_CAPTURE);
const windows = new Map([
  ["ww2-decades", "1905-01-01/1962-01-01"],
  ["ww2-playback", "1905-01-01/1962-01-01"],
  ["ww2-years", "1936-07-01/1950-08-08"],
  ["ww2-months", "1944-05-01/1946-01-08"],
  ["ww2-phone", "1910-01-01/1992-01-01"],
  ["ww2-phone-horizontal-months", "1944-05-01/1946-01-08"],
  ["ww2-phone-horizontal-years", "1936-07-01/1950-08-08"],
  ["ww2-phone-horizontal-decades", "1905-01-01/1962-01-01"],
  ["ww2-preview-group", "1860-01-01/1993-01-01"],
  ["ww2-preview-route", "1905-01-01/1962-01-01"],
  ["ww2-dark-preview-route", "1905-01-01/1962-01-01"],
]);
const gallery = [
  ["timeline", timeline, "#station-log .gt-surface svg > g"],
  ["timeline-dense", "#dense-exhibit", "#dense-registry .gt-surface svg > g"],
  ["timeline-lifespan", "#lifespan-exhibit", "#lifespan-registry .gt-surface svg > g"],
  ["timeline-lifespan-vertical", "#lifespan-exhibit", "#lifespan-registry .gt-surface svg > g"],
  ["timeline-production", observatory, observatoryReady],
  ["timeline-scale-months", observatory, observatoryReady],
  ["named-lineage-churches", churchHistory, `${churchHistory} [data-gt-reveal="churches"]`],
  ["named-lineage-overview", churchHistory, `${churchHistory} [data-gt-reveal="overview"]`],
  ["ww2-states", "#ww2-states", "#states .gt-labels .gt-label"],
  ["ww2-events", "#ww2-events", "#war .gt-labels .gt-label"],
  ...[...windows.keys()].map((name) => [name, "#ww2-states", "#states .gt-labels :is(.gt-label, .gt-phone-row)"]),
  ["pie", pie, "#sample-inventory .gp-chart svg > g > path"],
  ["network", "#frequency-exhibit", "#frequency-map .gn-map svg > g"],
  ["network-frequency-3d", "#frequency-exhibit", "#frequency-map .gn-spatial-stage canvas"],
  ["network-time", "#recency-exhibit", "#recency-map .gn-map svg"],
  ["network-recency-3d", "#recency-exhibit", "#recency-map .gn-spatial-stage canvas"],
  ...["radar", "fit", "detail", "midscale", "mobile",
    "shaded-fit", "shaded-detail", "shaded-midscale", "shaded-mobile"].map((stage) =>
    [`network-packed-${stage}`, "#packed-network-exhibit", "#packed-network-map .gn-packed-boundary"]),
  ["bars", "#bars-exhibit", "#observation-bars .gb-track"],
  ["lineage", "#lineage-exhibit", "#program-lineage [data-lineage-node]"],
  ["explore-3d", ".explore-3d", ".explore-3d dl"],
  ["timeline-3d", timeline, "#station-log-3d .gt3d-overlay .gt-node-label:not([hidden])"],
  ["timeline-3d-mobile", timeline, "#station-log-3d .gt3d-stage canvas"],
  ["pie-3d", pie, "#sample-inventory .gp3d-stage"],
  ["globe", "main", "#globe canvas", "/globe"],
  ["motion-settings", "#motion-panel .atlas-panel", "#motion-panel summary"],
];
const names = new Set(gallery.map(([name]) => name));
for (const name of requested) {
  assert.ok(names.has(name), `Unknown capture: ${name}\nAvailable captures: ${[...names].join(", ")}`);
}
const captures = gallery.filter(([name]) => requested.length === 0 || requested.includes(name));
const server = createDemoServer().listen(0, "127.0.0.1");
let browser;
let namedLineageBrowser;

try {
  await once(server, "listening");
  const origin = `http://127.0.0.1:${server.address().port}`;
  browser = await chromium.launch({ args: ["--enable-unsafe-swiftshader"], ignoreDefaultArgs: ["--hide-scrollbars"] });
  const pageOptions = {
    viewport: { width: 1280, height: 900 },
    deviceScaleFactor: 1,
    colorScheme: "light",
    reducedMotion: "reduce",
  };
  const errors = [];
  async function newPage(options, instance = browser) {
    const page = await instance.newPage({ ...pageOptions, ...options });
    page.on("pageerror", (error) => errors.push(error.message));
    // Reloading for a new viewport cancels in-flight asset loads; those aborts are not gallery errors.
    page.on("requestfailed", (request) => {
      if (request.failure().errorText !== "net::ERR_ABORTED") errors.push(`${request.url()}: ${request.failure().errorText}`);
    });
    page.on("response", (response) => {
      if (!response.ok()) errors.push(`${response.status()} ${response.url()}`);
    });
    await page.route("**/*", (route) => new URL(route.request().url()).origin === origin ? route.continue() : route.abort());
    return page;
  }
  const defaultPage = await newPage();
  await mkdir(output, { recursive: true });
  let currentRoute;
  let count = 0;
  for (const [name, target, ready, path = "/"] of captures) {
    const packed = name.startsWith("network-packed-");
    const namedLineage = target === churchHistory;
    const isolated = packed || namedLineage;
    const phoneDetail = name.startsWith("ww2-phone-horizontal-");
    const mobile = name.endsWith("-mobile") || name.startsWith("ww2-phone");
    const midscale = packed && name.endsWith("-midscale");
    const viewport = midscale ? { width: 1227, height: 870 } : mobile ? { width: packed ? 320 : 390, height: 844 } :
      { width: windows.has(name) || isolated ? 1440 : 1280, height: 900 };
    let instance = browser;
    if (namedLineage) {
      // Preserve Playwright's default hidden scrollbars for the historical fixture.
      namedLineageBrowser ??= await chromium.launch({ args: ["--enable-unsafe-swiftshader"] });
      instance = namedLineageBrowser;
    }
    const page = isolated ? await newPage({ viewport, deviceScaleFactor: midscale ? 1.5 : 1 }, instance) : defaultPage;
    const touch = phoneDetail || name === "timeline-3d-mobile" ? await page.context().newCDPSession(page) : null;
    await touch?.send("Emulation.setTouchEmulationEnabled", { enabled: true });
    if (path !== currentRoute || mobile || isolated || windows.has(name) || page.viewportSize().width !== viewport.width) {
      if (!isolated) await page.setViewportSize(viewport);
      await page.goto(`${origin}${path}`);
      if (!isolated) currentRoute = path;
    }
    if (packed) await page.addStyleTag({
      content: `html { overflow-y: scroll; } .mast, main > :not(:has(${target})), main > :has(${target}) > :not(${target}) { display: none !important; }`,
    });
    if (target === observatory) await page.locator(target).scrollIntoViewIfNeeded();
    if (namedLineage) {
      const churches = name === "named-lineage-churches";
      await mountChurchHistory(page, churches ? "horizontal" : "vertical");
      const host = page.locator(target);
      await host.locator('[data-gt-reveal="overview"]').waitFor();
      if (churches) {
        const plot = host.locator(".gt-viewport");
        await scrollToTrack(plot, "Lutheran");
        await host.getByRole("button", { name: "Lutheran", exact: true }).press("Enter");
        await host.locator('[data-gt-reveal="eras"]').waitFor();
        await scrollToTrack(plot, "Synod mergers and realignment");
        await host.getByRole("button", { name: "Synod mergers and realignment", exact: true }).press("Enter");
        await page.locator(ready).waitFor();
        await plot.evaluate((el) => el.scrollTo(el.scrollWidth, el.scrollHeight));
        await host.locator('.gt-named-header[data-gt-lineage-node="elca"]').waitFor({ state: "attached" });
      }
      await page.mouse.move(0, 0);
      await host.scrollIntoViewIfNeeded();
    } else if (name.startsWith("timeline-3d")) {
      await page.getByRole("group", { name: "Station log timeline view" }).getByRole("button", { name: "3D" }).click();
      await page.locator(ready).first().waitFor();
    } else if (name === "pie-3d") {
      await page.locator("#sample-3d").click();
      await page.locator(ready).waitFor();
    } else if (name === "network-frequency-3d" || name === "network-recency-3d") {
      const exhibit = page.locator(target);
      await exhibit.getByRole("button", { name: "3D", exact: true }).click();
      await page.locator(ready).waitFor();
      const recency = name === "network-recency-3d";
      if (recency) {
        await exhibit.getByRole("button", { name: "Orbit right", exact: true }).click();
        await exhibit.getByRole("button", { name: "Orbit down", exact: true }).click();
      }
      await exhibit.getByLabel("Find a node or relationship")
        .selectOption(JSON.stringify(["node", recency ? "relay-60" : "oro"]));
    } else {
      await page.locator(ready).first().waitFor({ state: "attached" });
    }
    if (target === observatory) {
      const records = name === "timeline-scale-months" ? "1000" : "109";
      const fixture = page.locator("#observatory-fixture");
      if (await fixture.inputValue() !== records) await fixture.selectOption(records);
      if (name === "timeline-scale-months") {
        await page.locator("#observatory-level").selectOption("months");
        await page.locator(target).getByRole("button", { name: "Jump to level" }).click();
        await page.locator('#production-timeline .graphiti-timeline[data-level="months"]').waitFor();
      }
    }
    if (windows.has(name)) {
      if (mobile || name.includes("preview")) {
        // Tall screenshots can resize preceding exhibits and shift the clip after measurement.
        await page.addStyleTag({ content: ".mast, main > :not(#ww2-states), body > footer { display: none !important; }" });
      }
      await page.locator("#states-period").evaluate((select, range) => {
        const option = new Option("Comparison", range);
        select.add(option);
        select.value = range;
        select.dispatchEvent(new Event("change"));
        option.remove();
      }, windows.get(name));
      if (phoneDetail) {
        const root = page.locator("#states");
        await root.locator(".gt-viewport[data-orientation='vertical']").waitFor();
        await root.getByRole("button", { name: "Switch timeline orientation" }).click();
        await root.locator(".gt-viewport[data-orientation='horizontal']").waitFor();
        await page.locator(target).evaluate((node) => node.scrollIntoView({ block: "start" }));
      } else if (name.includes("preview")) {
        if (name === "ww2-dark-preview-route") {
          await page.locator("#states .graphiti-timeline").evaluate((root) => root.dataset.theme = "dark");
        }
        const kind = name.endsWith("-group") ? "group" : "route";
        const classes = kind === "route" ? ".gt-edge-label" : ".gt-group-label";
        const selector = `#states ${classes}[data-gt-action^='["${kind}",'][data-gt-action*="zone-us"]:not([tabindex="-1"])`;
        // Changing the date window can replace controls before the first paint settles.
        await page.waitForFunction((selector) => {
          const control = Array.from(document.querySelectorAll(selector))
            .find((button) => button.getClientRects().length > 0);
          if (!control) return false;
          if (control.getAttribute("aria-expanded") === "true") {
            return !!document.querySelector("#states .gt-preview:not([hidden])");
          }
          control.scrollIntoView({ block: "nearest" });
          if (document.activeElement === control) control.blur();
          control.focus({ preventScroll: true });
          return false;
        }, selector);
      } else if (name === "ww2-playback") {
        await page.locator("#motion-panel summary").click();
        await page.locator("#motion-panel").getByRole("checkbox", { name: "playback", exact: true }).check();
        await page.mouse.move(0, 0);
        // Play then pause from the header so the strip's scrubber is available.
        const play = page.locator("#states").getByRole("button", { name: "Play history", exact: true });
        await play.click();
        await play.click();
        await page.locator("#states").getByRole("slider", { name: "Playback date" }).evaluate((slider) => {
          slider.value = String(Date.parse("1944-06-01") / 86_400_000);
          slider.dispatchEvent(new Event("input"));
        });
        await page.locator("#states .gt-playback-cursor").waitFor();
      }
    }
    if (name === "motion-settings") {
      await page.locator("#motion-panel summary").click();
    }
    if (name === "explore-3d") {
      await page.locator(".atlas-actions summary").filter({ hasText: "Explore in 3D" }).click();
    }
    if (name === "network-time") {
      await page.locator("#motion-panel summary").click();
      await page.getByLabel("networkTime", { exact: true }).check();
      await page.locator("#recency-map input[type=range]").fill("6");
      await page.getByLabel("networkTime", { exact: true }).evaluate((input) => {
        input.closest("details").open = false;
      });
    }
    if (name.startsWith("network-packed-shaded-")) {
      await page.getByRole("checkbox", { name: "Shade bands" }).check();
      await page.locator("#packed-network-map .gn-shaded").waitFor();
    }
    if (name === "network-packed-radar") {
      await page.evaluate(async () => {
        const { mountNetwork } = await import("/dist/network-browser.js");
        const { packedNetwork, packedNetworkOptions } = await import("/demo/network-fixtures.mjs");
        const host = document.getElementById("packed-network-map");
        window.graphitiPackedNetwork.destroy();
        const result = mountNetwork(host, packedNetwork, {
          ...packedNetworkOptions, layout: { ...packedNetworkOptions.layout, mode: "radar" },
        });
        if (!result.ok) throw new Error(JSON.stringify(result.diagnostics));
      });
    } else if (packed && name.endsWith("-detail")) {
      const map = page.locator("#packed-network-map .gn-map");
      await map.press("+");
      await map.press("+");
      await page.evaluate((id) => window.graphitiPackedNetwork.select({ kind: "node", id }),
        name.includes("-shaded-") ? "relay-0-002" : "relay-0-000");
    }
    if (name === "lineage") {
      await page.locator("#program-lineage").getByRole("button", { name: "Fit lineage", exact: true }).click();
    }
    if (name === "timeline-lifespan-vertical") {
      // The 960x700 plot is the acceptance size, so capture it at the 1440x900 desktop it was measured at.
      await page.setViewportSize({ width: 1440, height: 900 });
      await page.locator("#lifespan-registry").getByRole("button", { name: "Switch timeline orientation" }).click();
      await page.locator("#lifespan-registry .gt-viewport[data-orientation='vertical']").waitFor();
    }
    await page.evaluate(async () => {
      await document.fonts.ready;
      await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    });
    let png;
    if (packed) {
      const clip = await page.locator(target).evaluate((section) => {
        const rect = section.getBoundingClientRect();
        const x = Math.max(0, Math.floor(rect.left + scrollX) - 12);
        const y = Math.max(0, Math.floor(rect.top + scrollY) - 12);
        const right = Math.min(document.documentElement.clientWidth, Math.ceil(rect.right + scrollX) + 16);
        return { x, y, width: right - x, height: Math.ceil(rect.bottom + scrollY) + 12 - y, scale: devicePixelRatio };
      });
      const session = await page.context().newCDPSession(page);
      const { data } = await session.send("Page.captureScreenshot", { format: "png", clip, captureBeyondViewport: true });
      png = Buffer.from(data, "base64");
      console.log(`${name}: ${clip.width}x${clip.height} CSS px at DPR ${midscale ? 1.5 : 1}`);
    } else {
      png = await (phoneDetail || name.includes("preview") ? page : page.locator(target)).screenshot({ animations: "disabled" });
    }
    assert.deepEqual(errors, [], "Gallery must load without errors");
    await writeFile(join(output, `${name}.png`), png);
    count++;
    if (name === "explore-3d" || name === "motion-settings") {
      await page.locator(".atlas-actions details[open] summary").click();
    }
    if (isolated) await page.context().close();
    if (name === "network-time") {
      await page.locator("#motion-panel summary").click();
      await page.getByLabel("networkTime", { exact: true }).uncheck();
      await page.locator("#motion-panel summary").click();
    }
    await touch?.send("Emulation.setTouchEmulationEnabled", { enabled: false });
    await touch?.detach();
    if (name === "timeline-lifespan-vertical") {
      await page.locator("#lifespan-registry").getByRole("button", { name: "Switch timeline orientation" }).click();
      await page.setViewportSize({ width: 1280, height: 900 });
    }
    if (name === "pie-3d") {
      await page.locator("#sample-inventory").getByRole("button", { name: "Orbit right", exact: true }).click({ clickCount: 3 });
      await page.locator("#sample-variant").click();
      const rotated = await page.locator(target).screenshot({ animations: "disabled" });
      assert.deepEqual(errors, [], "3D pie must render without errors");
      await writeFile(join(output, "pie-3d-rotated.png"), rotated);
      count++;
    }
  }
  console.log(`Captured ${count} gallery views with Chromium ${browser.version()}.`);
} finally {
  try {
    await Promise.all([browser?.close(), namedLineageBrowser?.close()]);
  } finally {
    server.close();
  }
}
