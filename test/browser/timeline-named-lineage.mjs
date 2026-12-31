import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { test } from "node:test";
import { churchHistoryEras, mountChurchHistory, scrollToTrack } from "../../demo/church-history-capture-fixture.mjs";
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
  await mkdir(dir, { recursive: true });
  await host.page().mouse.move(0, 0);
  await host.scrollIntoViewIfNeeded();
  await host.screenshot({ path: join(dir, `${orientation}-${level}.png`) });
}

async function connectorProbe(page, orientation, showLineageNote = true, dense = false) {
  await page.evaluate(async ({ orientation, showLineageNote, dense }) => {
    const { createTimeline } = await import("/dist/timeline.js");
    const { mountTimeline } = await import("/dist/timeline-browser.js");
    const date = year => ({ value: String(year) });
    const nodes = [
      { id: "roots", name: "Harbor beginnings", year: 1606 },
      { id: "source", name: "Harbor National Assembly", year: 1895 },
      ...Array.from({ length: 32 }, (_, i) => ({ id: `other-${i}`, name: `Regional Assembly ${i}`, year: 1900 + i % 14 })),
      { id: "first", name: "Coastal Fellowship International", year: 1915 },
      { id: "second", name: "Progressive Harbor Fellowship", year: 1961 },
    ].map(node => ({ ...node, kind: "church" }));
    const edges = ["first", "second"].map((target, i) => ({
      id: target, source: "source", target, year: i ? 1961 : 1915, kind: "split",
    }));
    edges.push(...[1910, 1924, 1940, 1980].map((year, i) => ({
      id: `context-${i}`, source: `other-${i}`, target: `other-${20 + i}`, year, kind: "split",
    })));
    if (dense) edges.push(...Array.from({ length: 32 }, (_, i) => ({
      id: `dense-${i}`, source: "source", target: `other-${i}`, year: 1900 + i % 14, kind: "split",
    })));
    const makeModel = (nodes, edges) => {
      const result = createTimeline({ nodes, edges }, {
        lanes: { order: ["Harbor"], of: () => "Harbor" },
        placementOf: node => ({ kind: "interval", start: date(node.year), end: { kind: "ongoing" } }),
        edgePlacementOf: edge => ({ kind: "point", date: date(edge.year) }),
        isStructural: () => true,
      });
      if (!result.ok) throw new Error(JSON.stringify(result.diagnostics));
      return result.value;
    };
    const host = document.createElement("div");
    host.id = "connector-probe";
    host.style.setProperty("--gt-height", "calc(100dvh - 120px)");
    document.querySelector("main").prepend(host);
    host.timeline = mountTimeline(host, makeModel(nodes, edges), {
      nodeLabel: node => node.name, edgeLabel: edge => `Full recorded relationship ${edge.id}`,
      namedLineage: { defaultOrientation: orientation, eraNames: "full", showLineageNote }, inspector: false,
      presentationData: {
        shortLabel: node => node.name,
        relationshipPhrase: () => "split, giving rise to",
        headlineRelationships: [{ edgeId: "first",
          name: "Harbor National Assembly split, giving rise to Coastal Fellowship International" }],
        eras: [
          { lane: "Harbor", title: "Early communities", start: date(1606), end: date(1813) },
          { lane: "Harbor", title: "Mission conventions", start: date(1814), end: date(1894) },
          { lane: "Harbor", title: "New fellowships", start: date(1900), end: date(1984) },
        ],
      },
    });
    host.removeSource = () => host.timeline.update(makeModel(nodes.filter(node => node.id !== "source"),
      edges.filter(edge => edge.source !== "source")));
  }, { orientation, showLineageNote, dense });
  const host = page.locator("#connector-probe");
  await host.locator('[data-gt-reveal="overview"]').waitFor();
  return { host, plot: host.locator(".gt-viewport") };
}

test("Dense vertical connector scroll preserves the selected caption and wire (P0-12)", async t => {
  const offsets = [100, 250, 400, 550, 700, 850];
  await t.test("fresh pages at six offsets", async t => {
    const timings = [];
    for (const offset of offsets) {
      const page = await pageFor(t, { viewport: { width: 1440, height: 900 } });
      const { host, plot } = await connectorProbe(page, "vertical", true, true);
      await host.evaluate(el => document.body.replaceChildren(el));
      const toggle = host.getByRole("button", { name: "Key and lists", exact: true });
      await toggle.click();
      await host.getByRole("button", { name: /^Harbor: New fellowships/ }).press("Enter");
      const relationship = host.locator(`button[data-gt-action='["edge","second"]']`);
      assert.match(await relationship.textContent(),
        /1961.*Harbor National Assembly split, giving rise to Progressive Harbor Fellowship/);
      await relationship.press("Enter");
      if (await host.getByRole("dialog", { name: "Key and lists" }).isVisible()) await toggle.click();
      await nextFrame(page);
      assert.deepEqual(await host.evaluate(el => el.timeline.getView().selection), { kind: "edge", id: "second" });
      const result = await plot.evaluate(async (el, offset) => {
        const chart = el.querySelector(".gt-named-plot").firstElementChild;
        const start = performance.now();
        el.scrollLeft = offset;
        await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
        const ms = Math.round(performance.now() - start);
        const wire = el.querySelector('[data-gt-lineage-edge="second"]');
        const hit = wire?.nextElementSibling;
        const selected = el.querySelector('[data-gt-connection="second"]');
        const rects = [...el.querySelectorAll(".gt-named-wire-caption rect")].map(rect => rect.getBoundingClientRect());
        return {
          ms, offset: el.scrollLeft, repainted: chart !== el.querySelector(".gt-named-plot").firstElementChild,
          wires: el.querySelectorAll(".gt-named-wire").length,
          captions: rects.length,
          text: [...selected?.querySelectorAll("text") ?? []].map(text => text.textContent).join(" "),
          opacity: selected && getComputedStyle(selected).opacity,
          date: wire?.getAttribute("data-gt-lineage-date"),
          hit: hit?.getAttribute("d") === wire?.getAttribute("d") && getComputedStyle(hit).pointerEvents === "stroke",
          title: hit?.querySelector("title")?.textContent,
          overlap: rects.some((a, i) => rects.slice(i + 1).some(b =>
            a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom)),
        };
      }, offset);
      timings.push(result);
      await capture(host, "vertical", `dense-connectors-${offset}`);
      await page.close();
    }
    t.diagnostic(JSON.stringify(timings));
    for (const [index, result] of timings.entries()) {
      assert.equal(result.offset, offsets[index]);
      assert.ok(result.repainted && result.wires >= 20 && result.captions > 1);
      assert.equal(result.opacity, "1");
      assert.match(result.text, /split, giving rise to.*Progressive Harbor Fellowship/);
      assert.match(result.title, /Full recorded relationship second.*1961/);
      assert.equal(Number(result.date), Date.UTC(1961, 0, 1) / 86400000);
      assert.equal(result.hit, true);
      assert.equal(result.overlap, false);
    }
  });
});

