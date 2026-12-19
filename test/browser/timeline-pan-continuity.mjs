import assert from "node:assert/strict";
import { test } from "node:test";
import { geometry, nextFrame, pageFor } from "./timeline-helpers.mjs";

test("P0-04: a partial set of occupation zones keeps its lane era across zoom levels", async t => {
  const page = await pageFor(t, { viewport: { width: 1440, height: 900 } });
  await page.evaluate(async () => {
    const { mountTimeline } = await import("/dist/timeline-browser.js");
    const { createTimeline } = await import("/dist/timeline.js");
    const { states, statesOptions, statesPresentation } = await import("/demo/ww2-fixtures.mjs");
    const nodes = states.nodes.filter(n => ["zone-us", "zone-uk", "de-empire", "fr-fifth"].includes(n.id));
    const model = createTimeline({ nodes: nodes.map(n => {
      if (n.id === "zone-us") return { ...n, at: { ...n.at, start: { value: "1945" } } };
      if (n.id === "de-empire") return { ...n, at: { ...n.at, end: { kind: "known", date: { value: "1950" } } } };
      return n;
    }), edges: [] }, statesOptions);
    if (!model.ok) throw new Error(JSON.stringify(model.diagnostics));
    const host = document.createElement("main");
    host.id = "scale-probe";
    document.body.replaceChildren(host);
    window.production = mountTimeline(host, model.value, { nodeLabel: n => n.label,
      groupTitle: () => "Germany · 2 bodies", presentationData: statesPresentation });
  });
  // Six years keeps the years level while the lane has room to stack both zone cards under wider Linux fonts.
  for (const [years, level] of [[90, "overview"], [38, "decades"], [6, "years"]]) {
    await setSpan(page, years, 1945);
    await nextFrame(page);
    assert.equal(await page.evaluate(() => window.production.getLevel()), level);
    const group = page.locator(".gt-group-label[data-gt-action*='zone-us']");
    assert.equal(await group.count(), level === "years" ? 0 : 1);
    const track = page.locator('.gt-lifespan[data-gt-mark*="zone-us"]');
    const members = page.locator('line:is([data-member="zone-us"], [data-member="zone-uk"])');
    if (level === "years") {
      assert.equal(await members.count(), 2, "zoom separates the group into individual tracks");
    } else {
      assert.equal(await group.evaluate(node => node.firstChild.textContent), "Allied occupation of Germany");
      assert.match(await group.getAttribute("aria-label"), /Allied occupation of Germany.*1945 to 1949/);
      assert.equal(await track.locator(".gt-lifespan-band").count(), 1, "the cluster draws one era track");
      assert.equal(await track.locator(".gt-anchor").count(), 0, "the year-only earliest member is not an exact start");
      assert.equal(await members.count(), 0, "closed groups do not show anonymous member tracks");
    }
    const member = page.locator('.gt-duration[data-member="de-empire"]');
    assert.equal(await member.count(), 1);
    assert.ok(await member.evaluate(line => [...line.parentNode.querySelectorAll(".gt-window")].some(
      (dash) => line.getAttribute("x2") === dash.getAttribute("x1"))),
      "a separate definite lifespan ends at the start of its dashed year window");
  }
});

// Scenario N, content continuity while panning: every card and group the layout at rest would place in the view is
// drawn in each frame of a drag and of the glide after it, the range label follows the moving view, and the settled
// layout replaces the moving one within 100 ms without moving what is already in place.

