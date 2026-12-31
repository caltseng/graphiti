import assert from "node:assert/strict";
import { appendFileSync, writeFileSync } from "node:fs";
import { cpus, platform, release } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { geometry, nextFrame, pageFor } from "./timeline-helpers.mjs";
import "./timeline-selection-host.mjs";

const state = (page) => page.evaluate(() => window.production.getView());
const setSpan = (page, years) => page.evaluate((years) => {
  const start = Date.UTC(1970, 0, 1) / 86_400_000 - years * 365.2425 / 2;
  window.production.setView({ ...window.production.getView(), domain: { start, end: start + years * 365.2425 } });
}, years);
const duration = ({ domain }) => domain.end - domain.start;
const p95 = (values) => [...values].sort((a, b) => a - b)[Math.ceil(values.length * .95) - 1];
const max = (values) => Math.max(0, ...values);

test("P0-11: vertical node selection keeps the settled plot and updates its controls", async (t) => {
  const page = await pageFor(t, { viewport: { width: 1440, height: 900 } });
  const plot = await page.evaluateHandle(async () => {
    const { mountProductionTimeline, observatoryDomain } = await import("/demo/production-timeline.mjs");
    const host = document.createElement("main");
    document.body.replaceChildren(host);
    const chart = mountProductionTimeline(host, "vertical", {
      motion: { level: "full", entrance: false, transitions: false, feedback: true, trace: false },
    });
    chart.setView({ ...chart.getView(), domain: observatoryDomain(38) });
    const paint = async () => {
      for (let frame = 0; frame < 3; frame++) await new Promise(requestAnimationFrame);
    };
    await paint();
    const cards = [...host.querySelectorAll(".gt-surface .gt-dated-card")].slice(0, 2);
    const wire = host.querySelector(".gt-surface .gt-calendar-route");
    return { host, chart, cards, wire, paint };
  });
  const feedback = () => page.locator(".gt-surface [data-graphiti-edge-feedback]").evaluateAll(
    (routes) => routes.map((route) => route.getAttribute("data-graphiti-edge-feedback")));
  const select = async (index) => {
    const card = page.locator(".gt-surface .gt-dated-card").nth(index);
    await card.focus();
    const before = await feedback();
    assert.ok(before.length, "focusing the card decorates its plotted routes");
    await card.press("Enter");
    const result = await plot.evaluate(async ({ host, chart, cards, wire, paint }, index) => {
      await paint();
      return {
        id: chart.getView().selection?.id,
        expectedId: JSON.parse(cards[index].dataset.gtAction)[1],
        pressed: cards.map((item) => item.getAttribute("aria-pressed")),
        focused: document.activeElement === cards[index],
        inspector: host.querySelector(".gt-inspector:not([hidden]) h3")?.textContent,
        retained: cards.every((item) => item.isConnected) && wire === host.querySelector(".gt-surface .gt-calendar-route"),
      };
    }, index);
    assert.deepEqual(await feedback(), before, "keyboard activation preserves route feedback");
    assert.equal(result.id, result.expectedId);
    assert.deepEqual(result.pressed, index === 0 ? ["true", "false"] : ["false", "true"]);
    assert.ok(result.retained && result.focused && result.inspector);
    return result.inspector;
  };
  assert.notEqual(await select(0), await select(1));
});

test("F: production detail cards keep open-ended dates on one line", async (t) => {
  const page = await pageFor(t, { viewport: { width: 1280, height: 900 } });
  await page.evaluate(async () => {
    const { mountProductionTimeline } = await import("/demo/production-timeline.mjs");
    const host = document.createElement("div");
    host.style.cssText = "width: 100%; height: 720px";
    document.body.replaceChildren(host);
    window.production = mountProductionTimeline(host);
  });
  for (const years of [38, 12, 3]) {
    await page.evaluate(async (years) => {
      const { observatoryDomain } = await import("/demo/production-timeline.mjs");
      const { start, end } = observatoryDomain(years);
      // Include the last unknown-end start (1967) even at the Months level.
      const offset = (Date.UTC(1967, 0, 1) - Date.UTC(1970, 0, 1)) / 86_400_000;
      window.production.setView({ ...window.production.getView(), domain: { start: start + offset, end: end + offset } });
    }, years);
    await nextFrame(page);
    const dates = await page.locator(".gt-dated-card .gt-qualifier").evaluateAll(qualifiers => qualifiers.flatMap(date => {
      const card = date.closest("button");
      const name = card.getAttribute("aria-label");
      if (!/ to (present|unknown)$/.test(name)) return [];
      const range = document.createRange();
      range.selectNodeContents(date);
      return [{ name, tooltip: card.title, text: date.textContent, lines: range.getClientRects().length }];
    }));
    assert.ok(dates.some(({ name }) => name.endsWith("present")), `${years} years: no ongoing cards`);
    assert.ok(dates.some(({ name }) => name.endsWith("unknown")), `${years} years: no unknown-end cards`);
    for (const { name, tooltip, text, lines } of dates) {
      assert.equal(tooltip, name);
      assert.match(text, name.endsWith("present") ? /–now$/ : /–\?$/);
      assert.equal(lines, 1, `${years} years: ${name}`);
    }
    assert.match(await page.locator(".gt-key-card-ongoing").textContent(), /–now.*ongoing/);
    assert.match(await page.locator(".gt-key-card-unknown").textContent(), /\?.*end unknown/);
  }
});

test("F / M4: a vertical filter retains surviving controls and graphics and updates their geometry", async (t) => {
  const page = await pageFor(t, { viewport: { width: 1440, height: 900 } });
  const report = await page.evaluate(async () => {
    const { mountProductionTimeline, productionTimeline, observatoryDomain } =
      await import("/demo/production-timeline.mjs");
    const { createTimeline } = await import("/dist/timeline.js");
    const host = document.createElement("main");
    document.body.replaceChildren(host);
    const chart = mountProductionTimeline(host, "vertical", { motion: { level: "off" } });
    const key = (id) => `[data-gt-action='["node","${id}"]']`;
    const card = (id) => host.querySelector(`.gt-dated-card${key(id)}`);
    const row = (id) => host.querySelector(`.gt-lists button${key(id)}`);
    const track = (id) => host.querySelector(`line[data-member="${id}"]`);
    const paint = async () => {
      for (let frame = 0; frame < 3; frame++) await new Promise(requestAnimationFrame);
    };
    const kept = "district-1-5", pinned = "district-1-0", removed = "district-0-5";
    host.querySelector(".gt-lists-toggle").click();
    chart.setView({ ...chart.getView(), domain: observatoryDomain(12), selection: { kind: "node", id: kept } });
    await paint();
    const beforeCard = card(kept), beforeRow = row(kept), beforeX = beforeCard.style.left;
    const beforeTrack = track(kept), beforeStart = beforeTrack.getAttribute("x1");
    const earlier = track(pinned), earlierStart = earlier.getAttribute("y1");
    beforeCard.focus({ preventScroll: true });
    const expanded = beforeCard.getAttribute("aria-expanded");
    const remaining = productionTimeline(109, true);
    const makeTimeline = (nodes, edges) => {
      const result = createTimeline({ nodes, edges }, {
        placementOf: (record) => record.placement,
        edgePlacementOf: (record) => record.placement,
        isStructural: (record) => record.phrase === "established",
        lanes: { order: remaining.lanes, of: (record) => record.lane },
      });
      if (!result.ok) throw new Error(JSON.stringify(result.diagnostics));
      return result.value;
    };
    const edges = remaining.graph.edges.filter(({ source, target }) => source !== kept && target !== kept);
    chart.update(makeTimeline(remaining.graph.nodes, edges));
    await paint();
    const afterFilter = {
      card: card(kept) === beforeCard, row: row(kept) === beforeRow,
      moved: card(kept).style.left !== beforeX,
      retained: track(kept) === beforeTrack, movedTrack: track(kept).getAttribute("x1") !== beforeStart,
      earlier: track(pinned) === earlier && Number(earlier.getAttribute("y1")) < 0,
      focused: document.activeElement === beforeCard,
      pressed: card(kept).getAttribute("aria-pressed"),
      expanded: card(kept).getAttribute("aria-expanded"),
      preview: host.querySelector(".gt-preview:not([hidden])")?.textContent ?? "",
      removed: !card(removed) && !row(removed) && !track(removed),
    };

    beforeRow.focus({ preventScroll: true });
    chart.update(makeTimeline(
      remaining.graph.nodes.map((record) => record.id === kept ? { ...record, label: "Renamed station" } :
        record.id === pinned ? { ...record, placement: { ...record.placement, start: { value: "1973-01-01" } } } : record),
      edges,
    ));
    await paint();
    return { expanded, afterFilter, renamedCard: card(kept).getAttribute("aria-label"),
      renamedRow: row(kept).textContent, rowFocused: document.activeElement === beforeRow,
      unpinned: !host.querySelector(".gt-view-pin"),
      updatedTrack: track(pinned) === earlier && earlier.getAttribute("y1") !== earlierStart };
  });
  assert.equal(report.expanded, "true");
  const { preview, ...retained } = report.afterFilter;
  assert.deepEqual(retained, {
    card: true, row: true, moved: true, retained: true, movedTrack: true, earlier: true,
    focused: true, pressed: "true", expanded: "true", removed: true,
  });
  assert.match(preview, /Open details/);
  assert.doesNotMatch(preview, /Show all endpoints/);
  assert.match(report.renamedCard, /^Renamed station\./);
  assert.match(report.renamedRow, /\u00b7 Renamed station\.$/);
  assert.ok(report.rowFocused);
  assert.ok(report.unpinned);
  assert.ok(report.updatedTrack);
});