for (const orientation of ["vertical", "horizontal"]) {
  test(`Named On screen now follows rails, wires and model updates (${orientation}, P0-08)`, async t => {
    const page = await pageFor(t, { viewport: { width: 1227, height: 870 }, deviceScaleFactor: 1.5 });
    const { host, plot } = await connectorProbe(page, orientation);
    await host.evaluate(el => document.body.replaceChildren(el));
    const toggle = host.getByRole("button", { name: "Key and lists", exact: true });
    const panel = host.getByRole("dialog", { name: "Key and lists" });
    await toggle.click();
    await panel.getByRole("button", { name: /^Harbor: New fellowships/ }).press("Enter");
    await host.locator('[data-gt-reveal="churches"]').waitFor();
    const cross = orientation === "vertical" ? "scrollLeft" : "scrollTop";
    await plot.evaluate((el, cross) => {
      const source = el.querySelector('[data-gt-lineage-node="source"]');
      el[cross] = source[cross === "scrollLeft" ? "offsetLeft" : "offsetTop"];
    }, cross);
    await nextFrame(page);
    const filter = panel.getByRole("checkbox", { name: /On screen now/ });
    await filter.check();
    const captureDir = process.env.GRAPHITI_LINEAGE_CAPTURES;
    if (captureDir) {
      await mkdir(captureDir, { recursive: true });
      await page.mouse.move(0, 0);
      await page.screenshot({ path: join(captureDir, `${orientation}-on-screen-now.png`) });
    }
    const row = (kind, id) => panel.locator(".gt-stubs li").filter({
      has: page.locator(`button[data-gt-action='${JSON.stringify([kind, id])}']`),
    });
    const source = row("node", "source");
    const wire = row("edge", "first");
    const contextWire = row("edge", "context-0");
    const count = async () => Number((await filter.evaluate(el => el.labels[0].textContent)).match(/\((\d+)\)/)[1]);
    const visibleRows = panel.locator(".gt-stubs li:visible");
    assert.ok(await source.isVisible());
    assert.ok(await wire.isVisible());
    assert.ok(await contextWire.isVisible());
    assert.ok(await count() > 0);
    assert.equal(await visibleRows.count(), await count());

    await contextWire.locator("button[data-gt-action]").focus();
    await plot.evaluate((el, cross) => { el[cross] = 100000; }, cross);
    await nextFrame(page);
    const endpoints = await contextWire.locator(".gt-show-endpoint").all();
    assert.equal(endpoints.length, 2);
    for (const endpoint of endpoints) {
      await page.keyboard.press("Tab");
      await nextFrame(page);
      assert.ok(await endpoint.evaluate(el => el === document.activeElement));
    }
    await page.keyboard.press("Tab");
    await nextFrame(page);
    assert.ok(await contextWire.isHidden());
    assert.equal(await visibleRows.count(), await count());

    await plot.evaluate((el, cross) => { el[cross] = 0; }, cross);
    await nextFrame(page);
    const sourceButton = source.locator("button[data-gt-action]");
    await sourceButton.focus();
    await plot.evaluate((el, cross) => { el[cross] = 100000; }, cross);
    await nextFrame(page);
    assert.ok(await wire.isVisible(), "the wire still crosses the plot with its source offscreen");
    assert.ok(await contextWire.isHidden());
    assert.ok(await row("node", "first").isVisible());
    assert.equal(await sourceButton.evaluate(el => el === document.activeElement), true);
    assert.equal(await visibleRows.count(), await count() + 1);
    await filter.focus();
    await nextFrame(page);
    assert.ok(await source.isHidden());
    assert.equal(await visibleRows.count(), await count());

    await plot.evaluate((el, cross) => { el[cross] = 0; }, cross);
    await nextFrame(page);
    assert.ok(await source.isVisible());
    await sourceButton.focus();
    await host.evaluate(el => el.removeSource());
    await nextFrame(page);
    assert.equal(await source.count(), 0);
    assert.equal(await wire.count(), 0);
    assert.equal(await filter.evaluate(el => el === document.activeElement), true);
    assert.equal(await visibleRows.count(), await count());
  });
}

for (const [width, height] of [[1440, 900], [1227, 870], [390, 844], [844, 390]]) {
  for (const showNote of [false, true]) {
    test(`Vertical church headers fit content (${width}x${height}, notes ${showNote ? "on" : "off"}, LN-01)`, async t => {
      const page = await pageFor(t, { viewport: { width, height }, deviceScaleFactor: width === 1227 ? 1.5 : 1 });
      const { host, plot } = await connectorProbe(page, "vertical", showNote);
      await host.getByRole("button", { name: /Key and lists/ }).click();
      await host.getByRole("button", { name: /^Harbor: New fellowships/ }).press("Enter");
      await host.getByRole("button", { name: /Key and lists/ }).click();
      await host.locator('[data-gt-reveal="churches"]').waitFor();
      await capture(host, "vertical", `church-headers-${width}-${showNote ? "notes" : "no-notes"}`);
      const cases = [];
      for (const id of ["roots", "source"]) {
        const control = host.locator(`[data-gt-lineage-node="${id}"]`);
        await control.evaluate(el => { el.closest(".gt-viewport").scrollLeft = el.offsetLeft; });
        await nextFrame(page);
        cases.push(await control.evaluate((el, id) => {
          const stage = el.closest(".gt-named-stage");
          const rail = stage.querySelector(`[data-gt-lineage-bar="${id}"]`);
          const grid = [...stage.querySelectorAll(".gt-named-grid")].find(line => line.y1.baseVal.value !== line.y2.baseVal.value);
          const box = el.getBoundingClientRect();
          const style = getComputedStyle(el);
          const children = [...el.children].map(child => child.getBoundingClientRect());
          const content = children.at(-1).bottom - children[0].top +
            ["paddingTop", "paddingBottom", "borderTopWidth", "borderBottomWidth"].reduce((sum, key) => sum + parseFloat(style[key]), 0);
          return {
            id, height: box.height, content, inset: grid.y1.baseVal.value,
            aligned: Math.abs(el.offsetLeft + box.width / 2 - rail.x1.baseVal.value) <= 1,
            fits: children.every(child => child.top >= box.top && child.bottom <= box.bottom && child.right <= box.right) &&
              el.scrollWidth <= el.clientWidth && !el.hasAttribute("data-gt-header-text-hidden"),
            date: el.querySelector("span").textContent, note: !!el.querySelector(".gt-named-note"),
            label: el.getAttribute("aria-label"), description: el.getAttribute("aria-description"),
          };
        }, id));
      }
      t.diagnostic(JSON.stringify(cases));
      assert.ok(await plot.evaluate(el => el.closest("#connector-probe").scrollWidth <= el.closest("#connector-probe").clientWidth));
      if (!showNote) assert.ok(cases[0].inset < 110, JSON.stringify(cases));
      for (const item of cases) {
        assert.ok(item.fits && item.aligned && item.inset > item.height, JSON.stringify(item));
        assert.ok(item.height >= 44 && item.height - item.content <= 10, JSON.stringify(item));
        assert.match(item.date, item.id === "roots" ? /1606/ : /1895/);
        assert.match(item.label, item.id === "roots" ? /Harbor beginnings.*1606 to present/ : /Harbor National Assembly.*1895 to present/);
      }
      assert.equal(cases[1].note, showNote);
      assert.match(showNote ? cases[1].label : cases[1].description, /Coastal Fellowship International/);
    });
  }
}

for (const orientation of ["vertical", "horizontal"]) for (const [width, height] of [[1440, 900], [1227, 870], [390, 844], [844, 390]]) {
  test(`Visible connector captions retain relationship and destination (${orientation}, ${width}px, P0-12)`, async t => {
    const page = await pageFor(t, { viewport: { width, height }, deviceScaleFactor: width === 1227 ? 1.5 : 1 });
    const { host, plot } = await connectorProbe(page, orientation);
    await host.getByRole("button", { name: /Key and lists/ }).click();
    await host.getByRole("button", { name: /^Harbor: New fellowships/ }).press("Enter");
    await host.getByRole("button", { name: /Key and lists/ }).click();
    await host.locator('[data-gt-reveal="churches"]').waitFor();
    await plot.evaluate(el => {
      const vertical = el.dataset.orientation === "vertical";
      const header = el.querySelector('[data-gt-lineage-node="source"]');
      el[vertical ? "scrollLeft" : "scrollTop"] = vertical ? header.offsetLeft : header.offsetTop;
    });
    await nextFrame(page);
    await host.locator('[data-gt-lineage-node="source"]').press("Enter");
    const check = async () => {
      const result = await plot.evaluate(el => {
        const viewport = el.getBoundingClientRect();
        const rects = [...el.querySelectorAll(".gt-named-wire-caption rect")].map(rect => rect.getBoundingClientRect());
        const intersects = (a, b) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
        const overlapping = rects.some((rect, i) => rects.slice(i + 1).some(other => intersects(rect, other)));
        const inside = box => box.left >= viewport.left + el.clientLeft - 1 && box.top >= viewport.top + el.clientTop - 1 &&
          box.right <= viewport.left + el.clientLeft + el.clientWidth + 1 &&
          box.bottom <= viewport.top + el.clientTop + el.clientHeight + 1;
        return ["first", "second"].map(id => {
          const wire = el.querySelector(`[data-gt-connection="${id}"]`);
          const caption = wire?.querySelector(".gt-named-wire-caption");
          const path = el.querySelector(`.gt-named-wire[data-gt-lineage-edge="${id}"]`)?.getBoundingClientRect();
          const vertical = el.dataset.orientation === "vertical";
          return {
            text: [...caption?.querySelectorAll("text") ?? []].map(line => line.textContent).join(" "),
            visible: !!caption && [...caption.querySelectorAll("text")].every(text => inside(text.getBoundingClientRect())),
            midpointOffscreen: !!path && (vertical ? path.left + path.width / 2 > viewport.right :
              path.top + path.height / 2 > viewport.bottom),
            overlapping,
          };
        });
      });
      for (const [i, expected] of ["Coastal Fellowship International", "Progressive Harbor Fellowship"].entries()) {
        assert.ok(result[i].visible, JSON.stringify(result));
        assert.ok(result[i].text.includes(`split, giving rise to \u2192 ${expected}`), JSON.stringify(result));
        assert.equal(result[i].overlapping, false, JSON.stringify(result));
      }
      return result;
    };
    await capture(host, orientation, `connector-${width}`);
    const first = await check();
    assert.ok(first.every(item => item.midpointOffscreen), JSON.stringify(first));
    for (const offset of [100, 550]) {
      await plot.evaluate((el, offset) => { el[el.dataset.orientation === "vertical" ? "scrollLeft" : "scrollTop"] += offset; }, offset);
      await nextFrame(page);
      const scrolled = await check();
      if (offset === 550) assert.ok(scrolled.every(item => item.text.startsWith("Harbor National Assembly \u00b7 ")));
    }
    await host.evaluate(el => {
      const view = el.timeline.getView();
      el.timeline.setView({ ...view, domain: { start: view.domain.start + 365, end: view.domain.end - 365 } });
    });
    await nextFrame(page);
    await check();
    await page.setViewportSize({ width: width === 390 ? 430 : width - 150, height: 870 });
    await nextFrame(page);
    await check();
    if (width === 1440) {
      for (const media of [{ colorScheme: "dark" }, { forcedColors: "active" }]) {
        await page.emulateMedia(media);
        await check();
        const colors = await host.locator('[data-gt-connection="first"]').evaluate(el => ({
          text: getComputedStyle(el.querySelector(".gt-named-wire-caption text")).fill,
          background: getComputedStyle(el.querySelector(".gt-named-wire-caption rect")).fill,
          opacity: getComputedStyle(el).opacity,
        }));
        assert.notEqual(colors.text, colors.background);
        assert.equal(colors.opacity, "1");
      }
    }
  });
}

