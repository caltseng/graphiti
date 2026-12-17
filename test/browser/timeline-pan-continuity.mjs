import assert from "node:assert/strict";
import { test } from "node:test";
import { geometry, nextFrame, pageFor } from "./timeline-helpers.mjs";

// Scenario N, content continuity while panning: every card and group the layout at rest would place in the view is
// drawn in each frame of a drag and of the glide after it, the range label follows the moving view, and the settled
// layout replaces the moving one within 100 ms without moving what is already in place.

const mount = (page, orientation) => page.evaluate(async (orientation) => {
  const { mountProductionTimeline } = await import("/demo/production-timeline.mjs");
  const host = document.createElement("main");
  host.id = "scale-probe";
  document.body.replaceChildren(host);
  window.production = mountProductionTimeline(host, orientation);
}, orientation);
const settledMotion = (page) => page.waitForFunction(() =>
  !document.querySelector("#scale-probe [data-graphiti-entrance-pending]") &&
  !document.querySelector("#scale-probe").getAnimations({ subtree: true }).length);
const setSpan = (page, years, center = 1970) => page.evaluate(({ years, center }) => {
  const start = Date.UTC(center, 0, 1) / 86_400_000 - years * 365.2425 / 2;
  window.production.setView({ ...window.production.getView(), domain: { start, end: start + years * 365.2425 } });
}, { years, center });

/**
 * Installed in the page: reads the records drawn in the view along time. Cards and groups of the painted drawing and
 * of any overscan drawing count; a group stands for its members. onScreen also accounts for cross-axis clipping.
 */
function installReader() {
  const vertical = () => document.querySelector("#scale-probe .gt-viewport").dataset.orientation === "vertical";
  const span = (rect) => vertical() ? [rect.top, rect.bottom] : [rect.left, rect.right];
  window.longTasks = [];
  new PerformanceObserver((list) => window.longTasks.push(...list.getEntries()
    .map(({ startTime, duration }) => ({ startTime, duration })))).observe({ type: "longtask" });
  // Notes when the glide ends: the moment the drawing stops moving.
  new MutationObserver(() => {
    const surface = document.querySelector("#scale-probe .gt-surface");
    const moving = Boolean(surface?.matches(".is-panning, .is-gliding"));
    if (window.panMoving && !moving) window.panEnded = performance.now();
    window.panMoving = moving;
  }).observe(document.querySelector("#scale-probe"), { subtree: true, attributes: true, attributeFilter: ["class"] });
  window.panReader = {
    view(excludeAxis = false) {
      const viewport = document.querySelector("#scale-probe .gt-viewport");
      const rect = viewport.getBoundingClientRect();
      const left = rect.left + viewport.clientLeft, top = rect.top + viewport.clientTop;
      const box = { left, top, right: left + viewport.clientWidth, bottom: top + viewport.clientHeight };
      if (excludeAxis) {
        const axis = viewport.closest(".gt-frame").querySelector(".gt-axis").getBoundingClientRect();
        if (vertical()) box.left = Math.max(box.left, axis.right);
        else box.top = Math.max(box.top, axis.bottom);
      }
      const [start, end] = span(box);
      return { start, end, box };
    },
    drawn(minimum, excludeAxis = false) {
      const { start, end, box } = this.view(excludeAxis);
      const marks = [];
      for (const node of document.querySelectorAll(
        "#scale-probe :is(.gt-labels, .gt-tile-labels) :is(.gt-node-label, .gt-group-label):not(.gt-hit)")) {
        const key = node.dataset.gtAction ?? node.dataset.gtTileAction;
        if (!key) continue;
        if (!node.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true })) continue;
        const style = getComputedStyle(node);
        if (style.visibility !== "visible" || style.display === "none" || Number(style.opacity) === 0) continue;
        // An overscan tile away from the view skips drawing its contents.
        const tile = node.closest(".gt-tile");
        if (tile && (getComputedStyle(tile).contentVisibility === "hidden" ||
            Number(getComputedStyle(tile.closest(".gt-tiles")).opacity) === 0)) continue;
        const rect = node.getBoundingClientRect();
        if (!rect.width || !rect.height) continue;
        const [a, b] = span(rect);
        if (Math.min(b, end) - Math.max(a, start) < minimum) continue;
        const [kind, payload] = JSON.parse(key);
        // Whether the reader can see it: inside the plot across lanes too.
        const clip = [Math.max(rect.left, box.left), Math.max(rect.top, box.top),
          Math.min(rect.right, box.right), Math.min(rect.bottom, box.bottom)];
        const onScreen = clip[2] > clip[0] && clip[3] > clip[1];
        const atEdge = Math.min(rect.left - box.left, rect.top - box.top,
          box.right - rect.right, box.bottom - rect.bottom) <= 2;
        marks.push({ key, ids: kind === "group" ? payload : [payload], x: rect.x, y: rect.y, along: [a, b], clip, onScreen, atEdge });
      }
      return marks;
    },
    frame() {
      const range = document.querySelector("#scale-probe .gt-range");
      const surface = document.querySelector("#scale-probe .gt-surface");
      return {
        time: performance.now(),
        moving: surface.matches(".is-panning, .is-gliding"),
        range: range.textContent,
        start: Number(range.dataset.gtStart),
        end: Number(range.dataset.gtEnd),
        view: window.production.getView().domain,
        marks: this.drawn(1),
      };
    },
  };
}