for (const fixture of ["regional history", "production"]) {
  test(`P0-02: panned lifespans carry names in ${fixture}`, async (t) => {
    const page = await pageFor(t, { viewport: { width: 1440, height: 1000 }, hasTouch: true });
    const chart = await page.evaluateHandle(async (fixture) => {
      const host = document.createElement("main");
      host.style.height = "880px";
      document.body.replaceChildren(host);
      if (fixture === "production") {
        const { mountProductionTimeline } = await import("/demo/production-timeline.mjs");
        return mountProductionTimeline(host, "vertical", { motion: { level: "off" } });
      }
      const { createTimeline } = await import("/dist/timeline.js");
      const { mountTimeline } = await import("/dist/timeline-browser.js");
      const nodes = [
        { id: "first", kind: "body", label: "Regional mission society", start: "1801-01-01", end: "2024-01-01" },
        { id: "split-a", kind: "body", label: "New convention and societies", start: "1934-01-01", end: "2024-01-01" },
        { id: "split-b", kind: "body", label: "Regional charitable fellowship", start: "1934-01-02", end: "1950-01-01" },
      ];
      const edges = [{ id: "split", source: "first", target: "split-a", kind: "split", date: "1934-01-01" }];
      const model = createTimeline({ nodes, edges }, {
        placementOf: ({ start, end }) => ({ kind: "interval", start: { value: start }, end: { kind: "known", date: { value: end } } }),
        edgePlacementOf: ({ date }) => ({ kind: "point", date: { value: date } }), isStructural: () => false,
        lanes: { order: ["history"], of: () => "history" },
      });
      if (!model.ok) throw new Error(JSON.stringify(model.diagnostics));
      return mountTimeline(host, model.value, {
        name: "Regional history", laneTitle: () => "Congregations", nodeLabel: (record) => record.label,
        groupTitle: () => "New congregations", motion: { level: "off" },
      });
    }, fixture);
    const viewport = page.locator(".gt-viewport");
    const audit = () => viewport.evaluate((plot) => {
      const box = plot.getBoundingClientRect();
      const vertical = plot.dataset.orientation === "vertical";
      const axis = plot.parentElement.querySelector(".gt-axis").getBoundingClientRect();
      const clip = {
        left: Math.max(box.left + plot.clientLeft, vertical ? axis.right : box.left),
        top: Math.max(box.top + plot.clientTop, vertical ? box.top : axis.bottom),
        right: Math.min(innerWidth, box.left + plot.clientLeft + plot.clientWidth),
        bottom: Math.min(innerHeight, box.top + plot.clientTop + plot.clientHeight),
      };
      const inside = (control) => {
        const r = control.getBoundingClientRect();
        return r.width > 0 && r.height > 0 && r.top >= clip.top - 1 && r.left >= clip.left - 1 &&
          r.bottom <= clip.bottom + 1 && r.right <= clip.right + 1;
      };
      const byKey = new Map();
      for (const button of plot.querySelectorAll("button[data-gt-action]")) {
        const controls = byKey.get(button.dataset.gtAction) ?? [];
        controls.push(button);
        byKey.set(button.dataset.gtAction, controls);
      }
      const segmenter = new Intl.Segmenter("en", { granularity: "word" });
      const splitWord = (control) => {
        const words = document.createTreeWalker(control, NodeFilter.SHOW_TEXT);
        const range = document.createRange();
        while (words.nextNode()) {
          const text = words.currentNode;
          for (const { segment, index, isWordLike } of segmenter.segment(text.data)) {
            if (!isWordLike) continue;
            range.setStart(text, index);
            range.setEnd(text, index + segment.length);
            if (range.getClientRects().length > 1) return segment;
          }
        }
      };
      const trackRects = [];
      let railHit;
      const records = [...plot.querySelectorAll(".gt-lifespan")].flatMap((track) => {
        const lines = [...track.querySelectorAll("line:not(.gt-lifespan-cap)")].map((line) => line.getBoundingClientRect());
        if (!lines.some((r) => r.right >= clip.left && r.left <= clip.right && r.bottom >= clip.top &&
          r.top <= clip.bottom)) return [];
        const controls = byKey.get(track.dataset.gtMark) ?? [];
        const name = controls.find((button) => button.textContent.trim() && inside(button));
        const card = controls.find((button) => button.matches(".gt-dated-card, .gt-group-label"));
        const dot = track.querySelector(".gt-anchor");
        const start = dot?.getBoundingClientRect();
        const r = card?.getBoundingClientRect();
        const textFits = () => {
          if (!name) return false;
          const range = document.createRange();
          range.selectNodeContents(name);
          const box = name.getBoundingClientRect();
          return [...range.getClientRects()].every((r) => r.left >= box.left - 1 && r.right <= box.right + 1 &&
            r.top >= box.top - 1 && r.bottom <= box.bottom + 1);
        };
        const samples = [];
        for (const r of lines) {
          const first = vertical ? Math.max(r.top, clip.top) : Math.max(r.left, clip.left);
          const last = vertical ? Math.min(r.bottom, clip.bottom) : Math.min(r.right, clip.right);
          const cross = vertical ? Math.min(clip.right - .5, Math.max(clip.left + .5, r.left)) :
            Math.min(clip.bottom - .5, Math.max(clip.top + .5, r.top));
          if (vertical ? r.left < clip.left || r.left > clip.right : r.top < clip.top || r.top > clip.bottom) continue;
          for (let at = first + 4; at < last - 3; at += 8) {
            const x = vertical ? cross : at, y = vertical ? at : cross;
            const hit = document.elementFromPoint(x, y);
            const target = hit?.closest("button[data-gt-action]");
            samples.push(target?.dataset.gtAction ?? hit?.className);
            if (!railHit && target?.dataset.gtAction === track.dataset.gtMark && target.matches(".gt-lifespan-name")) {
              railHit = { x, y, key: track.dataset.gtMark };
            }
          }
        }
        const reachable = samples.length === 0 || samples.includes(track.dataset.gtMark);
        const broken = name && splitWord(name);
        for (const line of track.querySelectorAll("line:not(.gt-lifespan-cap)")) {
          const rect = line.getBoundingClientRect();
          const width = Number.parseFloat(getComputedStyle(line).strokeWidth) / 2;
          trackRects.push({ key: track.dataset.gtMark, left: rect.left - (vertical ? width : 0),
            right: rect.right + (vertical ? width : 0), top: rect.top - (vertical ? 0 : width),
            bottom: rect.bottom + (vertical ? 0 : width) });
        }
        return [{
          key: track.dataset.gtMark, named: Boolean(name), fits: !broken && textFits(),
          ...(broken && { broken, text: name.textContent }),
          reachable,
          ...(!reachable && { samples: [...new Set(samples)].map(String), strokes: lines.map((r) => r.toJSON()) }),
          ...(!name && { card: r?.toJSON(), clip, strokes: lines.map((r) => r.toJSON()) }),
          attached: !start || Boolean(r && Math.abs(r.left - start.left - start.width / 2) < 2 &&
            Math.abs((plot.dataset.orientation === "vertical" ? r.top : r.bottom) - start.top - start.height / 2) < 2),
        }];
      });
      const nameBoxes = [...plot.querySelectorAll(".gt-lifespan-name:not([hidden], .gt-lifespan-hit)")].filter(inside);
      const cardBoxes = [...plot.querySelectorAll(".gt-dated-card, .gt-group-label")]
        .map((e) => ({ key: e.dataset.gtAction, rect: e.getBoundingClientRect() }));
      const boxes = [...cardBoxes.map(({ rect }) => rect), ...nameBoxes.map(e => e.getBoundingClientRect())];
      const overlaps = (a, b) => a.right > b.left + 1 && a.left < b.right - 1 &&
        a.bottom > b.top + 1 && a.top < b.bottom - 1;
      const nameCollisions = nameBoxes.flatMap((name) => {
        const rect = name.getBoundingClientRect();
        return [
          ...trackRects.filter(track => track.key !== name.dataset.gtAction && overlaps(track, rect)).map(track => track.key),
          ...cardBoxes.filter(card => overlaps(card.rect, rect)).map(card => card.key),
        ].map(other => [name.dataset.gtAction, other]);
      });
      const visibleCaptions = [...plot.querySelectorAll(".gt-edge-label-text")].filter(inside);
      const captionCollisions = visibleCaptions.filter((caption) => {
        const r = caption.getBoundingClientRect();
        return [...boxes, ...trackRects].some((b) => overlaps(b, r));
      }).map((e) => e.textContent);
      const brokenWords = [...plot.querySelectorAll(".gt-lane-title"), ...visibleCaptions]
        .filter(inside).filter(splitWord).map(e => e.textContent);
      return { records, nameCollisions, captionCollisions, brokenWords, railHit,
        captions: visibleCaptions.map((e) => e.textContent) };
    });
    const unreadable = [];
    for (const orientation of ["vertical", "horizontal"]) {
      await chart.evaluate((chart, orientation) => chart.setOrientation(orientation), orientation);
      await nextFrame(page);
      await page.getByRole("button", { name: "Fit timeline" }).click();
      await nextFrame(page);
      if (fixture === "regional history") {
        assert.equal(await viewport.locator(".gt-lifespan-band").count(), 1);
        assert.equal(await viewport.locator('line[data-member^="split-"]').count(), 0);
      }
      for (const years of [0, 100, 30]) {
        if (years) {
          await chart.evaluate((chart, [years, startYear]) => {
            const start = Date.UTC(startYear, 0, 1) / 86_400_000;
            chart.setView({ ...chart.getView(), domain: { start, end: start + years * 365 } });
          }, [years, fixture === "production" ? 1800 : years === 100 ? 1860 : 1920]);
          await nextFrame(page);
        }
        const check = async (phase) => {
          const { records, nameCollisions, captionCollisions, brokenWords, railHit, captions } = await audit();
          assert.ok(records.length, `${orientation} ${years}: must draw lifespans`);
          if (fixture === "regional history") assert.ok(records.some(({ key }) => key === '["node","first"]'));
          for (const record of records.filter(({ named, fits, attached, reachable }) => !named || !fits || !attached || !reachable)) {
            unreadable.push({ orientation, years, phase, ...record });
          }
          if (nameCollisions.length || captionCollisions.length || brokenWords.length) {
            unreadable.push({ orientation, years, phase, nameCollisions, captionCollisions, brokenWords });
          }
          if (phase !== "during") {
            assert.ok(railHit, `${orientation} ${years} ${phase}: a real rail is reachable`);
            await page.mouse.move(railHit.x, railHit.y);
            const highlightedRail = viewport.locator(".gt-lifespan[data-lifespan-active]");
            const highlightedCard = viewport.locator(".gt-labels [data-lifespan-active]");
            assert.equal(await highlightedRail.getAttribute("data-gt-mark"), railHit.key);
            assert.equal(await highlightedCard.getAttribute("data-gt-action"), railHit.key);
            await page.mouse.move(0, 0);
          }
          return captions;
        };
        const captions = await check("before");
        if (fixture === "regional history" && years === 30) {
          assert.ok(captions.some(text => /split/i.test(text)), `${orientation}: a short split caption is actually visible`);
        }
        if (!years) continue;
        const view = () => chart.evaluate(chart => chart.getView().domain.start);
        const before = await view();
        const { x, y } = await viewport.locator(".gt-surface").evaluate((surface) => {
          const box = surface.getBoundingClientRect(), view = surface.parentElement.getBoundingClientRect();
          return { x: Math.min(innerWidth, box.right, view.right) - 17,
            y: Math.min(innerHeight, box.bottom, view.bottom) - 17 };
        });
        await page.mouse.move(x, y);
        await page.mouse.down();
        await page.mouse.move(x - (orientation === "horizontal" ? 600 : 0),
          y - (orientation === "vertical" ? 600 : 0), { steps: 12 });
        await check("during");
        await page.mouse.up();
        await nextFrame(page);
        assert.notEqual(await view(), before, `${orientation} ${years}: the 600px gesture moves the calendar`);
        await check("after");
      }
    }
    assert.deepEqual(unreadable, [], "every visible lifespan has a readable and attached name");
    if (fixture === "production") return;
    const key = '["node","first"]';
    const name = viewport.locator(`.gt-lifespan-name[data-gt-action='${key}']:not([hidden], .gt-lifespan-hit)`);
    const stroke = viewport.locator('line[data-member="first"]');
    const strokeWidth = () => stroke.evaluate(line => Number.parseFloat(getComputedStyle(line).strokeWidth));
    const idleWidth = await strokeWidth();
    assert.ok(idleWidth <= 2, "an idle lifespan is a thin rail");
    const point = await stroke.evaluate((line) => {
      const r = line.getBoundingClientRect();
      const clip = line.closest(".gt-viewport").getBoundingClientRect();
      const y = r.top;
      for (let x = Math.max(r.left, clip.left) + 16; x < Math.min(r.right, clip.right, innerWidth) - 16; x += 16) {
        const hit = document.elementFromPoint(x, y);
        if (hit?.classList.contains("gt-lifespan-name") && hit.dataset.gtAction === line.parentNode.dataset.gtMark) {
          return { x, y };
        }
      }
      return null;
    });
    assert.ok(point, "the physical lifespan stroke is a pointer target");
    await page.mouse.move(point.x, point.y);
    const preview = page.locator(".gt-preview:not([hidden])");
    assert.match(await preview.textContent(), /Regional mission society.*1801.*2024.*Open details/s);
    const active = viewport.locator(".gt-lifespan[data-lifespan-active]");
    assert.equal(await active.count(), 1);
    assert.equal(await viewport.locator(".gt-dated-card[data-lifespan-active]").count(), 1);
    assert.ok(await strokeWidth() > idleWidth, "highlighting thickens the same rail");
    await page.mouse.move(0, 0);
    await page.touchscreen.tap(point.x, point.y);
    assert.match(await preview.textContent(), /Regional mission society.*1801.*2024.*Open details/s);
    await page.keyboard.press("Escape");
    await name.focus();
    await name.press("Enter");
    await nextFrame(page);
    assert.equal(await chart.evaluate((chart) => chart.getView().selection?.id), "first");
    assert.equal(await viewport.locator(".gt-lifespan[data-lifespan-selected]").count(), 1);
    const track = await viewport.locator('line[data-member="first"]').elementHandle();
    const wires = await viewport.locator(".gt-calendar-wires").elementHandle();
    await chart.evaluate(chart => chart.setView({ ...chart.getView(), selection: { kind: "edge", id: "split" } }));
    await nextFrame(page);
    assert.equal(await track.evaluate(line => line.isConnected), true, "selection without a camera move keeps the lifespan layer mounted");
    assert.equal(await wires.evaluate(layer => layer.isConnected), false, "only the relationship layer repaints");
  });
}

async function checkContinuationTitle(t, viewport, phone = false) {
  const page = await pageFor(t, { viewport, isMobile: phone, hasTouch: phone });
  await page.evaluate(async () => {
    const { createTimeline } = await import("/dist/timeline.js");
    const { mountTimeline } = await import("/dist/timeline-browser.js");
    const host = document.createElement("main");
    host.style.cssText = "width: 100%; height: 740px";
    document.body.replaceChildren(host);
    const style = document.createElement("style");
    // Match the overlap shape of a host-styled sticky title without loading host data or CSS.
    style.textContent = "main .gt-surface .gt-lane-title { min-width: 114px; }";
    host.before(style);
    const names = ["Baptist movement", "Regional fellowship"];
    const model = createTimeline({ nodes: names.map(id => ({ id, kind: "body" })), edges: [] }, {
      placementOf: node => ({ kind: "interval", start: { value: node.id === names[0] ? "1901-01-01" : "1913-01-01" },
        end: { kind: "known", date: { value: "2024-01-01" } } }),
      isStructural: () => false, lanes: { order: ["baptist"], of: () => "baptist" },
    });
    if (!model.ok) throw new Error(JSON.stringify(model.diagnostics));
    const chart = mountTimeline(host, model.value, {
      nodeLabel: node => node.id, laneTitle: () => "Baptist", laneFocus: true, motion: { level: "off" },
    });
    chart.setOrientation("vertical");
    chart.setView({ ...chart.getView(), focusedLane: "baptist", domain: {
      start: Date.UTC(1978, 0, 1) / 86_400_000, end: Date.UTC(2002, 0, 1) / 86_400_000,
    } });
  });
  await nextFrame(page);
  const plot = page.locator(".gt-viewport");
  const readGeometry = () => plot.evaluate((plot) => {
    const title = plot.querySelector(".gt-lane-title").getBoundingClientRect();
    const names = [...plot.querySelectorAll(".gt-lifespan-name:not(.gt-lifespan-hit) > span")].map(span => {
      const text = document.createRange();
      text.selectNodeContents(span);
      const rects = [...text.getClientRects()];
      return { text: span.textContent, rects, readable: rects.length > 0 && rects.every(rect =>
        !(rect.left < title.right && rect.right > title.left && rect.top < title.bottom && rect.bottom > title.top)) };
    });
    return { plotWidth: plot.clientWidth, title, names };
  });
  const assertClear = async () => {
    const geometry = await readGeometry();
    assert.equal(geometry.plotWidth < 600, phone, "the plot exercises the intended width");
    assert.deepEqual(geometry.names.map(({ text, readable }) => ({ text, readable })).sort((a, b) => a.text.localeCompare(b.text)), [
      { text: "Baptist movement", readable: true },
      { text: "Regional fellowship", readable: true },
    ], JSON.stringify(geometry));
  };
  await assertClear();
  if (!phone) return;
  await plot.locator(".gt-lane-title").evaluate((title) => {
    // Force a visible-window refresh while the title has a FLIP-style transform.
    title.style.transform = "translateX(-120px)";
    window.dispatchEvent(new Event("scroll"));
    title.style.removeProperty("transform");
  });
  await assertClear();

  await page.mouse.move(340, 380);
  await page.mouse.down();
  await page.mouse.move(340, 326, { steps: 3 });
  await nextFrame(page);
  assert.equal(await plot.locator(".gt-surface.is-panning").count(), 1, "the drag moved the time axis");
  await assertClear();
  await page.mouse.up();
  await nextFrame(page);
  await assertClear();

  await plot.locator(".gt-lifespan-name > span").filter({ hasText: /^Baptist movement$/ }).tap();
  assert.match(await page.locator(".gt-preview:not([hidden])").textContent(), /Baptist movement.*1901.*2024/s);
}