for (const orientation of ["vertical", "horizontal"]) for (const touch of [false, true]) {
  test(`Trunk body drills without stealing drags (${orientation}, ${touch ? "touch" : "mouse"}, P0-05)`, async t => {
    const page = await pageFor(t, { viewport: { width: 1440, height: 900 }, hasTouch: touch });
    const { host, plot } = await connectorProbe(page, orientation);
    await plot.scrollIntoViewIfNeeded();
    const bodyPoint = async () => {
      const box = await host.locator('.gt-named-band[data-gt-era="era:0"]').boundingBox();
      assert.ok(box);
      return orientation === "vertical" ? { x: box.x + 5, y: box.y + 8 } : { x: box.x + 8, y: box.y + 5 };
    };
    if (!touch) {
      await host.evaluate(el => {
        const view = el.timeline.getView();
        const margin = (view.domain.end - view.domain.start) * .1;
        el.timeline.setView({ ...view, domain: { start: view.domain.start + margin, end: view.domain.end - margin } });
      });
      await nextFrame(page);
      const point = await bodyPoint();
      const before = await host.evaluate(el => el.timeline.getView());
      await page.mouse.move(point.x, point.y);
      await page.mouse.down();
      await page.mouse.move(point.x + (orientation === "horizontal" ? 65 : 0),
        point.y + (orientation === "vertical" ? 65 : 0), { steps: 8 });
      await page.mouse.up();
      const after = await host.evaluate(el => el.timeline.getView());
      assert.equal(after.focusedLane, undefined);
      assert.notEqual(after.domain.start, before.domain.start);
      await host.evaluate((el, view) => el.timeline.setView(view), before);
      await nextFrame(page);
    }
    const point = await bodyPoint();
    if (touch) await page.touchscreen.tap(point.x, point.y);
    else await page.mouse.click(point.x, point.y);
    await host.locator('[data-gt-reveal="eras"]').waitFor();
    assert.equal((await host.evaluate(el => el.timeline.getView())).focusedLane, "Harbor");
    const era = await bodyPoint();
    if (touch) await page.touchscreen.tap(era.x, era.y);
    else await page.mouse.click(era.x, era.y);
    await host.locator('[data-gt-reveal="churches"]').waitFor();
    await host.evaluate(el => el.timeline.reset());
    await host.locator('[data-gt-reveal="overview"]').waitFor();
    await host.getByRole("button", { name: "Harbor", exact: true }).press("Enter");
    await host.locator('[data-gt-reveal="eras"]').waitFor();
  });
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
  const defects = await host.locator(".gt-named-header > *").evaluateAll(labels => labels.flatMap(label => {
    const text = label.getBoundingClientRect(), cell = label.parentNode.getBoundingClientRect();
    const style = getComputedStyle(label);
    if (style.display === "none") return [];
    const viewport = label.closest(".gt-viewport");
    const bounds = viewport.getBoundingClientRect();
    const vertical = viewport.dataset.orientation === "vertical";
    const from = vertical ? bounds.left + viewport.clientLeft : bounds.top + viewport.clientTop;
    const available = vertical ? viewport.clientWidth : viewport.clientHeight;
    const start = vertical ? cell.left : cell.top, end = vertical ? cell.right : cell.bottom;
    const textRange = document.createRange();
    textRange.selectNodeContents(label);
    const rects = [...textRange.getClientRects()];
    const outside = start < from + available && end > from &&
      rects.some(rect => (vertical ? rect.left : rect.top) < from - 1 ||
        (vertical ? rect.right : rect.bottom) > from + available + 1);
    const gutter = viewport.parentNode.querySelector(".gt-axis").getBoundingClientRect();
    const overlaps = vertical ? gutter.right > from + 1 : gutter.bottom > from + 1;
    const clipped = label.scrollWidth > label.clientWidth + 1;
    return text.height === 0 || clipped || text.bottom > cell.bottom || text.top < cell.top ||
      style.overflowWrap !== "normal" || style.textOverflow === "ellipsis" ||
      overlaps || (style.visibility === "visible" && outside) ||
      /\.{3}|\u2026/.test(label.textContent) ? [label.textContent] : [];
  }));
  assert.deepEqual(defects, []);
}

async function checkLabels(host) {
  await checkHeaders(host);
  await checkCaptionClearance(host);
  assert.ok(!(await host.locator(".gt-named-era").allTextContents()).some(text => /\.{3}|\u2026/.test(text)));
}

async function checkEraSpan(host, start, end) {
  const span = await host.locator(".gt-range").evaluate(el => Number(el.dataset.gtEnd) - Number(el.dataset.gtStart));
  const ratio = span * 86400000 / (Date.UTC(end + 1, 0, 1) - Date.UTC(start, 0, 1));
  assert.ok(ratio >= 1 && ratio <= 1.15, `Era uses ${ratio} times its dated span`);
}


async function scanEraCaptions(plot) {
  return plot.evaluate(async viewport => {
    const vertical = viewport.dataset.orientation === "vertical";
    const cross = vertical ? viewport.clientWidth : viewport.clientHeight;
    const axis = vertical ? "scrollLeft" : "scrollTop";
    const limit = (vertical ? viewport.scrollWidth : viewport.scrollHeight) - cross;
    const bands = new Map(), named = new Map(), anchored = new Set(), invalid = new Set();
    const frame = () => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    const origin = viewport[axis];
    for (let offset = 0; ; offset = Math.min(limit, offset + cross / 2)) {
      viewport[axis] = offset;
      await frame();
      const bounds = viewport.getBoundingClientRect();
      const left = bounds.left + viewport.clientLeft, top = bounds.top + viewport.clientTop;
      const inside = el => {
        const box = el.getBoundingClientRect();
        return box.width > 0 && box.height > 0 && box.left >= left - 1 && box.top >= top - 1 &&
          box.right <= left + viewport.clientWidth + 1 && box.bottom <= top + viewport.clientHeight + 1;
      };
      for (const band of viewport.querySelectorAll(".gt-named-band")) {
        bands.set(band.dataset.gtEra, band.querySelector("title").textContent.replace(/ \([^()]+?\)$/, ""));
      }
      const wires = [...viewport.querySelectorAll(".gt-named-wire")].flatMap(wire => {
        const points = [...wire.getAttribute("d").matchAll(/[ML](-?[\d.]+),(-?[\d.]+)/g)]
          .map(([, x, y]) => [Number(x), Number(y)]);
        return points.slice(1).map(([x, y], i) => [...points[i], x, y]);
      });
      const crosses = ([x1, y1, x2, y2], [a, b, c, d]) => {
        const [start, end, at, lo, hi] = a === c
          ? [x1, x2, a, Math.min(b, d), Math.max(b, d)]
          : [y1, y2, b, Math.min(a, c), Math.max(a, c)];
        const [from, to] = a === c ? [y1, y2] : [x1, x2];
        if (start === end) return start === at && Math.min(from, to) <= hi && Math.max(from, to) >= lo;
        const t = (at - start) / (end - start);
        const along = from + (to - from) * t;
        return t >= 0 && t <= 1 && along >= lo && along <= hi;
      };
      for (const caption of viewport.querySelectorAll(".gt-named-caption")) {
        const text = [...caption.querySelectorAll(".gt-named-era")];
        if (!text.length || !text.every(inside)) continue;
        const band = viewport.querySelector(`.gt-named-band[data-gt-era="${caption.dataset.gtEra}"]`);
        if (!band) { invalid.add(caption.dataset.gtEra); continue; }
        named.set(caption.dataset.gtEra, {
          actual: text.map(line => line.textContent).join(" "),
          expected: bands.get(caption.dataset.gtEra),
        });
        for (const line of text) {
          const { x, y, width, height } = line.getBBox();
          if (wires.some(([a, b, c, d]) => Math.max(a, c) > x && Math.min(a, c) < x + width &&
            Math.max(b, d) > y && Math.min(b, d) < y + height)) invalid.add(caption.dataset.gtEra);
        }
        const box = band.getBoundingClientRect();
        const [lead, ...segments] = caption.querySelectorAll(".gt-named-era-leader");
        if (lead) {
          for (const segment of [lead, ...segments]) {
            const points = ["x1", "y1", "x2", "y2"].map(attr => Number(segment.getAttribute(attr)));
            if (wires.some(wire => crosses(points, wire))) invalid.add(caption.dataset.gtEra);
          }
          const x = Number(lead.getAttribute("x1")), y = Number(lead.getAttribute("y1"));
          const b = band.getBBox();
          const dx = Math.max(b.x - x, x - b.x - b.width, 0), dy = Math.max(b.y - y, y - b.y - b.height, 0);
          // A wire can cover the whole gap from the band to the clipped start.
          const separatedByWire = Math.hypot(dx, dy) <= 8 && wires.some(wire => {
            const [a, u, c, v] = wire;
            const clearance = 2.01;
            const inClearance = (px, py) => px >= Math.min(a, c) - clearance && px <= Math.max(a, c) + clearance &&
              py >= Math.min(u, v) - clearance && py <= Math.max(u, v) + clearance;
            const nearX = Math.max(b.x, Math.min(x, b.x + b.width));
            const nearY = Math.max(b.y, Math.min(y, b.y + b.height));
            return (inClearance(x, y) && inClearance(nearX, nearY)) ||
              crosses([dx ? b.x + b.width / 2 : x, dy ? b.y + b.height / 2 : y, x, y], wire);
          });
          if ((dx <= 1 && dy <= 1) || separatedByWire) anchored.add(caption.dataset.gtEra);
          else invalid.add(caption.dataset.gtEra);
        } else if (text.some(line => {
          const rect = line.getBoundingClientRect();
          return rect.left < box.left - 1 || rect.top < box.top - 1 ||
            rect.right > box.right + 1 || rect.bottom > box.bottom + 1;
        })) invalid.add(caption.dataset.gtEra);
      }
      if (offset >= limit) break;
    }
    viewport[axis] = origin;
    await frame();
    return { missing: [...bands].filter(([id]) => !named.has(id)),
      named: [...named.values()], invalid: [...invalid], anchored: anchored.size };
  });
}