async function referenceFor(page, domain) {
  await page.evaluate((domain) => window.production.setView({ ...window.production.getView(), domain }), domain);
  await nextFrame(page);
  return page.evaluate(() => ({
    range: document.querySelector("#scale-probe .gt-range").textContent,
    // A mark only partly inside the view must still be drawn somewhere along it.
    marks: window.panReader.drawn(8),
  }));
}

for (const orientation of ["horizontal", "vertical"]) {
  test(`N / P0-06: panning keeps every placed record drawn and the range live (${orientation})`, async (t) => {
    const page = await pageFor(t, { viewport: { width: 1440, height: 900 }, reducedMotion: "no-preference" });
    // The reference mounts the same calendar without motion and lays out each sampled view at rest.
    const reference = await pageFor(t, { viewport: { width: 1440, height: 900 }, reducedMotion: "reduce" });
    await mount(page, orientation);
    await mount(reference, orientation);
    await page.evaluate(installReader);
    await reference.evaluate(installReader);
    const plot = page.locator("#scale-probe .gt-viewport");
    const along = orientation === "vertical" ? "y" : "x";
    const failures = [];
    // The extent's bounds, as the view clamps to them.
    const bounds = await reference.evaluate(() => {
      const view = window.production.getView();
      const span = view.domain.end - view.domain.start;
      window.production.setView({ ...view, domain: { start: view.domain.start - 1e7, end: view.domain.start - 1e7 + span } });
      const start = window.production.getView().domain.start;
      window.production.setView({ ...view, domain: { start: view.domain.end + 1e7 - span, end: view.domain.end + 1e7 } });
      const end = window.production.getView().domain.end;
      return { start, end };
    });
    for (const [level, years] of [["overview", 90], ["decades", 38], ["years", 12]]) {
      // Toward later dates first, as in the reported vertical drag, then back past the start.
      for (const distance of [-600, 1200]) {
        await setSpan(page, years);
        await nextFrame(page);
        await settledMotion(page);
        assert.equal(await page.locator("#scale-probe .graphiti-timeline").getAttribute("data-level"), level);
        const box = await geometry(plot);
        const origin = { x: box.x + box.width / 2, y: box.y + Math.min(box.height / 2, 300) };
        await page.mouse.move(origin.x, origin.y);
        let glideEnded;
        await page.mouse.down();
        await page.evaluate(() => {
          window.panFrames = [];
          window.panEnded = undefined;
          // Reads each frame as painted: after every animation frame callback, including the glide's, has run.
          const channel = new MessageChannel();
          channel.port1.onmessage = () => window.panFrames.push(window.panReader.frame());
          const sample = () => {
            channel.port2.postMessage(0);
            window.panSampler = requestAnimationFrame(sample);
          };
          window.panSampler = requestAnimationFrame(sample);
        });
        const steps = Math.abs(distance) / 20;
        for (let i = 1; i <= steps; i++) {
          const offset = distance * i / steps;
          await page.mouse.move(origin.x + (along === "x" ? offset : 0), origin.y + (along === "y" ? offset : 0));
          await page.evaluate(() => new Promise(requestAnimationFrame));
        }
        // Hold still, then release into the glide.
        await nextFrame(page);
        const released = await page.evaluate(() => performance.now());
        await page.mouse.up();
        await page.waitForFunction(() => !document.querySelector("#scale-probe .is-gliding"), null, { timeout: 5000 });
        await nextFrame(page);
        await nextFrame(page);
        const frames = await page.evaluate(() => {
          cancelAnimationFrame(window.panSampler);
          return { frames: window.panFrames, ended: window.panEnded };
        }).then(({ frames, ended }) => (glideEnded = ended, frames));
        const label = `${orientation} ${level} ${distance}px`;
        if (glideEnded === undefined) failures.push(`${label}: the drawing never stopped moving`);
        const moving = frames.filter((frame) => frame.moving);
        assert.ok(moving.length >= steps / 2, `${label}: sampled ${moving.length} moving frames`);
        let overlap;
        for (const { marks } of moving) {
          const visible = marks.filter(({ onScreen }) => onScreen);
          for (const [i, a] of visible.entries()) for (let j = i + 1; j < visible.length; j++) {
            const b = visible[j];
            if (Math.min(a.clip[2], b.clip[2]) - Math.max(a.clip[0], b.clip[0]) > 0.1 &&
                Math.min(a.clip[3], b.clip[3]) - Math.max(a.clip[1], b.clip[1]) > 0.1) {
              overlap ??= `${label}: ${a.key} overlaps ${b.key} while moving`;
            }
          }
        }
        if (overlap) failures.push(overlap);
        // Every sampled frame has a live range; references are laid out for a spread of them, including the last.
        const sampled = moving.filter((_, i) => i % Math.max(1, Math.floor(moving.length / 10)) === 0);
        if (sampled.at(-1) !== moving.at(-1)) sampled.push(moving.at(-1));
        for (const frame of sampled) {
          const domain = Number.isFinite(frame.start) && Number.isFinite(frame.end) ? { start: frame.start, end: frame.end } : frame.view;
          const rest = await referenceFor(reference, domain);
          if (!Number.isFinite(frame.start) || frame.range !== rest.range) {
            failures.push(`${label}: range label reads "${frame.range}" while the view shows "${rest.range}"`);
            continue;
          }
          // Past the extent the drawing stretches beyond its end without new records: the view holds at the bound.
          if (domain.start <= bounds.start || domain.end >= bounds.end) continue;
          const drawn = new Set(frame.marks.flatMap(({ ids }) => ids));
          const missing = rest.marks.filter(({ ids }) => ids.some((id) => !drawn.has(id)));
          if (missing.length) {
            failures.push(`${label} at ${rest.range}: ${missing.length} of ${rest.marks.length} placed marks not drawn ` +
              `(${missing.slice(0, 4).map(({ key }) => key).join(", ")})`);
          }
        }
        // The settled layout replaces the moving drawing within 100 ms of the glide ending, without moving what
        // is already in place.
        const last = moving.at(-1);
        const settledIndex = frames.findIndex((frame, i) => i > frames.indexOf(last) && !frame.moving &&
          frame.view.start === frame.start);
        const settled = frames[settledIndex];
        if (!settled) failures.push(`${label}: no settled frame after the glide`);
        else {
          if (settled.time - glideEnded > 100) failures.push(`${label}: settled ${Math.round(settled.time - glideEnded)}ms after the glide`);
          // P0-11: the glide and the settled layout replacing it each stay within the 50 ms task budget.
          const task = await page.evaluate(([start, end]) => Math.max(0, ...window.longTasks
            .filter((task) => task.startTime < end && task.startTime + task.duration > start)
            .map((task) => task.duration)), [released, settled.time]);
          if (task > 50) failures.push(`${label}: ${Math.round(task)}ms task between release and settle`);
          const before = new Map(last.marks.filter(({ onScreen }) => onScreen).map((mark) => [mark.key, mark]));
          const after = new Map(settled.marks.filter(({ onScreen }) => onScreen).map((mark) => [mark.key, mark]));
          for (const [key, previous] of before) {
            const mark = after.get(key);
            if (!mark) {
              if (!previous.atEdge) failures.push(`${label}: ${key} disappeared away from an edge on settle`);
              continue;
            }
            const jump = Math.hypot(mark.x - previous.x, mark.y - previous.y);
            if (jump > 2) {
              failures.push(`${label}: ${mark.key} jumped ${jump.toFixed(1)}px when the layout settled`);
            }
          }
          for (const [key, mark] of after) {
            if (!mark.atEdge && !before.has(key)) failures.push(`${label}: ${key} appeared away from an edge on settle`);
          }
        }
      }
    }
    assert.deepEqual(failures, []);
  });
}

