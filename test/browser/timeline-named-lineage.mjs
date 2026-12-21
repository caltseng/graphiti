import assert from "node:assert/strict";
import { join } from "node:path";
import { test } from "node:test";
import { nextFrame, pageFor } from "./timeline-helpers.mjs";

async function gallery(t, width = 1440) {
  const page = await pageFor(t, {
    viewport: { width, height: 900 },
    ...(process.env.GRAPHITI_LINEAGE_VIDEO && width === 1440
      ? { recordVideo: { dir: process.env.GRAPHITI_LINEAGE_VIDEO, size: { width, height: 900 } } } : {}),
  });
  page.setDefaultTimeout(5000);
  const host = page.locator("#named-timeline");
  await page.waitForFunction(() => {
    const host = document.getElementById("named-timeline");
    if (host.querySelector("[data-gt-reveal]")) return true;
    host.scrollIntoView({ block: "center" });
    return false;
  });
  await host.locator('[data-gt-reveal="overview"]').waitFor();
  return { page, host, plot: host.locator(".gt-viewport"), form: page.locator("#named-timeline-options") };
}

async function capture(host, orientation, level) {
  const dir = process.env.GRAPHITI_LINEAGE_CAPTURES;
  if (!dir) return;
  await host.page().mouse.move(0, 0);
  await host.scrollIntoViewIfNeeded();
  await host.screenshot({ path: join(dir, `${orientation}-${level}.png`) });
}

async function checkCaptionClearance(host) {
  const intersections = await host.locator(".gt-named-plot").evaluate(plot => {
    const vertical = plot.closest(".gt-viewport").dataset.orientation === "vertical";
    return [...plot.querySelectorAll(".gt-named-era")].flatMap(text => {
      const { x, y, width, height } = text.getBBox();
      return [...plot.querySelectorAll(".gt-named-wire")].flatMap(path => {
        const { x: a, y: b, width: w, height: h } = path.getBBox();
        const overlap = vertical ? b > y && b < y + height && a < x + width && a + w > x :
          a > x && a < x + width && b < y + height && b + h > y;
        return overlap ? [text.textContent] : [];
      });
    });
  });
  assert.deepEqual(intersections, []);
}

async function paintTime(host, action, match) {
  await host.evaluate(el => { el.dataset.testStart = performance.now(); });
  await action();
  if (match) await match.waitFor();
  await nextFrame(host.page());
  return host.evaluate(el => Math.round(performance.now() - Number(el.dataset.testStart)));
}

async function checkHeaders(host) {
  const defects = await host.locator(".gt-named-header strong").evaluateAll(labels => labels.flatMap(label => {
    const text = label.getBoundingClientRect(), cell = label.parentNode.getBoundingClientRect();
    return text.height === 0 || label.scrollWidth > label.clientWidth + 1 || text.bottom > cell.bottom ||
      text.top < cell.top ? [label.textContent] : [];
  }));
  assert.deepEqual(defects, []);
}