const mount = (page, orientation) => page.evaluate(async (orientation) => {
  const { mountProductionTimeline, productionTimeline } = await import("/demo/production-timeline.mjs");
  const host = document.createElement("main");
  host.id = "scale-probe";
  document.body.replaceChildren(host);
  window.starts = new Map(productionTimeline().nodes.map(n => [n.record.id, n.bounds.start]));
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
        const onScreen = rect.bottom > box.top && rect.top < box.bottom && rect.right > box.left && rect.left < box.right;
        marks.push({ key, ids: kind === "group" ? payload : [payload], kind, x: rect.x, y: rect.y, onScreen });
      }
      return marks;
    },
    inspect() {
      const plot = document.querySelector("#scale-probe .gt-viewport");
      const surface = plot.querySelector(".gt-surface");
      const axis = vertical() ? "top" : "left";
      const range = document.querySelector("#scale-probe .gt-range").dataset;
      const start = Number(range.gtStart), end = Number(range.gtEnd);
      const pixels = ((vertical() ? plot.clientHeight : plot.clientWidth) - 32) / (end - start);
      const origin = surface.getBoundingClientRect()[axis] + 16;
      const cards = [];
      const errors = [];
      for (const node of surface.querySelectorAll(".gt-label:not(.gt-hit)")) {
        const [kind, value] = JSON.parse(node.dataset.gtAction);
        const ids = kind === "group" ? value : [value];
        const first = Math.min(...ids.map(id => window.starts.get(id)));
        const rect = node.getBoundingClientRect();
        if (!surface.matches(".is-panning, .is-gliding")) {
          const box = plot.getBoundingClientRect();
          const offscreen = vertical() ? rect.bottom <= box.top || rect.top >= box.bottom
            : rect.right <= box.left || rect.left >= box.right;
          if (offscreen && node.tabIndex >= 0) errors.push(`offscreen tab stop: ${node.textContent}`);
        }
        if (!(Math.abs(rect[axis] - origin - (first - start) * pixels) <= 2)) errors.push(`date: ${node.textContent}`);
        if (cards.some(b => b.left < rect.right && rect.left < b.right && b.top < rect.bottom && rect.top < b.bottom))
          errors.push(`overlap: ${node.textContent}`);
        cards.push(rect);
        if (kind === "group") {
          const name = node.firstChild.textContent.trim();
          const lane = node.closest(".gt-lane").querySelector(".gt-lane-title").textContent;
          if (!name || name === lane || /^\d+\b/.test(name) || /^\W*\d+\b/.test(name.replace(lane, "")))
            errors.push(`meaningless group: ${name}`);
        }
        if (/\d{4}-\d\d-\d\d|to ongoing|to an unknown end/.test(node.textContent)) errors.push(node.textContent);
      }
      const positions = [...surface.querySelectorAll(
        ".gt-label, .gt-edge-label, .gt-wire-stub, .gt-period-label, .gt-event-label, .gt-anchor, .gt-duration, .gt-route, .gt-route-source, .gt-event-point"
      )].filter(node => node.getClientRects().length).map(node => {
        const rect = node.getBoundingClientRect();
        return [rect.x, rect.y];
      });
      return { errors, positions, start, pixels, count: cards.length };
    },
    frame() {
      const range = document.querySelector("#scale-probe .gt-range");
      const surface = document.querySelector("#scale-probe .gt-surface");
      return {
        inspection: this.inspect(), time: performance.now(),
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
        const initial = await page.evaluate(() => window.panReader.inspect());
        assert.ok(initial.count > 0);
        assert.deepEqual(initial.errors, []);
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
        for (const { inspection } of frames) {
          if (inspection.start <= bounds.start || inspection.start + years * 365.2425 >= bounds.end) continue;
          const delta = (initial.start - inspection.start) * initial.pixels;
          const changed = inspection.positions.findIndex(([x, y], i) => {
            const prior = initial.positions[i];
            return !prior || Math.hypot(x - prior[0] - (along === "x" ? delta : 0),
              y - prior[1] - (along === "y" ? delta : 0)) > 2;
          });
          if (inspection.errors.length || changed !== -1 || inspection.positions.length !== initial.positions.length) {
            failures.push(`${label}: ${inspection.errors[0] ?? `moving element ${changed} drifted or changed visibility`}`);
            break;
          }
        }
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
          const after = settled.marks.filter(m => m.onScreen);
          if (before.size !== after.length || after.some(m => !before.has(m.key))) failures.push(`${label}: cards changed at settle`);
          for (const mark of settled.marks) {
            const previous = before.get(mark.key);
            if (!previous || !mark.onScreen) continue;
            const jump = Math.hypot(mark.x - previous.x, mark.y - previous.y);
            if (jump > 2) {
              failures.push(`${label}: ${mark.key} jumped ${jump.toFixed(1)}px when the layout settled`);
              break;
            }
          }
        }
      }
    }
    assert.deepEqual(failures, []);
  });
}