for (const orientation of ["horizontal", "vertical"]) {
  test(`N / P0-06: later-date pans keep trail-pinned cards drawn (${orientation})`, async (t) => {
    const page = await pageFor(t, { viewport: { width: 1440, height: 900 }, reducedMotion: "no-preference" });
    await mount(page, orientation);
    await page.evaluate(installReader);
    const plot = page.locator("#scale-probe .gt-viewport");
    const vertical = orientation === "vertical";
    const failures = [];
    const cases = [["overview", 90], ["decades", 38], ["years", 12],
      vertical ? ["overview", 90, true] : ["decades", 38, true]];
    if (!vertical) cases.push(["decades", 38, true, true]);
    for (const [level, years, narrow, axisOcclusion] of cases) {
      if (narrow) await page.setViewportSize({ width: 1000, height: 720 });
      if (axisOcclusion) await page.emulateMedia({ forcedColors: "active" });
      // Leave room to get past the hand-over even at the widest span.
      await setSpan(page, years, level === "overview" ? 1920 : 1970);
      await nextFrame(page);
      await settledMotion(page);
      assert.equal(await page.locator("#scale-probe .graphiti-timeline").getAttribute("data-level"), level);
      if (axisOcclusion) {
        await plot.evaluate((node) => { node.scrollTop = 616; });
        await nextFrame(page);
      }
      const box = await geometry(plot);
      const origin = { x: box.x + box.width * (vertical ? 0.5 : 0.88), y: box.y + box.height * (vertical ? 0.88 : 0.5) };
      await page.mouse.move(origin.x, origin.y);
      await page.mouse.down();
      await page.evaluate((vertical) => {
        const viewport = document.querySelector("#scale-probe .gt-viewport");
        const range = document.querySelector("#scale-probe .gt-range");
        const atRest = window.panReader.drawn(1, true).filter(({ onScreen }) => onScreen);
        const visibleAtRest = new Set(atRest.map(({ key }) => key));
        const restCross = new Map(atRest.flatMap((mark) => mark.ids.map((id) => [id, vertical ? mark.x : mark.y])));
        const restStart = Number(range.dataset.gtStart);
        const viewLength = parseFloat(viewport.querySelector(".gt-labels").style.getPropertyValue("--gt-view-length"));
        const cards = [...viewport.querySelectorAll(".gt-labels .gt-view-pin.gt-trail-pin[data-gt-action]")]
          .filter((card) => visibleAtRest.has(card.dataset.gtAction)).map((card) => {
            const [kind, payload] = JSON.parse(card.dataset.gtAction);
            const ids = kind === "group" ? payload : [payload];
            const rect = card.getBoundingClientRect();
            // The card's own dates: the view keeps a record while its interval reaches past the view's start, an ongoing
            // one indefinitely and one with an unknown end only while its start is in view.
            const days = [...card.textContent.matchAll(/(\d{4})-(\d{2})-(\d{2})/g)]
              .map(([, y, m, d]) => Date.UTC(Number(y), Number(m) - 1, Number(d)) / 86_400_000);
            const dates = kind === "node" && days.length ?
              [days[0], card.textContent.includes("\u2192") ? Infinity : (days[1] ?? days[0]) + 1] : undefined;
            const glyph = vertical ? [rect.top, rect.bottom] : [rect.left, rect.right];
            return { card, ids, dates, glyph, cross: vertical ? [rect.left, rect.right] : [rect.top, rect.bottom] };
          });
        window.pinCoverage = { observed: 0, missing: new Set() };
        const channel = new MessageChannel();
        channel.port1.onmessage = () => {
          if (!viewport.querySelector(".is-panning, .is-gliding")) return;
          const { box } = window.panReader.view(true);
          const start = Number(range.dataset.gtStart), end = Number(range.dataset.gtEnd);
          const pixels = viewLength / (end - start);
          // Past the point where a straddling record would hand over to the later overscan drawing.
          const later = start - restStart > (end - start) / 2;
          const marks = window.panReader.drawn(1, true);
          const drawn = new Set(marks.filter(({ onScreen }) => onScreen).flatMap(({ ids }) => ids));
          const [crossStart, crossEnd] = vertical ? [box.left, box.right] : [box.top, box.bottom];
          // The plot runs the view's length inside the viewport's inset.
          const client = vertical ? [box.top, box.bottom] : [box.left, box.right];
          const inset = (client[1] - client[0] - viewLength) / 2;
          const along = [client[0] + inset, client[1] - inset];
          const moved = (restStart - start) * pixels;
          for (const { card, ids, dates, glyph, cross } of cards) {
            if (Math.min(cross[1], crossEnd) - Math.max(cross[0], crossStart) <= 0) continue;
            if (dates ? !(dates[0] < end && dates[1] > start) :
              Math.min(glyph[1] + moved, along[1]) - Math.max(glyph[0] + moved, along[0]) < 1) continue;
            const inView = ids;
            if (later) window.pinCoverage.observed++;
            // A group stays drawn while any member is; a lone card while its record is in view.
            if (inView.some((id) => drawn.has(id))) continue;
            // The collision layout for the moving view may stack it into another row out of sight, as it would at rest;
            // a card left in its own row must still clear the pinned axis.
            if (marks.some((mark) => inView.some((id) => mark.ids.includes(id) &&
                Math.abs((vertical ? mark.x : mark.y) - restCross.get(id)) > 2 && mark.along[0] >= along[0] - 2 &&
                mark.along[1] <= along[1] + 2))) continue;
            window.pinCoverage.missing.add(
              `${ids.join("+")} (straddle ${card.dataset.gtStraddle ?? "-"}, beyond ${card.dataset.gtBeyond ?? "-"})`);
          }
        };
        const sample = () => {
          channel.port2.postMessage(0);
          window.pinSampler = requestAnimationFrame(sample);
        };
        window.pinSampler = requestAnimationFrame(sample);
      }, vertical);
      const distance = (vertical ? box.height : box.width) * 0.73;
      const steps = Math.ceil(distance / 20);
      for (let i = 1; i <= steps; i++) {
        const offset = distance * i / steps;
        await page.mouse.move(origin.x - (vertical ? 0 : offset), origin.y - (vertical ? offset : 0));
        await page.evaluate(() => new Promise(requestAnimationFrame));
      }
      await page.mouse.up();
      await page.waitForFunction(() => !document.querySelector("#scale-probe .is-panning, #scale-probe .is-gliding"),
        null, { timeout: 5000 });
      const { observed, missing } = await page.evaluate(() => {
        cancelAnimationFrame(window.pinSampler);
        return { observed: window.pinCoverage.observed, missing: [...window.pinCoverage.missing] };
      });
      const label = axisOcclusion ? `${level} (scrolled beneath the pinned axis)` : narrow ? `${level} (narrow viewport)` : level;
      if (!observed) failures.push(`${label}: did not exercise the later tile hand-over with in-view pinned cards`);
      if (missing.length) failures.push(`${label}: pinned cards disappeared while still inside the view: ${missing.join(", ")}`);
    }
    assert.deepEqual(failures, []);
  });
}

