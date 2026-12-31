import assert from "node:assert/strict";
import { join } from "node:path";
import { test } from "node:test";
import { nextFrame, pageFor } from "./timeline-helpers.mjs";

test("P0-09: a remount restores an exact saved range only when requested", { timeout: 20_000 }, async (t) => {
  const page = await pageFor(t, { reducedMotion: "reduce", hasTouch: true });
  const pageErrors = [];
  page.on("pageerror", (error) => pageErrors.push(error.message));
  const { extent, ranges } = await page.evaluate(async () => {
    const { createTimeline } = await import("/dist/timeline.js");
    const { mountTimeline } = await import("/dist/timeline-browser.js");
    const nodes = [{ id: "opening", day: "2024-01-01" }, { id: "closing", day: "2024-12-31" }]
      .map((node) => ({ ...node, kind: "event" }));
    const model = createTimeline({ nodes, edges: [] }, {
      placementOf: (node) => ({ kind: "point", date: { value: node.day } }),
      isStructural: () => false,
    });
    if (!model.ok) throw new Error(JSON.stringify(model.diagnostics));
    const undated = createTimeline({ nodes: [], edges: [] }, { placementOf: () => undefined, isStructural: () => false });
    if (!undated.ok) throw new Error(JSON.stringify(undated.diagnostics));
    const host = document.createElement("main");
    document.body.replaceChildren(host);
    const { extent } = model.value;
    const options = { nodeLabel: (node) => node.id };
    let chart = mountTimeline(host, model.value, options);
    const range = () => {
      const { gtStart, gtEnd } = host.querySelector(".gt-range").dataset;
      return { stored: chart.getView().domain, painted: { start: Number(gtStart), end: Number(gtEnd) } };
    };
    const saved = chart.getView();
    const ranges = { default: range() };
    const before = { start: extent.start - 80.25, end: extent.start + 20.5 };
    const mount = (domain, mode, empty = false, named = false) => {
      chart.destroy();
      host.style.width = named ? "400px" : "";
      chart = mountTimeline(host, empty ? undated.value : model.value, { ...options, initialView: { ...saved, domain },
        ...(named && { namedLineage: { defaultOrientation: "horizontal" } }),
        ...(mode && { initialViewDomain: mode }) });
      return range();
    };
    ranges.legacy = mount(before);
    ranges.before = mount(before, "exact");
    ranges.after = mount({ start: extent.end - 20.5, end: extent.end + 80.25 }, "exact");
    ranges.inside = mount({ start: extent.start + 40.25, end: extent.start + 40.75 }, "exact");
    ranges.outsideCalendar = mount({ start: 1_000_000_000, end: 1_000_001_000 }, "exact");
    ranges.calendarStart = mount({ start: -100_000_000, end: -99_999_635 }, "exact");
    ranges.calendarEnd = mount({ start: 99_999_635, end: 100_000_000 }, "exact");
    ranges.overscanBoundary = mount({ start: 16384 - 2 ** -39, end: 16384 }, "exact");
    ranges.tiny = mount({ start: 0, end: 1e-306 }, "exact");
    mount(before, "exact");
    window.rangeRestoreProbe = { mount, range, resize: () => chart.resize(), revealOpening: () => ({
      revealed: chart.reveal({ kind: "node", id: "opening" }),
      selection: chart.getView().selection,
    }) };
    return { extent, ranges };
  });
  const before = { start: extent.start - 80.25, end: extent.start + 20.5 };
  for (const [name, expected] of Object.entries({
    default: extent,
    legacy: { start: extent.start, end: extent.start + 100.75 },
    before,
    after: { start: extent.end - 20.5, end: extent.end + 80.25 },
    inside: { start: extent.start + 40.25, end: extent.start + 40.75 },
    outsideCalendar: { start: 1_000_000_000, end: 1_000_001_000 },
    calendarStart: { start: -100_000_000, end: -99_999_635 },
    calendarEnd: { start: 99_999_635, end: 100_000_000 },
    overscanBoundary: { start: 16384 - 2 ** -39, end: 16384 },
    tiny: { start: 0, end: 1e-306 },
  })) {
    assert.deepEqual(ranges[name], { stored: expected, painted: expected }, name);
  }
  await page.evaluate(() => window.rangeRestoreProbe.resize());
  await nextFrame(page);
  assert.deepEqual(await page.evaluate(() => window.rangeRestoreProbe.range()), { stored: before, painted: before });
  await page.locator(".gt-viewport").press("ArrowLeft");
  await nextFrame(page);
  assert.deepEqual(await page.evaluate(() => window.rangeRestoreProbe.range()), ranges.legacy);

  const huge = { start: 1.6e308, end: 1.79e308 };
  assert.deepEqual(await page.evaluate((domain) => window.rangeRestoreProbe.mount(domain, "exact"), huge),
    { stored: huge, painted: huge });
  await page.locator(".gt-viewport").dispatchEvent("keydown", { key: "ArrowRight", bubbles: true });
  await nextFrame(page);
  assert.deepEqual(pageErrors, []);
  const hugePan = await page.evaluate(() => window.rangeRestoreProbe.range());
  assert.equal(hugePan.stored.start, extent.start);
  assert.ok(hugePan.stored.end >= extent.end && hugePan.stored.end <= extent.end + (extent.end - extent.start));
  assert.deepEqual(hugePan.painted, hugePan.stored);

  const oneStep = { start: extent.start, end: extent.start + 2 ** -38 };
  assert.deepEqual(await page.evaluate((domain) => window.rangeRestoreProbe.mount(domain, "exact"), oneStep),
    { stored: oneStep, painted: oneStep });
  assert.deepEqual(await page.evaluate(() => window.rangeRestoreProbe.revealOpening()), {
    revealed: true, selection: { kind: "node", id: "opening" },
  });

  const far = { start: 1e20, end: 1e20 + 1e6 };
  assert.deepEqual(await page.evaluate((domain) => window.rangeRestoreProbe.mount(domain, "exact"), far),
    { stored: far, painted: far });
  await page.getByRole("button", { name: "Zoom in", exact: true }).click();
  await nextFrame(page);
  assert.deepEqual(await page.evaluate(() => window.rangeRestoreProbe.range()), ranges.default);

  const undated = { start: 1e20, end: 1e20 + 16384 };
  await page.evaluate((domain) => window.rangeRestoreProbe.mount(domain, "exact", true), undated);
  await page.getByRole("button", { name: "Zoom in", exact: true }).click();
  await nextFrame(page);
  assert.deepEqual(await page.evaluate(() => window.rangeRestoreProbe.range()), { stored: undated, painted: undated });

  await page.evaluate((domain) => window.rangeRestoreProbe.mount(domain, "exact"), ranges.inside.stored);
  const axisLabels = page.locator(".gt-date");
  assert.equal(await axisLabels.count(), 0);
  const drag = async (steps = 3) => {
    const box = await page.locator(".gt-surface").boundingBox();
    await page.mouse.move(box.x + box.width / 2, box.y + 8);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width * 0.7, box.y + 8, { steps });
    await page.mouse.up();
    await nextFrame(page);
  };
  await drag();
  const { stored, painted } = await page.evaluate(() => window.rangeRestoreProbe.range());
  assert.equal(stored.end - stored.start, 1);
  assert.deepEqual(painted, stored);
  assert.ok(await axisLabels.count(), "dragging onto the one-day scale repaints calendar ticks");
  await page.evaluate((domain) => window.rangeRestoreProbe.mount(domain, "exact"), ranges.inside.stored);
  await drag(1);
  assert.deepEqual(await page.evaluate(() => window.rangeRestoreProbe.range()), { stored, painted },
    "the resulting range does not depend on pointer event frequency");
  await page.evaluate(() => window.rangeRestoreProbe.mount({ start: 0.25, end: 0.25 + Number.EPSILON }, "exact"));
  await drag();
  assert.deepEqual(await page.evaluate(() => window.rangeRestoreProbe.range()), {
    stored: { start: extent.start, end: extent.start + 1 }, painted: { start: extent.start, end: extent.start + 1 },
  });

  for (const named of [false, true]) {
    const mountPadded = () => page.evaluate(({ domain, named }) =>
      window.rangeRestoreProbe.mount(domain, "exact", false, named), { domain: before, named });
    const swipe = async (dx, dy, steps) => {
      const box = await page.locator(".gt-surface").boundingBox();
      await page.mouse.move(box.x + 200, box.y + 8);
      await page.mouse.down();
      await page.mouse.move(box.x + 200 + dx, box.y + 8 + dy, { steps });
      await page.mouse.up();
      await nextFrame(page);
      return page.evaluate(() => window.rangeRestoreProbe.range());
    };
    await mountPadded();
    assert.deepEqual(await swipe(0, 50, 3), ranges.before);
    const oneSample = await swipe(-60, 0, 1);
    assert.equal(oneSample.stored.start, extent.start);
    await mountPadded();
    assert.deepEqual(await swipe(-60, 0, 6), oneSample);
  }

  const wide = { start: 0, end: 1.79e308 };
  const namedRange = await page.evaluate((domain) => window.rangeRestoreProbe.mount(domain, "exact", false, true), wide);
  assert.deepEqual(namedRange, { stored: wide, painted: wide });
  const surface = await page.locator(".gt-surface").boundingBox();
  await page.mouse.move(surface.x + 100, surface.y + 8);
  await page.mouse.down();
  await page.mouse.move(surface.x + 750, surface.y + 8);
  await page.mouse.up();
  await nextFrame(page);
  const namedPan = await page.evaluate(() => window.rangeRestoreProbe.range());
  assert.equal(namedPan.stored.start, extent.start);
  assert.ok(namedPan.stored.end >= extent.end && namedPan.stored.end <= extent.end + (extent.end - extent.start));
  assert.deepEqual(namedPan.painted, namedPan.stored);

  await page.evaluate((domain) => window.rangeRestoreProbe.mount(domain, "exact", false, true), before);
  await nextFrame(page);
  const touchBox = await page.locator(".gt-surface").boundingBox();
  const x = Math.round(touchBox.x + 200);
  const y = Math.round(touchBox.y + 40);
  const finger = (id, dx) => ({ id, x: x + dx, y });
  const cdp = await page.context().newCDPSession(page);
  const touch = (type, ...touchPoints) => cdp.send("Input.dispatchTouchEvent", { type, touchPoints });
  await touch("touchStart", finger(1, -25));
  await touch("touchMove", finger(1, -45));
  const readRange = () => page.evaluate(() => window.rangeRestoreProbe.range());
  assert.equal((await readRange()).stored.start, extent.start, "the first finger panned the restored range");
  await touch("touchStart", finger(2, 15));
  await touch("touchMove", finger(1, -75), finger(2, 45));
  await nextFrame(page);
  const rangeWidth = ({ stored: { start, end } }) => end - start;
  const pinched = await readRange();
  const pinchWidth = rangeWidth(pinched);
  assert.ok(pinchWidth < rangeWidth(ranges.before) * 0.8, "the pinch zoomed in");
  await touch("touchEnd", finger(2, 45));
  await touch("touchMove", finger(1, -90));
  await touch("touchEnd");
  const resumed = await readRange();
  assert.ok(resumed.stored.start > pinched.stored.start, "the remaining finger still pans the range");
  assert.ok(Math.abs(rangeWidth(resumed) - pinchWidth) < 1e-8,
    "one-finger continuation keeps the zoomed scale");
  assert.deepEqual(pageErrors, []);
});

