import assert from "node:assert/strict";
import { once } from "node:events";
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { after, before, test } from "node:test";
import { chromium } from "playwright";
import { createDemoServer } from "../../demo/server.mjs";

let browser, server, url;
before(async () => {
  server = createDemoServer().listen(0, "127.0.0.1");
  await once(server, "listening");
  url = `http://127.0.0.1:${server.address().port}`;
  browser = await chromium.launch();
});
after(async () => {
  await browser?.close();
  if (server) await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
});
const output = process.env.GRAPHITI_BAR_SCREENSHOTS ?? join(tmpdir(), "graphiti-bars-screenshots");

for (const width of [360, 768, 1280]) {
  test(`BAR-E/F: ${width}px layout, table accessibility, fixed geometry and screenshots in both orientations`, async (t) => {
    const page = await browser.newPage({ viewport: { width, height: 900 }, reducedMotion: "reduce" });
    t.after(() => page.context().close());
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await page.goto(url);
    const chart = page.locator("#observation-bars");
    const table = chart.getByRole("table", { name: "Observation-day coverage by station" });
    await table.waitFor();
    assert.equal(await table.getByRole("columnheader").count(), 3);
    assert.equal(await table.getByRole("rowheader").count(), 8);
    const tree = await table.ariaSnapshot();
    for (const name of ["Northern stations", "Southern stations", "Clifftop lookout", "45%", "<1%", "Withheld", "Synthetic log A"]) assert.ok(tree.includes(name), name);
    assert.equal(await chart.locator(".gb-track").count(), 4);
    assert.equal(await chart.locator('[data-bar-id="shelf"] .gb-track, [data-bar-id="island"] .gb-track').count(), 0);
    assert.match(await chart.locator('[data-bar-id="shelf"]').textContent(), /<1%.*no numeric estimate/);
    for (const orientation of ["horizontal", "vertical"]) {
      await page.selectOption("#bar-orientation", orientation);
      const ratio = await chart.locator('[data-bar-id="cliff"] .gb-track').evaluate((track, orientation) => {
        const outer = track.getBoundingClientRect();
        const inner = track.firstElementChild.getBoundingClientRect();
        return orientation === "horizontal" ? inner.width / (outer.width - 1) : inner.height / (outer.height - 1);
      }, orientation);
      assert.ok(Math.abs(ratio - .45) < .02, `${orientation} fraction ${ratio}`);
      const overflow = await chart.evaluate((root) => [...root.querySelectorAll("th, td, .gb-track")].some((node) => {
        const rect = node.getBoundingClientRect();
        return rect.left < 0 || rect.right > innerWidth || node.scrollWidth > node.clientWidth + 1;
      }));
      assert.equal(overflow, false);
      const endpoints = orientation === "horizontal" ? chart.locator(".gb-axis") : chart.locator(".gb-vertical").first();
      assert.deepEqual(await endpoints.locator(":scope > span:not(.gb-track)").allTextContents(),
        orientation === "horizontal" ? ["0%", "100%"] : ["100%", "0%"]);
      const motions = await chart.evaluate((root) => [...root.querySelectorAll("*")].filter((node) => {
        const css = getComputedStyle(node);
        return css.animationName !== "none" || css.transitionDuration !== "0s";
      }).length);
      assert.equal(motions, 0);
      await mkdir(output, { recursive: true });
      const png = await page.locator("#bars-exhibit").screenshot({ path: join(output, `bars-${width}-${orientation}.png`), animations: "disabled" });
      assert.ok(png.length > 1000);
    }
    await page.emulateMedia({ forcedColors: "active" });
    assert.notEqual(await chart.locator(".gb-fill").first().evaluate((node) => getComputedStyle(node).backgroundColor), "rgba(0, 0, 0, 0)");
    assert.deepEqual(errors, []);
  });
}

test("BAR-G: safe text, custom domain, independent update/destroy and text-only rendering", async (t) => {
  const page = await browser.newPage();
  t.after(() => page.context().close());
  await page.goto(url);
  const outcome = await page.evaluate(async () => {
    const { createBarModel } = await import("/dist/bars.js");
    const { mountBars } = await import("/dist/bars-browser.js");
    const host = document.createElement("div");
    document.body.prepend(host);
    const model = createBarModel({ records: [{ id: "x", label: "<img src=x>", value: 50, display: "<50 exactly>", metadata: "Source <script>" }], domain: [0, 200] }).value;
    const options = { caption: "Probe", describeMetadata: (record) => record.metadata };
    const a = mountBars(host, model, options);
    const b = mountBars(host, model, {
      ...options, textOnly: true,
      axisLabel() { throw new Error("Text-only rendering must not format graphical axes."); },
    });
    const roots = host.children;
    const before = {
      text: roots[0].textContent,
      images: host.querySelectorAll("img, script").length,
      fraction: roots[0].querySelector(".gb-fill").style.getPropertyValue("--gb-fraction"),
      hidden: roots[0].querySelector(".gb-track").getAttribute("aria-hidden"),
      textOnlyTracks: roots[1].querySelectorAll(".gb-track, .gb-axis").length,
    };
    a.update(createBarModel({ records: [] }).value);
    before.empty = roots[0].querySelectorAll("tbody tr").length;
    a.destroy();
    a.update(model);
    before.remaining = host.children.length;
    b.destroy();
    before.destroyed = host.children.length;
    return before;
  });
  assert.match(outcome.text, /<img src=x>.*<50 exactly>.*Source <script>/);
  assert.equal(outcome.images, 0);
  assert.equal(outcome.fraction, "0.25");
  assert.equal(outcome.hidden, "true");
  assert.equal(outcome.textOnlyTracks, 0);
  assert.equal(outcome.empty, 0);
  assert.equal(outcome.remaining, 1);
  assert.equal(outcome.destroyed, 0);
});

test("BAR-H: gallery has readable no-JavaScript fallback", async (t) => {
  const page = await browser.newPage({ javaScriptEnabled: false });
  t.after(() => page.context().close());
  await page.goto(url);
  assert.match(await page.locator("#bars-exhibit noscript").innerText(), /Clifftop lookout 45%.*below reporting threshold.*Withheld.*incomplete log/);
  assert.equal(await page.locator("#observation-bars .gb-track").count(), 0);
});

test("BAR-E: long unbroken axis labels wrap within a narrow chart", async (t) => {
  const page = await browser.newPage({ viewport: { width: 360, height: 900 } });
  t.after(() => page.context().close());
  await page.goto(url);
  const outcome = await page.evaluate(async () => {
    const { createBarModel } = await import("/dist/bars.js");
    const { mountBars } = await import("/dist/bars-browser.js");
    const host = document.createElement("div");
    document.body.prepend(host);
    mountBars(host, createBarModel({ records: [] }).value, {
      caption: "Long axis labels", axisLabel: (value) => `${value}${"measurement".repeat(12)}`,
    });
    const axis = host.querySelector(".gb-axis");
    const bounds = axis.getBoundingClientRect();
    return {
      values: [...axis.children].map((node) => node.textContent),
      fits: [...axis.children].every((node) => {
        const rect = node.getBoundingClientRect();
        return rect.left >= bounds.left && rect.right <= bounds.right &&
          node.scrollWidth <= node.clientWidth + 1;
      }) && axis.scrollWidth <= axis.clientWidth + 1,
    };
  });
  assert.deepEqual(outcome.values, [`0${"measurement".repeat(12)}`, `100${"measurement".repeat(12)}`]);
  assert.equal(outcome.fits, true);
});