test("P0-02: phone continuation names clear the sticky lane title in a 1978-2002 window", (t) =>
  checkContinuationTitle(t, { width: 390, height: 844 }, true));

test("P0-02: desktop continuation names clear the sticky lane title in a 1978-2002 window", (t) =>
  checkContinuationTitle(t, { width: 1440, height: 900 }));

test("P0-02: clipped continuation fits its name and keeps focus in the plot when scrolled away", async (t) => {
  const page = await pageFor(t, { viewport: { width: 1100, height: 880 } });
  await page.evaluate(async () => {
    const { createTimeline } = await import("/dist/timeline.js");
    const { mountTimeline } = await import("/dist/timeline-browser.js");
    const clip = document.createElement("section");
    clip.style.cssText = "width: 820px; overflow: hidden";
    const host = document.createElement("main");
    host.style.cssText = "width: 800px; height: 650px";
    clip.append(host);
    document.body.replaceChildren(clip);
    const model = createTimeline({ nodes: [{ id: "archive", kind: "body" }], edges: [] }, {
      placementOf: () => ({ kind: "interval", start: { value: "1801-01-01" },
        end: { kind: "known", date: { value: "2024-01-01" } } }),
      edgePlacementOf: () => undefined, isStructural: () => false,
      lanes: { order: ["history"], of: () => "history" },
    });
    if (!model.ok) throw new Error(JSON.stringify(model.diagnostics));
    const chart = mountTimeline(host, model.value, {
      name: "Archive history", nodeLabel: () => "Archive", motion: { level: "off" },
    });
    chart.setOrientation("vertical");
    chart.setView({ ...chart.getView(), domain: {
      start: Date.UTC(1900, 0, 1) / 86_400_000, end: Date.UTC(1920, 0, 1) / 86_400_000,
    } });
  });
  const clip = page.locator("body > section");
  await nextFrame(page);
  const geometry = await clip.evaluate((clip) => {
    const left = clip.getBoundingClientRect().left;
    const rail = clip.querySelector('line[data-member="archive"]').getBoundingClientRect();
    const card = clip.querySelector(".gt-dated-card").getBoundingClientRect();
    clip.style.width = "100px";
    clip.scrollLeft = rail.left - left - 24;
    return { cardWidth: card.width, railOffset: rail.left - left };
  });
  assert.ok(geometry.cardWidth > 100, "the start card cannot fit in the visible strip");
  await nextFrame(page);
  const name = clip.locator(".gt-lifespan-name:not(.gt-lifespan-hit)");
  const evidence = await clip.evaluate((section) => {
    const clip = section.getBoundingClientRect();
    const name = section.querySelector(".gt-lifespan-name:not(.gt-lifespan-hit)");
    if (!name) return {
      scrollLeft: section.scrollLeft, clip: clip.toJSON(),
      rail: section.querySelector('line[data-member="archive"]').getBoundingClientRect().toJSON(),
      hit: section.querySelector(".gt-lifespan-hit")?.getBoundingClientRect().toJSON(),
    };
    const label = name.getBoundingClientRect();
    const range = document.createRange();
    range.selectNodeContents(name);
    const text = range.getBoundingClientRect();
    name.focus({ preventScroll: true });
    return {
      name: name.textContent,
      focused: document.activeElement === name,
      fits: label.left >= clip.left && label.right <= clip.right &&
        text.left >= label.left && text.right <= label.right && text.height <= label.height,
    };
  });
  assert.deepEqual(evidence, { name: "Archive", focused: true, fits: true });
  await clip.evaluate((clip, cross) => { clip.scrollLeft = cross + 10; }, geometry.railOffset);
  await nextFrame(page);
  assert.equal(await name.count(), 0, "the continuation has left the clip");
  assert.equal(await clip.locator(".gt-viewport").evaluate((plot) => document.activeElement === plot), true);

  await clip.evaluate((clip) => {
    clip.style.width = "820px";
    clip.scrollLeft = 0;
    const viewport = clip.querySelector(".gt-viewport");
    const rail = clip.querySelector('line[data-member="archive"]').getBoundingClientRect();
    const room = parseFloat(clip.querySelector(".gt-dated-card").style.height);
    const step = room / 2;
    const first = rail.top + room + 4;
    const repeat = first + step * Math.ceil((viewport.getBoundingClientRect().top + 180 - first) / step);
    clip.style.height = `${room + 2}px`;
    clip.scrollTop = repeat - clip.getBoundingClientRect().top + 5;
  });
  await nextFrame(page);
  const shortWindow = await clip.evaluate((clip) => {
    const box = clip.getBoundingClientRect();
    const name = clip.querySelector(".gt-lifespan-name:not(.gt-lifespan-hit)");
    const rect = name?.getBoundingClientRect();
    return { text: name?.textContent, fits: Boolean(rect && rect.top >= box.top - 1 && rect.bottom <= box.bottom + 1) };
  });
  assert.deepEqual(shortWindow, { text: "Archive", fits: true }, "a strip between repeating positions still shows the name");
});

for (const startsInView of [false, true]) {
  test(`P0-02: clipped continuation names do not cover an adjacent lane's ${startsInView ? "start card" : "name"}`,
    t => assertAdjacentNames(t, startsInView));
}

async function assertAdjacentNames(t, startsInView) {
  const page = await pageFor(t, { viewport: { width: 1100, height: 880 } });
  await page.evaluate(async (startsInView) => {
    const { createTimeline } = await import("/dist/timeline.js");
    const { mountTimeline } = await import("/dist/timeline-browser.js");
    const clip = document.createElement("section");
    clip.style.cssText = "width: 820px; overflow: hidden";
    const host = document.createElement("main");
    host.style.cssText = "width: 800px; height: 650px";
    clip.append(host);
    document.body.replaceChildren(clip);
    const names = ["Archive", "Records"];
    const model = createTimeline({ nodes: names.map(id => ({ id, kind: "body" })), edges: [] }, {
      placementOf: node => ({ kind: "interval", start: { value: startsInView && node.id === "Archive"
        ? "1830-01-01" : "1801-01-01" },
        end: { kind: "known", date: { value: "2024-01-01" } } }),
      isStructural: () => false, lanes: { order: names, of: node => node.id },
    });
    if (!model.ok) throw new Error(JSON.stringify(model.diagnostics));
    const chart = mountTimeline(host, model.value, {
      nodeLabel: node => node.id, motion: { level: "off" },
    });
    chart.setOrientation("vertical");
    chart.setView({ ...chart.getView(), domain: {
      start: Date.UTC(1830, 0, 1) / 86_400_000, end: Date.UTC(2020, 0, 1) / 86_400_000,
    } });
  }, startsInView);
  const clip = page.locator("body > section");
  await nextFrame(page);
  await clip.evaluate((clip) => {
    const left = clip.getBoundingClientRect().left;
    const [first, second] = ["Archive", "Records"].map(id =>
      clip.querySelector(`line[data-member="${id}"]`).getBoundingClientRect().left - left);
    clip.style.width = `${second - first + 74}px`;
    clip.scrollLeft = first - 24;
  });
  await nextFrame(page);
  const evidence = await clip.evaluate((clip, startsInView) => {
    const controls = [...clip.querySelectorAll(".gt-lifespan-name:not(.gt-lifespan-hit)" +
      (startsInView ? ', .gt-dated-card[data-gt-action*="Archive"]' : ""))];
    const names = controls.map((control) => {
      const { x, y, width, height } = control.getBoundingClientRect();
      return { text: control.firstChild.textContent, hit: document.elementFromPoint(x + width / 2, y + height / 2)
        ?.closest("button") === control };
    });
    const [a, b] = controls.map(control => control.getBoundingClientRect());
    return {
      names, overlap: Boolean(a && b && a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom),
      geometry: controls.map(control => ({ className: control.className, box: control.getBoundingClientRect().toJSON() })),
    };
  }, startsInView);
  const { geometry, ...result } = evidence;
  assert.deepEqual(result, { names: [{ text: "Archive", hit: true }, { text: "Records", hit: true }], overlap: false },
    JSON.stringify(geometry));
}

test("P0-02: a continuation wraps a name whose longest word is wider than the visible strip", async (t) => {
  const page = await pageFor(t, { viewport: { width: 950, height: 780 } });
  const label = "Interdenominational".repeat(5);
  await page.evaluate(async (label) => {
    const { createTimeline } = await import("/dist/timeline.js");
    const { mountTimeline } = await import("/dist/timeline-browser.js");
    const clip = document.createElement("section");
    clip.style.cssText = "width: 800px; overflow: hidden";
    const host = document.createElement("main");
    host.style.cssText = "width: 800px; height: 650px";
    clip.append(host);
    document.body.replaceChildren(clip);
    const model = createTimeline({ nodes: [{ id: "archive", kind: "body" }], edges: [] }, {
      placementOf: () => ({ kind: "interval", start: { value: "1801-01-01" },
        end: { kind: "known", date: { value: "2024-01-01" } } }),
      isStructural: () => false, lanes: { order: ["history"], of: () => "history" },
    });
    if (!model.ok) throw new Error(JSON.stringify(model.diagnostics));
    const chart = mountTimeline(host, model.value, { nodeLabel: () => label, motion: { level: "off" } });
    chart.setOrientation("vertical");
    chart.setView({ ...chart.getView(), domain: {
      start: Date.UTC(1900, 0, 1) / 86_400_000, end: Date.UTC(1920, 0, 1) / 86_400_000,
    } });
    clip.style.width = "130px";
    clip.scrollLeft = clip.querySelector('line[data-member="archive"]').getBoundingClientRect().left -
      clip.getBoundingClientRect().left - 1;
  }, label);
  await nextFrame(page);
  const name = page.locator(".gt-lifespan-name:not(.gt-lifespan-hit)");
  assert.equal(await name.count(), 1);
  assert.equal(await name.textContent(), label);
  const fits = await name.evaluate((name) => {
    const box = name.getBoundingClientRect();
    const range = document.createRange();
    range.selectNodeContents(name.firstChild);
    const lines = Array.from(range.getClientRects());
    return lines.length > 1 && lines.every(rect => rect.left >= box.left && rect.right <= box.right &&
      rect.top >= box.top && rect.bottom <= box.bottom);
  });
  assert.ok(fits, "all wrapped lines fit their visible control");
});

test("N / P0-08: a fixed host scrolls only lanes with classic scrollbars", async (t) => {
  const page = await pageFor(t, { deviceScaleFactor: 1.5 }, { launch: { ignoreDefaultArgs: ["--hide-scrollbars"] } });
  await page.evaluate(async () => {
    const { mountProductionTimeline } = await import("/demo/production-timeline.mjs");
    const host = document.createElement("div");
    host.id = "scale-probe";
    host.style.cssText = "width: 75vw; height: calc(100vh - 138px); overflow: auto";
    const list = document.createElement("aside");
    document.body.replaceChildren(host, list);
    window.production = mountProductionTimeline(host, "vertical", { relationshipListHost: list });
  });
  const host = page.locator("#scale-probe");
  for (const [width, height] of [[1280, 720], [1440, 900], [1920, 1080], [1227, 870]]) {
    await page.setViewportSize({ width, height });
    for (const orientation of ["vertical", "horizontal"]) {
      await page.evaluate(o => window.production.setOrientation(o), orientation);
      await nextFrame(page);
      for (const offset of [0, 320]) {
        await host.locator(".gt-viewport").evaluate((v, n) => v.scrollTo(n, n), offset);
        await nextFrame(page);
        const result = await host.evaluate((host) => {
          const v = host.querySelector(".gt-viewport");
          const vertical = v.dataset.orientation === "vertical";
          const axes = [host, ...host.querySelectorAll("*")].flatMap(e => {
            const style = getComputedStyle(e);
            return ["X", "Y"].filter(axis => /auto|scroll/.test(style[`overflow${axis}`]) &&
              (axis === "X" ? e.scrollWidth > e.clientWidth : e.scrollHeight > e.clientHeight))
              .map(axis => `${e.className}:${axis}`);
          });
          const titles = [...v.querySelectorAll(".gt-lane-title")].map(e => e.getBoundingClientRect());
          const cards = [...v.querySelectorAll(".gt-label")].map(e => e.getBoundingClientRect());
          return {
            axes, hostX: host.scrollWidth - host.clientWidth, hostY: host.scrollHeight - host.clientHeight,
            time: vertical ? v.scrollHeight - v.clientHeight : v.scrollWidth - v.clientWidth,
            classic: vertical ? v.offsetHeight - v.clientHeight > 2 : v.offsetWidth - v.clientWidth > 2,
            scrolled: (vertical ? v.scrollLeft : v.scrollTop) > 0,
            titles: titles.length, cards: cards.length > 0,
            overlap: titles.some(a => cards.some(b => a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top)),
          };
        });
        assert.deepEqual(result, { axes: [`gt-viewport:${orientation === "vertical" ? "X" : "Y"}`],
          hostX: 0, hostY: 0, time: 0, classic: true, scrolled: offset > 0, titles: 18, cards: true, overlap: false },
        `${width}x${height} ${orientation} ${offset}`);
      }
    }
  }
  assert.equal(await host.locator(".gt-stubs").count(), 0);
  const checkListFocus = async scope => {
    const row = scope.locator(".gt-transition:visible").first();
    const endpoint = scope.locator(".gt-show-endpoint:visible").first();
    for (const control of [...(await endpoint.count() ? [endpoint] : []), row.locator("[data-gt-action]")]) {
      await control.focus();
      await page.evaluate(() => window.production.resize());
      await nextFrame(page);
      assert.ok(await control.evaluate(e => e === document.activeElement));
    }
    await page.keyboard.press("Enter");
    await nextFrame(page);
    assert.equal((await state(page)).selection.kind, "edge");
    await page.keyboard.press("Escape");
    await nextFrame(page);
    assert.ok(await row.locator("[data-gt-action]").evaluate(e => e === document.activeElement));
  };
  const lists = page.getByRole("button", { name: "Key and lists", exact: true });
  await lists.click();
  await checkListFocus(page.locator("aside"));
  await page.evaluate(() => window.production.destroy());
  assert.equal(await page.locator("aside > *").count(), 0);
  await host.evaluate(async host => {
    const { mountProductionTimeline } = await import("/demo/production-timeline.mjs");
    window.production = mountProductionTimeline(host);
  });
  assert.ok(await host.locator(".gt-lists").isHidden());
  await lists.click();
  await nextFrame(page);
  assert.ok(await host.locator(".gt-stubs").isVisible());
  assert.equal(await host.evaluate(h => h.scrollHeight - h.clientHeight), 0);
  await checkListFocus(host);
  await lists.click();
  await setSpan(page, 16);
  await page.evaluate(() => {
    window.production.setOrientation("vertical");
    window.production.setVisibleLanes([window.production.getVisibleLanes()[0]]);
  });

  await nextFrame(page);
  const plot = host.locator(".gt-viewport");
  assert.equal(await plot.locator(".gt-lane-title").count(), 1);
  assert.deepEqual(await plot.evaluate(v => [v.scrollWidth - v.clientWidth, v.scrollHeight - v.clientHeight]), [0, 0]);
});