// Relationship lists render only while Key and lists is open, including in a host-supplied element.
const openLists = (page) => page.getByRole("button", { name: "Key and lists", exact: true }).click();

async function mount(page, inspector) {
  await page.evaluate(async (inspector) => {
    const { mountProductionTimeline, observatoryDomain } = await import("/demo/production-timeline.mjs");
    window.selectionProbe?.destroy();
    const host = document.createElement("div");
    host.id = "selection-host";
    host.style.cssText = "height: calc(100dvh - 156px); overflow: auto; min-width: 0";
    const list = document.createElement("aside");
    list.style.cssText = "height: 32dvh; overflow: auto; min-width: 0";
    const layout = document.createElement("main");
    layout.style.cssText = "padding: 0; max-width: none; display: grid; gap: 12px;" +
      (innerWidth > 599 ? "grid-template-columns: minmax(0, 2fr) minmax(0, 1fr)" : "");
    layout.append(host, list);
    const spacer = document.createElement("div");
    spacer.style.height = "40vh";
    document.body.replaceChildren(layout, spacer);
    window.selectionProbe = mountProductionTimeline(host, "vertical", {
      records: 1000, relationshipListHost: list, inspector,
      curatedGroups: [{ title: "District survey annexes", members: ["annex-864", "annex-882"] }],
    });
    window.selectionProbe.setView({ ...window.selectionProbe.getView(), domain: observatoryDomain(16) });
    window.scrollTo(0, 0);
  }, inspector);
  await nextFrame(page);
}