async function compactVerticalLineage(t) {
  const page = await pageFor(t);
  await page.evaluate(async () => {
    const { createTimeline } = await import("/dist/timeline.js");
    const { mountTimeline } = await import("/dist/timeline-browser.js");
    const date = year => ({ value: String(year) });
    const lanes = ["Western", "Central", "Eastern"];
    const nodes = lanes.map(lane => ({ id: lane, lane, kind: "church" }));
    const edges = [{ id: "edge-at-start", source: "Western", target: "Central", kind: "split" }];
    const timeline = createTimeline({ nodes, edges }, {
      lanes: { order: lanes, of: node => node.lane },
      placementOf: () => ({ kind: "interval", start: date(1800), end: { kind: "known", date: date(2000) } }),
      edgePlacementOf: () => ({ kind: "point", date: date(1802) }),
      isStructural: () => true,
    });
    if (!timeline.ok) throw new Error(JSON.stringify(timeline.diagnostics));
    const host = document.createElement("div");
    host.id = "compact-lineage";
    host.style.width = "284px";
    host.style.setProperty("--gt-height", "280px");
    document.querySelector("main").prepend(host);
    const chart = mountTimeline(host, timeline.value, {
      nodeLabel: node => node.lane, inspector: false,
      namedLineage: { defaultOrientation: "vertical", eraNames: "full" },
      presentationData: {
        eras: [
          { lane: "Central", title: "Regional union", start: date(1800), end: date(1800) },
          { lane: "Central", title: "National assemblies and regional church governance", start: date(1850), end: date(1972) },
        ],
        headlineRelationships: [{ edgeId: "edge-at-start", name: "First split" }],
      },
    });
    chart.setView({ ...chart.getView(), domain: { start: Date.UTC(1800, 0, 1) / 86400000, end: Date.UTC(2000, 0, 1) / 86400000 } });
  });
  const host = page.locator("#compact-lineage"), plot = host.locator(".gt-viewport");
  await host.locator('[data-gt-reveal="overview"]').waitFor();
  return { page, host, plot };
}

test("A fully visible compact vertical era header keeps its dates", async t => {
  const { page, host, plot } = await compactVerticalLineage(t);
  await plot.evaluate(el => { el.scrollLeft = el.clientWidth / 2; });
  await nextFrame(page);
  await host.getByRole("button", { name: "Central", exact: true }).press("Enter");
  await host.locator('[data-gt-reveal="eras"]').waitFor();
  await plot.evaluate(el => { el.scrollLeft = el.scrollWidth; });
  await nextFrame(page);
  const header = host.getByRole("button", { name: "National assemblies and regional church governance", exact: true });
  assert.ok(await header.evaluate(el => {
    const viewport = el.closest(".gt-viewport");
    const left = viewport.getBoundingClientRect().left + viewport.clientLeft;
    const bounds = el.getBoundingClientRect();
    return bounds.left >= left - 1 && bounds.right <= left + viewport.clientWidth + 1;
  }));
  assert.ok(await header.getByText("1850\u20131972", { exact: true }).isVisible());
  await checkHeaders(host);
});

test("An era caption leader clears a wire in the leading plot margin", async t => {
  const { page, plot } = await compactVerticalLineage(t);
  await plot.evaluate(el => { el.scrollLeft = el.clientWidth; });
  await nextFrame(page);
  const result = await plot.evaluate(el => {
    const wire = el.querySelector('[data-gt-lineage-edge="edge-at-start"]');
    const band = el.querySelector('.gt-named-band[data-gt-era="era:0"]');
    const wireY = wire.getPointAtLength(0).y, wireEnd = wire.getPointAtLength(wire.getTotalLength()).x;
    const bandEnd = band.y.baseVal.value + band.height.baseVal.value;
    const segments = [...el.querySelectorAll('.gt-named-caption[data-gt-era="era:0"] line')];
    const pad = (parseFloat(getComputedStyle(wire).strokeWidth) +
      parseFloat(getComputedStyle(segments[0] ?? wire).strokeWidth)) / 2;
    const overlaps = segments.some(({ x1, x2, y1, y2 }) => {
      const start = y1.baseVal.value - wireY, end = y2.baseVal.value - wireY;
      const distance = start * end <= 0 ? 0 : Math.min(Math.abs(start), Math.abs(end));
      return distance < pad && Math.min(x1.baseVal.value, x2.baseVal.value) < wireEnd + pad;
    });
    return { bandEnd, wireY, segments: segments.length, overlaps };
  });
  assert.ok(Math.abs(result.bandEnd - result.wireY) < 1, JSON.stringify(result));
  assert.ok(result.segments > 0 && !result.overlaps, JSON.stringify(result));
});

test("A narrow timeline fits a wide caption beside a trailing wire", async t => {
  const page = await pageFor(t, { viewport: { width: 390, height: 844 } });
  const title = "Congregationalists";
  await page.evaluate(async title => {
    const { createTimeline } = await import("/dist/timeline.js");
    const { mountTimeline } = await import("/dist/timeline-browser.js");
    const date = year => ({ value: String(year) });
    const lanes = ["Western", "Central", "Eastern"];
    const timeline = createTimeline({
      nodes: lanes.map(lane => ({ id: lane, lane, kind: "church" })),
      edges: [{ id: "trailing-wire", source: "Western", target: "Eastern", kind: "split" }],
    }, {
      lanes: { order: lanes, of: node => node.lane },
      placementOf: () => ({ kind: "interval", start: date(1800), end: { kind: "known", date: date(2000) } }),
      edgePlacementOf: () => ({ kind: "point", date: date(2000) }),
      isStructural: () => true,
    });
    if (!timeline.ok) throw new Error(JSON.stringify(timeline.diagnostics));
    const host = document.createElement("div");
    host.id = "trailing-lineage";
    host.style.width = "340px";
    host.style.setProperty("--gt-height", "280px");
    document.querySelector("main").prepend(host);
    const chart = mountTimeline(host, timeline.value, {
      nodeLabel: node => node.lane, inspector: false,
      namedLineage: { defaultOrientation: "horizontal", eraNames: "full", rowHeaderWidth: 90 },
      presentationData: {
        eras: [{ lane: "Central", title, start: date(1980), end: date(1980) }],
        headlineRelationships: [{ edgeId: "trailing-wire", name: "Last split" }],
      },
    });
    chart.setView({ ...chart.getView(), domain: { start: Date.UTC(1800, 0, 1) / 86400000, end: Date.UTC(2000, 0, 1) / 86400000 } });
  }, title);
  const host = page.locator("#trailing-lineage"), plot = host.locator(".gt-viewport");
  await host.locator('[data-gt-reveal="overview"]').waitFor();
  for (const [width, side] of [[340, "after"], [295, "before"], [235, "hidden"]]) {
    await host.evaluate((el, width) => { el.style.width = `${width}px`; }, width);
    await nextFrame(page);
    const captions = await scanEraCaptions(plot);
    assert.deepEqual(captions.missing, side === "hidden" ? [["era:0", title]] : [], `${width}px plot`);
    assert.deepEqual(captions.invalid, []);
    if (side === "hidden") continue;
    assert.deepEqual(captions.named.filter(caption => caption.expected === title), [{ actual: title, expected: title }]);
    assert.ok(await plot.evaluate((el, side) => {
      const wire = el.querySelector('[data-gt-lineage-edge="trailing-wire"]').getBBox().x;
      const text = el.querySelector('.gt-named-caption[data-gt-era="era:0"] text').getBBox();
      return side === "after" ? text.x > wire : text.x + text.width < wire;
    }, side), `${width}px plot places the entire caption ${side} the wire`);
  }
});