test("D / P0-05: wheel anchor survives a classic lane scrollbar appearing and disappearing", async t => {
  const page = await pageFor(t, {}, { launch: { ignoreDefaultArgs: ["--hide-scrollbars"] } });
  for (const vertical of [false, true]) {
    const errors = await page.evaluate(async vertical => {
      const { createTimeline, resetTimelineView } = await import("/dist/timeline.js");
      const { mountTimeline } = await import("/dist/timeline-browser.js");
      const { stationLog, timelineOptions } = await import("/demo/fixtures.mjs");
      const model = createTimeline(stationLog, timelineOptions);
      if (!model.ok) throw new Error(JSON.stringify(model.diagnostics));
      const host = document.createElement("div");
      host.style.cssText = "width: 1600px; --gt-height: 1400px";
      document.body.replaceChildren(host);
      const chart = mountTimeline(host, model.value, { nodeLabel: n => n.label,
        initialView: { ...resetTimelineView(model.value), orientation: vertical ? "vertical" : "horizontal" } });
      const v = host.querySelector(".gt-viewport");
      const surface = v.querySelector(".gt-surface");
      const length = () => (vertical ? v.clientHeight : v.clientWidth) - 32;
      const origin = () => (vertical ? v.getBoundingClientRect().top + v.clientTop :
        v.getBoundingClientRect().left + v.clientLeft) + 16;
      const pixel = Math.round(origin() + length() / 2);
      const date = ({ start, end }) => start + (end - start) * (pixel - origin()) / length();
      const results = [];
      for (const overflow of [true, false]) {
        const before = date(chart.getView().domain), oldLength = length();
        const box = v.getBoundingClientRect();
        surface.dispatchEvent(new WheelEvent("wheel", { bubbles: true, cancelable: true, deltaY: -100,
          clientX: vertical ? box.left + 40 : pixel, clientY: vertical ? pixel : box.top + 40 }));
        // Change lane capacity between the gesture and its paint, without resizing the time axis.
        if (vertical) host.style.width = overflow ? "220px" : "1600px";
        else host.style.setProperty("--gt-height", overflow ? "90px" : "1400px");
        for (let i = 0; i < 5; i++) await new Promise(requestAnimationFrame);
        const domain = chart.getView().domain;
        results.push([Math.sign(length() - oldLength), Math.round(Math.abs(date(domain) - before) * length() / (domain.end - domain.start))]);
      }
      chart.destroy();
      return results;
    }, vertical);
    assert.deepEqual(errors, [[-1, 0], [1, 0]], vertical ? "vertical" : "horizontal");
  }
});

test("D / P0-05: vertical zoom keeps the screen date across overview and detail", async t => {
  const page = await pageFor(t, { hasTouch: true, viewport: { width: 1440, height: 900 } });
  await page.evaluate(async () => {
    const { mountProductionTimeline } = await import("/demo/production-timeline.mjs");
    const host = document.createElement("div");
    document.body.replaceChildren(host);
    window.production = mountProductionTimeline(host, "vertical");
  });
  const plot = page.locator(".gt-viewport");
  const picker = page.locator(".gt-lane-picker");
  const cdp = await page.context().newCDPSession(page);
  for (const touch of [false, true]) {
    await setSpan(page, 80);
    await nextFrame(page);
    for (const closer of [true, false]) {
      const box = await plot.boundingBox();
      const x = Math.round(box.x + 240), y = Math.round(box.y + box.height / 2);
      const date = () => plot.evaluate((v, y) => {
        const { start, end } = window.production.getView().domain;
        const length = v.clientHeight - 32;
        return { day: start + (end - start) * (y - v.getBoundingClientRect().top - v.clientTop - 16) / length,
          daysPerPixel: (end - start) / length };
      }, y);
      const before = await date();
      if (touch) {
        const send = (type, gap) => cdp.send("Input.dispatchTouchEvent", { type, touchPoints: gap ?
          [{ id: 1, x, y: y - gap }, { id: 2, x, y: y + gap }] : [] });
        await send("touchStart", closer ? 40 : 80);
        await send("touchMove", closer ? 80 : 40);
        await send("touchEnd");
      } else {
        await page.mouse.move(x, y);
        await page.mouse.wheel(0, closer ? -120 : 120);
      }
      await page.locator(`.graphiti-timeline[data-level="${closer ? "decades" : "overview"}"]`).waitFor();
      await nextFrame(page);
      assert.equal(await picker.count(), 0);
      const after = await date();
      assert.ok(Math.abs(after.day - before.day) <= after.daysPerPixel, `${touch} ${closer}`);
    }
  }
});

test("J / P0-08: lane titles focus one lane and restore the camera and lane scroll", async t => {
  for (const width of [1440, 390]) {
    const page = await pageFor(t, { viewport: { width, height: 900 }, hasTouch: width < 600, reducedMotion: "reduce" },
      { launch: { ignoreDefaultArgs: ["--hide-scrollbars"] } });
    const chart = page.locator(".graphiti-timeline");
    const plot = chart.locator(".gt-viewport");
    const titles = plot.locator(":is(.gt-lane-title, .gt-phone-title)");
    const chip = chart.locator(".gt-lane-focus-chip");
    const lane = "Observatory district 6";
    await page.evaluate(async () => {
      const { productionTimeline } = await import("/demo/production-timeline.mjs");
      const { mountTimeline } = await import("/dist/timeline-browser.js");
      const host = document.createElement("main");
      host.style.cssText = "width:100%;max-width:none;padding:0;box-sizing:border-box;--gt-height:650px";
      document.body.replaceChildren(host);
      const model = productionTimeline();
      window.mountFocusProbe = (laneFocus, initialView) => mountTimeline(host, model, {
        laneFocus, initialView, density: "compact", laneTitle: lane => lane,
        nodeLabel: node => node.label, inspector: false, motion: { dataChanges: true },
        onViewChange: view => { window.observedView = view; },
      });
      window.production = window.mountFocusProbe(true);
    });
    for (const [level, years] of [["overview", 100], ["decades", 38], ["years", 12]]) {
      await page.evaluate(({ level, years }) => {
        const middle = Date.UTC(1951, 0, 1) / 86_400_000;
        const half = years * 365.2425 / 2;
        window.production.setView({ version: 1, orientation: level === "overview" ? "horizontal" : "vertical",
          domain: { start: middle - half, end: middle + half },
          selection: { kind: "node", id: "district-5-4" } });
      }, { level, years });
      await page.locator(`.graphiti-timeline[data-level="${level}"]`).waitFor();
      await nextFrame(page);
      assert.equal(await chart.locator(".gt-lane-picker").count(), 0);
      const initial = await state(page);
      const all = await titles.count();
      assert.ok(all > 1, `${width} ${level}: multiple lanes before focus`);
      const title = plot.getByRole("button", { name: `Show only ${lane}`, exact: true });
      if (level !== "overview") {
        await plot.evaluate(node => { node.scrollLeft = 300; });
        await title.scrollIntoViewIfNeeded();
        await title.focus();
      }
      const previousScroll = await plot.evaluate(node => node.scrollLeft);
      if (level !== "overview") assert.ok(previousScroll > 0);
      if (level === "overview") await title.click();
      else await title.press(level === "decades" ? "Enter" : "Space");
      await chip.waitFor({ state: "visible" });
      await nextFrame(page);
      assert.deepEqual(await titles.allTextContents(), [lane]);
      assert.ok(await chart.locator(".gt-wire-stub, .gt-phone-stub")
        .filter({ hasText: "Observatory district 5 Archive" }).count(), `${width} ${level}: named endpoint ${
        JSON.stringify(await chart.locator(".gt-wire-stub, .gt-phone-stub").allTextContents())}`);
      assert.deepEqual(await state(page), { ...initial, focusedLane: lane });
      assert.deepEqual(await page.evaluate(() => window.observedView), await state(page));
      assert.equal(await title.getAttribute("aria-pressed"), "true");
      if (level !== "overview") assert.equal(await plot.evaluate(node => node.scrollWidth - node.clientWidth), 0);
      const saved = await state(page);
      if (level === "overview") await chip.click();
      else if (level === "decades") await title.press("Escape");
      else await title.press("Enter");
      await nextFrame(page);
      assert.equal(await titles.count(), all);
      assert.deepEqual(await state(page), initial);
      assert.equal(await plot.evaluate(node => node.scrollLeft), previousScroll, `${width} ${level}: lane scroll`);
      assert.equal(await title.evaluate(node => node === document.activeElement), true);
      await page.evaluate(view => window.production.setView(JSON.parse(JSON.stringify(view))), saved);
      await nextFrame(page);
      assert.deepEqual(await titles.allTextContents(), [lane]);
      assert.deepEqual(await state(page), saved);
    }
    if (width === 390) {
      const { focusedLane, ...allLanes } = await state(page);
      await page.evaluate(view => window.production.setView(view), allLanes);
      await nextFrame(page);
      await plot.evaluate(node => { node.scrollLeft = node.scrollWidth; });
      await page.evaluate(view => window.production.setView(view), { ...allLanes, focusedLane });
      const stub = plot.getByRole("button", {
        name: /^Reveal Observatory district 5 Archive\..*Observatory district 6 Navigation School/,
      });
      await stub.press("Enter");
      await nextFrame(page);
      assert.equal((await state(page)).focusedLane, undefined);
      assert.deepEqual((await state(page)).selection, { kind: "node", id: "district-4-3" });
      assert.ok(await plot.evaluate(node => {
        const target = document.activeElement;
        if (!node.contains(target) || !target.textContent.includes("Archive")) return false;
        const plot = node.getBoundingClientRect(), card = target.getBoundingClientRect();
        return card.right > plot.left && card.left < plot.right;
      }), "the revealed endpoint retains keyboard focus inside the visible plot");
      await page.evaluate(view => window.production.setView(view), { ...allLanes, focusedLane });
    }
    await page.evaluate(() => {
      const saved = window.production.getView();
      window.production.destroy();
      window.production = window.mountFocusProbe(false, saved);
      window.production.setView(saved);
    });
    await nextFrame(page);
    assert.equal(await plot.locator("button.gt-lane-title").count(), 0);
    assert.equal((await state(page)).focusedLane, undefined);
    assert.ok(await chip.isHidden());
    await page.close();
  }
});

test("N: narrow fallback overview settles with a classic lane scrollbar", async t => {
  const page = await pageFor(t, { viewport: { width: 480, height: 870 } },
    { launch: { ignoreDefaultArgs: ["--hide-scrollbars"] } });
  await page.evaluate(async () => {
    const { mountTimeline } = await import("/dist/timeline-browser.js");
    const { createTimeline } = await import("/dist/timeline.js");
    const { states, statesOptions } = await import("/demo/ww2-fixtures.mjs");
    const model = createTimeline(states, statesOptions);
    if (!model.ok) throw new Error(JSON.stringify(model.diagnostics));
    const host = document.createElement("div");
    document.body.replaceChildren(host);
    mountTimeline(host, model.value, { density: "compact", maxPlotHeight: 160, nodeLabel: n => n.label });
  });
  await nextFrame(page);
  await nextFrame(page);
  assert.deepEqual(await page.locator(".gt-viewport").evaluate(async v => {
    const mark = v.querySelector(".gt-surface > svg > g");
    for (let i = 0; i < 4; i++) await new Promise(requestAnimationFrame);
    return [v.offsetHeight - v.clientHeight > 2, v.scrollHeight === v.clientHeight, !!mark?.isConnected];
  }), [true, true, true]);
});