test("hosted selection retains focus and scroll; relationship index covers the full model", async (t) => {
  const screenshots = process.env.GRAPHITI_SELECTION_CAPTURES;
  const baseline = process.env.GRAPHITI_SELECTION_BASELINE === "1";
  for (const [width, height, touch] of [[1440, 900, false], [390, 844, true]]) {
    const page = await pageFor(t, { viewport: { width, height }, hasTouch: touch, isMobile: touch },
      { launch: { ignoreDefaultArgs: ["--hide-scrollbars"] } });
    const host = page.locator("#selection-host");
    await mount(page, true);
    if (baseline) {
      assert.ok(screenshots);
      await page.screenshot({ path: join(screenshots, `before-${width}.png`) });
      continue;
    }
    const scroll = () => host.evaluate((e) => [e.scrollLeft, e.scrollTop, scrollX, scrollY]);
    for (const [kind, years, inspector] of [["node", 16, true], ["group", null, true], ["edge", 2, true],
      ["group", null, false]]) {
      if (!inspector) {
        await mount(page, false);
        if (!touch) await host.evaluate((node) => { node.style.transform = "translateY(48px)"; });
      }
      await page.evaluate(async ({ kind, years }) => {
        window.selectionProbe.setOrientation(kind === "group" ? "horizontal" : "vertical");
        if (years === null) return window.selectionProbe.fit();
        const { observatoryDomain } = await import("/demo/production-timeline.mjs");
        window.selectionProbe.setView({ ...window.selectionProbe.getView(), domain: observatoryDomain(years) });
      }, { kind, years });
      await nextFrame(page);
      const selector = `.gt-viewport button[data-gt-action^='["${kind}"']:not(.gt-lifespan-name)`;
      const control = host.locator(selector).filter({ visible: true }).and(host.locator("button:not([tabindex='-1'])"));
      // A queued repaint can detach resolved buttons before evaluation; retry on the next frame.
      const findVisibleOnce = () => control.evaluateAll((buttons) => buttons.some((button) => !button.isConnected) ? null :
        buttons.findIndex((button) => {
        const r = button.getBoundingClientRect();
        const v = button.closest(".gt-viewport").getBoundingClientRect();
        const x = (r.left + r.right) / 2, y = (r.top + r.bottom) / 2;
        return r.width > 0 && r.height > 0 && x > v.left && x < v.right && y > v.top && y < v.bottom &&
          document.elementFromPoint(x, y)?.closest("button") === button;
      }));
      const findVisible = async () => {
        for (let attempt = 0; attempt < 5; attempt++) {
          const found = await findVisibleOnce();
          if (found !== null) return found;
          await nextFrame(page);
        }
        throw new Error(`${width}px ${selector}: controls kept repainting`);
      };
      let index = await findVisible();
      if (index < 0) {
        const plot = host.locator(".gt-viewport");
        const offsets = await control.evaluateAll((buttons) => buttons.filter((button) => button.isConnected).map((button) => {
          const v = button.closest(".gt-viewport");
          const r = button.getBoundingClientRect(), b = v.getBoundingClientRect();
          return [v.scrollLeft + r.left + r.width / 2 - b.left - v.clientWidth / 2,
            v.scrollTop + r.top + r.height / 2 - b.top - v.clientHeight / 2];
        }));
        for (const offset of offsets) {
          await plot.evaluate((v, [x, y]) => { v.scrollTo(x, y); }, offset);
          await nextFrame(page);
          index = await findVisible();
          if (index >= 0) break;
        }
      }
      assert.notEqual(index, -1, `${width}px ${selector} has no hit-testable control`);
      const mark = control.nth(index);
      const key = await mark.getAttribute("data-gt-action");
      if (touch && !inspector) {
        await mark.evaluate((button) => {
          const mark = button.getBoundingClientRect();
          button.closest("main").style.marginTop = `${Math.max(0, innerHeight - 55 - mark.bottom)}px`;
        });
        await nextFrame(page);
      }
      const before = await scroll();
      const markBox = await mark.boundingBox();
      if (touch) await page.touchscreen.tap(markBox.x + markBox.width / 2, markBox.y + markBox.height / 2);
      else await page.mouse.click(markBox.x + markBox.width / 2, markBox.y + markBox.height / 2);
      await nextFrame(page);
      assert.deepEqual(await scroll(), before);
      const selected = host.locator("button[aria-pressed=true]").filter({ visible: true });
      assert.ok(await selected.evaluateAll((buttons, key) => buttons.some((button) => {
        if (button.dataset.gtAction !== key || button !== document.activeElement) return false;
        const r = button.getBoundingClientRect();
        return document.elementFromPoint((r.left + r.right) / 2, (r.top + r.bottom) / 2)?.closest("button") === button;
      }), key), `${width}px ${kind}, inspector ${inspector}: ${JSON.stringify(await host.evaluate((h) => ({
        active: document.activeElement?.outerHTML.slice(0, 400),
        status: h.querySelector(".gt-selection-status").textContent,
        preview: h.querySelector(".gt-preview").getBoundingClientRect(),
      })))}`);
      const status = host.getByRole("status").filter({ hasText: /^Selected: / });
      assert.equal(await status.getAttribute("aria-live"), "polite");
      const details = host.locator(kind === "group" && (touch || !inspector) ? ".gt-preview" : ".gt-inspector");
      if (!inspector) {
        assert.equal(await host.locator(".gt-inspector").count(), 0);
        assert.equal(await details.getByRole("button", { name: "Open group in place" }).count(), 0);
        assert.equal(await details.getByRole("button", { name: /^Zoom to / }).count(), 1);
      }
      const bounds = await details.boundingBox();
      assert.ok(bounds && bounds.x >= 0 && bounds.y >= 0 &&
        bounds.x + bounds.width <= width + 1 && bounds.y + bounds.height <= height + 1, JSON.stringify(bounds));
      if (touch && !inspector) assert.ok(bounds.y + bounds.height < markBox.y, "The phone preview opens above a low mark");
      const close = await details.getByRole("button", { name: /^Close/ }).boundingBox();
      assert.ok(close && close.y >= bounds.y && close.y + close.height <= bounds.y + bounds.height);
      if (screenshots && kind === "node") await page.screenshot({ path: join(screenshots, `after-${width}.png`) });
      if (!inspector) {
        await page.evaluate(() => window.selectionProbe.resize());
        await nextFrame(page);
        if (!touch) {
          const other = control.filter({ visible: true }).and(
            host.locator(`button:not([data-gt-action=${JSON.stringify(key)}])`));
          assert.ok(await other.count() > 0);
          await other.first().dispatchEvent("pointerover", { pointerType: "mouse", bubbles: true });
        }
      }
      if (kind === "group") {
        await details.evaluate((card) => { card.scrollTop = card.scrollHeight; });
        assert.ok(await details.evaluate((card) => card.scrollTop > 0));
      }
      await page.keyboard.press("F2");
      assert.equal(await details.evaluate((card) => card.contains(document.activeElement)), true);
      if (kind === "group") {
        assert.ok(await details.evaluate((card) => {
          const target = document.activeElement.getBoundingClientRect();
          const top = card.getBoundingClientRect().top + card.clientTop;
          return target.top >= top - 1 && target.bottom <= top + card.clientHeight + 1;
        }));
      }
      if (!inspector) {
        assert.ok(await details.evaluate((card) => {
          const member = document.activeElement;
          if (!card.matches(":popover-open") || !member?.matches("li button")) return false;
          const { left, top, width, height } = member.getBoundingClientRect();
          return document.elementFromPoint(left + width / 2, top + height / 2)?.closest("button") === member;
        }));
      }
      await page.keyboard.press("Escape");
      assert.equal(await details.isHidden(), true);
      assert.equal(await page.evaluate(() => document.activeElement.dataset.gtAction), key);
      assert.deepEqual(await scroll(), before);
      if (kind === "group") {
        await page.evaluate(() => window.selectionProbe.resize());
        await nextFrame(page);
        assert.ok(await page.evaluate(() => document.activeElement.getAttribute("aria-pressed") !== "true" &&
          !document.activeElement.getAttribute("aria-keyshortcuts")?.split(" ").includes("F2")));
      }
      if (!touch && !inspector) {
        await page.keyboard.press("Enter");
        assert.ok(await details.isVisible());
        await page.evaluate(() => {
          const end = Date.UTC(2025, 0, 1) / 86400000;
          window.selectionProbe.setView({ ...window.selectionProbe.getView(), domain: { start: end - 365, end } });
        });
        await nextFrame(page);
        assert.equal(await status.count(), 0);
        await page.evaluate(() => window.selectionProbe.fit());
        await nextFrame(page);
        assert.ok(await control.evaluateAll((buttons, key) => {
          const group = buttons.find((button) => button.dataset.gtAction === key);
          return !!group && group.getAttribute("aria-pressed") !== "true" &&
            !group.getAttribute("aria-keyshortcuts")?.split(" ").includes("F2");
        }, key));
      }
    }
    await mount(page, false);
    assert.equal(await host.locator(".gt-inspector").count(), 0);
    const node = host.locator(".gt-viewport button[data-gt-action^='[\"node\"']:not([tabindex='-1'])").first();
    await node.evaluate((button) => { button.focus({ preventScroll: true }); });
    const disabledBefore = await scroll();
    await page.keyboard.press("Enter");
    await nextFrame(page);
    assert.equal(await host.locator(".gt-inspector").count(), 0);
    assert.match(await host.getByRole("status").filter({ hasText: /^Selected: / }).textContent(), /^Selected: /);
    assert.deepEqual(await scroll(), disabledBefore);
    await host.getByRole("button", { name: "Key and lists", exact: true }).click();
    const indexShape = () => page.locator("aside .gt-stubs").evaluate((list) => ({
      title: list.querySelector("h3").textContent,
      groups: [...list.querySelectorAll("h4")].map((h) => h.textContent),
      dates: [...list.querySelectorAll("time[data-day]")].map((date) => Number(date.dataset.day)),
      columns: new Set([...list.querySelectorAll("li")].map((row) => row.getBoundingClientRect().left)).size,
    }));
    const shape = await indexShape();
    assert.match(shape.title, /Entries and relationships.+\d{4}.+\d{4}/);
    assert.match(shape.groups[0], /^Dated \(\d+\)$/);
    assert.equal(shape.columns, 1);
    assert.ok(shape.dates.length > 50 && shape.dates.every((d, i) => !i || d >= shape.dates[i - 1]));
    await page.evaluate(() => window.selectionProbe.fit());
    await nextFrame(page);
    assert.deepEqual(await indexShape(), shape);
  }
});