test("A narrow horizontal overview keeps adjacent full captions beside an open half-row", async t => {
  const page = await pageFor(t, { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  const spans = {
    "Schwarzenau Brethren": [[1723, 1723, "Congregationalists"]],
    Pentecostal: churchHistoryEras.Pentecostal,
  };
  await page.evaluate(async spans => {
    const { createTimeline } = await import("/dist/timeline.js");
    const { mountTimeline } = await import("/dist/timeline-browser.js");
    const date = year => ({ value: String(year) });
    const lanes = Object.keys(spans);
    const timeline = createTimeline({
      nodes: lanes.map(id => ({ id, kind: "church" })),
      edges: [{ id: "junction", source: lanes[0], target: lanes[1], kind: "split" }],
    }, {
      lanes: { order: lanes, of: node => node.id },
      placementOf: () => ({ kind: "interval", start: date(1054), end: { kind: "known", date: date(2009) } }),
      edgePlacementOf: () => ({ kind: "point", date: date(1560) }),
      isStructural: () => true,
    });
    if (!timeline.ok) throw new Error(JSON.stringify(timeline.diagnostics));
    const host = document.createElement("div");
    host.id = "phone-lineage";
    host.style.setProperty("--gt-height", "685px");
    document.querySelector("main").prepend(host);
    mountTimeline(host, timeline.value, {
      nodeLabel: node => node.id, inspector: false,
      namedLineage: { defaultOrientation: "horizontal", eraNames: "full" },
      presentationData: {
        eras: Object.entries(spans).flatMap(([lane, eras]) => eras.map(([start, end, title]) =>
          ({ lane, title, start: date(start), end: date(end) }))),
        headlineRelationships: [{ edgeId: "junction", name: "Junction" }],
      },
    });
  }, spans);
  const host = page.locator("#phone-lineage"), plot = host.locator(".gt-viewport");
  await host.locator('[data-gt-reveal="overview"]').waitFor();
  const titles = Object.values(spans).flat().map(([, , title]) => title).sort();
  for (const width of [350, 384]) {
    await host.evaluate((el, width) => { el.style.width = `${width}px`; }, width);
    await nextFrame(page);
    const captions = await scanEraCaptions(plot);
    assert.deepEqual(captions.missing, [], `${width}px host`);
    assert.deepEqual(captions.invalid, []);
    assert.deepEqual(captions.named.map(({ actual }) => actual).sort(), titles);
    for (const { actual, expected } of captions.named) assert.equal(actual, expected);
    assert.ok(captions.anchored > 0);
    await plot.evaluate(el => { el.scrollTop = el.scrollHeight; });
    await nextFrame(page);
    const visible = await plot.locator('.gt-named-caption').evaluateAll(captions => captions.map(caption =>
      [...caption.querySelectorAll("text")].map(line => line.textContent).join(" ")));
    for (const [, , title] of spans.Pentecostal) {
      assert.ok(visible.includes(title), `${width}px host: ${title} is absent from the fully revealed row`);
    }
  }
});

async function mountQualifiedMergers(page, named = true) {
  await page.evaluate(async named => {
    const { createTimeline } = await import("/dist/timeline.js");
    const { mountTimeline } = await import("/dist/timeline-browser.js");
    const date = year => ({ value: String(year) });
    const sources = [
      ["Western", "merged into"], ["Central", "may have merged into"], ["Eastern", ""],
      ["Harbor", "Merged into"], ["Coastal", "is reported to have joined"], ["Inland", "joined"],
    ];
    const lane = "Networks", target = "Union";
    const timeline = createTimeline({
      nodes: [...sources.map(([id]) => id), target].map(id => ({ id, kind: "church" })),
      edges: sources.map(([source, phrase]) => ({ id: `${source}-union`, source, target, kind: "merge", phrase })),
    }, {
      lanes: { order: [lane], of: () => lane },
      placementOf: node => ({ kind: "interval", start: date(node.id === target ? 2000 : 1980),
        end: { kind: "known", date: date(node.id === target ? 2009 : 1999) } }),
      edgePlacementOf: () => ({ kind: "point", date: date(2000) }),
      isStructural: edge => edge.source === "Western",
    });
    if (!timeline.ok) throw new Error(JSON.stringify(timeline.diagnostics));
    const host = document.createElement("div");
    host.id = "qualified-mergers";
    document.querySelector("main").prepend(host);
    host.timeline = mountTimeline(host, timeline.value, {
      nodeLabel: node => node.id, ...(named ? { namedLineage: { defaultOrientation: "horizontal" } } : {}),
      edgeLabel: edge => edge.source === "Coastal" ? "Coastal reportedly joined Union" :
        edge.source === "Eastern" ? "is tentatively associated with" :
        edge.source === "Western" ? "Western merged into Union" : "",
      presentationData: {
        eras: [{ lane, title: "Union era", start: date(1980), end: date(2009) }],
        relationshipPhrase: edge => edge.phrase,
      },
    });
  }, named);
  return page.locator("#qualified-mergers");
}

test("Named merger wording keeps qualified predecessors distinct across surfaces", async t => {
  const page = await pageFor(t, { viewport: { width: 1440, height: 900 } });
  const host = await mountQualifiedMergers(page);
  await host.getByRole("button", { name: "Networks", exact: true }).press("Enter");
  await host.getByRole("button", { name: "Union era", exact: true }).press("Enter");
  const note = host.locator('[data-gt-lineage-node="Union"] .gt-named-note');
  await note.waitFor({ state: "attached" });
  assert.equal(await note.textContent(),
    "Merged from Western; Central, Eastern, and Harbor may have merged into Union; " +
    "Unconfirmed: Coastal is reported to have joined Union; Unconfirmed: Inland joined Union");
  assert.equal(await host.locator('[data-gt-lineage-node="Inland"] .gt-named-note').textContent(), "Unconfirmed: Joined Union");
  const cases = [
    ["Western", "merged into"], ["Central", "may have merged into"], ["Eastern", "may have merged into"],
    ["Harbor", "may have merged into"], ["Coastal", "Unconfirmed: is reported to have joined"], ["Inland", "Unconfirmed: joined"],
  ];
  const titles = new Map();
  for (const [source, phrase] of cases) {
    await host.evaluate((el, id) => el.timeline.setView({ ...el.timeline.getView(), selection: { kind: "node", id } }), source);
    await nextFrame(page);
    const text = await host.locator(`[data-gt-connection="${source}-union"] .gt-named-wire-caption text`).allTextContents();
    assert.ok(text.join(" ").includes(`${phrase} \u2192 Union`), `${source}: ${text.join(" ")}`);
    titles.set(source, await host.locator(`[data-gt-lineage-edge="${source}-union"] + .gt-named-wire-hit title`).textContent());
  }
  await host.getByRole("button", { name: "Key and lists", exact: true }).click();
  const row = source => host.locator(`.gt-transition button[data-gt-list-key="${source}-union"]`);
  const listed = await Promise.all(cases.map(async ([source]) => (await row(source).textContent()).split(" \u00b7 ")[1]));
  await row("Inland").scrollIntoViewIfNeeded();
  await capture(host.locator(".gt-lists"), "horizontal", "named-merger-list");
  await host.evaluate(el => el.timeline.setView({
    ...el.timeline.getView(), selection: { kind: "edge", id: "Harbor-union" },
  }));
  await row("Harbor").press("F2");
  const inspector = host.getByRole("region", { name: "Timeline selection details" });
  const details = inspector.getByRole("heading").first();
  await details.waitFor();
  await capture(inspector, "horizontal", "named-merger-details");
  assert.equal(await details.textContent(), "Relationship: may have merged into");
  for (const [i, [source, phrase]] of cases.entries()) {
    const prefix = phrase.startsWith("Unconfirmed: ") ? "Unconfirmed: " : "";
    const sentence = `${prefix}${source} ${phrase.slice(prefix.length)} Union`;
    assert.equal(listed[i], source === "Eastern" ? "Eastern is tentatively associated with Union." : `${sentence}.`);
    assert.equal(titles.get(source).split(" \u00b7 ")[0],
      source === "Coastal" ? "Coastal reportedly joined Union" :
        source === "Eastern" ? "is tentatively associated with" : sentence);
  }
  await host.evaluate(el => el.timeline.setView({
    ...el.timeline.getView(), selection: { kind: "node", id: "Union" },
  }));
  await host.locator('[data-gt-lineage-node="Union"]').press("F2");
  await inspector.getByRole("heading", { name: "Union", exact: true }).waitFor();
  const eastern = inspector.getByRole("button", { name: /Eastern.*is tentatively associated with/ });
  assert.match(await eastern.textContent(), /is tentatively associated with/);
  assert.equal(await inspector.locator(".gt-story-phrase").textContent(), "merged into");
});

test("Enabling named lineage qualifies already-open merger details and list rows", async t => {
  const page = await pageFor(t, { viewport: { width: 1440, height: 900 } });
  const host = await mountQualifiedMergers(page, false);
  await host.getByRole("button", { name: "Key and lists", exact: true }).click();
  await host.evaluate(el => el.timeline.setView({
    ...el.timeline.getView(), selection: { kind: "edge", id: "Harbor-union" },
  }));
  const row = host.locator('.gt-transition button[data-gt-list-key="Harbor-union"]');
  assert.match(await row.textContent(), /Harbor Merged into Union/);
  await row.press("F2");
  const heading = host.getByRole("region", { name: "Timeline selection details" }).getByRole("heading").first();
  assert.equal(await heading.textContent(), "Relationship: Merged into");
  assert.equal(await heading.evaluate(el => el === document.activeElement), true);
  await host.evaluate(el => el.timeline.setNamedLineage({ defaultOrientation: "horizontal" }));
  await row.filter({ hasText: "Harbor may have merged into Union" }).waitFor();
  assert.equal(await heading.textContent(), "Relationship: may have merged into");
  assert.equal(await heading.evaluate(el => el === document.activeElement), true);
});

for (const orientation of ["horizontal", "vertical"]) for (const [width, height] of [[1440, 900], [1227, 870], [390, 844], [844, 390]]) {
  test(`Church History keeps full era captions and all merger predecessors (${orientation}, ${width}px)`, async t => {
    const phone = Math.min(width, height) < 500;
    const page = await pageFor(t, { viewport: { width, height }, hasTouch: phone, isMobile: phone,
      deviceScaleFactor: width === 1227 ? 1.5 : 1 });
    await mountChurchHistory(page, orientation);
    const host = page.locator("#church-history-probe"), plot = host.locator(".gt-viewport");
    const captions = async count => {
      await checkLabels(host);
      const result = await scanEraCaptions(plot);
      assert.deepEqual(result.missing, [], `Omitted captions in plot ${JSON.stringify(await plot.boundingBox())}`);
      assert.equal(result.named.length, count);
      assert.deepEqual(result.invalid, []);
      assert.ok(result.anchored > 0);
      for (const { actual, expected } of result.named) assert.equal(actual, expected);
    };
    await host.locator('[data-gt-reveal="overview"]').waitFor();
    await capture(host, orientation, `church-history-${width}-overview`);
    await captions(Object.values(churchHistoryEras).flat().length);
    await scrollToTrack(plot, "Lutheran");
    const traditionMs = await paintTime(host, () => host.getByRole("button", { name: "Lutheran", exact: true }).press("Enter"),
      host.locator('[data-gt-reveal="eras"]'));
    await captions(churchHistoryEras.Lutheran.length);
    await capture(host, orientation, `church-history-${width}-eras`);
    await scrollToTrack(plot, "Synod mergers and realignment");
    const eraMs = await paintTime(host, () => host.getByRole("button", { name: "Synod mergers and realignment", exact: true }).press("Enter"),
      host.locator('[data-gt-reveal="churches"]'));
    await checkEraSpan(host, 1960, 2001);
    const successor = host.locator('.gt-named-header[data-gt-lineage-node="elca"]');
    await plot.evaluate(el => el.scrollTo(el.scrollWidth, el.scrollHeight));
    await nextFrame(page);
    await successor.waitFor({ state: "attached" });
    assert.match(await successor.textContent(), /1988\u2013now/);
    assert.equal(await successor.locator(".gt-named-note").textContent(),
      "Merged from American Lutheran Church, Lutheran Church in America, and Association of Evangelical Lutheran Churches");
    await checkLabels(host);
    await capture(host, orientation, `church-history-${width}-churches`);
    assert.ok(traditionMs < 450 && eraMs < 450, JSON.stringify({ traditionMs, eraMs }));
    t.diagnostic(JSON.stringify({ orientation, width, traditionMs, eraMs }));
  });
}

test("Church History settles its horizontal stage when the host restyles after mounting (844px)", async t => {
  const page = await pageFor(t, { viewport: { width: 844, height: 390 }, hasTouch: true, isMobile: true });
  // Readers that measure the scroll extent right after mounting must not see a stage sized for the old cross size.
  const early = await mountChurchHistory(page, "horizontal", true);
  assert.ok(early.client > early.stale, JSON.stringify(early));
  const plot = page.locator("#church-history-probe .gt-viewport");
  await nextFrame(page);
  const settled = await plot.evaluate(el => ({ client: el.clientHeight, extent: el.scrollHeight }));
  assert.deepEqual({ client: early.client, extent: early.extent }, settled);
  const result = await scanEraCaptions(plot);
  assert.deepEqual(result.missing, []);
});

for (const orientation of ["horizontal", "vertical"]) {
  test(`Era list reveals a distant tradition and repeated activation preserves Zoom out (${orientation})`, async t => {
    const { page, host, plot, form } = await gallery(t, 390);
    if (orientation === "vertical") await form.getByLabel("Default orientation").selectOption(orientation);
    const range = host.locator(".gt-range");
    const overview = await range.textContent();
    await plot.evaluate((el, value) => el.scrollTo(value, value), orientation === "vertical" ? 1 : 11);
    await nextFrame(page);
    const clippedCaptions = await host.locator(".gt-named-era").evaluateAll(labels => labels.filter(label => {
      const viewport = label.closest(".gt-viewport");
      const bounds = viewport.getBoundingClientRect();
      const text = label.getBoundingClientRect();
      return viewport.dataset.orientation === "vertical" ?
        text.left < bounds.left || text.right > bounds.left + viewport.clientLeft + viewport.clientWidth :
        text.top < bounds.top || text.bottom > bounds.top + viewport.clientTop + viewport.clientHeight;
    }).map(label => label.textContent));
    assert.deepEqual(clippedCaptions, []);
    await host.getByRole("button", { name: "Key and lists", exact: true }).click();
    const era = host.locator(".gt-named-era-list").getByRole("button", { name: /United networks and regional assemblies/ });
    await era.press("Enter");
    const united = host.locator('[data-gt-lineage-node="seed-15"]');
    await united.waitFor();
    assert.ok(await united.evaluate(el => {
      const viewport = el.closest(".gt-viewport");
      const cell = el.getBoundingClientRect(), bounds = viewport.getBoundingClientRect();
      return viewport.dataset.orientation === "vertical" ?
        cell.right > bounds.left && cell.left < bounds.right : cell.bottom > bounds.top && cell.top < bounds.bottom;
    }));
    await era.press("Enter");
    await checkEraSpan(host, 1998, 2025);
    await page.keyboard.press("Escape");
    await host.getByRole("button", { name: "Zoom out", exact: true }).click();
    await nextFrame(page);
    assert.equal(await range.textContent(), overview);
  });

  test(`Named lineage progression, dated merger, and host selection (${orientation})`, async t => {
    const { page, host, plot, form } = await gallery(t);
    if (orientation === "vertical") {
      await form.getByLabel("Default orientation").selectOption(orientation);
      await host.locator('.gt-viewport[data-orientation="vertical"]').waitFor();
    }
    const headers = host.locator(".gt-named-header");
    assert.equal(await host.locator(".gt-named-header[data-gt-lineage-node]").count(), 0);
    assert.ok(await host.locator(".gt-named-wire").count());
    await checkLabels(host);
    assert.match(await host.locator('[data-gt-track="lane:Eastern"]').textContent(), /800\u2013now/);
    await capture(host, orientation, "overview");
    for (const key of ["lane:Eastern", "lane:United"]) {
      await plot.evaluate((element, key) => {
        const end = key === "lane:United" ? 1e6 : 0;
        element.scrollTo(end, end);
      }, key);
      await host.locator(`[data-gt-track="${key}"]`).waitFor();
      await nextFrame(page);
      await checkLabels(host);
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
    await checkEraSpan(host, 1988, 2025);
    await checkLabels(host);
    assert.match(await host.locator('[data-gt-lineage-node="american"] .gt-named-note').textContent(),
      /^Merged into Evangelical Lutheran Communion$/);
    await capture(host, orientation, "churches");
    const successor = host.locator('[data-gt-lineage-node="evangelical"]');
    if (!await successor.count()) {
      await plot.evaluate(el => el.scrollTo(1e6, 1e6));
      await nextFrame(page);
    }
    await successor.scrollIntoViewIfNeeded();
    await successor.focus();
    await nextFrame(page);
    assert.match(await successor.textContent(), /1988\u2013now/);
    await checkLabels(host);
    const geometry = await (await page.waitForFunction(() => {
      const plot = document.querySelector("#named-timeline .gt-named-plot");
      const path = plot?.querySelector('[data-gt-lineage-edge="american-evangelical"]');
      const receiver = plot?.querySelector('[data-gt-lineage-bar="evangelical"]');
      if (!path || !receiver) return false;
      const d = path.getAttribute("d").match(/-?[\d.]+/g).map(Number);
      const index = plot.closest(".gt-viewport").dataset.orientation === "vertical" ? 1 : 0;
      return { actual: d.at(-2 + index), expected: Number(receiver.getAttribute(index ? "y1" : "x1")),
        cross: d.at(-1 - index), track: Number(receiver.getAttribute(index ? "x1" : "y1")) };
    })).jsonValue();
    assert.ok(Math.abs(geometry.actual - geometry.expected) <= 2, JSON.stringify(geometry));
    assert.equal(geometry.cross, geometry.track);
    await successor.hover();
    assert.equal(await host.locator('[data-gt-lineage-node="american"]').evaluate(el => el.classList.contains("gt-named-dim")), false);
    assert.equal(await host.locator('[data-gt-lineage-node="valley"]').evaluate(el => el.classList.contains("gt-named-dim")), true);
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

for (const orientation of ["horizontal", "vertical"]) {
  test(`Production named lineage keeps captions, headers and era scale legible (${orientation})`, async t => {
    const page = await pageFor(t, { viewport: { width: 1440, height: 900 } });
    await page.evaluate(async orientation => {
      const { productionTimeline } = await import("/demo/production-timeline.mjs");
      const { mountTimeline } = await import("/dist/timeline-browser.js");
      const timeline = productionTimeline();
      const eras = timeline.lanes.flatMap(lane => {
        const first = timeline.nodes.find(node => node.lane === lane).record.placement.start;
        return [
          { lane, title: "The opening of the district workshops", start: first, end: { value: "1889" } },
          { lane, title: "Regional station transfers and new archives", start: { value: "1890" }, end: { value: "1970" } },
          { lane, title: "The final accessions and the digital register", start: { value: "2024" }, end: { value: "2025" } },
        ];
      });
      const el = document.createElement("div");
      el.id = "named-production";
      el.style.width = "960px";
      document.querySelector("main").prepend(el);
      mountTimeline(el, timeline, {
        nodeLabel: record => record.label, maxPlotHeight: 610,
        namedLineage: { defaultOrientation: orientation },
        presentationData: { eras, relationshipPhrase: record => record.phrase },
      });
    }, orientation);
    const host = page.locator("#named-production");
    const plot = host.locator(".gt-viewport");
    await host.locator('[data-gt-reveal="overview"]').waitFor();
    await checkLabels(host);
    await capture(host, orientation, "production-overview");
    const overview = await host.locator(".gt-range").textContent();
    await host.getByRole("button", { name: "Key and lists", exact: true }).click();
    assert.ok(await host.getByRole("button", { name: /Observatory district 1: The final accessions/ }).isVisible());
    for (const district of [1, 2]) {
      await host.getByRole("button", { name: `Observatory district ${district}: Regional station transfers and new archives` }).press("Enter");
      await nextFrame(page);
    }
    await page.keyboard.press("Escape");
    await host.getByRole("button", { name: "Zoom out", exact: true }).click();
    await nextFrame(page);
    assert.equal(await host.locator(".gt-range").textContent(), overview);
    const traditionMs = await paintTime(host, () => host.getByRole("button", { name: "Observatory district 1", exact: true }).click(),
      host.locator('[data-gt-reveal="eras"]'));
    await checkLabels(host);
    await capture(host, orientation, "production-eras");
    const eraMs = await paintTime(host, () =>
      host.getByRole("button", { name: "Regional station transfers and new archives", exact: true }).click(),
      host.locator('[data-gt-reveal="churches"]'));
    await checkEraSpan(host, 1890, 1970);
    const predecessor = host.locator('[data-gt-lineage-node="district-0-0"]');
    assert.match(await predecessor.textContent(), /1000\u2013now/);
    const startsAtEdge = await plot.evaluate((el, vertical) => {
      const rail = el.querySelector('[data-gt-lineage-bar="district-0-0"]');
      const grid = [...el.querySelectorAll(".gt-named-grid")].find(line => vertical
        ? line.y1.baseVal.value !== line.y2.baseVal.value : line.x1.baseVal.value !== line.x2.baseVal.value);
      return !!rail && !!grid && rail.getAttribute(vertical ? "y1" : "x1") === grid.getAttribute(vertical ? "y1" : "x1");
    }, orientation === "vertical");
    assert.ok(startsAtEdge);
    await plot.evaluate((el, vertical) => { if (vertical) el.scrollLeft = 77; else el.scrollTop = 37; },
      orientation === "vertical");
    await nextFrame(page);
    await checkLabels(host);
    await capture(host, orientation, "production-churches");
    assert.ok(traditionMs < 450 && eraMs < 450, JSON.stringify({ traditionMs, eraMs }));
    t.diagnostic(JSON.stringify({ orientation, traditionMs, eraMs }));
  });
}

test("A wide era opens churches by keyboard without leaving focus or dimming hidden selections", async t => {
  const { page, host, plot } = await gallery(t);
  await host.getByRole("button", { name: "Zoom in", exact: true }).click();
  await host.locator('[data-gt-reveal="eras"]').waitFor();
  await host.getByRole("button", { name: "Reformation and European expansion", exact: true }).press("Enter");
  await host.locator('[data-gt-reveal="churches"]').waitFor();
  assert.ok(await plot.evaluate(el => document.activeElement === el));
  await host.locator('[data-gt-lineage-node="reformation"]').press("Enter");
  assert.match(await page.locator("#named-timeline-details").textContent(), /Lutheran Reformation/);
  await host.getByRole("button", { name: "Zoom out", exact: true }).click();
  await host.locator('[data-gt-reveal="eras"]').waitFor();
  assert.equal(await host.locator(".gt-named-header.gt-named-dim").count(), 0);
  assert.match(await page.locator("#named-timeline-details").textContent(), /Lutheran Reformation/);
});

const longName = "Northern Lutheran Congregations National Association for Independent Reformation Churches and Regional Mission Fellowships in the Continental Synod";

async function narrowVertical(t, maxPlotHeight) {
  const page = await pageFor(t, { viewport: { width: 390, height: 900 } });
  await page.evaluate(async ({ name, maxPlotHeight }) => {
    const { mountTimeline } = await import("/dist/timeline-browser.js");
    const { lineageFixture } = await import("/demo/named-timeline.mjs");
    const { timeline, eras } = lineageFixture(40);
    const host = document.createElement("div");
    host.id = "named-probe";
    document.querySelector("main").prepend(host);
    const mounted = mountTimeline(host, timeline, {
      name: "Named probe", inspector: false, maxPlotHeight,
      namedLineage: { defaultOrientation: "vertical", minColumnWidth: 68, columnHeaderWidth: 68 },
      nodeLabel: node => node.id === "northern" ? name : node.label,
      presentationData: { eras },
      onViewChange: view => { host.dataset.selected = view.selection?.id ?? ""; },
    });
    host.timeline = mounted;
  }, { name: longName, maxPlotHeight });
  const host = page.locator("#named-probe");
  await host.getByRole("button", { name: "Lutheran", exact: true }).click();
  return { page, host };
}

async function verticalGeometry(plot, x) {
  return plot.evaluate((el, x) => {
    const line = [...el.querySelectorAll(".gt-named-grid")].find(line => line.y1.baseVal.value !== line.y2.baseVal.value);
    const box = el.getBoundingClientRect();
    x ??= box.left + el.clientLeft + 150;
    const tracks = [...el.querySelectorAll(".gt-named-header[data-gt-lineage-node]")];
    const header = tracks.find(header => {
      const { left, right } = header.getBoundingClientRect();
      return left <= x && x < right;
    });
    const track = header?.getBoundingClientRect();
    return { domain: el.closest("#named-probe").timeline.getView().domain, level: el.dataset.gtReveal, x,
      top: box.top + el.clientTop, inset: line.y1.baseVal.value, end: line.y2.baseVal.value,
      height: el.clientHeight, width: el.clientWidth, scrollTop: el.scrollTop,
      track: track && { id: header.dataset.gtLineageNode, left: track.left, width: track.width } };
  }, x);
}

for (const input of ["wheel", "pinch"]) test(`Vertical ${input} zoom keeps its date anchor when church headers grow (P0-05)`, async t => {
  const { page, host } = await narrowVertical(t, 360);
  const plot = host.locator(".gt-viewport");
  await plot.scrollIntoViewIfNeeded();
  const before = await verticalGeometry(plot);
  assert.equal(before.level, "eras");
  const y = Math.round(before.top + before.inset + (before.end - before.inset) * .65);
  const pointer = y - before.top;
  const date = before.domain.start + (pointer - before.inset) / (before.end - before.inset) *
    (before.domain.end - before.domain.start);
  const targetY = input === "pinch" ? y + 8 : y;
  if (input === "pinch") {
    const cdp = await page.context().newCDPSession(page);
    const touch = (type, radius, center) => cdp.send("Input.dispatchTouchEvent", { type,
      touchPoints: radius ? [-1, 1].map((side, id) => ({ x: Math.round(before.x + side * radius), y: center, id })) : [] });
    await touch("touchStart", 22, y);
    await touch("touchMove", 60, targetY);
    await touch("touchEnd");
  } else {
    await page.mouse.move(before.x, y);
    await page.keyboard.down("Control");
    await page.mouse.wheel(0, -240);
    await page.keyboard.up("Control");
  }
  await host.locator('[data-gt-reveal="churches"]').waitFor();
  const after = await verticalGeometry(plot);
  const target = targetY - after.top;
  assert.ok(after.inset > before.inset && target > after.inset && target < after.end, JSON.stringify({ before, after, target }));
  assert.ok(after.domain.start > before.domain.start && after.domain.end < before.domain.end, JSON.stringify({ before, after }));
  const actual = after.inset + (date - after.domain.start) / (after.domain.end - after.domain.start) * (after.end - after.inset);
  assert.ok(Math.abs(actual - target) <= 2, `Date drift: ${actual - target} CSS px`);
  t.diagnostic(`Date drift: ${actual - target} CSS px`);
});

test("Vertical wheel zoom keeps the same church and date under the pointer after scrolling (P0-05)", async t => {
  const { page, host } = await narrowVertical(t, 360);
  const plot = host.locator(".gt-viewport");
  await plot.scrollIntoViewIfNeeded();
  await host.evaluate(el => {
    const view = el.timeline.getView();
    const middle = (view.domain.start + view.domain.end) / 2;
    const half = (view.domain.end - view.domain.start) / 50;
    el.timeline.setView({ ...view, domain: { start: middle - half, end: middle + half } });
  });
  await host.locator('[data-gt-reveal="churches"]').waitFor();
  await plot.evaluate(el => { el.scrollLeft = 430; });
  await nextFrame(page);
  const before = await verticalGeometry(plot);
  assert.ok(before.track, JSON.stringify(before));
  const fraction = (before.x - before.track.left) / before.track.width;
  const y = Math.round(before.top + (before.inset + before.end) / 2);
  const date = before.domain.start + (y - before.top - before.inset) / (before.end - before.inset) *
    (before.domain.end - before.domain.start);
  await plot.evaluate(el => {
    el.addEventListener("wheel", event => {
      const { top } = el.getBoundingClientRect();
      el.dataset.testWheelGeometry = JSON.stringify({ y: event.clientY, top: top + el.clientTop,
        height: el.clientHeight, width: el.clientWidth, scrollTop: el.scrollTop });
    }, { capture: true, once: true });
  });
  await page.mouse.move(before.x, y);
  await page.keyboard.down("Control");
  await page.mouse.wheel(0, -240);
  await page.keyboard.up("Control");
  await nextFrame(page);
  const after = await verticalGeometry(plot, before.x);
  assert.equal(after.track?.id, before.track.id, JSON.stringify({ before, after }));
  assert.ok(after.track.width > before.track.width + 2, JSON.stringify({ before, after }));
  assert.ok(after.inset <= before.inset, `Date plot shrank while its columns grew: ${JSON.stringify({ before, after })}`);
  const drift = after.track.left + fraction * after.track.width - before.x;
  assert.ok(Math.abs(drift) <= 2, `Track drift: ${drift} CSS px`);
  const dateY = after.top + after.inset + (date - after.domain.start) / (after.domain.end - after.domain.start) * (after.end - after.inset);
  if (Math.abs(dateY - y) > 2) {
    assert.fail(`Date drift: ${dateY - y} CSS px; ${JSON.stringify({ before, after, y })}; ` +
      `wheel: ${await plot.getAttribute("data-test-wheel-geometry")}`);
  }
  t.diagnostic(`Track drift: ${drift} CSS px; date drift: ${dateY - y} CSS px`);
});

for (const maxPlotHeight of [64, 160]) test(`Long names and dated list activation in a ${maxPlotHeight}px vertical plot`, async t => {
  const { page, host } = await narrowVertical(t, maxPlotHeight);
  await host.getByRole("button", { name: "Reformation and European expansion", exact: true }).press("Enter");
  await host.locator('[data-gt-reveal="churches"]').waitFor();
  const header = host.locator('[data-gt-lineage-node="northern"]');
  assert.equal(await header.locator("strong").textContent(), longName);
  await checkHeaders(host);
  if (maxPlotHeight === 64) {
    const ordinary = host.locator('[data-gt-lineage-node="reformation"] strong');
    await ordinary.waitFor({ state: "visible" });
    assert.equal(await ordinary.textContent(), "Lutheran Reformation");
    assert.match(await header.getAttribute("aria-label"), /Association/);
  }
  const clearance = await header.evaluate(el => {
    const viewport = el.closest(".gt-viewport");
    const top = viewport.getBoundingClientRect().top + viewport.clientTop;
    const rail = viewport.querySelector(".gt-named-rail");
    const headerEnd = el.getBoundingClientRect().bottom - top;
    return { headerEnd, plotStart: Number(rail.getAttribute("y1")), height: viewport.clientHeight,
      available: viewport.clientHeight - headerEnd };
  });
  assert.ok(Math.abs(clearance.height - (maxPlotHeight - 2)) <= 1, JSON.stringify(clearance));
  assert.ok(clearance.plotStart > clearance.headerEnd && clearance.available >= (maxPlotHeight === 64 ? 25 : 60),
    JSON.stringify(clearance));
  if (maxPlotHeight === 64) {
    const onScreen = host.getByRole("checkbox", { name: /On screen now/ });
    await host.getByRole("button", { name: "Key and lists", exact: true }).click();
    await onScreen.check();
    await page.keyboard.press("Escape");
    await header.evaluate(el => { el.closest(".gt-viewport").scrollLeft = el.offsetLeft; });
    const details = host.locator('[data-gt-lineage-node="northern"][data-gt-header-details]');
    await details.click();
    await host.and(page.locator('[data-selected="northern"]')).waitFor();
    const listed = host.locator(".gt-entry-name").filter({ hasText: longName });
    await listed.waitFor();
    assert.equal(await listed.textContent(), longName);
    assert.equal(await listed.evaluate(el => el.closest("button") === document.activeElement), true);
    assert.equal(await onScreen.isChecked(), false);
    await page.keyboard.press("Escape");
  }
  await host.getByRole("button", { name: "Key and lists", exact: true }).click();
  await host.locator(".gt-entry button").filter({ hasText: "Evangelical Lutheran Communion" }).click();
  await host.and(page.locator('[data-selected="evangelical"]')).waitFor();
});

test("Compact vertical eras can reveal dense short-range churches at maximum zoom", async t => {
  const page = await pageFor(t, { viewport: { width: 390, height: 900 } });
  await page.evaluate(async () => {
    const { createTimeline } = await import("/dist/timeline.js");
    const { mountTimeline } = await import("/dist/timeline-browser.js");
    const date = { value: "1988" };
    const result = createTimeline({
      nodes: Array.from({ length: 60 }, (_, i) => ({ id: `church-${i}`, kind: "church" })), edges: [],
    }, {
      placementOf: () => ({ kind: "point", date }), isStructural: () => false,
      lanes: { order: ["Dense"], of: () => "Dense" },
    });
    if (!result.ok) throw new Error(JSON.stringify(result.diagnostics));
    const host = document.createElement("div");
    host.id = "dense-probe";
    document.querySelector("main").prepend(host);
    mountTimeline(host, result.value, {
      name: "Dense probe", nodeLabel: node => node.id,
      namedLineage: { defaultOrientation: "vertical" },
      presentationData: { eras: [{ lane: "Dense", title: "One-year era", start: date, end: date }] },
    });
  });
  const host = page.locator("#dense-probe");
  await host.getByRole("button", { name: "Dense", exact: true }).click();
  await host.getByRole("button", { name: "One-year era", exact: true }).press("Enter");
  const plot = host.locator('[data-gt-reveal="churches"]');
  await plot.waitFor();
  await plot.evaluate(el => { el.scrollLeft = el.scrollWidth; });
  await host.locator('[data-gt-lineage-node="church-59"]').waitFor();
});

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
  await scrollToTrack(plot, "Lutheran");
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