test("N: phone overview preserves focus in either placement of the relationship index", async t => {
  const page = await pageFor(t);
  for (const destination of ["external", "inline", "summary"]) {
    await page.setViewportSize({ width: 1227, height: 870 });
    await page.evaluate(async external => {
      const { mountTimeline } = await import("/dist/timeline-browser.js");
      const { createTimeline } = await import("/dist/timeline.js");
      const { states, statesOptions } = await import("/demo/ww2-fixtures.mjs");
      const model = createTimeline(states, statesOptions);
      if (!model.ok) throw new Error(JSON.stringify(model.diagnostics));
      const host = document.createElement("div"), list = document.createElement("aside");
      document.body.replaceChildren(host, list);
      window.production = mountTimeline(host, model.value, {
        density: "compact", maxPlotHeight: 620, nodeLabel: n => n.label,
        relationshipListHost: external ? list : undefined, presentationData: { curatedGroups: [] },
      });
    }, destination === "external");
    const summary = page.getByRole("button", { name: "Key and lists", exact: true });
    if (destination !== "summary") await summary.click();
    const control = destination === "summary" ? summary : page.locator(".gt-transition:visible button").first();
    await control.focus();
    await page.setViewportSize({ width: 480, height: 870 });
    await page.locator(".gt-viewport[data-orientation=vertical] .gt-surface").waitFor({ state: "attached", timeout: 5000 });
    assert.ok(await control.evaluate(e => e === document.activeElement));
    await page.evaluate(() => window.production.destroy());
  }
});

test("J / N: phone overview keeps named cross-lane endpoints on the calendar", async t => {
  const page = await pageFor(t, { viewport: { width: 390, height: 844 }, hasTouch: true, reducedMotion: "no-preference" });
  await page.evaluate(async () => {
    const { mountTimeline } = await import("/dist/timeline-browser.js");
    const { createTimeline } = await import("/dist/timeline.js");
    const nodes = ["First", "Second"].map(id => ({ id, kind: "station" }));
    const model = createTimeline({ nodes, edges: [{ id: "transfer", kind: "transfer", source: "First", target: "Second" }] }, {
      lanes: { order: nodes.map(n => n.id), of: n => n.id },
      placementOf: () => ({ kind: "interval", start: { value: "1900-01-01" },
        end: { kind: "known", date: { value: "2000-01-01" } } }),
      edgePlacementOf: () => ({ kind: "point", date: { value: "1950-01-01" } }),
      isStructural: () => false,
    });
    if (!model.ok) throw new Error(JSON.stringify(model.diagnostics));
    const host = document.createElement("main");
    document.body.replaceChildren(host);
    window.production = mountTimeline(host, model.value, {
      density: "compact", laneTitle: lane => lane, nodeLabel: node => node.id, presentationData: { curatedGroups: [] },
      motion: { entrance: false, feedback: false, transitions: false, dataChanges: true },
    });
  });
  await page.locator(".gt-lane-title").first().waitFor();
  await page.getByRole("button", { name: "Show only Second" }).click();
  await page.waitForFunction(() => window.production.getView().focusedLane === "Second");
  await page.evaluate(() => window.production.setMotion({ dataChanges: false }));
  await nextFrame(page);
  assert.deepEqual(await page.locator(".gt-lane-title").allTextContents(), ["Second"]);
  const stub = page.locator(".gt-wire-stub");
  assert.ok(await stub.isVisible());
  assert.match(await stub.textContent(), /From First/);
  await page.locator(".gt-lane-focus-chip").press("Escape");
  await nextFrame(page);
  assert.deepEqual(await page.locator(".gt-lane-title").allTextContents(), ["First", "Second"]);
  assert.deepEqual((await stub.allTextContents()).sort(), ["From First", "To Second"], await page
    .locator(".gt-calendar-wires").evaluate(node => [...node.querySelectorAll(".gt-route")].map(e => e.getAttribute("d"))));
  assert.equal(await page.locator(".gt-surface").evaluate(node => node.getAnimations({ subtree: true }).length), 0);
});

test("N: short vertical calendars keep tall labels inside the surface and expose full names", async t => {
    const page = await pageFor(t);
    await page.evaluate(async () => {
      const { mountTimeline } = await import("/dist/timeline-browser.js");
      const { createTimeline } = await import("/dist/timeline.js");
      const { states, statesOptions, war } = await import("/demo/ww2-fixtures.mjs");
      const model = createTimeline(states, statesOptions);
      if (!model.ok) throw new Error(JSON.stringify(model.diagnostics));
      const host = document.createElement("div");
      document.body.replaceChildren(host);
      const label = "A very long multiline historical description ".repeat(5);
      mountTimeline(host, model.value, {
        density: "compact", maxPlotHeight: 64, nodeLabel: () => label, laneTitle: () => label,
        initialView: { version: 1, orientation: "vertical", selection: null,
          domain: { start: Date.UTC(1944, 0, 1) / 86400000, end: Date.UTC(1946, 0, 1) / 86400000 } },
        presentationData: { events: war.nodes.map(n => ({ id: n.id, label, placement: n.at })) },
      });
    });
    await nextFrame(page);
    const plot = page.locator(".gt-viewport");
    for (const selector of [".gt-lane-title", ".gt-event-label", ".gt-node-label"]) {
        assert.ok(await plot.locator(`.gt-surface ${selector}`).evaluateAll(elements => elements.length && elements.every(e => {
        const box = e.getBoundingClientRect(), surface = e.closest(".gt-surface");
        return box.height > 0 && box.height <= surface.clientHeight && getComputedStyle(surface).overflow === "clip" &&
          (e.getAttribute("aria-label") ?? e.textContent).includes("historical description");
      })), selector);
    }
    assert.equal(await plot.evaluate(v => v.scrollHeight - v.clientHeight), 0);
});