test("N / P0-06: a record moved inside the view drops its overscan hand-over on reused marks", async (t) => {
  const page = await pageFor(t, { viewport: { width: 1440, height: 900 } });
  const report = await page.evaluate(async () => {
    const { mountProductionTimeline, productionTimeline, observatoryDomain } = await import("/demo/production-timeline.mjs");
    const { createTimeline } = await import("/dist/timeline.js");
    const host = document.createElement("main");
    document.body.replaceChildren(host);
    const chart = mountProductionTimeline(host, "vertical", { motion: { level: "off" } });
    const paint = async () => {
      for (let frame = 0; frame < 3; frame++) await new Promise(requestAnimationFrame);
    };
    chart.setView({ ...chart.getView(), domain: observatoryDomain(12) });
    await paint();
    // A record that starts in view and runs past its later edge keeps its in-view track across the update.
    const handedOver = "svg line[data-gt-straddle='1'][data-gt-mark^='[\"node\",']:not(.gt-overscan *)";
    const marked = host.querySelector(`.gt-surface ${handedOver}`);
    if (!marked) return { marked: false };
    const id = JSON.parse(marked.dataset.gtMark)[1];
    const fixture = productionTimeline(109);
    const result = createTimeline({ nodes: fixture.graph.nodes.map((record) => record.id === id
      ? { ...record, placement: { ...record.placement, start: { value: "1966-01-01" }, end: { kind: "known", date: { value: "1968-01-01" } } } } : record),
    edges: fixture.graph.edges }, {
      placementOf: (record) => record.placement,
      edgePlacementOf: (record) => record.placement,
      isStructural: (record) => record.phrase === "established",
      lanes: { order: fixture.lanes, of: (record) => record.lane },
    });
    if (!result.ok) throw new Error(JSON.stringify(result.diagnostics));
    chart.update(result.value);
    await paint();
    const key = JSON.stringify(["node", id]);
    const shapes = [...host.querySelectorAll(".gt-surface svg [data-gt-mark]")].filter((shape) => shape.dataset.gtMark === key);
    return { marked: true, reused: shapes.includes(marked),
      stale: shapes.filter((shape) => shape.matches("[data-gt-straddle], [data-gt-beyond]")).length };
  });
  assert.ok(report.marked, "a record runs past the painted span");
  assert.ok(report.reused, "the update reuses the record's track");
  assert.equal(report.stale, 0, JSON.stringify(report));
});