for (const orientation of ["horizontal", "vertical"]) {
  test(`Named lineage progression, dated merger, and host selection (${orientation})`, async t => {
    const { page, host, plot, form } = await gallery(t);
    if (orientation === "vertical") {
      await form.getByLabel("Default orientation").selectOption(orientation);
      await host.locator('.gt-viewport[data-orientation="vertical"]').waitFor();
    }
    const headers = host.locator(".gt-named-header");
    assert.equal(await host.locator(".gt-named-header[data-gt-lineage-node]").count(), 0);
    assert.ok(await host.locator(".gt-named-wire").count());
    await checkCaptionClearance(host);
    await capture(host, orientation, "overview");
    for (const key of ["lane:Eastern", "lane:United"]) {
      await plot.evaluate((element, key) => {
        const end = key === "lane:United" ? 1e6 : 0;
        element.scrollTo(end, end);
      }, key);
      await host.locator(`[data-gt-track="${key}"]`).waitFor();
      await checkHeaders(host);
    }
    await plot.evaluate(el => el.scrollTo(0, 0));
    await nextFrame(page);
    const erasMs = await paintTime(host, () => host.getByRole("button", { name: "Lutheran", exact: true }).click(),
      host.locator('[data-gt-reveal="eras"]'));
    assert.equal(await headers.count(), 3);
    await checkHeaders(host);
    await capture(host, orientation, "eras");
    const churchesMs = await paintTime(host, () => host.getByRole("button", { name: "Synod mergers and realignment", exact: true }).click(),
      host.locator('[data-gt-reveal="churches"]'));
    assert.equal(await host.locator('.gt-named-header[data-gt-lineage-node="reformation"]').count(), 1);
    await checkHeaders(host);
    await capture(host, orientation, "churches");
    const successor = host.locator('[data-gt-lineage-node="evangelical"]');
    if (!await successor.count()) {
      await plot.evaluate(el => el.scrollTo(1e6, 1e6));
      await nextFrame(page);
    }
    await successor.scrollIntoViewIfNeeded();
    await successor.focus();
    const merger = host.locator('[data-gt-lineage-edge="american-evangelical"]');
    await merger.waitFor({ state: "attached" });
    const geometry = await merger.evaluate(path => {
      const d = path.getAttribute("d").match(/-?[\d.]+/g).map(Number);
      const index = path.closest(".gt-viewport").dataset.orientation === "vertical" ? 1 : 0;
      const receiver = path.closest("svg").querySelector('[data-gt-lineage-bar="evangelical"]');
      return { actual: d.at(-2 + index), expected: Number(receiver.getAttribute(index ? "y1" : "x1")),
        cross: d.at(-1 - index), track: Number(receiver.getAttribute(index ? "x1" : "y1")) };
    });
    assert.ok(Math.abs(geometry.actual - geometry.expected) <= 2, JSON.stringify(geometry));
    assert.equal(geometry.cross, geometry.track);
    await successor.hover();
    assert.equal(await host.locator('[data-gt-lineage-node="american"]').evaluate(el => el.classList.contains("gt-named-dim")), false);
    assert.equal(await host.locator('[data-gt-lineage-node="northern"]').evaluate(el => el.classList.contains("gt-named-dim")), true);
    const before = await host.locator(".gt-range").textContent();
    await successor.click();
    assert.equal(await host.locator(".gt-range").textContent(), before);
    assert.match(await page.locator("#named-timeline-details").textContent(), /American Lutheran Fellowship merged into/);
    assert.ok(await host.locator(".gt-named-header.gt-named-dim").count());
    await plot.scrollIntoViewIfNeeded();
    const box = await plot.boundingBox();
    const x = box.x + box.width * .55, y = box.y + box.height * .55;
    const panMs = await paintTime(host, async () => {
      await page.mouse.move(x, y);
      await page.mouse.down();
      await page.mouse.move(x + (orientation === "horizontal" ? 62 : 0),
        y + (orientation === "vertical" ? 62 : 0), { steps: 3 });
      await page.mouse.up();
    });
    assert.notEqual(await host.locator(".gt-range").textContent(), before);
    assert.ok(erasMs < 450 && churchesMs < 450 && panMs < 450, JSON.stringify({ erasMs, churchesMs, panMs }));
    t.diagnostic(JSON.stringify({ orientation, erasMs, churchesMs, panMs }));
  });
}

test("Named lineage options update the same gallery mount", async t => {
  const { page, host, form } = await gallery(t, 390);
  const plot = host.locator(".gt-viewport");
  const wires = host.locator(".gt-named-wire");
  const original = await host.locator('[data-gt-track="lane:Eastern"]').boundingBox();
  await form.getByLabel("Landmarks").selectOption("off");
  await nextFrame(page);
  assert.equal(await wires.count(), 0);
  await form.getByLabel("Landmarks").selectOption("custom");
  await nextFrame(page);
  assert.equal(await wires.count(), 1);
  await form.getByLabel("Row header width").fill("100");
  await form.getByLabel("Row header width").press("Tab");
  await nextFrame(page);
  assert.ok((await host.locator('[data-gt-track="lane:Eastern"]').boundingBox()).width < original.width);
  await form.getByLabel("Era names").selectOption("full");
  await nextFrame(page);
  assert.ok(!(await host.locator(".gt-named-era").allTextContents()).some(text => text.endsWith("\u2026")));
  await form.getByLabel("Reveal").selectOption("churches-by-era");
  await host.getByRole("button", { name: "Lutheran", exact: true }).click();
  await host.locator('[data-gt-reveal="churches"]').waitFor();
  assert.ok(await host.locator('[data-gt-track^="era:"]').count());
  await form.getByLabel("Lineage notes").uncheck();
  await nextFrame(page);
  assert.equal(await host.locator(".gt-named-note").count(), 0);
  await form.getByLabel("Minimum row height").fill("900");
  await form.getByLabel("Minimum row height").press("Tab");
  await plot.and(host.locator('[data-gt-reveal="overview"]')).waitFor();
});

test("Column width and reveal minimum are independent", async t => {
  const { page, host, form } = await gallery(t);
  await form.getByLabel("Default orientation").selectOption("vertical");
  await form.getByLabel("Reveal").selectOption("churches-by-era");
  await host.getByRole("button", { name: "Lutheran", exact: true }).click();
  await host.locator('[data-gt-reveal="churches"]').waitFor();
  const parent = host.locator('[data-gt-lineage-node="reformation"]');
  const initial = (await parent.boundingBox()).width;
  await form.getByLabel("Column header width").fill("195");
  await form.getByLabel("Column header width").press("Tab");
  await nextFrame(page);
  assert.ok((await parent.boundingBox()).width > initial);
  await form.getByLabel("Minimum column width").fill("800");
  await form.getByLabel("Minimum column width").press("Tab");
  await host.locator('[data-gt-reveal="overview"]').waitFor();
});