test("N: the flowing vertical calendar measures independent probes together", async (t) => {
  const page = await pageFor(t, { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  const result = await page.evaluate(async () => {
    const { mountProductionTimeline } = await import("/demo/production-timeline.mjs");
    const host = document.createElement("main");
    document.body.replaceChildren(host);
    const read = Element.prototype.getBoundingClientRect;
    const selectors = [".gt-date", ".gt-lane-title", ".gt-node-label", ".gt-edge-label"];
    const batched = new Set();
    Element.prototype.getBoundingClientRect = function () {
      const parent = this.parentElement;
      if (parent?.classList.contains("gt-measure")) {
        for (const selector of selectors) {
          if (this.matches(selector) && parent.querySelectorAll(selector).length > 1) batched.add(selector);
        }
      }
      return read.call(this);
    };
    try {
      const chart = mountProductionTimeline(host, "vertical");
      const root = host.querySelector(".graphiti-timeline");
      const snapshot = () => ({ flowing: root.hasAttribute("data-flow"), columns: root.hasAttribute("data-columns"),
        level: root.dataset.level, batched: [...batched].sort() });
      const overview = snapshot();
      batched.clear();
      const view = chart.getView();
      const oldWires = root.querySelector(".gt-calendar-wires");
      chart.setView({ ...view, domain: { start: view.domain.end - 14 * 365.2425, end: view.domain.end } });
      await new Promise((resolve, reject) => {
        const observer = new MutationObserver(check);
        const timeout = setTimeout(() => {
          observer.disconnect();
          reject(new Error("Years relationship routes did not commit"));
        }, 5000);
        function check() {
          const wires = root.querySelector(".gt-calendar-wires");
          if (root.dataset.level !== "years" || wires === oldWires || !wires?.querySelector("[data-route-ids]")) return;
          observer.disconnect();
          clearTimeout(timeout);
          resolve();
        }
        observer.observe(root, { attributes: true, attributeFilter: ["data-level"], childList: true, subtree: true });
        check();
      });
      return { overview, detail: snapshot() };
    } finally {
      Element.prototype.getBoundingClientRect = read;
    }
  });
  assert.deepEqual(result.overview, { flowing: true, columns: true, level: "overview",
    batched: [".gt-edge-label", ".gt-lane-title", ".gt-node-label"] });
  assert.equal(result.detail.flowing, true);
  assert.equal(result.detail.columns, true);
  assert.equal(result.detail.level, "years");
  assert.ok(result.detail.batched.includes(".gt-edge-label"), "relationship probes are measured together");
});

async function armPaint(page, type, trace = false) {
  await page.evaluate(({ type, trace }) => {
    const axis = document.querySelector("#scale-probe .gt-axis");
    let start;
    let trigger;
    const timeout = setTimeout(() => {
      observer.disconnect();
      trigger?.abort();
      finish(null);
    }, 2000);
    let finish;
    window.measuredPaint = new Promise((resolve) => { finish = resolve; });
    const observer = new MutationObserver(() => {
      if (start === undefined) return;
      if (trace) performance.mark("graphiti-wheel-axis-mutation");
      observer.disconnect();
      clearTimeout(timeout);
      requestAnimationFrame(() => {
        const elapsed = performance.now() - start;
        if (trace) performance.mark("graphiti-wheel-sampled-frame");
        finish(elapsed);
      });
    });
    observer.observe(axis, { childList: true });
    if (type) {
      trigger = new AbortController();
      document.querySelector("#scale-probe").addEventListener(type, (event) => {
        start = event.timeStamp;
        if (trace) performance.mark("graphiti-wheel-input", { startTime: start });
      }, { capture: true, once: true, signal: trigger.signal });
    } else start = performance.now();
  }, { type, trace });
}

async function traceWheel(cdp, path, measure) {
  const traceEvents = [];
  cdp.on("Tracing.dataCollected", ({ value }) => {
    for (const event of value) traceEvents.push(event);
  });
  const complete = new Promise((resolve) => cdp.once("Tracing.tracingComplete", resolve));
  await cdp.send("Tracing.start", {
    categories: "devtools.timeline,disabled-by-default-devtools.timeline,disabled-by-default-devtools.timeline.stack," +
      "v8.execute,disabled-by-default-v8.cpu_profiler,blink.user_timing,latencyInfo",
    transferMode: "ReportEvents",
  });
  try {
    return await measure();
  } finally {
    await cdp.send("Tracing.end");
    await complete;
    writeFileSync(path, JSON.stringify({ traceEvents }));
  }
}

for (const orientation of ["horizontal", "vertical"]) {
  test(`N: production calendar stays responsive (${orientation})`, async (t) => {
    const page = await pageFor(t, { viewport: { width: 1440, height: 900 }, hasTouch: true, reducedMotion: "no-preference" });
    const cdp = await page.context().newCDPSession(page);
    const fixture = await page.evaluate(async (orientation) => {
      const { mountProductionTimeline, productionScale } = await import("/demo/production-timeline.mjs");
      const host = document.createElement("main");
      host.id = "scale-probe";
      document.body.replaceChildren(host);
      window.longTasks = [];
      new PerformanceObserver((list) => window.longTasks.push(...list.getEntries().map(({ startTime, duration }) =>
        ({ startTime, duration })))).observe({ type: "longtask" });
      window.initialStart = performance.now();
      window.production = mountProductionTimeline(host, orientation);
      return productionScale;
    }, orientation);
    assert.deepEqual(fixture, { lanes: 18, records: 109, relationships: 90, events: 40,
      start: "1000-01-01", end: "2025-12-31" });
    await nextFrame(page);
    const endOfInitial = await page.evaluate(() => performance.now());
    // Geometry checks compare settled layout, so let the deferred entrance start and finish first.
    await page.waitForFunction(() =>
      !document.querySelector("#scale-probe [data-graphiti-entrance-pending]") &&
      !document.querySelector("#scale-probe").getAnimations({ subtree: true }).length);
    const root = page.locator("#scale-probe");
    const plot = root.locator(".gt-viewport");
    const chart = () => plot.evaluate((node) => {
      const frame = node.parentElement;
      return {
        axis: frame.querySelectorAll(".gt-axis").length,
        plots: node.querySelectorAll(".gt-surface > svg").length,
        splits: node.querySelectorAll(".gt-panel").length,
        lanes: node.querySelectorAll(".gt-lane-title").length,
        pageOverflow: document.documentElement.scrollWidth > window.innerWidth,
      };
    });
    assert.deepEqual(await chart(), { axis: 1, plots: 1, splits: 0, lanes: 18, pageOverflow: false });
    // Verify that cross-axis overflow is reachable without moving the date axis.
    const axisBeforeScroll = await root.locator(".gt-axis").boundingBox();
    const crossScroll = await plot.evaluate((node, vertical) => {
      const key = vertical ? "scrollLeft" : "scrollTop";
      node[key] = 100;
      return node[key];
    }, orientation === "vertical");
    assert.ok(crossScroll > 0, "lanes scroll inside the chart");
    assert.deepEqual(await root.locator(".gt-axis").boundingBox(), axisBeforeScroll);
    await plot.evaluate((node) => node.scrollTo(0, 0));
    await setSpan(page, 90);
    await nextFrame(page);

    const visibleCard = async () => root.locator(".gt-labels").evaluate((labels) => {
      for (const card of labels.querySelectorAll("button.gt-node-label:not(.gt-hit)")) {
        const { x, y, width, height } = card.getBoundingClientRect();
        const point = { x: x + width / 2, y: y + height / 2 };
        if (card.contains(document.elementFromPoint(point.x, point.y))) return { ...point, action: card.dataset.gtAction };
      }
      return null;
    });
    const card = await visibleCard();
    assert.ok(card, "a plotted card is under the pointer");
    const box = await geometry(plot);
    const along = orientation === "vertical" ? "y" : "x";
    const direction = card[along] < box[along] + (along === "x" ? box.width : box.height) / 2 ? 1 : -1;
    const beforeDrag = await state(page);
    const laneTitle = plot.locator(".gt-lane-title").first();
    const laneBeforeDrag = await geometry(laneTitle);
    const preview = root.locator(".gt-preview");
    await page.mouse.move(card.x, card.y);
    await preview.waitFor();
    await page.mouse.down();
    await page.evaluate(() => {
      let last = performance.now();
      window.panFrames = [];
      window.panStart = last;
      const sample = (now) => {
        window.panFrames.push(now - last);
        last = now;
        window.panFrame = requestAnimationFrame(sample);
      };
      window.panFrame = requestAnimationFrame(sample);
    });
    for (let i = 1; i <= 18; i++) {
      const offset = direction * 120 * i / 18;
      await page.mouse.move(card.x + (along === "x" ? offset : 0), card.y + (along === "y" ? offset : 0));
      if (i === 1) assert.ok(await preview.isHidden(), "crossing the pan threshold closes hover");
      await page.evaluate(() => new Promise(requestAnimationFrame));
    }
    const pan = await page.evaluate(() => {
      cancelAnimationFrame(window.panFrame);
      return { start: window.panStart, end: performance.now(), frames: window.panFrames.slice(1) };
    });
    assert.ok(await preview.isHidden(), "hover stays closed during capture");
    assert.ok(Math.abs((await geometry(laneTitle))[along] - laneBeforeDrag[along]) < 1,
      "lane title stays pinned while the time content pans");
    // Release runs the deferred layout; measure it separately from the transform-only gesture.
    const settleStart = await page.evaluate(() => performance.now());
    await page.mouse.up();
    // M8 glide coasts after release; the deferred layout commits once it rests.
    await page.waitForFunction(() => !document.querySelector("#scale-probe .is-gliding"));
    await nextFrame(page);
    const settle = { start: settleStart, end: await page.evaluate(() => performance.now()) };
    const afterDrag = await state(page);
    assert.notEqual(afterDrag.domain.start, beforeDrag.domain.start, "dragging from a card pans time");
    assert.deepEqual(afterDrag.selection, beforeDrag.selection, "drag release does not select");
    assert.ok(await preview.isHidden(), "release and repaint do not restore hover");
    // The settled layout eases in from the moving drawing; pick a card once it is in place.
    await page.waitForFunction(() => !document.querySelector("#scale-probe").getAnimations({ subtree: true }).length);
    const target = await visibleCard();
    assert.ok(target, "a card remains available for activation");
    // At the first lane, a cross-axis drag toward the card clamps at scroll zero.
    await page.mouse.move(target.x - (along === "y" ? 8 : 0), target.y - (along === "x" ? 8 : 0));
    await page.mouse.down();
    await page.mouse.move(target.x, target.y);
    await page.mouse.up();
    await nextFrame(page);
    await plot.focus();
    await page.mouse.down();
    assert.ok(await preview.isHidden(), "a stationary second press does not reopen hover via focus");
    await page.mouse.move(target.x + (along === "y" ? 8 : 0), target.y + (along === "x" ? 8 : 0));
    assert.ok(await preview.isHidden(), "a repeated pan does not pin a preview");
    await page.mouse.up();
    await page.mouse.move(target.x, target.y);
    await preview.waitFor();
    const axis = await geometry(root.locator(".gt-axis"));
    await page.mouse.move(axis.x + axis.width / 2, axis.y + axis.height / 2);
    await preview.waitFor({ state: "hidden", timeout: 1000 });
    await page.mouse.move(target.x, target.y);
    await preview.waitFor();
    await page.mouse.click(target.x, target.y);
    await nextFrame(page);
    const [kind, id] = JSON.parse(target.action);
    assert.deepEqual((await state(page)).selection, { kind, id }, "click without motion selects the previewed card");

    await setSpan(page, 14);
    await nextFrame(page);
    const step = async (type, input, trace = false) => {
      const before = await state(page);
      const start = await page.evaluate(() => performance.now());
      await armPaint(page, type, trace);
      await input();
      const elapsed = await page.evaluate(() => window.measuredPaint);
      assert.notEqual(elapsed, null, `${type} did not paint`);
      assert.ok(duration(await state(page)) < duration(before), `${type} did not zoom in`);
      return { elapsed, start, end: await page.evaluate(() => performance.now()) };
    };
    const button = await step("click", () => root.getByRole("button", { name: "Zoom in" }).click());
    await plot.evaluate((node) => node.scrollIntoView({ block: "start" }));
    await nextFrame(page);
    const zoomBox = await geometry(plot);
    const x = Math.round(zoomBox.x + zoomBox.width / 2), y = Math.round(zoomBox.y + 150);
    assert.ok(await page.evaluate(({ x, y }) => Boolean(document.elementFromPoint(x, y)?.closest(".gt-surface")), { x, y }),
      "wheel and pinch start over the plot");
    await page.mouse.move(x, y);
    await page.keyboard.down("Control");
    const tracePath = orientation === "vertical" && process.env.GRAPHITI_VERTICAL_WHEEL_TRACE;
    const measureWheel = () => step("wheel", () => page.mouse.wheel(0, -20), Boolean(tracePath));
    const wheel = tracePath ? await traceWheel(cdp, tracePath, measureWheel) : await measureWheel();
    await page.keyboard.up("Control");
    const touch = (type, radius) => cdp.send("Input.dispatchTouchEvent", { type, touchPoints:
      type === "touchEnd" ? [] : [-1, 1].map((sign, id) => ({ id, x: x + sign * radius, y })) });
    await touch("touchStart", 80);
    const pinch = await step("pointermove", () => touch("touchMove", 92));
    await touch("touchEnd");
    await nextFrame(page);

    const levels = {};
    for (const [level, years] of [["overview", 90], ["decades", 38], ["years", 12], ["months", 2],
      ["years", 12], ["decades", 38], ["overview", 90]]) {
      await armPaint(page);
      await setSpan(page, years);
      const elapsed = await page.evaluate(() => window.measuredPaint);
      assert.notEqual(elapsed, null, `${level} did not paint`);
      levels[level] = Math.max(levels[level] ?? 0, elapsed);
      assert.equal(await root.locator(".graphiti-timeline").getAttribute("data-level"), level);
      assert.deepEqual(await chart(), { axis: 1, plots: 1, splits: 0, lanes: 18, pageOverflow: false });
    }

    const taskTimes = await page.evaluate(() => ({ start: window.initialStart, tasks: window.longTasks }));
    const longest = (start, end) => max(taskTimes.tasks.filter((task) =>
      task.startTime < end && task.startTime + task.duration > start).map((task) => task.duration));
    assert.ok(pan.frames.length >= 5, "pan produced enough presented frames to measure p95");
    const metrics = {
      orientation, chromium: await page.context().browser().version(), viewport: "1440x900", fixture,
      environment: { platform: platform(), release: release(), cpu: cpus()[0]?.model, vcpus: cpus().length, density: "compact" },
      initialMaxTask: longest(taskTimes.start, endOfInitial), panP95: p95(pan.frames), panMaxTask: longest(pan.start, pan.end),
            panSettle: { elapsed: settle.end - settle.start, maxTask: longest(settle.start, settle.end) },
      zoom: Object.fromEntries(Object.entries({ button, wheel, pinch }).map(([name, { elapsed, start, end }]) =>
        [name, { elapsed, maxTask: longest(start, end) }])),
      levels,
    };
    t.diagnostic(JSON.stringify(metrics));
    if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, `\n\`\`\`json\n${JSON.stringify(metrics, null, 2)}\n\`\`\`\n`);
    assert.ok(metrics.initialMaxTask <= 300, `initial task: ${metrics.initialMaxTask}ms`);
    assert.ok(metrics.panP95 < 20 && metrics.panMaxTask <= 50, `pan: ${metrics.panP95}ms p95, ${metrics.panMaxTask}ms task`);
    assert.ok(metrics.panSettle.maxTask <= 150, `pan settle: ${metrics.panSettle.maxTask}ms task`);
    for (const [name, { elapsed, maxTask }] of Object.entries(metrics.zoom)) {
      assert.ok(elapsed <= 100 && maxTask <= 150, `${name}: ${elapsed}ms paint, ${maxTask}ms task`);
    }
    for (const [level, elapsed] of Object.entries(levels)) assert.ok(elapsed <= 250, `${level}: ${elapsed}ms paint`);
  });

  for (const reducedMotion of ["reduce", "no-preference"]) test(`N / P0-06: a mouse drag at deep zoom pans continuously without snap-back (${orientation}, ${reducedMotion} motion)`, async (t) => {
    const page = await pageFor(t, { viewport: { width: 1440, height: 900 }, reducedMotion });
    await page.evaluate(async (orientation) => {
      const { mountProductionTimeline } = await import("/demo/production-timeline.mjs");
      const host = document.createElement("main");
      host.id = "scale-probe";
      document.body.replaceChildren(host);
      window.production = mountProductionTimeline(host, orientation);
    }, orientation);
    const root = page.locator("#scale-probe");
    const plot = root.locator(".gt-viewport");
    const along = orientation === "vertical" ? "y" : "x";
    const settledMotion = () => page.waitForFunction(() =>
      !document.querySelector("#scale-probe [data-graphiti-entrance-pending]") &&
      !document.querySelector("#scale-probe").getAnimations({ subtree: true }).length);
    for (const [level, years] of [["years", 12], ["months", 1]]) {
      await setSpan(page, years);
      await nextFrame(page);
      await settledMotion();
      assert.equal(await root.locator(".graphiti-timeline").getAttribute("data-level"), level);
      // Wider fonts can leave the first lane's in-window cards just past the cross-axis edge; bring one into view.
      if (orientation === "vertical") {
        await plot.evaluate((node) => {
          const bounds = node.getBoundingClientRect();
          const visible = (rect) => rect.left + 20 < bounds.right && rect.right > bounds.left;
          const cards = [...node.querySelectorAll("button.gt-label:not(.gt-hit)")].map((card) => card.getBoundingClientRect())
            .filter(({ top, height }) => top + height / 2 >= bounds.top && top + height / 2 < bounds.bottom);
          if (cards.length && !cards.some(visible)) {
            node.scrollLeft += Math.min(...cards.map(({ left }) => left)) - bounds.left - (bounds.width >> 1);
          }
        });
        await nextFrame(page);
      }
      // Start from a real dated card, never a docked continuation.
      const card = await plot.evaluate((node) => {
        for (const card of node.querySelectorAll("button.gt-label:not(.gt-hit)")) {
          const { x, y, width, height } = card.getBoundingClientRect();
          const point = { x: x + Math.min(20, width / 2), y: y + height / 2 };
          if (card.contains(document.elementFromPoint(point.x, point.y))) return { ...point, action: card.dataset.gtAction };
        }
        return null;
      });
      if (!card) {
        const blocked = await plot.evaluate((node) => {
          const bounds = node.getBoundingClientRect();
          const candidates = [...node.querySelectorAll("button.gt-label:not(.gt-hit)")];
          const inPlot = candidates.flatMap((candidate) => {
            const { x, y, width, height } = candidate.getBoundingClientRect();
            const left = x + Math.min(20, width / 2), top = y + height / 2;
            if (left < bounds.left || left >= bounds.right || top < bounds.top || top >= bounds.bottom) return [];
            const hit = document.elementFromPoint(left, top)?.closest("[data-gt-action], .gt-axis, .gt-viewport");
            return [{ action: candidate.dataset.gtAction, hit: hit?.getAttribute("data-gt-action") ?? hit?.className,
              rail: hit?.classList.contains("gt-lifespan-name") }];
          });
          return { count: candidates.length, scrollLeft: node.scrollLeft, inPlot: inPlot.slice(0, 12) };
        });
        assert.fail(`${level}: no dated card under the pointer; ${JSON.stringify(blocked)}`);
      }
      const position = () => plot.evaluate((node, action) => node.querySelector(
        `button.gt-label:not(.gt-hit)[data-gt-action='${action}']`)?.getBoundingClientRect().toJSON(), card.action);
      const box = await geometry(plot);
      const before = await state(page);
      const initial = await position();
      const pixels = await plot.evaluate(node => node.dataset.orientation === "vertical" ?
        node.clientHeight - 32 : node.clientWidth - 16 -
          node.querySelector(".gt-surface > svg > g").transform.baseVal.getItem(0).matrix.e);
      const distance = 200;
      await page.mouse.move(card.x, card.y);
      await page.mouse.down();
      for (let i = 1; i <= 10; i++) {
        const offset = distance * i / 10;
        await page.mouse.move(card.x + (along === "x" ? offset : 0), card.y + (along === "y" ? offset : 0));
        await nextFrame(page);
      }
      assert.ok(Math.abs((await position())[along] - initial[along] - distance) <= 2,
        `${level}: the card follows the pointer`);
      assert.equal(await plot.locator(".gt-view-pin").count(), 0);
      await page.mouse.up();
      await nextFrame(page);
      if (await plot.evaluate((node) => Boolean(node.querySelector(".is-gliding")))) {
        const drift = await plot.evaluate((node, { action, along, initial, start, pixels, span }) => {
          const range = node.closest(".graphiti-timeline").querySelector(".gt-range");
          const card = [...node.querySelectorAll(".gt-label")].find(c => c.dataset.gtAction === action);
          return card.getBoundingClientRect()[along] - initial - (start - Number(range.dataset.gtStart)) * pixels / span;
        }, { action: card.action, along, initial: initial[along], start: before.domain.start, pixels, span: duration(before) });
        assert.ok(Math.abs(drift) <= 2, `${level}: card follows the glide`);
      }
      await page.waitForFunction(() => !document.querySelector("#scale-probe .is-gliding"));
      await nextFrame(page);
      await nextFrame(page);
      await settledMotion();
      const after = await state(page);
      const length = along === "x" ? box.width : box.height;
      const moved = (before.domain.start - after.domain.start) / duration(before) * length;
      // Full motion may coast past the release point and settle on a round unit.
      assert.ok(moved > distance * 0.6 && (reducedMotion !== "reduce" || moved < distance * 1.2),
        `${level}: the visible domain moved ${moved}px for a ${distance}px drag`);
      assert.deepEqual(after.selection, before.selection, `${level}: a drag from a card does not select it`);
      const settled = await position();
      const expected = (before.domain.start - after.domain.start) * pixels / duration(before);
      assert.ok(settled && Math.abs(settled[along] - initial[along] - expected) <= 2,
        `${level}: released card follows the committed domain`);
    }
  });
}

for (const [width, height, scale, phone] of [[1440, 900, 1, false], [1227, 870, 1.5, false], [390, 844, 3, true]]) {
  test(`P0-08: no footer below the frame; header Play and Key and lists (${width}x${height} @${scale})`, async (t) => {
    const page = await pageFor(t, { viewport: { width, height }, deviceScaleFactor: scale, isMobile: phone, hasTouch: phone },
      { launch: { ignoreDefaultArgs: ["--hide-scrollbars"] } });
    await page.evaluate(async () => {
      const { mountProductionTimeline } = await import("/demo/production-timeline.mjs");
      const host = document.createElement("div");
      host.id = "footer-host";
      host.style.cssText = "height: calc(100vh - 40px); overflow: auto; min-width: 0";
      document.body.replaceChildren(host);
      window.production = mountProductionTimeline(host, "horizontal", { motion: { playback: true } });
    });
    await nextFrame(page);
    const host = page.locator("#footer-host");
    const layout = () => host.evaluate((host) => {
      const frame = host.querySelector(".gt-frame").getBoundingClientRect();
      const header = host.querySelector(".gt-header").getBoundingClientRect();
      const below = [...host.querySelectorAll(".graphiti-timeline *")].filter((node) => {
        if (node.closest(".gt-frame, .gt-measure, .gt-lists")) return false;
        const rect = node.getBoundingClientRect();
        return rect.width > 0 && rect.height > 0 && rect.top >= frame.bottom - 0.5;
      }).map((node) => node.className || node.tagName);
      return { frame: frame.toJSON(), header: header.toJSON(), below, scroll: [scrollY, host.scrollTop, host.scrollHeight - host.clientHeight],
        lanes: host.querySelector(".gt-viewport").scrollTop, bottomGap: host.getBoundingClientRect().bottom - frame.bottom };
    });
    const before = await layout();
    assert.deepEqual(before.below, [], "nothing renders below the frame other than the lane scrollbar");
    assert.equal(before.scroll[2], 0, "the definite-height host does not scroll");
    assert.ok(before.bottomGap >= 0 && before.bottomGap <= 16, `the frame fills the host (${before.bottomGap}px left)`);
    const play = host.getByRole("button", { name: "Play history", exact: true });
    const lists = host.getByRole("button", { name: "Key and lists", exact: true });
    for (const control of [play, lists]) {
      const box = await control.boundingBox();
      assert.ok(box && box.y + box.height <= before.frame.y + 1, "header buttons sit above the frame");
    }

    await play.click();
    const strip = host.getByRole("group", { name: "Timeline playback" });
    await strip.waitFor();
    const playing = await strip.boundingBox();
    assert.ok(playing.height <= 40 && playing.y >= before.frame.y && playing.y + playing.height <= before.frame.y + before.frame.height + 0.5,
      "the playback strip overlays the bottom of the frame");
    await strip.getByRole("button", { name: "Pause", exact: true }).click();
    const paused = await layout();
    assert.deepEqual([paused.frame, paused.header, paused.below], [before.frame, before.header, []], "playback never changes layout");
    await strip.getByRole("button", { name: "Stop", exact: true }).click();
    assert.ok(await strip.isHidden());
    assert.ok(await play.evaluate((button) => button === document.activeElement));
    assert.deepEqual((await layout()).frame, before.frame);

    const scrolls = () => host.evaluate((host) => [scrollX, scrollY, host.scrollLeft, host.scrollTop,
      host.querySelector(".gt-viewport").scrollLeft, host.querySelector(".gt-viewport").scrollTop]);
    const resting = await scrolls();
    await lists.click();
    const panel = page.getByRole("dialog", { name: "Key and lists" });
    await panel.waitFor();
    assert.deepEqual(await scrolls(), resting, "opening the panel scrolls neither the page nor the chart");
    assert.ok(await panel.getByRole("region", { name: "Timeline key" }).isVisible());
    assert.equal(await panel.getByRole("region", { name: "Playback steps" }).count(), 1);
    const box = await panel.boundingBox();
    assert.ok(box.y >= 0 && box.y + box.height <= height + 0.5 && box.x >= 0 && box.x + box.width <= width + 0.5);
    // The merged list covers every entry and relationship, as the separate lists did.
    const listed = await panel.evaluate((node) => ({
      entries: new Set([...node.querySelectorAll(".gt-entry > button[data-gt-action]")].map((b) => b.dataset.gtAction)).size,
      relationships: new Set([...node.querySelectorAll(".gt-transition > button[data-gt-action]")].map((b) => b.dataset.gtAction)).size,
      dates: [...node.querySelectorAll("ol > li time[data-day]:first-child")].map((time) => Number(time.dataset.day)),
    }));
    assert.deepEqual([listed.entries, listed.relationships], [109, 90]);
    assert.ok(listed.dates.every((day, i) => !i || day >= listed.dates[i - 1]), "the list is in date order");
    const filter = panel.getByRole("checkbox", { name: /On screen now/ });
    const onScreen = Number((await filter.evaluate((input) => input.labels[0].textContent)).match(/\((\d+)\)/)[1]);
    assert.ok(onScreen > 0 && onScreen < 199);
    await filter.check();
    assert.equal(await panel.locator(":is(.gt-entry, .gt-transition):visible").count(), onScreen);
    await filter.uncheck();
    assert.deepEqual(await scrolls(), resting);
    await page.keyboard.press("Escape");
    assert.ok(await panel.isHidden());
    assert.ok(await lists.evaluate((button) => button === document.activeElement));
    await lists.click();
    await panel.waitFor();
    await lists.click();
    assert.ok(await panel.isHidden());
    assert.deepEqual(await scrolls(), resting);
    assert.deepEqual((await layout()).below, []);
  });
}

test("P0-08: hosts can hide both header buttons and keep a keyboard path to the lists", async (t) => {
  const page = await pageFor(t, { viewport: { width: 1440, height: 900 } });
  await page.evaluate(async () => {
    const { mountProductionTimeline } = await import("/demo/production-timeline.mjs");
    const host = document.createElement("div");
    host.id = "quiet-host";
    host.style.cssText = "height: 700px";
    document.body.replaceChildren(host);
    window.production = mountProductionTimeline(host, "horizontal", { motion: { playback: true },
      headerButtons: { play: false, lists: false } });
  });
  await nextFrame(page);
  const host = page.locator("#quiet-host");
  assert.equal(await host.getByRole("button", { name: "Play history" }).count(), 0);
  const lists = host.getByRole("button", { name: "Key and lists", exact: true });
  assert.equal(await lists.count(), 1);
  assert.ok((await lists.boundingBox()).width <= 1, "visually hidden until focused");
  await page.evaluate(() => document.querySelector("#quiet-host .gt-viewport").focus());
  for (let i = 0; i < 40 && !await lists.evaluate((button) => button === document.activeElement); i++) {
    await page.keyboard.press("Shift+Tab");
  }
  assert.ok(await lists.evaluate((button) => button === document.activeElement), "Key and lists is in the tab order");
  assert.ok((await lists.boundingBox()).width > 20, "the focused button is visible");
  await page.keyboard.press("Enter");
  const panel = page.getByRole("dialog", { name: "Key and lists" });
  await panel.waitFor();
  assert.ok(await page.evaluate(() => window.production.playback.play()), "playback stays available to the host API");
  await page.keyboard.press("Escape");
  assert.ok(await panel.isHidden());
  assert.ok(await lists.evaluate((button) => button === document.activeElement));
});
test("P0-08: switching to relationships closes the floating Key and lists panel and keeps focus visible", async (t) => {
  const page = await pageFor(t, { viewport: { width: 1440, height: 900 } });
  await page.evaluate(async () => {
    const { mountProductionTimeline } = await import("/demo/production-timeline.mjs");
    const host = document.createElement("div");
    host.id = "switch-host";
    host.style.cssText = "height: 700px";
    document.body.replaceChildren(host);
    mountProductionTimeline(host, "horizontal", { initialPresentation: "calendar" });
  });
  await nextFrame(page);
  const host = page.locator("#switch-host");
  await host.getByRole("button", { name: "Key and lists", exact: true }).click();
  const panel = page.getByRole("dialog", { name: "Key and lists" });
  await panel.waitFor();
  await host.getByRole("button", { name: "Explore relationships" }).click();
  assert.ok(await panel.isHidden(), "the panel closes with the calendar");
  await page.evaluate(() => document.querySelector("#switch-host .gt-lists .gt-lists-close")?.focus());
  await host.getByRole("button", { name: "Show calendar timeline" }).click();
  await host.getByRole("button", { name: "Key and lists", exact: true }).click();
  await panel.waitFor();
  await page.keyboard.press("Tab");
  assert.ok(await panel.evaluate((node) => node.contains(document.activeElement)), "focus is inside the panel");
  await page.evaluate(() => [...document.querySelectorAll("#switch-host button")]
    .find((button) => button.getAttribute("aria-label") === "Explore relationships").click());
  assert.ok(await panel.isHidden());
  assert.equal(await page.evaluate(() => document.activeElement?.getAttribute("aria-label")), "Show calendar timeline",
    "focus moves to the visible switch, not the hidden toggle");
});
// Members a chart shows: drawn cards plus the members named or counted by each group card.
const chartMetrics = (root) => {
  const groups = [...root.querySelectorAll(".gt-surface .gt-labels .gt-group-label")].map((group) => {
    return JSON.parse(group.dataset.gtAction)[1].length;
  });
  const cards = root.querySelectorAll(".gt-surface .gt-labels :is(.gt-node-label, .gt-dated-card)").length;
  const surface = root.querySelector(".gt-surface").getBoundingClientRect();
  const viewport = root.querySelector(".gt-viewport");
  const controls = [...root.querySelectorAll(".gt-header button")].filter((button) => button.getClientRects().length)
    .map((button) => { const box = button.getBoundingClientRect(); return { height: box.height, top: box.top }; });
  const sentences = [];
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  for (let text; (text = walker.nextNode());) {
    if (text.parentElement.closest("[hidden], .gt-measure, [popover], .gt-key, .gt-lists-panel")) continue;
    const words = text.textContent.trim();
    if (/[.!?]$/.test(words) && words.split(/\s+/).length > 3) sentences.push(words);
  }
  return {
    groups: groups.length, members: cards + groups.reduce((sum, count) => sum + count, 0),
    overflowX: surface.width - viewport.clientWidth, controls, sentences,
    ranges: [...root.querySelectorAll(".gt-range")].map((range) => range.textContent),
  };
};

for (const { name, viewport, deviceScaleFactor = 1, orientation } of [
  { name: "desktop", viewport: { width: 1440, height: 900 }, orientation: "horizontal" },
  { name: "scaled laptop", viewport: { width: 1227, height: 870 }, deviceScaleFactor: 1.5, orientation: "horizontal" },
  { name: "desktop", viewport: { width: 1440, height: 900 }, orientation: "vertical" },
]) {
  test(`UG-6/7/8: a sparse long-span ${orientation} history on a ${name} draws clusters in free space with minimal chrome`, async (t) => {
    const page = await pageFor(t, { viewport, deviceScaleFactor });
    const metrics = await page.evaluate(async ([orientation, chartMetrics]) => {
      const { mountSparseHistory } = await import("/demo/sparse-history.mjs");
      const host = document.createElement("main");
      document.body.replaceChildren(host);
      mountSparseHistory(host, { orientation, motion: { level: "off" } });
      for (let frame = 0; frame < 4; frame++) await new Promise(requestAnimationFrame);
      return new Function(`return (${chartMetrics})`)()(host);
    }, [orientation, chartMetrics.toString()]);
    assert.equal(metrics.members, 76, "every record is drawn or counted exactly once");
    assert.ok(metrics.groups > 0, "the dense period collapses at fit");
    if (orientation === "horizontal") assert.ok(metrics.overflowX <= 1);
    assert.deepEqual(metrics.sentences, []);
    assert.deepEqual(metrics.ranges, ["635 – 2024"]);
    assert.ok(metrics.controls.length >= 5);
    for (const { height, top } of metrics.controls) {
      assert.ok(height >= 30 && height <= 34, `header control height ${height}`);
      assert.ok(Math.abs(top - metrics.controls[0].top) < 1, "header controls share one row");
    }
  });
}

for (const [width, height, deviceScaleFactor] of [[1440, 900, 1], [1227, 870, 1.5], [390, 844, 1]]) {
  test(`UG-8: vertical sparse history keeps its lanes stable after panning at ${width}px`, async (t) => {
    const page = await pageFor(t, { viewport: { width, height }, deviceScaleFactor },
      { launch: { ignoreDefaultArgs: ["--hide-scrollbars"] } });
    await page.addStyleTag({ content: ".graphiti-timeline { font-family: Verdana, sans-serif; }" });
    const plot = await page.evaluateHandle(async () => {
      const { mountSparseHistory, sparseHistoryTimeline } = await import("/demo/sparse-history.mjs");
      const { axisInset } = await import("/dist/timeline-plot.js");
      const start = Date.UTC(1560, 0, 1) / 86_400_000;
      const domain = { start, end: start + 420 * 365 };
      const host = document.createElement("main");
      host.id = "sparse-refit";
      document.body.replaceChildren(host);
      // Model a shorter embed where both dates and track availability affect grouping.
      const chart = mountSparseHistory(host, { motion: { level: "off" }, maxPlotHeight: 480,
        initialView: { version: 1, selection: null, domain, orientation: "vertical" } });
      return { host, chart, axisInset, nodes: sparseHistoryTimeline().nodes };
    });
    const read = () => plot.evaluate(({ host, chart, axisInset, nodes }) => {
      const viewport = host.querySelector(".gt-viewport");
      const labels = host.querySelector(".gt-surface .gt-labels");
      const { domain } = chart.getView();
      const length = viewport.clientHeight - axisInset * 2;
      const dates = new Map(nodes.map(({ record, bounds }) => [record.id, bounds]));
      const members = (control) => [JSON.parse(control.dataset.gtAction)[1]].flat();
      const cards = [...labels.querySelectorAll(".gt-label[data-gt-action]")];
      const boxes = cards.map((card) => card.getBoundingClientRect());
      const overlaps = boxes.some((a, i) => boxes.slice(i + 1).some((b) =>
        a.left < b.right - .5 && b.left < a.right - .5 && a.top < b.bottom - .5 && b.top < a.bottom - .5));
      const errors = cards.map((hit) => {
        const start = Math.min(...members(hit).map((id) => dates.get(id).start));
        const expected = axisInset + (start - domain.start) / (domain.end - domain.start) * length;
        return Math.abs(hit.getBoundingClientRect().top - viewport.querySelector(".gt-surface").getBoundingClientRect().top - expected);
      });
      return {
        width: viewport.clientWidth, length, domain, level: chart.getLevel(), overlaps, errors,
        overflow: host.querySelector(".gt-surface").getBoundingClientRect().width - viewport.clientWidth,
        groups: cards.filter((card) => card.matches(".gt-group-label")).length,
        summaries: cards.filter((card) => /\+ \d+ more/.test(card.textContent)).length,
        shown: cards.flatMap(members).sort(),
        expected: nodes.filter(({ bounds }) => bounds)
          .map(({ record }) => record.id).sort(),
      };
    });
    await nextFrame(page);
    const before = await read();
    const plotBox = await geometry(page.locator("#sparse-refit .gt-viewport"));
    const x = plotBox.x + plotBox.width / 2, y = plotBox.y + plotBox.height / 2;
    const days = before.domain.end - before.domain.start;
    const travel = Math.round(before.length * 110 * 365.2425 / days);
    const pan = async (offset) => {
      const geometry = () => page.locator("#sparse-refit .gt-label").evaluateAll(cards =>
        cards.map(({ dataset, style }) => [dataset.gtAction, style.left, style.width]));
      const initial = await geometry();
      await page.mouse.move(x, y);
      await page.mouse.down();
      await page.mouse.move(x, y + offset, { steps: 6 });
      assert.deepEqual(await geometry(), initial, "drag preserves all card identities and widths");
      await page.mouse.up();
      await nextFrame(page);
      return read();
    };
    const sparse = await pan(travel);
    const screenshots = process.env.GRAPHITI_TIMELINE_POOL_SCREENSHOTS;
    if (screenshots) await page.screenshot({ path: join(screenshots, `vertical-refit-${width}.png`) });
    const dense = await pan(-travel);
    assert.ok(sparse.domain.start < before.domain.start - 100 * 365, "the drag pans the fixture to sparser dates");
    assert.ok(Math.abs(dense.domain.start - before.domain.start) < 1e-8);
    for (const window of [before, sparse, dense]) {
      assert.deepEqual(window.shown, window.expected, "every in-view record is represented exactly once");
      assert.ok(window.errors.length && max(window.errors) < 1, `proportional date anchor error: ${max(window.errors)}px`);
      assert.equal(window.width, before.width);
      assert.equal(window.domain.end - window.domain.start, days);
      assert.equal(window.level, "overview");
      assert.ok(!window.overlaps, "settled cards do not overlap");
      assert.equal(window.overflow, before.overflow);
      assert.equal(window.groups, before.groups);
    }
    assert.ok(before.groups > 0);
  });
}

for (const { name, width, sparseWidth, groupWidth, uneven = false } of [
  { name: "larger probes overflow", width: 1420, sparseWidth: 226, groupWidth: 226 },
  { name: "the current pool exactly fits", width: 1376, sparseWidth: 115, groupWidth: 320 },
  { name: "the minimum overflows by a pixel", width: 1375, sparseWidth: 115, groupWidth: 320 },
  { name: "a dense neighbor fits only above the minimum", width: 1325, sparseWidth: 123, groupWidth: 153, uneven: true },
]) {
  test(`UG-8: vertical clusters remain stable when ${name}`, async (t) => {
    const page = await pageFor(t, { viewport: { width: 1500, height: 900 } });
    await page.addStyleTag({ content: `
      #pool-probe .gt-viewport { width: ${width}px; border: 0; overflow: hidden; }
      #pool-probe .gt-measure .gt-date { width: 40px; }
      #pool-probe .gt-measure .gt-lane-title { width: 42px; height: 18px; }
      #pool-probe .gt-measure .gt-label { max-width: none !important; width: 90px; height: 80px; }
      #pool-probe .gt-measure .gt-label[aria-label^="Dense"] { width: ${uneven ? 125 : 320}px; }
      #pool-probe .gt-measure .gt-label[aria-label^="Dense A"] { width: ${uneven ? 115 : 320}px; }
      #pool-probe .gt-measure .gt-group-label[aria-label^="Dense"] { width: 320px; }
      #pool-probe .gt-measure .gt-label[aria-label^="Sparse"] { width: ${sparseWidth}px; }
      #pool-probe .gt-measure .gt-group-label[aria-label^="Sparse"] { width: ${groupWidth}px; }
    ` });
    const probe = await page.evaluateHandle(async (uneven) => {
      const { createTimeline } = await import("/dist/timeline.js");
      const { mountTimeline } = await import("/dist/timeline-browser.js");
      const day = (year, date = 1) => Date.UTC(year, 0, date) / 86_400_000;
      const lanes = ["A", "B", "C", "D"];
      const nodes = lanes.flatMap((lane) => {
        const dense = uneven ? (lane === "A" ? [1601, 1602] : [1601, 1602, 1604, 1608, 1616]) :
          [1605, 1606, 1607, 1608, 1609];
        const sparse = uneven ? [1701, 1702, 1704, 1708, 1716] : [1705, 1706];
        return [["Outer", [1505, 1955]], ["Dense", dense], ["Sparse", sparse]].flatMap(([label, years]) =>
          years.map((year) => ({ id: `${lane}-${year}`, kind: "event", lane, label: `${label} ${lane} ${year}`, year })));
      });
      const model = createTimeline({ nodes, edges: [] }, {
        placementOf: ({ year }) => ({ kind: "point", date: { value: String(year) } }),
        edgePlacementOf: () => ({ kind: "unplaced" }),
        isStructural: () => false,
        lanes: { order: lanes, of: (record) => record.lane },
      });
      if (!model.ok) throw new Error(JSON.stringify(model.diagnostics));
      const host = Object.assign(document.createElement("main"), { id: "pool-probe" });
      document.body.replaceChildren(host);
      const chart = mountTimeline(host, model.value, {
        density: "compact", maxPlotHeight: 182, motion: { level: "off" },
        nodeLabel: (record) => record.label, laneTitle: (lane) => lane,
        groupTitle: ([{ record }]) => record.label,
        initialView: { version: 1, selection: null, orientation: "vertical",
          domain: { start: day(1600), end: day(1700) } },
      });
      return { chart, sparse: { start: day(1700), end: day(1800, 2) } };
    }, uneven);
    const plot = page.locator("#pool-probe .gt-viewport");
    const groups = plot.locator(".gt-surface .gt-group-label");
    const denseGroups = await groups.count();
    assert.ok(denseGroups >= 3, "the dense window starts with grouped cards");
    assert.equal(await plot.evaluate((node) => node.clientWidth), width);
    await probe.evaluate(({ chart, sparse }) => chart.setView({ ...chart.getView(), domain: sparse }));
    await nextFrame(page);
    assert.equal(await groups.count(), denseGroups, "same scale and lanes retain clusters");
    assert.equal(await plot.locator(".gt-view-pin").count(), 0);
  });
}

test("UG-6: filtered production lanes still cluster collisions", async (t) => {
  const page = await pageFor(t, { viewport: { width: 1440, height: 900 } });
  const [full, filtered] = await page.evaluate(async (chartMetrics) => {
    const { mountProductionTimeline, productionTimeline } = await import("/demo/production-timeline.mjs");
    const host = document.createElement("main");
    document.body.replaceChildren(host);
    const chart = mountProductionTimeline(host, "horizontal", { motion: { level: "off" } });
    const read = new Function(`return (${chartMetrics})`)();
    const settle = async () => { for (let frame = 0; frame < 4; frame++) await new Promise(requestAnimationFrame); };
    await settle();
    const full = read(host);
    chart.update(productionTimeline(109, true));
    await settle();
    return [full, read(host)];
  }, chartMetrics.toString());
  assert.equal(full.members, 109);
  assert.equal(filtered.members, 55);
  assert.ok(full.groups > 0, "eighteen lanes in a 620px plot still summarize");
  assert.ok(filtered.groups > 0 && filtered.groups < full.groups, `filtered groups ${filtered.groups} vs ${full.groups}`);
  assert.deepEqual(full.ranges.length, 1);
});

for (const orientation of ["horizontal", "vertical"]) {
  test(`UG-8: the sparse long-span ${orientation} history keeps the pan and zoom budgets`, async (t) => {
    const page = await pageFor(t, { viewport: { width: 1440, height: 900 }, reducedMotion: "no-preference" });
    await page.evaluate(async (orientation) => {
      const { mountSparseHistory } = await import("/demo/sparse-history.mjs");
      const host = document.createElement("main");
      host.id = "sparse-probe";
      document.body.replaceChildren(host);
      window.longTasks = [];
      new PerformanceObserver((list) => window.longTasks.push(...list.getEntries().map(({ startTime, duration }) =>
        ({ startTime, duration })))).observe({ type: "longtask" });
      window.sparse = mountSparseHistory(host, { orientation });
    }, orientation);
    await page.waitForFunction(() =>
      !document.querySelector("#sparse-probe [data-graphiti-entrance-pending]") &&
      !document.querySelector("#sparse-probe").getAnimations({ subtree: true }).length);
    const maxTask = (start, end) => page.evaluate(([start, end]) => Math.max(0, ...window.longTasks
      .filter((task) => task.startTime < end && task.startTime + task.duration > start).map(({ duration }) => duration)),
    [start, end]);
    const box = await geometry(page.locator("#sparse-probe .gt-viewport"));
    const along = orientation === "vertical" ? "y" : "x";
    const center = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
    const fitted = await page.evaluate(() => window.sparse.getView().domain);
    // The fitted overview cannot pan past the extent, so zoom in first (measured), then pan.
    const zoomStart = await page.evaluate(() => performance.now());
    await page.mouse.move(center.x, center.y);
    await page.mouse.wheel(0, -240);
    await page.waitForFunction((span) => window.sparse.getView().domain.end - window.sparse.getView().domain.start < span,
      fitted.end - fitted.start);
    await nextFrame(page);
    const zoomEnd = await page.evaluate(() => performance.now());
    const zoomTask = await maxTask(zoomStart, zoomEnd);
    await page.waitForFunction(() => !document.querySelector("#sparse-probe").getAnimations({ subtree: true }).length);
    // Zoom can sweep a card under the resting cursor; close its hover preview so the drag starts on the plot.
    await page.keyboard.press("Escape");
    await page.waitForFunction(() => !document.querySelector("#sparse-probe .gt-preview:not([hidden])"));
    const before = await page.evaluate(() => window.sparse.getView().domain);
    await page.mouse.down();
    const panStart = await page.evaluate(() => {
      let last = performance.now();
      window.panFrames = [];
      const sample = (now) => { window.panFrames.push(now - last); last = now; window.panFrame = requestAnimationFrame(sample); };
      window.panFrame = requestAnimationFrame(sample);
      return last;
    });
    for (let i = 1; i <= 18; i++) {
      const offset = 160 * i / 18;
      await page.mouse.move(center.x + (along === "x" ? offset : 0), center.y + (along === "y" ? offset : 0));
      await page.evaluate(() => new Promise(requestAnimationFrame));
    }
    const pan = await page.evaluate(() => {
      cancelAnimationFrame(window.panFrame);
      return { end: performance.now(), frames: window.panFrames.slice(1) };
    });
    await page.mouse.up();
    await page.waitForFunction(() => !document.querySelector("#sparse-probe .is-gliding"));
    await nextFrame(page);
    const settled = await page.evaluate(() => performance.now());
    assert.notDeepEqual(await page.evaluate(() => window.sparse.getView().domain), before, "dragging pans time");
    assert.ok(pan.frames.length >= 5);
    const panP95 = p95(pan.frames);
    const panTask = await maxTask(panStart, pan.end);
    const settleTask = await maxTask(pan.end, settled);
    t.diagnostic(JSON.stringify({ orientation, panP95, panTask, settleTask, zoomTask }));
    assert.ok(panP95 < 20 && panTask <= 50, `pan: ${panP95}ms p95, ${panTask}ms task`);
    assert.ok(settleTask <= 150, `pan settle: ${settleTask}ms task`);
    assert.ok(zoomTask <= 150, `wheel zoom: ${zoomTask}ms task`);
  });
}
