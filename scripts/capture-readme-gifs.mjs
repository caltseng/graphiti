import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { once } from "node:events";
import { copyFile, mkdir, mkdtemp, rm, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { chromium } from "playwright";
import { createDemoServer } from "../demo/server.mjs";

const output = new URL("../docs/gallery/motion/", import.meta.url);
const viewport = { width: 1120, height: 1080 };
const seconds = 7;
const ffmpeg = process.env.FFMPEG || "ffmpeg";
const button = (root, name) => root.getByRole("button", { name, exact: true });

async function enable(page, capability) {
  const panel = page.locator("#motion-panel");
  await panel.locator("summary").click();
  await panel.getByRole("checkbox", { name: capability, exact: true }).check();
  await panel.locator("summary").click();
}

async function releaseFocus(page) {
  await page.mouse.move(0, 0);
  await page.evaluate(() => document.activeElement?.blur());
}

const captures = {
  "timeline-zoom": {
    top: "#station-log",
    bottom: "#station-log .gt-viewport",
    async prepare(page) {
      const chart = page.locator("#station-log");
      const level = () => chart.locator(".graphiti-timeline:visible").getAttribute("data-level");
      await chart.locator(".gt-surface svg > g").first().waitFor({ state: "attached" });
      const fit = button(chart, "Fit timeline");
      await fit.click();
      const overview = await level();
      const zoom = button(chart, "Zoom in");
      return async (at) => {
        await at(650, () => zoom.click());
        await at(1800, () => zoom.click());
        await at(2950, () => zoom.click());
        assert.notEqual(await level(), overview, "Zoom must reveal a different semantic level");
        await at(5150, () => fit.click());
        await releaseFocus(page);
        assert.equal(await level(), overview);
      };
    },
  },
  "timeline-playback": {
    top: "#war",
    bottom: "#war .gt-viewport",
    async prepare(page) {
      await page.locator("#war-period").selectOption("1944-04-01/1945-10-01");
      await enable(page, "playback");
      const chart = page.locator("#war");
      const play = button(chart, "Play history");
      const controls = chart.getByRole("group", { name: "Timeline playback", includeHidden: true });
      const scrubber = controls.getByRole("slider", { name: "Playback date", includeHidden: true });
      const cursor = chart.locator(".gt-playback-cursor");
      await play.waitFor({ state: "visible" });
      assert.ok(await controls.isHidden(), "Playback controls must start hidden");
      const start = await scrubber.inputValue();
      return async (at) => {
        await at(650, async () => {
          await play.click();
          await controls.waitFor({ state: "visible" });
          await controls.getByLabel("Speed").selectOption("2");
        });
        await at(2500, async () => {
          assert.ok(Number(await scrubber.inputValue()) > Number(start), "Playback must advance the date");
          assert.ok(await cursor.isVisible());
          await releaseFocus(page);
        });
        await at(4600, () => button(controls, "Stop").click());
        await releaseFocus(page);
        assert.equal(await scrubber.inputValue(), start);
        assert.equal(await play.getAttribute("aria-pressed"), "false");
        assert.ok(await cursor.isHidden(), "Stop must hide the playback cursor");
        assert.ok(await controls.isHidden(), "Stop must hide the playback controls");
      };
    },
  },
  "pie-drill": {
    top: ".pie-demo-tools",
    bottom: "#sample-inventory .gp-plot",
    async prepare(page) {
      const chart = page.locator("#sample-inventory");
      const title = chart.locator(".gp-title");
      const category = (id) => chart.locator(`.gp-callouts button[data-gp-id="${id}"]`);
      const breadcrumb = button(page.getByRole("navigation", { name: "Sample breakdown path" }),
        "Samples from the coastal survey");
      const initialTitle = await title.textContent();
      return async (at) => {
        await at(950, () => category("shallows").click());
        assert.equal(await title.textContent(), "Shallow shelf");
        await at(2300, () => category("shore").click());
        assert.equal(await title.textContent(), "Rocky shore");
        await at(4750, () => breadcrumb.click());
        await releaseFocus(page);
        assert.equal(await title.textContent(), initialTitle);
      };
    },
  },
  "globe-journey": {
    path: "/globe",
    top: "#globe",
    bottom: ".graphiti-globe-journey",
    async prepare(page) {
      // Leave scroll room when the itinerary clears its arrival status in flight.
      await page.addStyleTag({ content: "body { padding-bottom: 64px; }" });
      await enable(page, "journeys");
      const journey = page.getByRole("region", { name: "Globe journey" });
      const amber = button(journey, "Amber Beacon");
      const meridian = button(journey, "Meridian Relay");
      const idle = async (stop) => {
        await journey.locator('button[aria-current="step"]').filter({ hasText: stop }).waitFor();
        await journey.getByRole("button", { name: "Pause journey", exact: true, disabled: true }).waitFor();
      };
      await amber.click();
      await idle("Amber Beacon");
      return async (at) => {
        await at(650, () => meridian.evaluate((stop) => stop.click()));
        await idle("Meridian Relay");
        await at(3650, () => amber.evaluate((stop) => stop.click()));
        await idle("Amber Beacon");
        await releaseFocus(page);
      };
    },
  },
  "network-over-time": {
    top: "#recency-map",
    bottom: "#recency-map .gn-map",
    async prepare(page) {
      await enable(page, "networkTime");
      const chart = page.locator("#recency-map");
      const slider = chart.getByRole("slider", { name: "Observation date" });
      await slider.press("End");
      const last = await slider.inputValue();
      await slider.press("Home");
      const first = await slider.inputValue();
      return async (at) => {
        for (const [ms, value] of [[650, "3"], [1950, "6"], [3250, last], [5050, first]]) {
          await at(ms, () => slider.fill(value));
          assert.equal(await slider.inputValue(), value);
        }
        await releaseFocus(page);
      };
    },
  },
};

async function record(browser, origin, temp, name, { path = "/", top, bottom, prepare }) {
  const context = await browser.newContext({
    viewport, deviceScaleFactor: 1, colorScheme: "light", reducedMotion: "no-preference",
    timezoneId: "UTC", locale: "en-US", serviceWorkers: "block",
    recordVideo: { dir: temp, size: viewport },
  });
  const errors = [];
  let page, crop;
  try {
    await context.route("**/*", (route) =>
      new URL(route.request().url()).origin === origin ? route.continue() : route.abort());
    page = await context.newPage();
    page.on("pageerror", (error) => errors.push(error.message));
    page.on("response", (response) => {
      if (!response.ok()) errors.push(`${response.status()} ${response.url()}`);
    });
    await page.goto(`${origin}${path}`);
    await page.addStyleTag({ content: "html { overflow-anchor: none; }" });
    const run = await prepare(page);
    await releaseFocus(page);
    await page.locator(top).evaluate((element) => {
      scrollTo(0, scrollY + element.getBoundingClientRect().top - 16);
    });
    await page.evaluate(async () => {
      await document.fonts.ready;
      const finite = document.getAnimations().filter((animation) =>
        Number.isFinite(animation.effect?.getComputedTiming().endTime));
      await Promise.all(finite.map((animation) => animation.finished.catch((error) => {
        // Retargeting a chart (such as dragging its date slider) can cancel the old animation.
        if (error.name !== "AbortError") throw error;
      })));
    });
    const a = await page.locator(top).boundingBox();
    const b = await page.locator(bottom).boundingBox();
    const even = (value) => Math.floor(value / 2) * 2;
    crop = [even(a.width), even(b.y + b.height - a.y + 10), even(a.x), even(a.y)];
    assert.ok(crop[2] >= 4 && crop[3] >= 0 && crop[2] + crop[0] <= viewport.width &&
      crop[3] + crop[1] <= viewport.height, `${name}: chart must fit the recording viewport (${crop})`);
    // Keep Chromium emitting video frames during still holds. The tick is outside the crop.
    await page.addStyleTag({ content: `
      html::before {
        content: ""; position: fixed; inset: 0 auto auto 0; width: 3px; height: 3px;
        z-index: 99998; background: black; animation: capture-tick 250ms linear infinite alternate;
      }
      @keyframes capture-tick { to { background: white; } }
    ` });
    const start = await page.addStyleTag({ content: `
      html::after {
        content: ""; position: fixed; inset: 0; z-index: 99999;
        background: black; animation: capture-slate 300ms linear infinite alternate;
      }
      @keyframes capture-slate { to { background: #080808; } }
    ` });
    // The black slate gives FFmpeg a start timestamp independent of gallery load time.
    await sleep(900);
    await start.evaluate((style) => style.remove());
    const t0 = performance.now();
    await run(async (ms, action) => {
      await sleep(Math.max(0, t0 + ms - performance.now()));
      await action();
    });
    assert.ok(performance.now() - t0 < (seconds - 0.4) * 1000, `${name}: leave time for the loop to settle`);
    await sleep(Math.max(0, t0 + (seconds + 0.35) * 1000 - performance.now()));
    assert.deepEqual(errors, [], "Gallery must load without errors");
  } finally {
    await context.close();
  }
  const video = await page.video().path();
  const base = ["-hide_banner", "-nostdin", "-i", video];
  const report = execFileSync(ffmpeg, [...base, "-loglevel", "error", "-vf",
    "blackdetect=d=0.25:pic_th=0.90:pix_th=0.05,metadata=mode=print:key=lavfi.black_end:file=-",
    "-an", "-f", "null", "-"], { encoding: "utf8" });
  const marker = /lavfi\.black_end=([\d.]+)/.exec(report);
  assert.ok(marker, `${name}: start slate was not captured`);
  const gif = join(temp, `${name}.gif`);
  const filters = `trim=start=${marker[1]},setpts=PTS-STARTPTS,crop=${crop.join(":")},fps=12,` +
    `tpad=stop_mode=clone:stop_duration=1,trim=duration=${seconds},scale=800:-2:flags=lanczos,split[a][b];` +
    "[a]palettegen=stats_mode=diff[p];[b][p]paletteuse=dither=bayer:bayer_scale=4:diff_mode=rectangle";
  execFileSync(ffmpeg, [...base, "-loglevel", "error", "-filter_complex_threads", "1",
    "-filter_complex", filters, "-an", "-loop", "0", gif], { stdio: "inherit" });
  return gif;
}

const names = process.argv.slice(2);
for (const name of names) assert.ok(Object.hasOwn(captures, name), `Unknown recording: ${name}`);
const temp = await mkdtemp(join(tmpdir(), "graphiti-readme-"));
const server = createDemoServer();
let browser;
try {
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const origin = `http://127.0.0.1:${server.address().port}`;
  browser = await chromium.launch({ args: ["--enable-unsafe-swiftshader"] });
  const recorded = new Map();
  let total = 0;
  for (const [name, capture] of Object.entries(captures)) {
    const selected = !names.length || names.includes(name);
    const gif = selected ? await record(browser, origin, temp, name, capture) : new URL(`${name}.gif`, output);
    const { size } = await stat(gif);
    assert.ok(size <= 5_000_000, `${name}.gif exceeds 5 MB (${size} bytes)`);
    total += size;
    if (selected) recorded.set(name, gif);
    console.log(`${name}.gif: ${size.toLocaleString("en-US")} bytes`);
  }
  assert.ok(total <= 15_000_000, `README motion exceeds 15 MB (${total} bytes)`);
  await mkdir(output, { recursive: true });
  for (const [name, file] of recorded) await copyFile(file, new URL(`${name}.gif`, output));
} finally {
  try {
    await browser?.close();
    if (server.listening) await new Promise((resolve, reject) => {
      server.close((error) => error ? reject(error) : resolve());
    });
  } finally {
    await rm(temp, { recursive: true, force: true });
  }
}