test("phone overview omits Show on chart for a visible endpoint", async (t) => {
  const page = await pageFor(t, { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  const root = page.locator("#states");
  const row = root.locator(`.gt-label[data-gt-action='["node","de-empire"]']`);
  await row.scrollIntoViewIfNeeded();
  await nextFrame(page);
  assert.ok(await row.evaluate((node) => {
    const box = node.getBoundingClientRect();
    return node.contains(document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2));
  }));
  await root.getByRole("button", { name: "Key and lists", exact: true }).click();
  const action = root.locator(".gt-stubs .gt-show-endpoint").filter({ hasText: "German Empire" });
  assert.ok(await action.count());
  assert.equal(await action.filter({ visible: true }).count(), 0);
});

test("phone index endpoint enters visible details while the chart is below the fold", async (t) => {
  const page = await pageFor(t, { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  await page.evaluate(async () => {
    const { createTimeline, resetTimelineView } = await import("/dist/timeline.js");
    const { mountTimeline } = await import("/dist/timeline-browser.js");
    const at = (year) => ({ kind: "point", date: { value: `${year}-01-01` } });
    const build = () => createTimeline({ nodes: [
      { id: "a", kind: "station", at: at(1950) }, { id: "b", kind: "station", at: at(2000) },
    ], edges: [1989, 1990].map((year) => ({ id: `edge-${year}`, kind: "linked", source: "a", target: "b",
      at: at(year) })) }, {
      placementOf: (n) => n.at, edgePlacementOf: (e) => e.at, isStructural: () => false,
    });
    const result = build();
    if (!result.ok) throw new Error(JSON.stringify(result.diagnostics));
    const list = document.createElement("aside");
    list.style.minHeight = "1100px";
    const host = Object.assign(document.createElement("div"), { id: "below-fold-chart" });
    host.style.cssText = "height: 400px; overflow: auto";
    const wrapper = document.createElement("div");
    wrapper.append(host);
    document.body.replaceChildren(list, wrapper);
    window.selectionProbe = mountTimeline(host, result.value, { nodeLabel: (n) => n.id, relationshipListHost: list,
      initialView: { ...resetTimelineView(result.value), orientation: "vertical",
        domain: { start: Date.UTC(1949, 0, 1) / 86400000, end: Date.UTC(1952, 0, 1) / 86400000 } },
    });
    window.replaceSelectionModel = () => {
      const replacement = build();
      if (!replacement.ok) throw new Error(JSON.stringify(replacement.diagnostics));
      window.selectionProbe.update(replacement.value);
    };
  });
  await openLists(page);
  const endpoints = page.getByRole("button", { name: "Show b on chart", exact: true });
  const endpoint = endpoints.first();
  await endpoint.focus();
  const before = await page.evaluate(() => scrollY);
  await page.keyboard.press("Enter");
  await nextFrame(page);
  assert.ok(await endpoint.evaluate((button) => button === document.activeElement));
  const inspector = page.getByRole("region", { name: "Timeline selection details" });
  const bounds = await inspector.boundingBox();
  assert.ok(bounds && bounds.y >= 0 && bounds.y + bounds.height <= 844 && bounds.height > 32);
  await page.keyboard.press("F2");
  assert.ok(await inspector.getByRole("heading", { name: "b", exact: true }).evaluate((node) =>
    node === document.activeElement));
  await page.setViewportSize({ width: 400, height: 844 });
  await nextFrame(page);
  assert.ok(await endpoint.isVisible());
  const maxHeight = await inspector.evaluate((node) => node.style.maxHeight);
  const mark = page.locator(`.gt-node-label[data-gt-action='["node","b"]']`);
  await mark.evaluate((node) => {
    const wrapper = document.querySelector("#below-fold-chart").parentElement;
    const offset = node.getBoundingClientRect().top - wrapper.getBoundingClientRect().top;
    wrapper.style.cssText = `position: absolute; top: ${600 - offset}px; width: 100%; height: 1px; overflow: hidden`;
    window.selectionProbe.resize();
  });
  await nextFrame(page);
  assert.ok(await mark.evaluate((node) => {
    const top = node.getBoundingClientRect().top;
    const clip = document.querySelector("#below-fold-chart").parentElement.getBoundingClientRect();
    return top > clip.bottom && top > 550 && top < 750;
  }));
  assert.equal(await inspector.evaluate((node) => node.style.maxHeight), maxHeight);
  assert.equal(await endpoints.count(), 2);
  const original = await endpoint.elementHandle();
  await page.evaluate(() => window.replaceSelectionModel());
  await nextFrame(page);
  // An unchanged row keeps its endpoint element; a rebuilt row hands focus to the equivalent one.
  await original.dispose();
  assert.ok(await inspector.getByRole("heading", { name: "b", exact: true }).evaluate((node) =>
    node === document.activeElement));
  await page.keyboard.press("Escape");
  assert.ok(await endpoint.evaluate((button) => button === document.activeElement));
  assert.equal(await page.evaluate(() => scrollY), before);
});

test("vertical endpoint reveal clears the pinned axis without scrolling the host", async (t) => {
  const page = await pageFor(t, { viewport: { width: 1100, height: 900 } });
  await page.evaluate(async () => {
    const { createTimeline, resetTimelineView } = await import("/dist/timeline.js");
    const { mountTimeline } = await import("/dist/timeline-browser.js");
    const nodes = Array.from({ length: 20 }, (_, i) => ({
      id: `s${i}`, kind: "station", lane: `l${i}`,
      at: { kind: "point", date: { value: `1950-01-${String(i + 1).padStart(2, "0")}` } },
    }));
    const edges = nodes.slice(1).map(({ id }) => ({ id, kind: "linked", source: "s0", target: id }));
    const build = () => createTimeline({ nodes, edges }, {
      placementOf: (n) => n.at, isStructural: () => false,
      lanes: { order: nodes.map((n) => n.lane), of: (n) => n.lane },
    });
    const result = build();
    if (!result.ok) throw new Error(JSON.stringify(result.diagnostics));
    const host = Object.assign(document.createElement("div"), { id: "selection-host" });
    host.style.cssText = "width: 440px; height: 500px; overflow: auto";
    const list = document.createElement("aside");
    document.body.replaceChildren(host, list);
    window.selectionProbe = mountTimeline(host, result.value, {
      inspector: false, rotateLabels: true, relationshipListHost: list, nodeLabel: (n) => n.id,
      initialView: { ...resetTimelineView(result.value), orientation: "vertical" },
    });
    window.replaceSelectionModel = () => {
      const replacement = build();
      if (!replacement.ok) throw new Error(JSON.stringify(replacement.diagnostics));
      window.selectionProbe.update(replacement.value);
    };
  });
  await nextFrame(page);
  await openLists(page);
  const host = page.locator("#selection-host");
  const id = await host.evaluate((node) => {
    const plot = node.querySelector(".gt-viewport");
    const axis = node.querySelector(".gt-axis").getBoundingClientRect();
    const index = document.querySelector("aside");
    const endpoints = new Set([...index.querySelectorAll(".gt-show-endpoint")]
      .map((button) => JSON.parse(button.dataset.gtListKey)[1]));
    for (const card of plot.querySelectorAll(".gt-node-label[data-gt-action]")) {
      const [, id] = JSON.parse(card.dataset.gtAction);
      if (!endpoints.has(id)) continue;
      const rect = card.getBoundingClientRect();
      const offset = plot.scrollLeft + rect.right - axis.right + 4;
      if (rect.height && offset > 0 && offset <= plot.scrollWidth - plot.clientWidth) {
        plot.scrollLeft = offset;
        return id;
      }
    }
    throw new Error("No indexed endpoint can be hidden behind the axis");
  });
  const mark = host.locator(`.gt-node-label[data-gt-action='${JSON.stringify(["node", id])}']`);
  const geometry = () => mark.evaluate((node) => {
    const host = node.closest("#selection-host");
    return { mark: node.getBoundingClientRect().toJSON(),
      axis: host.querySelector(".gt-axis").getBoundingClientRect().right,
      scroll: [host.scrollTop, scrollY], lane: host.querySelector(".gt-viewport").scrollLeft };
  });
  await nextFrame(page);
  const before = await geometry();
  assert.ok(before.mark.right <= before.axis);
  const endpoint = page.getByRole("button", { name: `Show ${id} on chart`, exact: true }).first();
  await endpoint.evaluate((button) => button.focus({ preventScroll: true }));
  await page.keyboard.press("Enter");
  await nextFrame(page);
  const after = await geometry();
  assert.ok(after.mark.left >= after.axis - 1);
  assert.ok(after.lane < before.lane);
  assert.deepEqual(after.scroll, before.scroll);
  const original = await endpoint.elementHandle();
  await page.evaluate(() => window.replaceSelectionModel());
  await nextFrame(page);
  // An unchanged row keeps its endpoint element; a rebuilt row hands focus to the equivalent one.
  await original.dispose();
  assert.ok(await endpoint.evaluate((button) => button === document.activeElement));
  assert.deepEqual((await geometry()).scroll, before.scroll);
  const hidden = await endpoint.evaluate(async (button) => {
    button.closest("li").querySelector("button[data-gt-action]").focus({ preventScroll: true });
    await Promise.resolve();
    return button.hidden;
  });
  assert.equal(hidden, true, "The revealed endpoint action stops being a tab stop after focus leaves");
});

test("endpoint reveal scrolls a clipped lane into the visible plot", (t) => assertClippedLaneReveal(t, 1));
test("endpoint reveal scrolls a scaled clipped lane into the visible plot", (t) => assertClippedLaneReveal(t, 0.5));

async function assertClippedLaneReveal(t, scale) {
  const page = await pageFor(t, { viewport: { width: 1100, height: 650 } });
  const id = await page.evaluate(async (scale) => {
    const { createTimeline, resetTimelineView } = await import("/dist/timeline.js");
    const { mountTimeline } = await import("/dist/timeline-browser.js");
    const nodes = Array.from({ length: 28 }, (_, i) => ({ id: `s${i}`, kind: "station",
      at: { kind: "point", date: { value: "1950-01-01" } } }));
    const result = createTimeline({ nodes, edges: nodes.slice(1).map(({ id }) =>
      ({ id, kind: "linked", source: "s0", target: id })) }, {
      placementOf: (n) => n.at, isStructural: () => false, lanes: { order: nodes.map((n) => n.id), of: (n) => n.id },
    });
    if (!result.ok) throw new Error(JSON.stringify(result.diagnostics));
    const clip = document.createElement("div");
    clip.style.cssText = `height: 260px; overflow: hidden; transform: scale(${scale}); transform-origin: top left`;
    const host = Object.assign(document.createElement("div"), { id: "selection-host" });
    host.style.cssText = "height: 600px; overflow: auto";
    const list = document.createElement("aside");
    list.style.cssText = "height: 170px; overflow: auto";
    clip.append(host);
    document.body.replaceChildren(list, clip);
    mountTimeline(host, result.value, { inspector: false, relationshipListHost: list,
      nodeLabel: (n) => n.id, initialView: resetTimelineView(result.value, undefined, "horizontal") });
    await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    const plot = host.querySelector(".gt-viewport");
    const clipBottom = clip.getBoundingClientRect().bottom;
    const plotBottom = plot.getBoundingClientRect().bottom;
    for (const mark of plot.querySelectorAll(".gt-node-label")) {
      const rect = mark.getBoundingClientRect();
      if (rect.height && rect.top > clipBottom && rect.bottom < plotBottom &&
          rect.bottom - clipBottom < (plot.scrollHeight - plot.clientHeight) * scale) {
        return JSON.parse(mark.dataset.gtAction)[1];
      }
    }
    throw new Error(JSON.stringify({ clipBottom, plotBottom, scrollHeight: plot.scrollHeight,
      clientHeight: plot.clientHeight, marks: [...plot.querySelectorAll(".gt-node-label")]
        .slice(0, 10).map((mark) => mark.getBoundingClientRect().top) }));
  }, scale);
  await openLists(page);
  const endpoint = page.getByRole("button", { name: `Show ${id} on chart`, exact: true });
  await endpoint.scrollIntoViewIfNeeded();
  await endpoint.evaluate((button) => button.focus({ preventScroll: true }));
  const scroll = () => page.evaluate(() => {
    const host = document.querySelector("#selection-host");
    return [scrollY, host.scrollTop, host.parentElement.scrollTop];
  });
  const before = await scroll();
  await page.keyboard.press("Enter");
  await nextFrame(page);
  const mark = page.locator(`.gt-node-label[data-gt-action='${JSON.stringify(["node", id])}']`);
  assert.ok(await mark.evaluate((node) => {
    const rect = node.getBoundingClientRect();
    return node.contains(document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2));
  }));
  assert.ok(await endpoint.evaluate((button) => button === document.activeElement));
  assert.deepEqual(await scroll(), before);
}

test("Escape closes a group preview without clearing another selection", async (t) => {
  const page = await pageFor(t, { viewport: { width: 1440, height: 900 } });
  await mount(page, true);
  await page.evaluate(() => {
    const timeline = window.selectionProbe;
    timeline.setOrientation("horizontal");
    timeline.fit();
    timeline.setView({ ...timeline.getView(), selection: { kind: "node", id: "district-0-0" } });
  });
  await nextFrame(page);
  const host = page.locator("#selection-host");
  assert.ok(await host.locator(".gt-inspector").isVisible());
  const group = host.locator(`.gt-surface button[data-gt-action^='["group"']:not([tabindex="-1"])`)
    .filter({ visible: true }).first();
  await group.focus();
  const preview = host.locator(".gt-preview");
  await preview.waitFor();
  await page.keyboard.press("ArrowDown");
  assert.ok(await preview.evaluate((card) => card.contains(document.activeElement)));
  await page.keyboard.press("Escape");
  assert.ok(await group.evaluate((button) => button === document.activeElement));
  assert.equal(await preview.isHidden(), true);
  assert.deepEqual(await page.evaluate(() => window.selectionProbe.getView().selection),
    { kind: "node", id: "district-0-0" });
});

for (const inspector of [false, true]) {
  test(inspector ? "endpoint reveal restores node details after an annotation" :
    "endpoint reveal restores a hidden lane for an unchanged selection", (t) => assertHiddenLaneReveal(t, inspector));
}

async function assertHiddenLaneReveal(t, inspector) {
  const page = await pageFor(t, { viewport: { width: 900, height: 800 } });
  await page.evaluate(async (inspector) => {
    const { createTimeline, resetTimelineView } = await import("/dist/timeline.js");
    const { mountTimeline } = await import("/dist/timeline-browser.js");
    const nodes = ["a", "b", "c"].map((id) => ({ id, kind: "station",
      at: { kind: "point", date: { value: !inspector && id === "b" ? "2050-01-01" : "1950-01-01" } } }));
    const result = createTimeline({ nodes, edges: [{ id: "ab", kind: "linked", source: "a", target: "b" }] }, {
      placementOf: (n) => n.at, isStructural: () => false, lanes: { order: ["a", "b", "c"], of: (n) => n.id },
    });
    if (!result.ok) throw new Error(JSON.stringify(result.diagnostics));
    const host = Object.assign(document.createElement("div"), { id: "selection-host" });
    host.style.cssText = "height: 450px; overflow: auto";
    const list = document.createElement("aside");
    document.body.replaceChildren(host, list);
    const view = resetTimelineView(result.value, undefined, "vertical");
    window.selectionProbe = mountTimeline(host, result.value, { inspector, density: "compact",
      relationshipListHost: list, initialView: { ...view, selection: { kind: "node", id: "b" } },
      presentationData: { events: [{ id: "event", label: "Annotation",
        placement: { kind: "point", date: { value: "1950-01-01" } } }] },
      nodeLabel: (n) => n.id });
  }, inspector);
  await nextFrame(page);
  await page.evaluate(() => window.selectionProbe.setVisibleLanes(["a"]));
  await nextFrame(page);
  const mark = page.locator(`.gt-node-label[data-gt-action='["node","b"]']`);
  assert.equal(await mark.count(), 0);
  if (inspector) {
    await page.locator(`.gt-event-label[data-gt-action='["event","event"]']`).press("Enter");
    await page.keyboard.press("Escape");
    assert.ok(await page.locator(".gt-inspector").isHidden());
    assert.deepEqual(await page.evaluate(() => window.selectionProbe.getView().selection), { kind: "node", id: "b" });
  }
  await openLists(page);
  const endpoint = page.getByRole("button", { name: "Show b on chart", exact: true });
  await endpoint.evaluate((button) => button.focus({ preventScroll: true }));
  const scroll = () => page.evaluate(() => [scrollY, document.querySelector("#selection-host").scrollTop]);
  const before = await scroll();
  await page.keyboard.press("Enter");
  await nextFrame(page);
  assert.deepEqual(await page.evaluate(() => window.selectionProbe.getVisibleLanes()), ["a", "b"]);
  assert.equal(await mark.count(), 1);
  assert.ok(await mark.evaluate(node => node.getBoundingClientRect().bottom <=
    node.closest(".gt-viewport").getBoundingClientRect().bottom + 1));
  assert.ok(await endpoint.evaluate((button) => button === document.activeElement));
  assert.deepEqual(await scroll(), before);
  if (inspector) {
    const state = await endpoint.evaluate(async (button) => {
      button.closest("li").querySelector("button[data-gt-action]").focus({ preventScroll: true });
      await Promise.resolve();
      return { hidden: button.hidden, tabIndex: button.tabIndex };
    });
    assert.deepEqual(state, { hidden: false, tabIndex: -1 });
    await endpoint.evaluate((button) => button.focus({ preventScroll: true }));
    await page.keyboard.press("F2");
    const focusedHeading = () => page.locator(".gt-inspector h3").evaluate((heading) =>
      heading.textContent === "b" && heading === document.activeElement);
    assert.ok(await focusedHeading());
    await page.locator(`.gt-event-label[data-gt-action='["event","event"]']`).press("Enter");
    await page.keyboard.press("Escape");
    assert.ok(await page.locator(".gt-inspector").isHidden());
    await mark.evaluate((button) => button.focus({ preventScroll: true }));
    await page.keyboard.press("F2");
    assert.ok(await focusedHeading());
  }
}

for (const placement of ["inline", "external"]) test(`relationship index reveals a dated sentence and anchors details (${placement})`, async (t) => {
  const page = await pageFor(t);
  await page.evaluate(async (placement) => {
    const { createTimeline, resetTimelineView } = await import("/dist/timeline.js");
    const { mountTimeline } = await import("/dist/timeline-browser.js");
    const date = (year, approximate = false) => ({ kind: "point", date: { value: `${year}-06-10`, approximate } });
    const nodes = [
      { id: "a", kind: "station", at: date(1950) }, { id: "b", kind: "station", at: date(1970) },
      { id: "c", kind: "station", at: date(1990) },
    ];
    const link = (id, target, at) => ({ id, kind: "founded", source: "a", target, at });
    const model = createTimeline({ nodes, edges: [
      link("recent", "b", date(1990)), link("old", "b", date(1970)),
      link("approximate", "b", date(1965, true)), link("missing", "c", undefined),
    ] }, { placementOf: (n) => n.at, edgePlacementOf: (e) => e.at, isStructural: () => false });
    if (!model.ok) throw new Error(JSON.stringify(model.diagnostics));
    const host = document.createElement("div");
    host.id = "index-host";
    host.style.cssText = "height: 390px; overflow: auto;";
    const listHost = Object.assign(document.createElement("div"), { id: "index-list" });
    document.body.replaceChildren(host, listHost, Object.assign(document.createElement("div"), { style: "height: 100vh" }));
    window.selectionProbe = mountTimeline(host, model.value, {
      relationshipListHost: placement === "external" ? listHost : undefined,
      rotateLabels: true, nodeLabel: (n) => `Station ${n.id.toUpperCase()}`,
      initialView: { ...resetTimelineView(model.value), domain: {
        start: Date.UTC(1949, 0, 1) / 86400000, end: Date.UTC(1952, 0, 1) / 86400000,
      } },
    });

  }, placement);
  const host = page.locator("#index-host");
  await host.getByRole("button", { name: "Key and lists", exact: true }).click();
  const scroller = placement === "inline" ? host.locator(".gt-lists") : page.locator("#index-list");
  const index = scroller.locator(".gt-stubs");
  await scroller.evaluate((node) => {
    node.style.cssText += "; max-height: 205px; overflow-y: auto;";
    node.querySelector(".gt-stubs").style.paddingBottom = "160px";
  });
  await index.getByRole("heading", { name: "Undated or unverified (2)" }).waitFor();
  assert.deepEqual(await index.locator("ol .gt-transition time").allTextContents(), ["1970", "1990"]);
  assert.equal(await index.locator("ul li").count(), 2);
  const choice = index.getByRole("button", { name: /^1990.*Station A.*Station B/ });
  await choice.focus();
  const before = await host.evaluate((h) => [h.scrollTop, scrollY, window.selectionProbe.getView().domain]);
  await page.keyboard.press("Enter");
  await nextFrame(page);
  const after = await host.evaluate((h) => [h.scrollTop, scrollY, window.selectionProbe.getView().domain]);
  assert.deepEqual(after.slice(0, 2), before.slice(0, 2));
  assert.notDeepEqual(after[2], before[2]);
  assert.ok(after[2].start <= Date.UTC(1990, 5, 10) / 86400000 && after[2].end > Date.UTC(1990, 5, 10) / 86400000);
  assert.equal(await choice.getAttribute("aria-pressed"), "true");
  assert.equal(await choice.evaluate((button) => button === document.activeElement), true);
  const marker = host.locator(".gt-relationship-marker");
  await marker.waitFor({ state: "visible" });
  assert.match(await marker.textContent(), /Selected relationship: Station A.*Station B/);
  assert.equal(await index.getByRole("button", { name: "Show Station A on chart" }).count() > 0, true);
  const position = () => choice.evaluate((button) => [
    button.getBoundingClientRect().top, document.querySelector(".gt-inspector").getBoundingClientRect().top,
    document.querySelector("#index-host").scrollTop, scrollY, document.activeElement === button,
  ]);
  const anchored = await position();
  await scroller.evaluate((node) => { node.scrollTop += 12; });
  await nextFrame(page);
  const shifted = await position();
  assert.equal(shifted[0], anchored[0] - 12);
  assert.equal(shifted[1], anchored[1] - 12);
  assert.deepEqual(shifted.slice(2), anchored.slice(2));
  await page.keyboard.press("F2");
  await host.getByRole("button", { name: "Reveal on timeline" }).press("Enter");
  await nextFrame(page);
  assert.deepEqual(await host.evaluate((h) => [h.scrollTop, scrollY, window.selectionProbe.getView().domain]), after);
  assert.ok(await marker.isVisible());
  if (placement === "external") {
    const surface = host.locator(".gt-surface");
    const start = await surface.evaluate((node) => {
      const rect = node.closest(".gt-viewport").getBoundingClientRect();
      return { x: rect.left + rect.width * 0.4, y: rect.top + rect.height * 0.5 };
    });
    await page.mouse.move(start.x, start.y);
    await page.mouse.down();
    try {
      const scrollWidth = () => host.evaluate((node) => [document.documentElement.scrollWidth, node.scrollWidth, window.scrollX, node.scrollLeft]);
      const beforeDrag = await scrollWidth();
      await page.mouse.move(start.x + 570, start.y, { steps: 4 });
      await nextFrame(page);
      const translation = await marker.evaluate((node) => {
        const frame = node.closest(".gt-frame");
        const guide = getComputedStyle(frame.querySelector(".gt-relationship-guide"), "::after");
        return [parseFloat(guide.translate), parseFloat(frame.style.getPropertyValue("--gt-pan")),
          parseFloat(guide.left), frame.clientWidth];
      });
      const [guidePan, plotPan, guideLeft, plotWidth] = translation;
      assert.ok(plotPan > 50 && guideLeft + plotPan > plotWidth);
      assert.ok(Math.abs(guidePan - plotPan) < 0.1);
      assert.deepEqual(await scrollWidth(), beforeDrag);
    } finally {
      await page.mouse.up();
    }
    await nextFrame(page);
    assert.equal(await marker.isVisible(), false, "offscreen date leaves no floating caption");
  }
});

test("relationship-first opt-out preserves focus and announces same-named entries separately", async (t) => {
  const page = await pageFor(t);
  await page.evaluate(async () => {
    const { createTimeline } = await import("/dist/timeline.js");
    const { mountTimeline } = await import("/dist/timeline-browser.js");
    const nodes = [1950, 1960, 1970].map((year, id) => ({
      id: String(id), kind: "station", at: { kind: "point", date: { value: `${year}-01-01` } },
    }));
    const edges = ["1", "2"].map((id) => ({ id, kind: "linked", source: "0", target: id }));
    const result = createTimeline({ nodes, edges }, { placementOf: (n) => n.at, isStructural: () => false });
    if (!result.ok) throw new Error(JSON.stringify(result.diagnostics));
    const host = Object.assign(document.createElement("div"), { id: "duplicate-labels" });
    document.body.replaceChildren(host);
    window.selectionProbe = mountTimeline(host, result.value, {
      initialPresentation: "relationships", inspector: false, nodeLabel: () => "Central Station",
    });
  });
  const root = page.locator("#duplicate-labels");
  const status = root.locator(".gt-selection-status");
  for (const id of ["1", "2"]) {
    const edge = root.locator(`.gt-relationships button[data-gt-action='["edge","${id}"]']`);
    await edge.press("Enter");
    assert.equal(await edge.getAttribute("aria-pressed"), "true");
    assert.ok(await edge.evaluate((button) => button === document.activeElement));
  }
  await status.evaluate((node) => {
    window.announcements = [];
    new MutationObserver(() => window.announcements.push(node.textContent)).observe(node, { childList: true });
  });
  for (const id of ["1", "2"]) {
    await page.evaluate((id) => window.selectionProbe.setView({
      ...window.selectionProbe.getView(), selection: { kind: "node", id },
    }), id);
    await nextFrame(page);
  }
  assert.deepEqual(await page.evaluate(() => window.announcements), [
    "Selected: Central Station. Jan 1960", "Selected: Central Station. Jan 1970",
  ]);
});

test("details escape a transformed scroll host and return to the outgoing self-link", async (t) => {
  const page = await pageFor(t, { viewport: { width: 1100, height: 800 } });
  await page.evaluate(async () => {
    const { createTimeline } = await import("/dist/timeline.js");
    const { mountTimeline } = await import("/dist/timeline-browser.js");
    const station = { id: "station", kind: "station" };
    const build = () => createTimeline({ nodes: [station], edges: [
      { id: "self", kind: "linked", source: station.id, target: station.id },
    ] }, {
      placementOf: () => ({ kind: "point", date: { value: "1950-01-01" } }), isStructural: () => false,
    });
    const result = build();
    if (!result.ok) throw new Error(JSON.stringify(result.diagnostics));
    const host = Object.assign(document.createElement("div"), { id: "transformed-host" });
    host.style.cssText = "height: 420px; overflow: auto; transform: translateY(250px)";
    document.body.replaceChildren(host);
    const timeline = mountTimeline(host, result.value, { initialPresentation: "relationships", nodeLabel: () => "Central Station" });
    window.replaceSelectionModel = () => {
      const replacement = build();
      if (!replacement.ok) throw new Error(JSON.stringify(replacement.diagnostics));
      timeline.update(replacement.value);
    };
  });
  const host = page.locator("#transformed-host");
  const outgoing = host.locator(`.gt-outgoing button[data-gt-action='["edge","self"]']`);
  const scroll = () => host.evaluate((node) => [node.scrollTop, scrollY]);
  await outgoing.focus();
  const before = await scroll();
  await page.keyboard.press("Enter");
  assert.ok(await outgoing.evaluate((button) => button === document.activeElement));
  await page.evaluate(() => window.replaceSelectionModel());
  await nextFrame(page);
  assert.ok(await outgoing.evaluate((button) => button === document.activeElement));
  await page.keyboard.press("F2");
  const close = host.getByRole("button", { name: "Close details" });
  assert.ok(await close.evaluate((button) => {
    const { left, top, width, height, bottom } = button.getBoundingClientRect();
    return top >= 0 && bottom <= innerHeight &&
      document.elementFromPoint(left + width / 2, top + height / 2) === button;
  }));
  await page.keyboard.press("Escape");
  assert.ok(await outgoing.evaluate((button) => button === document.activeElement));
  assert.deepEqual(await scroll(), before);
});

// Anonymized from a downstream regional-history host: vertical lanes per region, the lists panel open
// from the header, and Enter on the first entry. The selection card must stay clear of the panel.
test("selection card opened from Key and lists never covers the panel's controls", async (t) => {
  const regions = ["Northern Realm", "Eastern Isles", "Southern Coast", "Western Plains", "Central Valley", "River Delta"];
  for (const [width, height, scale, touch] of [[1440, 900, 1, false], [1227, 870, 1.5, false], [390, 844, 3, true]]) {
    for (const orientation of ["vertical", "horizontal"]) {
      const page = await pageFor(t, { viewport: { width, height }, deviceScaleFactor: scale, hasTouch: touch, isMobile: touch });
      await page.evaluate(async ({ regions, orientation }) => {
        const { createTimeline } = await import("/dist/timeline.js");
        const { mountTimeline } = await import("/dist/timeline-browser.js");
        const nodes = regions.flatMap((lane, index) => [
          { id: `${index}-founding`, label: `${lane} founded`, lane, kind: "event", at: { kind: "point", date: { value: `${1400 + index * 37}` } } },
          { id: `${index}-reign`, label: `${lane} dynasty`, lane, kind: "era", at: { kind: "interval",
            start: { value: `${1450 + index * 41}` }, end: { kind: "known", date: { value: `${1610 + index * 29}` } } } },
          { id: `${index}-reform`, label: `${lane} reform`, lane, kind: "event", at: { kind: "point", date: { value: `${1700 + index * 23}` } } },
        ]);
        const result = createTimeline({ nodes, edges: [
          { id: "treaty", source: "0-reign", target: "1-reign", kind: "treaty" },
        ] }, { placementOf: (node) => node.at, isStructural: () => false, lanes: { order: regions, of: (node) => node.lane } });
        if (!result.ok) throw new Error(JSON.stringify(result.diagnostics));
        const host = Object.assign(document.createElement("div"), { id: "regions" });
        host.style.cssText = "height: calc(100dvh - 48px); margin-top: 48px";
        document.body.replaceChildren(host);
        window.regions = mountTimeline(host, result.value, { name: "Regional history", nodeLabel: (node) => node.label });
        window.regions.setOrientation(orientation);
      }, { regions, orientation });
      await nextFrame(page);
      const host = page.locator("#regions");
      const panel = host.locator(".gt-lists");
      const card = host.locator(".gt-selection-card");
      const label = `${width}px ${orientation}`;
      await host.getByRole("button", { name: "Key and lists", exact: true }).click();
      await panel.locator(".gt-entry button").first().focus();
      await page.keyboard.press("Enter");
      await nextFrame(page);
      assert.ok(await card.isVisible(), `${label}: card opens`);
      const layout = await page.evaluate(() => {
        const box = (e) => { const r = e.getBoundingClientRect(); return { l: r.left, t: r.top, r: r.right, b: r.bottom }; };
        const card = document.querySelector("#regions .gt-selection-card");
        const panel = document.querySelector("#regions .gt-lists");
        const covered = [...panel.querySelectorAll("button")].filter((button) => {
          const r = button.getBoundingClientRect();
          const x = (r.left + r.right) / 2, y = (r.top + r.bottom) / 2;
          return r.width > 0 && y > 0 && y < innerHeight && card.contains(document.elementFromPoint(x, y));
        }).map((button) => button.getAttribute("aria-label") ?? button.textContent);
        return { card: box(card), panel: box(panel), covered, viewport: [document.documentElement.clientWidth, innerHeight] };
      });
      const { card: c, panel: p, viewport: [vw, vh] } = layout;
      assert.deepEqual(layout.covered, [], `${label}: ${JSON.stringify(layout)}`);
      assert.ok(c.r <= p.l || c.l >= p.r || c.b <= p.t || c.t >= p.b, `${label}: card overlaps panel ${JSON.stringify(layout)}`);
      assert.ok(c.l >= 0 && c.t >= 0 && c.r <= vw && c.b <= vh && c.b - c.t >= 120 && c.r - c.l >= 280,
        `${label}: card stays readable on screen ${JSON.stringify(layout)}`);
      await panel.getByRole("button", { name: "Close key and lists" }).click({ timeout: 2000 });
      assert.ok(await panel.isHidden(), `${label}: Close key and lists closes the panel`);
      assert.ok(await card.isVisible(), `${label}: the card stays open`);
      await card.getByRole("button", { name: "Close details" }).click();
      assert.ok(await card.isHidden(), `${label}: the card closes`);
    }
  }
});

test("list activation settles the range before hosted details open and keeps it on close", async (t) => {
  for (const width of [390, 1280, 1440]) {
    const page = await pageFor(t, { viewport: { width, height: 844 }, reducedMotion: "reduce" });
    const storyLayout = width === 1440;
    await page.evaluate(async (storyLayout) => {
      const { createTimeline, resetTimelineView } = await import("/dist/timeline.js");
      const { mountTimeline } = await import("/dist/timeline-browser.js");
      const nodes = [{ id: "Archive closes", year: "1900" }, { id: "Archive opens", year: "1400" }]
        .map((node) => ({ ...node, kind: "event" }));
      if (storyLayout) nodes.push({ id: "Old predecessor", year: "1800", kind: "event" },
        { id: "New predecessor", year: "1850", kind: "event" });
      const edgesFrom = (source) => storyLayout ? [{ id: "predecessor", kind: "lineage", source, target: "Archive closes" }] : [];
      const options = {
        placementOf: (n) => ({ kind: "point", date: { value: n.year } }),
        isStructural: () => true,
      };
      const result = createTimeline({ nodes, edges: edgesFrom("Old predecessor") }, options);
      if (!result.ok) throw new Error(JSON.stringify(result.diagnostics));
      const replacement = createTimeline({ nodes: nodes.map((node) => ({ ...node, label: `${node.id} (updated)` })),
        edges: edgesFrom("New predecessor") }, options);
      if (!replacement.ok) throw new Error(JSON.stringify(replacement.diagnostics));
      const host = document.createElement("main");
      host.style.height = "85dvh";
      const narrow = matchMedia("(width < 1100px)").matches;
      const details = document.createElement(narrow ? "dialog" : "aside");
      details.id = narrow ? "record-dialog" : "selection";
      details.hidden = true;
      const close = document.createElement("button");
      close.textContent = narrow ? "Back to timeline" : "Close details";
      details.append(close);
      document.body.replaceChildren(host, details);
      const day = (year) => Date.UTC(year, 0, 1) / 86400000;
      const range = () => {
        const { gtStart, gtEnd } = host.querySelector("[data-gt-start][data-gt-end]").dataset;
        return { start: Number(gtStart), end: Number(gtEnd) };
      };
      window.activationProbe = { range, reveals: [] };
      let trigger;
      const chart = mountTimeline(host, result.value, {
        inspector: false,
        ...(storyLayout ? { density: "compact", presentationData: {} } : {}),
        nodeLabel: (n) => n.label ?? n.id,
        initialView: { ...resetTimelineView(result.value), orientation: narrow || storyLayout ? "horizontal" : "vertical",
          domain: { start: day(1450), end: day(1690) } },
        onViewChange: ({ selection, domain }) => {
          if (!selection) return;
          const viewport = host.querySelector(".gt-viewport").getBoundingClientRect();
          const key = CSS.escape(JSON.stringify([selection.kind, selection.id]));
          const visible = [...host.querySelectorAll(`.gt-labels [data-gt-action="${key}"]`)].filter((mark) => {
            const box = mark.getBoundingClientRect();
            return box.width > 0 && box.height > 0 && box.right > viewport.left && box.left < viewport.right &&
              box.bottom > viewport.top && box.top < viewport.bottom;
          });
          window.activationProbe.reveals.push({ domain, painted: range(),
            visible: visible.some((mark) => mark.textContent.includes(narrow ? selection.id : `${selection.id} (updated)`)) });
          if (storyLayout) {
            window.activationProbe.storyMembers = [...host.querySelectorAll('.gt-labels button.gt-label[data-story="member"]')]
              .map((mark) => JSON.parse(mark.dataset.gtAction))
              .filter(([kind]) => kind === "node").map(([, id]) => id).sort();
          }
          if (details.hidden) {
            trigger = document.activeElement;
            details.hidden = false;
            if (narrow) {
              details.showModal();
              close.focus();
            }
          }
        },
      });
      host.addEventListener("click", (event) => {
        if (!event.target.closest(".gt-entry button")) return;
        if (narrow) chart.setOrientation(chart.getView().orientation);
        else chart.update(replacement.value);
      });
      close.addEventListener("click", () => {
        if (narrow) details.close();
        details.hidden = true;
        const target = trigger?.isConnected ? trigger : host.querySelector(".gt-viewport");
        target.focus({ preventScroll: true });
      });
    }, storyLayout);
    await nextFrame(page);
    const range = () => page.evaluate(() => window.activationProbe.range());
    const initial = await range();
    await openLists(page);
    const openedBeforeNextTask = await page.locator(".gt-entry button").filter({ hasText: "Archive closes" })
      .evaluate(async (button) => {
        button.focus();
        button.click();
        await Promise.resolve();
        return window.activationProbe.reveals.length === 1;
      });
    assert.ok(openedBeforeNextTask, `${width}px: host details open before the next browser task`);
    const details = page.locator(width < 1100 ? "#record-dialog" : "#selection");
    await details.waitFor();
    await nextFrame(page);
    const settled = await range();
    assert.notDeepEqual(settled, initial, `${width}px: activation reveals the offscreen record`);
    assert.deepEqual(await page.evaluate(() => window.activationProbe.reveals),
      [{ domain: settled, painted: settled, visible: true }],
      `${width}px: the host receives only the painted, settled reveal range`);
    if (storyLayout) {
      assert.deepEqual(await page.evaluate(() => window.activationProbe.storyMembers),
        ["Archive closes", "New predecessor"], "the host sees the refreshed story membership");
    }
    await details.getByRole("button").click();
    await details.waitFor({ state: "hidden" });
    await nextFrame(page);
    assert.deepEqual(await range(), settled, `${width}px: closing details keeps the settled range`);
    assert.ok(await page.evaluate(() => document.querySelector("main").contains(document.activeElement)),
      `${width}px: closing details returns focus to the chart`);
  }
});

test("a newer plot activation wins over a queued calendar list reveal", async (t) => {
  const page = await pageFor(t, { viewport: { width: 1280, height: 844 }, reducedMotion: "reduce" });
  await page.evaluate(async () => {
    const { createTimeline, resetTimelineView } = await import("/dist/timeline.js");
    const { mountTimeline } = await import("/dist/timeline-browser.js");
    const nodes = [["early", "1499-01-01"], ["visible", "1500-01-05"], ["offscreen", "1500-02-01"]]
      .map(([id, value]) => ({ id, kind: "node", at: { kind: "point", date: { value } } }));
    const result = createTimeline({ nodes, edges: [] }, { placementOf: (n) => n.at, isStructural: () => false });
    if (!result.ok) throw new Error(JSON.stringify(result.diagnostics));
    const host = document.createElement("main");
    document.body.replaceChildren(host);
    const day = (date) => Date.parse(date) / 86400000;
    const initialView = { ...resetTimelineView(result.value), orientation: "horizontal",
      domain: { start: day("1500-01-01"), end: day("1500-01-20") } };
    const notified = [];
    const chart = mountTimeline(host, result.value, { initialView, nodeLabel: (n) => n.id,
      presentationData: { events: [{ id: "annotation", label: "Annotation",
        placement: { kind: "point", date: { value: "1500-01-10" } } }] },
      onViewChange: ({ selection, domain }) => { if (selection) notified.push({ id: selection.id, domain }); },
    });
    window.supersessionProbe = { notified, initialDomain: initialView.domain, view: () => chart.getView() };
  });
  await nextFrame(page);
  const activateBoth = (kind, id) => page.evaluate(([kind, id]) => {
    const plot = document.querySelector(`.gt-viewport button[data-gt-action="${CSS.escape(JSON.stringify([kind, id]))}"]`);
    const entry = [...document.querySelectorAll(".gt-entry button")].find((button) => button.textContent.includes("offscreen"));
    // Both activations must arrive before the first reveal can paint.
    entry.click();
    plot.click();
  }, [kind, id]);
  await openLists(page);
  await activateBoth("node", "visible");
  await nextFrame(page);
  const { notified, initialDomain } = await page.evaluate(() => window.supersessionProbe);
  assert.deepEqual(notified, [{ id: "visible", domain: initialDomain }]);
  await activateBoth("event", "annotation");
  await nextFrame(page);
  assert.equal(await page.locator(".gt-selection-card h3").textContent(), "Annotation");
  const committed = await page.evaluate(() => {
    const { notified, view } = window.supersessionProbe;
    const { gtStart, gtEnd } = document.querySelector("[data-gt-start][data-gt-end]").dataset;
    return { selected: view().selection.id, lastNotification: notified.at(-1),
      painted: { start: Number(gtStart), end: Number(gtEnd) } };
  });
  assert.equal(committed.selected, "offscreen");
  assert.deepEqual(committed.lastNotification, { id: "offscreen", domain: committed.painted });
  assert.equal(await page.locator(".gt-entry button").filter({ hasText: "visible" }).getAttribute("aria-pressed"), "false");
  assert.equal(await page.locator(".gt-entry button").filter({ hasText: "offscreen" }).getAttribute("aria-pressed"), "true");
});

// Anonymized from a downstream history host: after a search reveals an entry, a short lane set leaves
// the drawing narrower than the plot, and Ctrl+wheel over the bare part of the plot must still zoom.
test("Ctrl+wheel zooms anywhere over the plot after a revealed selection", async (t) => {
  for (const orientation of ["vertical", "horizontal"]) {
    const page = await pageFor(t, { viewport: { width: 1280, height: 1000 } });
    await page.evaluate(async (orientation) => {
      const { createTimeline } = await import("/dist/timeline.js");
      const { mountTimeline } = await import("/dist/timeline-browser.js");
      const { stationLog, timelineOptions } = await import("/demo/fixtures.mjs");
      const result = createTimeline(stationLog, timelineOptions);
      if (!result.ok) throw new Error(JSON.stringify(result.diagnostics));
      const host = Object.assign(document.createElement("div"), { id: "search-host" });
      host.style.height = "90dvh";
      document.body.replaceChildren(host);
      window.searchProbe = mountTimeline(host, result.value, { name: "Search probe", nodeLabel: (node) => node.label });
      window.searchProbe.setOrientation(orientation);
    }, orientation);
    await nextFrame(page);
    const span = () => page.evaluate(() => { const { start, end } = window.searchProbe.getView().domain; return end - start; });
    const wheel = async () => {
      const box = await page.locator("#search-host .gt-viewport").boundingBox();
      const [x, y] = [box.x + box.width * .65, box.y + box.height * .6];
      const bare = await page.evaluate(([x, y]) => document.elementFromPoint(x, y)?.classList.contains("gt-viewport"), [x, y]);
      await page.mouse.move(x, y);
      const before = await span();
      await page.keyboard.down("Control");
      await page.mouse.wheel(0, -300);
      await page.keyboard.up("Control");
      await nextFrame(page);
      return { bare, ratio: before / await span() };
    };
    await page.evaluate(() => window.searchProbe.reveal({ kind: "node", id: "west" }));
    await nextFrame(page);
    const first = await wheel();
    assert.ok(first.bare, `${orientation}: the wheel point is outside the narrower drawing`);
    assert.ok(Math.abs(first.ratio - Math.E) < .01, `${orientation}: zoomed by ${first.ratio}`);
    await page.keyboard.press("Escape");
    const again = await wheel();
    assert.ok(Math.abs(again.ratio - Math.E) < .01, `${orientation}: zoomed again by ${again.ratio}`);
  }
});
