import assert from "node:assert/strict";
import { join } from "node:path";
import { test } from "node:test";
import { assertCitations } from "./citations-helpers.mjs";
import { dayAt, focusedMark, geometry, labelOverlaps, nextFrame, pageFor, span, viewOf } from "./timeline-helpers.mjs";

test("A: split and merger origins stay named and joined at Fit and detail on desktop and phone", async (t) => {
  const page = await pageFor(t, {}, { launch: { ignoreDefaultArgs: ["--hide-scrollbars"] } });
  for (const [width, height, orientation] of [[1440, 900, "horizontal"], [320, 844, "vertical"]]) {
    await page.setViewportSize({ width, height });
    await page.evaluate(async (orientation) => {
      window.probe?.destroy();
      document.querySelector("#branch-probe")?.remove();
      const { createTimeline, resetTimelineView } = await import("/dist/timeline.js");
      const { mountTimeline } = await import("/dist/timeline-browser.js");
      const { stationLog, timelineOptions } = await import("/demo/fixtures.mjs");
      const ids = new Set(["shoal", "east", "west", "atlas", "last"]);
      const nodes = stationLog.nodes.filter(n => ids.has(n.id));
      const model = createTimeline({
        nodes: [...nodes, { id: "archive", label: "Archive catalogued", kind: "event",
          at: { kind: "point", date: { value: "1990-02-12" } } }],
        edges: [...stationLog.edges.filter(e => ids.has(e.source) && ids.has(e.target)),
          { id: "archive-story", source: "archive", target: "last", kind: "succession" }],
      }, {
        ...timelineOptions,
        isStructural: () => true,
        lanes: { order: [...ids], of: node => node.id === "archive" ? "last" : node.id },
      });
      if (!model.ok) throw new Error(JSON.stringify(model.diagnostics));
      const host = document.createElement("div");
      host.id = "branch-probe";
      document.body.replaceChildren(host);
      const initialView = { ...resetTimelineView(model.value), orientation };
      window.probe = mountTimeline(host, model.value, {
        nodeLabel: n => n.label, initialView, presentationData: {}, density: "compact",
        maxPlotHeight: 800, motion: { level: "off" },
      });
    }, orientation);
    const root = page.locator("#branch-probe");
    const regularColors = new Map();
    for (const detail of [false, true]) {
      if (detail) {
        if (orientation === "horizontal") {
          await root.locator('.gt-node-label[data-gt-action=\'["node","last"]\']').click();
        }
        await page.evaluate(orientation => window.probe.setView({
          ...window.probe.getView(), orientation,
          domain: { start: Date.UTC(1906, 0, 1) / 86400000, end: Date.UTC(1961, 0, 1) / 86400000 },
        }), orientation);
      }
      await nextFrame(page);
      const inspect = () => root.evaluate((host, orientation) => {
        const vertical = orientation === "vertical", time = vertical ? "y" : "x", cross = vertical ? "x" : "y";
        const scroller = host.querySelector(".gt-viewport");
        const viewport = scroller.getBoundingClientRect();
        const axis = host.querySelector(".gt-axis").getBoundingClientRect();
        const names = [...host.querySelectorAll(".gt-labels .gt-route-origin-name")];
        const cards = [...host.querySelectorAll(".gt-labels :is(.gt-label, .gt-lifespan-name, .gt-lane-title, .gt-edge-label)")];
        const relations = [["east-split", "shoal", "Shoal Observatory"], ["west-split", "shoal", "Shoal Observatory"],
          ["east-merge", "east", "East Beacon Lab"], ["west-merge", "west", "West Tide Station"]];
        const overlaps = (a, b) => a.left + .5 < b.right && b.left + .5 < a.right &&
          a.top + .5 < b.bottom && b.top + .5 < a.bottom;
        const num = (el, attribute) => Number(el?.getAttribute(attribute));
        const geometry = relations.map(([id, source, text]) => {
          const mark = host.querySelector(`.gt-detail-terminals [data-route-ids='["${id}"]']`);
          const dot = mark?.querySelector(".gt-route-source");
          const emphasis = mark?.querySelector(".gt-route-origin-rail");
          const route = host.querySelector(`.gt-calendar-wires [data-route-ids='["${id}"]'] path.gt-structural[d*=" C "]`);
          const lifespan = host.querySelector(`.gt-lifespan line[data-member="${source}"]`);
          if (!dot || !lifespan || !emphasis) return { id };
          const at = num(dot, `c${time}`);
          const markBox = dot.getBoundingClientRect();
          const x = markBox.x + markBox.width / 2, y = markBox.y + markBox.height / 2;
          const label = names.find(n => {
            const b = n.getBoundingClientRect();
            return n.textContent === text && b.left >= (vertical ? axis.right : viewport.left) - .5 &&
              b.top >= (vertical ? viewport.top : axis.bottom) - .5 && b.right <= viewport.right + .5 &&
              b.bottom <= viewport.bottom + .5 &&
              Math.hypot(Math.max(b.left - x, 0, x - b.right), Math.max(b.top - y, 0, y - b.bottom)) <= 56;
          });
          return { id, namedNear: !!label, sourceRail: num(dot, `c${cross}`) === num(lifespan, `${cross}1`),
            before: num(emphasis, `${time}1`) < at && num(emphasis, `${time}2`) === at,
            ...(label ? {} : { dot: [x, y], names: names.filter(n => n.textContent === text)
              .map(n => n.getBoundingClientRect().toJSON()), viewport: viewport.toJSON(), axis: axis.toJSON() }),
            continues: num(lifespan, `${time}2`) > at, scrollTo: scroller.scrollLeft + x - (viewport.left + viewport.width / 2),
            quiet: mark.dataset.story === "quiet", ...(route && (() => {
              const length = route.getTotalLength();
              const p = route.getPointAtLength(0), q = route.getPointAtLength(length), mid = route.getPointAtLength(length / 2);
              return { attached: Math.abs(p[time] - at) < .1 && Math.abs(p[cross] - num(dot, `c${cross}`)) < .1,
                sourceCross: p[cross], end: [q.x, q.y], bow: mid[time] - (p[time] + q[time]) / 2,
                stroke: parseFloat(getComputedStyle(route).strokeWidth), color: getComputedStyle(route).stroke,
                dotColor: getComputedStyle(dot).fill, railColor: getComputedStyle(emphasis).stroke };
            })()) };
        });
        const collisions = names.flatMap(name => cards.filter(card => overlaps(name.getBoundingClientRect(),
          card.getBoundingClientRect())).map(card => [name.textContent, card.textContent]));
        return { geometry, collisions };
      }, orientation);
      const result = await inspect();
      assert.deepEqual(result.collisions, [], `${width}px, detail=${detail}`);
      for (let [i, branch] of result.geometry.entries()) {
        if (orientation === "vertical" && !branch.namedNear && branch.scrollTo !== undefined) {
          await root.locator(".gt-viewport").evaluate((v, left) => v.scrollLeft = left, branch.scrollTo);
          await nextFrame(page);
          const scrolled = await inspect();
          assert.deepEqual(scrolled.collisions, [], `${width}px, detail=${detail}, scrolled to ${branch.id}`);
          branch = scrolled.geometry[i];
        }
        assert.ok(branch.namedNear && branch.sourceRail && branch.before,
          `${width}px, detail=${detail}: ${JSON.stringify(branch)}`);
        if (branch.stroke !== undefined || orientation === "horizontal") {
          assert.ok(branch.attached && branch.stroke >= 2.5, branch.id);
        } else {
          const to = root.locator(`.gt-wire-stub[data-gt-action*="${branch.id}"]`).filter({ hasText: /^To / });
          assert.ok(await to.count(), `${branch.id} names the continuation when both lanes cannot fit`);
        }
        if (branch.id.endsWith("-split")) assert.ok(branch.continues, branch.id);
        if (orientation === "horizontal") {
          if (!detail) regularColors.set(branch.id, branch.color);
          else {
            assert.ok(branch.quiet, "exercise a quiet route outside the selected story");
            assert.notEqual(branch.color, regularColors.get(branch.id), "a quiet branch stays distinct from other routes");
            assert.equal(branch.dotColor, branch.color, "the junction uses the same quiet color");
            assert.equal(branch.railColor, branch.color, "the emphasized rail uses the same quiet color");
          }
        }
      }
      const [east, west] = result.geometry.slice(2);
      if (east.end && west.end) {
        assert.notEqual(east.sourceCross, west.sourceCross, "distinct merger inputs");
        assert.deepEqual(east.end, west.end, "both predecessor routes reach the same record");
        assert.ok(Math.abs(east.bow - west.bow) > 2, "merger paths fan in without sharing a stroke");
      } else {
        assert.equal(orientation, "vertical");
        const scrollToMerger = () => root.locator('.gt-node-label[data-gt-action=\'["node","atlas"]\']').evaluate(card => {
          const v = card.closest(".gt-viewport");
          const b = card.getBoundingClientRect(), clip = v.getBoundingClientRect();
          v.scrollLeft += b.left + b.width / 2 - clip.left - clip.width / 2;
        });
        const assertMergerTips = async (context) => {
          for (const [path, name] of [[east, "East Beacon Lab"], [west, "West Tide Station"]]) {
            if (path.end) continue;
            const tips = root.locator(`.gt-labels .gt-wire-stub[data-gt-action*="${path.id}"]`);
            const from = tips.filter({ hasText: `From ${name}` });
            assert.ok(await from.isVisible(), `${context}: ${name} is named at the merger while its lane is offscreen`);
            assert.equal(await tips.filter({ hasText: /^To Atlas Field Program$/ }).count(), 0,
              "never nudge the hidden source tip onto the merger");
            assert.ok(await from.evaluate(el => {
              const b = el.getBoundingClientRect(), v = el.closest(".gt-viewport").getBoundingClientRect();
              const axis = el.closest(".graphiti-timeline").querySelector(".gt-axis").getBoundingClientRect();
              const clear = [...el.closest(".gt-labels").querySelectorAll(
                ":is(.gt-label, .gt-lifespan-name, .gt-route-origin-name, .gt-edge-label)")].every(other => {
                if (other === el) return true;
                const a = other.getBoundingClientRect();
                return !a.width || !a.height || a.left + .5 >= b.right || b.left + .5 >= a.right ||
                  a.top + .5 >= b.bottom || b.top + .5 >= a.bottom;
              });
              return clear && b.left >= axis.right - .5 && b.right <= v.right && b.top >= v.top && b.bottom <= v.bottom;
            }), `${context}: ${name} stays inside both visible axes without covering other labels`);
          }
        };
        await scrollToMerger();
        await nextFrame(page);
        await assertMergerTips(detail ? "detail" : "Fit");
        if (detail) {
          const from = root.locator('.gt-labels .gt-wire-stub[data-gt-action*="east-merge"]').filter({ hasText: /^From / });
          const viewport = root.locator(".gt-viewport");
          await from.evaluate(button => button.focus({ preventScroll: true }));
          await viewport.evaluate(v => v.scrollLeft = 0);
          await nextFrame(page);
          assert.ok(await viewport.evaluate(v => document.activeElement === v && v.scrollLeft === 0),
            "a clipped focused tip hands focus to the chart without undoing the scroll");
          await page.evaluate(() => window.probe.setView({ ...window.probe.getView(), domain: {
            start: Date.parse("1952-08-29") / 86400000, end: Date.parse("1961-01-01") / 86400000,
          } }));
          await nextFrame(page);
          await scrollToMerger();
          await nextFrame(page);
          await assertMergerTips("detail with the merger at the leading time edge");
          const westTip = root.locator('.gt-labels .gt-wire-stub[data-gt-action*="west-merge"]').filter({ hasText: /^From / });
          const revealHeight = height => viewport.evaluate((v, height) => {
            let spacer = document.querySelector("#branch-spacer");
            if (!spacer) {
              spacer = document.createElement("div");
              spacer.id = "branch-spacer";
              spacer.style.height = `${innerHeight}px`;
              document.body.style.overflowAnchor = "none";
              v.closest("#branch-probe").before(spacer);
            }
            window.scrollTo(0, scrollY + v.getBoundingClientRect().top - (innerHeight - height));
          }, height);
          const laneScroll = await viewport.evaluate(v => v.scrollLeft);
          await revealHeight(650);
          await nextFrame(page);
          await westTip.evaluate(button => button.focus({ preventScroll: true }));
          await revealHeight(8);
          await nextFrame(page);
          assert.equal(await westTip.evaluateAll(tips => tips.filter(tip => tip.tabIndex >= 0).length), 0,
            "a continuation that cannot fit even after shortening leaves the tab order");
          assert.ok(await viewport.evaluate((v, left) => document.activeElement === v && v.scrollLeft === left, laneScroll),
            "clipping the focused continuation hands focus to the chart without jumping lanes");
          await revealHeight(650);
          await nextFrame(page);
          assert.ok(await westTip.isVisible(), "the same merger continuation returns when it fits");
        }
      }
      if (detail && orientation === "horizontal") {
        await page.evaluate(() => window.probe.setView({ ...window.probe.getView(), domain: {
          start: Date.parse("1910-02-09") / 86400000, end: Date.parse("1961-01-01") / 86400000,
        } }));
        await nextFrame(page);
        const clipped = (await inspect()).geometry[0];
        assert.ok(clipped.namedNear && clipped.sourceRail, `a split at the leading time edge stays named: ${JSON.stringify(clipped)}`);
      }
    }
  }
});

async function mountDenseJunctions(page, orientation, surveyCount, yearPrecision = false) {
  return page.evaluate(async ({ orientation, surveyCount, yearPrecision }) => {
    window.probe?.destroy();
    const { createTimeline, resetTimelineView } = await import("/dist/timeline.js");
    const { mountTimeline } = await import("/dist/timeline-browser.js");
    const date = value => ({ value: yearPrecision ? value.slice(0, 4) : value });
    const exact = value => ({ kind: "point", date: date(value) });
    const station = (id, label, lane, start, end, short) => ({
      id, label, lane, short, kind: "station", at: { kind: "interval", start: date(start),
        end: end ? { kind: "known", date: date(end) } : { kind: "ongoing" } },
    });
    const edge = (id, source, target, kind, at) => ({ id, source, target, kind, at: exact(at) });
    const first = "1958-05-28", split = "1973-12-04", later = "1983-06-10";
    const lanes = ["north", "west", "harbor", "bay", "sound", "coast", "archive"];
    const nodes = [
      station("north", "Northern Federation of Independent Coastal Observatories and Survey Stations", "north", "1910", first, "North Federation"),
      station("west", "Western Association of Historical Marine Monitoring and Research Laboratories", "west", "1922", first, "West Association"),
      station("harbor", "Harbor Observatory Network", "harbor", first, later),
      station("bay", "Bay Interregional Federation for Ocean Safety and Tidal Survey Coordination", "bay", "1940", later, "Bay Federation"),
      station("annex", "Harbor Annex", "sound", split),
      station("union", "Union of Sound Stations", "coast", later),
    ];
    const edges = [
      edge("north-merge", "north", "harbor", "merge", first),
      edge("west-merge", "west", "harbor", "merge", first),
      edge("harbor-split", "harbor", "annex", "split", split),
      edge("harbor-merge", "harbor", "union", "merge", later),
      edge("bay-merge", "bay", "union", "merge", later),
    ];
    const surveyDates = surveyCount === undefined ? ["1956-01-01", "1959-02-12", "1971-02-12", "1974-02-12",
      "1981-02-12", "1984-02-12", "2000-02-12"] : Array.from({ length: surveyCount }, (_, i) =>
      new Date(Date.UTC(1954, 0, 1 + i * 78)).toISOString().slice(0, 10));
    for (const [laneIndex, lane] of lanes.entries()) {
      for (const [i, at] of surveyDates.entries()) {
        const id = `${lane}-${i}`;
        const next = `${lanes[(laneIndex + 1) % lanes.length]}-${i}`;
        nodes.push({ id, lane, label: `Station ${lane} ledger ${i + 1}`, kind: "event", at: exact(at) });
        edges.push(edge(`survey-${id}`, id, next, "survey", at));
      }
    }
    const model = createTimeline({ nodes, edges }, {
      placementOf: n => n.at, edgePlacementOf: e => e.at, isStructural: e => e.kind !== "survey",
      lanes: { order: lanes, of: n => n.lane },
    });
    if (!model.ok) throw new Error(JSON.stringify(model.diagnostics));
    const host = document.createElement("main");
    document.body.replaceChildren(host);
    window.probe = mountTimeline(host, model.value, {
      initialView: { ...resetTimelineView(model.value), orientation }, nodeLabel: n => n.label,
      presentationData: { shortLabel: n => n.short }, density: "compact", motion: { level: "off" },
    });
    return Object.fromEntries(edges.filter(e => e.kind !== "survey").map(e =>
      [e.id, nodes.find(n => n.id === e.source).label]));
  }, { orientation, surveyCount, yearPrecision });
}

test("A: scrolling dense junctions keeps unrelated caption leaders in place", async (t) => {
  const page = await pageFor(t, { viewport: { width: 320, height: 640 } },
    { launch: { ignoreDefaultArgs: ["--hide-scrollbars"] } });
  await mountDenseJunctions(page, "vertical", 160);
  const plot = page.locator(".gt-viewport");
  await plot.locator(".gt-detail-terminals [data-branch-route] .gt-route-source").first().waitFor({ state: "attached" });
  const samples = await plot.evaluate(viewport => {
    const leaders = () => [...viewport.querySelectorAll(".gt-calendar-wires .gt-calendar-route:not([data-branch-route]) .gt-leader")];
    viewport.scrollLeft = 213;
    viewport.dispatchEvent(new Event("scroll"));
    return Array.from({ length: 12 }, (_, i) => {
      const before = new Set(leaders());
      viewport.scrollLeft = 214 + i;
      const start = performance.now();
      viewport.dispatchEvent(new Event("scroll"));
      const ms = performance.now() - start;
      const after = leaders();
      return { ms, added: after.filter(node => !before.has(node)).length, retained: after.filter(node => before.has(node)).length };
    });
  });
  if (process.env.GRAPHITI_JUNCTION_SCROLL_TIMINGS) t.diagnostic(JSON.stringify(samples));
  assert.ok(samples.every(({ retained, added }) => retained > 10 && added < retained),
    `small lane scrolls must not recreate most unrelated leaders: ${JSON.stringify(samples)}`);
});

async function expectNamedIncomingMergerTips(t, hasTouch, yearPrecision = false, detail = true) {
  const page = await pageFor(t, { viewport: { width: 320, height: yearPrecision ? 844 : 640 }, hasTouch, isMobile: hasTouch },
    { launch: { ignoreDefaultArgs: ["--hide-scrollbars"] } });
  if (hasTouch) assert.ok(await page.evaluate(() => matchMedia("(pointer: coarse)").matches));
  const plot = page.locator(".gt-viewport");
  for (const [variant, typography] of [
    ["default cards", ""],
    ["taller cards", "line-height: 1.45"],
    // Keep the cards wide on Windows and Ubuntu without relying on Verdana being installed.
    ["wider card text", "line-height: 1.45; font-family: Arial, Liberation Sans, sans-serif; letter-spacing: .09em"],
    ["separate gaps", "font-family: Arial, sans-serif; font-size: 14px; line-height: 1.4"],
    ["narrow gaps", "font-family: Arial, sans-serif; line-height: 1.36"],
  ]) {
    if (hasTouch && variant !== "narrow gaps") continue;
    if (yearPrecision && variant !== "narrow gaps") continue;
    const style = typography && await page.addStyleTag({
      content: `.graphiti-timeline[data-density="compact"] .gt-label { ${typography} }`,
    });
    const names = await mountDenseJunctions(page, "vertical", undefined, yearPrecision);
    if (detail) await page.evaluate(() => window.probe.setView({ ...window.probe.getView(), domain: {
      start: Date.parse("1954-01-01") / 86400000, end: Date.parse("1990-01-01") / 86400000,
    } }));
    const offsets = hasTouch ? [428, 432, 436] : variant === "wider card text" ? [432, 440] : [432];
    for (const [scroll, inputs] of [[136, ["north-merge", "west-merge"]],
      ...offsets.map(left => [left, ["harbor-merge", "bay-merge"]])]) {
      await plot.evaluate((viewport, left) => { viewport.scrollLeft = left; }, scroll);
      await nextFrame(page);
      // Card metrics shift lane boundaries. Keep both destinations in view but clip both source dots.
      const shift = await plot.evaluate((viewport, ids) => {
        const axis = viewport.closest(".graphiti-timeline").querySelector(".gt-axis").getBoundingClientRect();
        const right = Math.min(innerWidth, viewport.getBoundingClientRect().left + viewport.clientLeft + viewport.clientWidth);
        return Math.max(0, ...ids.map(id => {
          const dot = viewport.querySelector(`.gt-detail-terminals [data-route-ids='["${id}"]'] :is(.gt-route-source, .gt-route-origin-window)`);
          const wire = viewport.querySelector(`.gt-calendar-wires [data-route-ids='["${id}"]']`);
          const curve = wire?.querySelector('.gt-route[d*=" C "]');
          const incoming = [...wire?.querySelectorAll('.gt-route[d*=" L "]') ?? []].find(path =>
            path.getPointAtLength(0).x > path.getPointAtLength(path.getTotalLength()).x);
          if (!dot || !curve && !incoming) throw new Error(`Missing dated route geometry: ${id}`);
          const target = curve ? curve.getPointAtLength(curve.getTotalLength()) : incoming.getPointAtLength(0);
          const targetX = target.matrixTransform(wire.getScreenCTM()).x;
          return Math.ceil(Math.max(dot.getBoundingClientRect().right - axis.right + 1, targetX - right + 2));
        }));
      }, inputs);
      if (shift) {
        await plot.evaluate((viewport, amount) => { viewport.scrollLeft += amount; }, shift);
        await nextFrame(page);
      }
      const failures = await plot.evaluate((viewport, { expected, hasTouch }) => {
        const bounds = viewport.getBoundingClientRect();
        const axis = viewport.closest(".graphiti-timeline").querySelector(".gt-axis").getBoundingClientRect();
        const top = bounds.top + viewport.clientTop;
        const right = Math.min(innerWidth, bounds.left + viewport.clientLeft + viewport.clientWidth);
        const bottom = Math.min(innerHeight, top + viewport.clientHeight);
        const tips = [...viewport.querySelectorAll(".gt-wire-stub")];
        const obstacles = [...viewport.querySelectorAll(".gt-labels :is(.gt-label, .gt-lane-title, " +
          ".gt-lifespan-name:not(.gt-lifespan-hit), .gt-route-origin-name, .gt-edge-label)")];
        const point = (line, x, y) => new DOMPoint(line[x].baseVal.value, line[y].baseVal.value)
          .matrixTransform(line.getScreenCTM());
        const inPlot = ({ x, y }) => x >= axis.right && y >= top && x <= right && y <= bottom;
        const text = document.createElement("canvas").getContext("2d");
        return expected.flatMap(({ id, name }) => {
          const dot = viewport.querySelector(`.gt-detail-terminals [data-route-ids='["${id}"]'] :is(.gt-route-source, .gt-route-origin-window)`);
          const wire = viewport.querySelector(`.gt-calendar-wires [data-route-ids='["${id}"]']`);
          const stub = [...wire.querySelectorAll('.gt-route[d*=" L "]')].find(path =>
            path.getBoundingClientRect().width > 0 &&
            path.getPointAtLength(0).x > path.getPointAtLength(path.getTotalLength()).x);
          const source = dot?.getBoundingClientRect();
          const start = stub?.getPointAtLength(0).matrixTransform(stub.getScreenCTM());
          const end = stub?.getPointAtLength(stub.getTotalLength()).matrixTransform(stub.getScreenCTM());
          if (!source || source.right >= axis.right || !start || !end || !inPlot(start) || !inPlot(end)) {
            return [{ id, setup: "Expected a clipped source and a visible incoming stub", start, end, source,
              plot: { left: axis.right, right, top, bottom } }];
          }
          const tip = tips.find(tip => tip.dataset.gtAction === JSON.stringify(["stub", [id, "From"]]));
          const caption = !tip && obstacles.find(other =>
            other.matches(".gt-route-origin-name") && other.title === `From ${name}`);
          const label = tip || caption;
          if (!label || tip && (tip.title !== `From ${name}` || !/^From[ \n]/.test(tip.textContent) ||
            !tip.getAttribute("aria-label")?.startsWith(`Reveal ${name}.`) || tip.tabIndex !== 0) ||
            caption && !caption.textContent.startsWith(name.slice(0, 2))) {
            return [{ id, name, tip: tip?.outerHTML, start: { x: start.x, y: start.y }, end: { x: end.x, y: end.y } }];
          }
          const style = getComputedStyle(label);
          text.font = `${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
          const contentWidth = label.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
          const lines = label.textContent.split("\n");
          const nameLine = lines.at(-1);
          const minimumText = nameLine.slice(0, tip && lines.length === 1 ? 7 : 2) + "\u2026";
          const contentHeight = label.clientHeight - parseFloat(style.paddingTop) - parseFloat(style.paddingBottom);
          const nameFits = !label.classList.contains("gt-junction-compact") ||
            (Math.max(...lines.slice(0, -1).map(line => text.measureText(line).width),
              Math.min(text.measureText(minimumText).width, text.measureText(nameLine).width)) <= contentWidth + 1 &&
             lines.length * parseFloat(style.lineHeight) <= contentHeight + 1);
          const rect = label.getBoundingClientRect();
          const touchTargetFits = !hasTouch || !tip || rect.width >= 44 && rect.height >= 44;
          const labelInPlot = rect.width > 0 && rect.height > 0 && rect.left >= axis.right - .5 && rect.top >= top - .5 &&
            rect.right <= right + .5 && rect.bottom <= bottom + .5;
          const collision = obstacles.find(other => {
            if (other === label) return false;
            const b = other.getBoundingClientRect();
            return b.width && b.height && rect.left + .5 < b.right && b.left + .5 < rect.right &&
              rect.top + .5 < b.bottom && b.top + .5 < rect.bottom;
          });
          const linked = [...wire.querySelectorAll("line.gt-leader")].some(line => {
            const a = point(line, "x1", "y1"), b = point(line, "x2", "y2");
            return Math.hypot(a.x - end.x, a.y - end.y) <= 1 && Math.hypot(b.x - a.x, b.y - a.y) <= 128.5 &&
              b.x >= rect.left - 1 && b.x <= rect.right + 1 && b.y >= rect.top - 1 && b.y <= rect.bottom + 1;
          });
          return labelInPlot && touchTargetFits && nameFits && !collision && linked ? [] :
            [{ id, labelInPlot, touchTargetFits, nameFits, collision: collision?.textContent, linked }];
        });
      }, { expected: inputs.map(id => ({ id, name: names[id] })), hasTouch });
      if (hasTouch && scroll === offsets[0]) {
        const view = await viewOf(page);
        const toggle = page.getByRole("button", { name: "Key and lists", exact: true });
        const lists = page.getByRole("dialog", { name: "Key and lists" });
        for (const source of ["harbor", "bay"]) {
          const id = `${source}-merge`;
          await toggle.tap();
          const reveal = lists.locator(`.gt-transition:has([data-gt-action='["edge","${id}"]'])`)
            .getByRole("button", { name: `Show ${names[id]} on chart`, exact: true, includeHidden: true });
          // Fit can already show the source card; its reveal action is then intentionally hidden.
          if (!detail && await reveal.count() === 1 && await reveal.evaluate(button => button.hidden)) {
            assert.ok(await plot.evaluate((viewport, id) => {
              const card = viewport.querySelector(`.gt-node-label[data-gt-action='["node","${id}"]']`);
              const box = card?.getBoundingClientRect(), bounds = viewport.getBoundingClientRect();
              const axis = viewport.closest(".graphiti-timeline").querySelector(".gt-axis").getBoundingClientRect();
              return box && box.right > axis.right && box.left < bounds.right &&
                box.bottom > bounds.top && box.top < bounds.bottom;
            }, id.replace(/-merge$/, "")), `Already-visible source stays reachable for ${names[id]}`);
            assert.match(await lists.locator(`.gt-transition:has([data-gt-action='["edge","${id}"]'])`).innerText(),
              new RegExp(names[id]));
            await lists.getByRole("button", { name: "Close key and lists" }).tap();
            continue;
          }
          const rect = await reveal.boundingBox({ timeout: 5000 });
          assert.ok(rect?.width >= 44 && rect.height >= 44, `Touch reveal stays reachable for ${names[id]}`);
          await reveal.tap();
          await nextFrame(page);
          assert.deepEqual((await viewOf(page)).selection, { kind: "node", id: source });
          const shown = await plot.evaluate((viewport, source) => {
            const axis = viewport.closest(".graphiti-timeline").querySelector(".gt-axis").getBoundingClientRect();
            const bounds = viewport.getBoundingClientRect();
            const far = Math.min(innerWidth, bounds.left + viewport.clientLeft + viewport.clientWidth);
            return [...viewport.querySelectorAll(".gt-labels [data-gt-action]")].some(label => {
              const [kind, target] = JSON.parse(label.dataset.gtAction);
              if (!(kind === "node" && target === source || kind === "group" && target.includes(source))) return false;
              const { left, top, right, bottom } = label.getBoundingClientRect();
              return right > axis.right && left < far && bottom > bounds.top && top < Math.min(innerHeight, bounds.bottom);
            });
          }, source);
          assert.ok(shown, `Tapping the list action brings ${names[id]} into the plot`);
          if (await lists.isVisible()) await lists.getByRole("button", { name: "Close key and lists" }).tap();
          await page.evaluate(view => window.probe.setView(view), view);
          await nextFrame(page);
          await plot.evaluate((viewport, left) => { viewport.scrollLeft = left; }, scroll + shift);
          await nextFrame(page);
        }
      }
      assert.deepEqual(failures, [], `${variant} at lane scroll ${scroll + shift}`);
      if (process.env.GRAPHITI_TIMELINE_SCREENSHOTS && scroll >= 432 &&
        (variant === "taller cards" || variant === "wider card text")) {
        const filename = scroll === 440 ? "junctions-320-merger-detail-wrapped.png" :
          variant === "wider card text" ? "junctions-320-merger-detail-wide-cards.png" : "junctions-320-merger-detail.png";
        await page.screenshot({ path: join(process.env.GRAPHITI_TIMELINE_SCREENSHOTS, filename) });
      }
    }
    if (variant === "wider card text") {
      const harbor = plot.locator(`.gt-wire-stub[data-gt-action='["stub",["harbor-merge","From"]]']`);
      await harbor.evaluate(button => button.focus({ preventScroll: true }));
      await page.keyboard.press("Enter");
      await nextFrame(page);
      const [kind, target] = JSON.parse(await focusedMark(page, "main"));
      assert.ok(kind === "node" && target === "harbor" || kind === "group" && target.includes("harbor"),
        "Enter reveals Harbor's card or the group that contains it");
    }
    if (style) await style.evaluate(node => node.remove());
  }
}

test("A: both incoming merger tips stay named and reachable in clipped phone detail", async (t) => {
  await expectNamedIncomingMergerTips(t, false);
});

test("A: both incoming merger tips stay named and reachable on a touch phone", async (t) => {
  await expectNamedIncomingMergerTips(t, true);
});

for (const detail of [false, true]) {
  test(`A: year-precision incoming merger names survive touch fallback at ${detail ? "detail" : "Fit"}`, async (t) => {
    await expectNamedIncomingMergerTips(t, true, true, detail);
  });
}

for (const curated of [false, true]) test(`A: dense phone year junctions keep one named rail per source in calendar and ancestry${curated ? " with curated headlines" : ""}`, async (t) => {
  const page = await pageFor(t, { hasTouch: true, isMobile: true },
    { launch: { ignoreDefaultArgs: ["--hide-scrollbars"] } });
  const failures = [];
  const layouts = [[320, 844, "vertical"], [390, 844, "vertical"], [844, 390, "horizontal"]];
  if (curated) layouts.push([844, 390, "horizontal", "split"], [844, 390, "horizontal", "succession"],
    [844, 390, "horizontal", "split", "window"], [844, 390, "horizontal", "succession", "ancestor"],
    [844, 390, "horizontal", "split", "both"], [844, 390, "horizontal", "split", "resize"],
    [844, 390, "horizontal", "split", "source-only"], [844, 390, "horizontal", "split", "target-only"],
    [844, 390, "horizontal", "split", "scrolled-resize"]);
  for (const [width, height, orientation, dayKind, clipSource] of layouts) {
    const dayAtFit = Boolean(dayKind);
    const scrolled = clipSource === "scrolled-resize";
    const resizes = clipSource === "resize" || scrolled;
    await page.setViewportSize({ width, height: resizes ? 485 : height });
    for (const ancestry of dayAtFit ? [null] : curated ? [null, "reunion", "split"] : [null, "lane"]) {
      const wideHeading = curated && width === 320 && ancestry === "split";
      const expected = await page.evaluate(async ({ orientation, ancestry, curated, wideHeading, dayKind, clipSource, scrolled }) => {
        window.probe?.destroy();
        document.querySelector("#wide-lane-heading")?.remove();
        if (wideHeading) {
          const style = document.head.appendChild(document.createElement("style"));
          style.id = "wide-lane-heading";
          // Reproduce the wider host font metrics without depending on installed fonts.
          style.textContent = ".gt-lane-title { min-inline-size: 135px !important; } " +
            ".graphiti-timeline .gt-route-origin-name { font-size: 15px; }";
        }
        const { createTimeline, resetTimelineView } = await import("/dist/timeline.js");
        const { mountTimeline } = await import("/dist/timeline-browser.js");
        const date = year => ({ value: String(year) });
        const point = year => ({ kind: "point", date: date(year) });
        const body = (id, label, start, end) => ({ id, label, kind: "body", lane: "presbyterian",
          at: { kind: "interval", start: date(start),
            end: end ? { kind: "known", date: date(end) } : { kind: "ongoing" } } });
        const nodes = [
          body("pcusa", "Presbyterian Church in the United States of America", 1789, 1958),
          body("upcna", "United Presbyterian Church of North America", 1858, 1958),
          body("pcus", "Presbyterian Church in the United States", 1861, 1983),
          body("upcusa", "United Presbyterian Church in the United States of America", 1958, 1983),
          body("pca", "Presbyterian Church in America", 1973),
          body("pc-usa", "Presbyterian Church (USA)", 1983),
        ];
        const shortNames = curated ? {
          pcusa: "Presbyterian Church (1789)", upcna: "United Presbyterian Church (1858)",
          pcus: "Southern Presbyterian Church", upcusa: "United Presbyterian Church (1958)",
        } : { pcusa: "PCUSA", upcna: "UPCNA", pcus: "PCUS", upcusa: "UPCUSA" };
        const branches = [
          ["pcusa", "upcusa", "merge", 1958], ["upcna", "upcusa", "merge", 1958],
          ["pcus", "pca", "split", 1973],
          ["pcus", "pc-usa", "merge", 1983], ["upcusa", "pc-usa", "merge", 1983],
        ].map(([source, target, kind, year]) => ({ id: `${source}-${year}`, source, target, kind, at: point(year) }));
        const ledgerYears = scrolled ? Array.from({ length: 23 }, (_, i) => 1900 + 4 * i) :
          [1946, 1956, 1959, 1969, 1971, 1974, 1981, 1984, 2000];
        for (const year of ledgerYears) {
          nodes.push({ id: `ledger-${year}`, label: `Regional assembly records ${year}`, kind: "event",
            lane: "presbyterian", at: point(year) });
        }
        if (curated) nodes.push({ id: "archive", label: "Early church records", kind: "event",
          lane: "presbyterian", at: point(1054) });
        for (const [id, year] of [["earlier", 1717], ["later", 2026]]) {
          const name = scrolled ? id[0].toUpperCase() + id.slice(1) : id;
          nodes.push({ id, label: `${name} assembly`, kind: "event", lane: "other", at: point(year) });
        }
        const extraLanes = scrolled ? Array.from({ length: 4 }, (_, i) => `extra-${i}`) : [];
        extraLanes.forEach((id, i) => nodes.push({ id, label: `Additional assembly ${i}`, kind: "event",
          lane: id, at: point(1800 + 10 * i) }));
        // The reunited church and the split target have distinct ancestor subgraphs.
        const excluded = ancestry === "reunion" ? ["pca"] :
          ancestry === "split" ? ["pcusa", "upcna", "upcusa", "pc-usa"] : [];
        const scopedNodes = ancestry ? nodes.filter(n => n.lane === "presbyterian" && !excluded.includes(n.id)) : nodes;
        const edges = branches.filter(e => !excluded.includes(e.source) && !excluded.includes(e.target));
        const incoming = clipSource === "target-only";
        const day = { id: "exact-day", source: scrolled ? "extra-3" : incoming ? "later" : "pcus",
          target: scrolled ? "extra-1" : incoming ? "pcus" : dayKind ? "later" : "pc-usa",
          kind: dayKind ?? "split", at: point("1983-06-01") };
        const days = scrolled ? [day, { id: "second-day", source: "extra-1", target: "pcusa",
          kind: "split", at: point("1983-06-02") }] : [day];
        const succession = { id: "ordinary", source: "pcusa", target: "upcusa", kind: "succession", at: point(1958) };
        const model = createTimeline({ nodes: scopedNodes, edges: curated && ancestry !== "split"
          ? [...edges, ...days, succession] : edges }, {
          placementOf: n => n.at, edgePlacementOf: e => e.at, isStructural: () => true,
          lanes: { order: ["presbyterian", "other", ...extraLanes], of: n => n.lane },
        });
        if (!model.ok) throw new Error(JSON.stringify(model.diagnostics));
        const host = document.createElement("main");
        document.body.replaceChildren(host);
        if (scrolled) {
          host.style.position = "relative";
          host.style.top = "-134px";
          host.style.setProperty("--gt-height", "560px");
        } else if (clipSource === "window" || clipSource === "resize") {
          const header = document.createElement("header");
          header.style.height = "32px";
          host.before(header);
        } else if (clipSource) {
          host.style.height = `${({ ancestor: 364, both: 210, "source-only": 140, "target-only": 100 })[clipSource]}px`;
          host.style.overflow = "hidden";
          host.dataset.clipFixture = "";
        }
        const fit = resetTimelineView(model.value);
        const domain = ancestry && !curated
          ? { start: Date.UTC(1945, 0, 1) / 86400000, end: Date.UTC(2006, 0, 1) / 86400000 } : fit.domain;
        window.probe = mountTimeline(host, model.value, {
          initialView: { ...fit, orientation, domain },
          nodeLabel: n => n.label, laneTitle: lane => lane === "presbyterian" ? "Presbyterian" : dayKind ? undefined : "Other",
          inspector: false, presentationData: { shortLabel: n => scrolled ? undefined : shortNames[n.id],
            ...(curated ? { headlineRelationships: dayKind ? days.map(({ id }) => ({ edgeId: id, name: `Day ${dayKind}` }))
              : [{ edgeId: "pcus-1983", name: "Reunion" }] } : {}),
          }, density: "compact", motion: { level: "off" },
        });
        if (dayKind) {
          const viewport = host.querySelector(".gt-viewport");
          viewport.style.height = viewport.style.minHeight = viewport.style.maxHeight =
            scrolled ? "560px" : clipSource ? "366px" : "312px";
          if (clipSource === "both" || clipSource?.endsWith("-only")) {
            const chart = viewport.closest(".graphiti-timeline");
            chart.style.position = "relative";
            chart.style.top = incoming ? "-168px" : "-181px";
          }
        }
        return edges.map(({ id, source }) => ({ id, source, short: shortNames[source],
          name: nodes.find(n => n.id === source).label }));
      }, { orientation, ancestry, curated, wideHeading, dayKind, clipSource, scrolled });
      await nextFrame(page);
      const plot = page.locator(".gt-viewport");
      const inspect = () => plot.evaluate((viewport, { expected, vertical, dayAtFit }) => {
        const scroller = viewport.getBoundingClientRect();
        const axis = viewport.closest(".graphiti-timeline").querySelector(".gt-axis").getBoundingClientRect();
        const ancestor = viewport.closest("[data-clip-fixture]")?.getBoundingClientRect();
        const clip = { left: vertical ? axis.right : scroller.left + viewport.clientLeft,
          right: Math.min(innerWidth, scroller.left + viewport.clientLeft + viewport.clientWidth),
          top: Math.max(0, ancestor?.top ?? 0, vertical ? scroller.top + viewport.clientTop : axis.bottom),
          bottom: Math.min(ancestor?.bottom ?? innerHeight, innerHeight, scroller.top + viewport.clientTop + viewport.clientHeight) };
        const within = box => box.width && box.height && box.left >= clip.left - .5 && box.right <= clip.right + .5 &&
          box.top >= clip.top - .5 && box.bottom <= clip.bottom + .5;
        const bounds = node => node.getBoundingClientRect();
        const overlaps = (a, b) => a.left + .5 < b.right && b.left + .5 < a.right &&
          a.top + .5 < b.bottom && b.top + .5 < a.bottom;
        const distance = (p, b) => Math.hypot(Math.max(b.left - p.x, 0, p.x - b.right),
          Math.max(b.top - p.y, 0, p.y - b.bottom));
        const point = (line, x, y) => new DOMPoint(line[x].baseVal.value, line[y].baseVal.value)
          .matrixTransform(line.getScreenCTM());
        const obstacles = [...viewport.querySelectorAll(".gt-labels :is(.gt-label, .gt-lane-title, " +
          ".gt-edge-label, .gt-route-origin-name, .gt-lifespan-name:not(.gt-lifespan-hit))")].filter(el => bounds(el).width);
        const names = obstacles.filter(node => node.matches(".gt-route-origin-name"));
        const leaders = [...viewport.querySelectorAll(".gt-route-origin-leader")];
        const routes = expected.map(({ id, source, short, name }) => {
          const terminal = viewport.querySelector(`.gt-detail-terminals [data-route-ids='["${id}"]'] .gt-route-origin-window`);
          if (!terminal) return { id, source, missingJunction: true };
          const box = bounds(terminal), junction = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
          const coord = vertical ? "x" : "y";
          const path = viewport.querySelector(`.gt-calendar-wires [data-route-ids='["${id}"]'] path.gt-structural[d*=" C "]`);
          const start = path?.getPointAtLength(0).matrixTransform(path.getScreenCTM());
          const connected = start && getComputedStyle(path.parentElement).display !== "none" &&
            Math.hypot(start.x - junction.x, start.y - junction.y) < 1;
          const covered = obstacles.some(node => node.matches(".gt-label") && overlaps(box, bounds(node)));
          const rail = [...viewport.querySelectorAll(`.gt-lifespan-layer line[data-member="${source}"]`)]
            .some(line => Math.abs(point(line, "x1", "y1")[coord] - junction[coord]) < 1);
          const leader = leaders.find(line => {
            const start = point(line, "x1", "y1");
            return Math.hypot(start.x - junction.x, start.y - junction.y) < 1;
          });
          const end = leader && point(leader, "x2", "y2");
          const caption = end && names.find(node => node.title === name && getComputedStyle(node).visibility === "visible" &&
            within(bounds(node)) && distance(end, bounds(node)) < 1);
          const collisions = caption ? obstacles.filter(node => node !== caption && overlaps(bounds(node), bounds(caption)))
            .map(node => node.textContent) : [];
          const reach = end && Math.hypot(end.x - junction.x, end.y - junction.y);
          const range = document.createRange();
          if (caption) range.selectNodeContents(caption);
          const compact = caption?.matches(".gt-junction-compact");
          if (compact) {
            range.setEnd(caption.firstChild, 2);
          }
          const textFits = caption && [...range.getClientRects()].every(rect =>
            rect.right + (compact ? parseFloat(getComputedStyle(caption).fontSize) : 0) <= bounds(caption).right + .5);
          return { id, source, rail, track: junction[coord], junctionVisible: !!within(box) && !covered, reach,
            connected: !!connected, named: !!textFits && [short, name].includes(caption.textContent), collisions };
        });
        const dayRoute = dayAtFit ? viewport.querySelector(`.gt-calendar-wires [data-route-ids='["exact-day"]']`) : null;
        const day = dayRoute && dayRoute.querySelector(`path.gt-structural[d*=" C "]`);
        const dayCurve = day && [0, day.getTotalLength()].map(length => {
          const { x, y } = day.getPointAtLength(length).matrixTransform(day.getScreenCTM());
          return { x, y };
        });
        const dayVisible = viewport.scrollTop === 0 && dayCurve &&
          getComputedStyle(day.parentElement).display !== "none" &&
          dayCurve.every(({ x, y }) => x >= clip.left && x <= clip.right && y >= clip.top && y <= clip.bottom);
        const continuations = [...dayRoute?.querySelectorAll('path.gt-structural[d*=" L "]') ?? []].flatMap(path => {
          if (getComputedStyle(path.parentElement).display === "none") return [];
          const [start, end] = [0, path.getTotalLength()].map(length => {
            const { x, y } = path.getPointAtLength(length).matrixTransform(path.getScreenCTM());
            return { x, y };
          });
          const visible = [start, end].every(({ x, y }) => x >= clip.left - .5 && x <= clip.right + .5 &&
            y >= clip.top - .5 && y <= clip.bottom + .5);
          return [{ start, end, visible }];
        });
        return { routes, height: viewport.clientHeight, scroll: viewport.scrollTop,
          day: dayAtFit ? { visible: !!dayVisible, continuations, endpoints: dayCurve, top: clip.top, bottom: clip.bottom } : null,
          unlisted: [...viewport.querySelectorAll(".gt-calendar-wires [data-route-ids]")]
            .flatMap(node => JSON.parse(node.dataset.routeIds)).filter(id => (id === "exact-day" && !dayAtFit) || id === "ordinary") };
      }, { expected, vertical: orientation === "vertical", dayAtFit });
      if (scrolled) {
        await plot.evaluate(viewport => { viewport.scrollTop = 32; });
        await nextFrame(page);
      }
      let beforeResize;
      if (resizes) {
        beforeResize = await inspect();
        await page.setViewportSize({ width, height });
        await nextFrame(page);
      }
      const result = await inspect();
      const partial = scrolled || clipSource?.endsWith("-only");
      const hasContinuation = ({ day }, bottom = day.bottom) => day.continuations.some(({ start, end, visible }) =>
        visible && start.y <= bottom && end.y <= bottom &&
        (clipSource === "source-only" ? end.y > start.y : end.y < start.y));
      const tracks = [...new Map(result.routes.map(r => [r.source, r.track])).values()].sort((a, b) => a - b);
      if (result.unlisted.length || (dayAtFit && (partial ? !hasContinuation(result) : !result.day.visible)) ||
        (beforeResize && (beforeResize.height !== result.height || (scrolled
          ? beforeResize.scroll !== 32 || result.scroll !== beforeResize.scroll || !hasContinuation(beforeResize, result.day.bottom)
          : !beforeResize.day.visible || beforeResize.day.endpoints.every(({ y }) => y <= result.day.bottom)))) ||
        // The two-sided clip deliberately hides the year rails above the day source.
        (!partial && clipSource !== "both" && (tracks.slice(1).some((track, i) => !(track - tracks[i] >= 16)) ||
          result.routes.some(r => !r.rail || !r.junctionVisible || (curated && !r.connected) ||
            !r.named || !(r.reach <= 64) || r.collisions.length)))) {
        failures.push({ width, ancestry, dayKind, clipSource, result, beforeResize: beforeResize?.day });
      }
      const screenshots = process.env.GRAPHITI_DENSE_PHONE_SCREENSHOTS;
      if (screenshots && !dayAtFit) await page.screenshot({
        path: join(screenshots, `year-gutter-${curated ? "headlines-" : ""}${width}-${ancestry ?? "calendar"}.png`),
      });
    }
  }
  assert.deepEqual(failures, []);
});

test("A: landscape year gutters reserve room for nearby dates and preserve mixed-precision rails on resize", async (t) => {
  const page = await pageFor(t, { hasTouch: true }, { launch: { ignoreDefaultArgs: ["--hide-scrollbars"] } });
  await page.setViewportSize({ width: 844, height: 520 });
  await page.evaluate(async () => {
    const { createTimeline, resetTimelineView } = await import("/dist/timeline.js");
    const { mountTimeline } = await import("/dist/timeline-browser.js");
    const date = value => ({ value });
    const point = value => ({ kind: "point", date: date(value) });
    const body = (id, start, end) => ({ id, label: id, kind: "body", lane: "history",
      at: { kind: "interval", start: date(start), end } });
    const nodes = [
      body("Archived", "1840-01-01", { kind: "known", date: date("1958-04-01") }),
      body("Mission", "1840-01-01", { kind: "unknown" }),
      body("Active", "1960-01-01", { kind: "ongoing" }),
      ...[["Calendar start", "1717"], ["Mission branch", "1890"], ["Merger", "1958"],
        ["Active branch", "1961"], ["Calendar end", "2026"]]
        .map(([id, value]) => ({ id, label: id, kind: "event", lane: "history", at: point(value) })),
      { id: "Later mission branch", label: "Later mission branch", kind: "event", lane: "successors", at: point("1961-06-01") },
    ];
    const edges = [
      ["archived-year", "Archived", "Merger", "merge", "1958"],
      ["mission-year", "Mission", "Mission branch", "split", "1890"],
      ["mission-day", "Mission", "Later mission branch", "split", "1961-06-01"],
      ["active-year", "Active", "Active branch", "split", "1961"],
    ].map(([id, source, target, kind, value]) => ({ id, source, target, kind, at: point(value) }));
    const model = createTimeline({ nodes, edges }, {
      placementOf: n => n.at, edgePlacementOf: e => e.at, isStructural: () => true,
      lanes: { order: ["history", "successors"], of: n => n.lane },
    });
    if (!model.ok) throw new Error(JSON.stringify(model.diagnostics));
    const host = document.createElement("main");
    document.body.replaceChildren(host);
    window.probe = mountTimeline(host, model.value, {
      initialView: { ...resetTimelineView(model.value), orientation: "horizontal" },
      nodeLabel: n => n.label, inspector: false, density: "compact", motion: { level: "off" },
    });
    const viewport = host.querySelector(".gt-viewport");
    viewport.style.height = viewport.style.minHeight = viewport.style.maxHeight = "240px";
  });
  const groupedRail = '.gt-lifespan[aria-hidden="true"] [data-member="Archived"]';
  await nextFrame(page);
  const viewport = page.locator(".gt-viewport");
  const height = await viewport.evaluate(el => el.getBoundingClientRect().height);
  assert.equal(await viewport.locator(groupedRail).count(), 0);
  await page.setViewportSize({ width: 844, height: 390 });
  await viewport.locator(groupedRail).waitFor({ state: "attached" });
  const geometry = await viewport.evaluate(plot => {
    const rail = id => plot.querySelector(`.gt-lifespan-layer line[data-member="${id}"]`);
    const at = (id, mark) => {
      const circle = plot.querySelector(`.gt-detail-terminals [data-route-ids='["${id}"]'] ${mark}`);
      return circle && [circle.cx.baseVal.value, circle.cy.baseVal.value];
    };
    const archived = rail("Archived"), active = rail("Active");
    return {
      height: plot.getBoundingClientRect().height,
      archived: at("archived-year", ".gt-route-origin-window"),
      active: at("active-year", ".gt-route-origin-window"),
      missionYear: at("mission-year", ".gt-route-origin-window"),
      missionDay: at("mission-day", ".gt-route-source"),
      archivedRail: archived?.y1.baseVal.value, activeRail: active?.y1.baseVal.value,
      archivedEnds: Boolean(archived?.parentElement.querySelector(".gt-lifespan-cap") &&
        archived.parentElement.querySelector(".gt-anchor")),
      activeEnds: Boolean(active?.parentElement.querySelector(".gt-ongoing-tip") &&
        active.parentElement.querySelector(".gt-anchor")),
    };
  });
  assert.equal(geometry.height, height);
  const { archived, active, missionYear, missionDay } = geometry;
  assert.ok(archived && active && missionYear && missionDay, JSON.stringify(geometry));
  assert.ok(Math.abs(active[0] - archived[0]) < 9, "the coarse Fit dates are closer than a junction diameter");
  assert.ok(Math.abs(active[1] - archived[1]) >= 16, JSON.stringify(geometry));
  assert.ok(Math.abs(active[1] - missionDay[1]) >= 16, JSON.stringify(geometry));
  assert.equal(missionDay[1], missionYear[1], "the exact-day and year branches use the same source rail");
  assert.equal(archived[1], geometry.archivedRail);
  assert.equal(active[1], geometry.activeRail);
  assert.ok(geometry.archivedEnds && geometry.activeEnds, JSON.stringify(geometry));
  await page.setViewportSize({ width: 844, height: 520 });
  await viewport.locator(groupedRail).waitFor({ state: "detached" });
  assert.equal(await viewport.evaluate(el => el.getBoundingClientRect().height), height);
});

for (const [width, height, orientation, deviceScaleFactor, yearPrecision, font] of [
  [1440, 900, "horizontal", 1, false], [1227, 870, "horizontal", 1.5, false], [320, 640, "vertical", 1, false],
  [1440, 900, "horizontal", 1, true], [1227, 870, "horizontal", 1.5, true], [320, 844, "vertical", 1, true],
  [1440, 900, "horizontal", 1, true, "Arial"], [1227, 870, "horizontal", 1.5, true, "Arial"],
]) {
  test(`A: dense ${yearPrecision ? "year-precision " : ""}Fit and detail keep all visible dated junctions named at ${width}px${font ? ` with ${font}` : ""}`, async (t) => {
    const page = await pageFor(t, { viewport: { width, height }, deviceScaleFactor },
      { launch: { ignoreDefaultArgs: ["--hide-scrollbars"] } });
    if (font) await page.addStyleTag({ content: `.graphiti-timeline, .graphiti-timeline * { font-family: ${font}, sans-serif !important; }` });
    const screenshots = process.env.GRAPHITI_TIMELINE_SCREENSHOTS;
    const failures = [];
    const predecessorNames = await mountDenseJunctions(page, orientation, undefined, yearPrecision);
    const junction = yearPrecision ? ".gt-route-origin-window" : ".gt-route-source";
    for (const detail of [false, true]) {
      if (detail) await page.evaluate(() => window.probe.setView({ ...window.probe.getView(), domain: {
        start: Date.parse("1954-01-01") / 86400000, end: Date.parse("1990-01-01") / 86400000,
      } }));
      await nextFrame(page);
      const viewport = page.locator(".gt-viewport");
      const junctions = [
        ["north-merge", "Northern", "North Federation"], ["west-merge", "Western", "West Association"],
        ["harbor-split", "Harbor Observatory"], ["harbor-merge", "Harbor Observatory"],
        ["bay-merge", "Bay Interregional", "Bay Federation"],
      ];
      const probes = junctions.map(([id, prefix, short]) => ({ id, prefix, short, scroll: undefined }));
      if (orientation === "vertical" && !detail) {
        for (const [id, prefix, short] of junctions.slice(2, 4)) probes.push({ id, prefix, short, scroll: 224 });
      }
      for (const { id, prefix, short, scroll } of probes) {
        const dot = page.locator(`.gt-detail-terminals [data-route-ids='["${id}"]'] ${junction}`);
        await dot.evaluate((node, { vertical, scroll }) => {
          if (!vertical) return;
          const clip = node.closest(".gt-viewport");
          const box = clip.getBoundingClientRect(), junction = node.getBoundingClientRect();
          clip.scrollLeft = scroll ?? clip.scrollLeft + junction.left + junction.width / 2 - box.left - box.width / 2;
        }, { vertical: orientation === "vertical", scroll });
        await nextFrame(page);
        const result = await viewport.evaluate((plot, { prefix, short, id, name, vertical, junctionSelector, reach }) => {
          const bounds = plot.getBoundingClientRect();
          const axis = plot.closest(".graphiti-timeline").querySelector(".gt-axis").getBoundingClientRect();
          const left = vertical ? axis.right : bounds.left + plot.clientLeft;
          const top = vertical ? bounds.top + plot.clientTop : axis.bottom;
          const right = Math.min(innerWidth, bounds.left + plot.clientLeft + plot.clientWidth);
          const bottom = Math.min(innerHeight, bounds.top + plot.clientTop + plot.clientHeight);
          const inPlot = box => box.width && box.height && box.left >= left - .5 && box.top >= top - .5 &&
            box.right <= right + .5 && box.bottom <= bottom + .5;
          const junction = plot.querySelector(`.gt-detail-terminals [data-route-ids='["${id}"]'] ${junctionSelector}`)
            .getBoundingClientRect();
          const x = junction.left + junction.width / 2, y = junction.top + junction.height / 2;
          const names = [...plot.querySelectorAll(".gt-route-origin-name")];
          const obstacles = [...plot.querySelectorAll(".gt-labels :is(.gt-label, .gt-lifespan-name:not(.gt-lifespan-hit), " +
            ".gt-lane-title, .gt-edge-label, .gt-route-origin-name)")];
          const overlaps = (a, b) => a.left + .5 < b.right && b.left + .5 < a.right &&
            a.top + .5 < b.bottom && b.top + .5 < a.bottom;
          const distance = (b, x, y) =>
            Math.hypot(Math.max(b.left - x, 0, x - b.right), Math.max(b.top - y, 0, y - b.bottom));
          const visible = names.filter(name => inPlot(name.getBoundingClientRect()));
          const leaders = [...plot.querySelectorAll(".gt-route-origin-leader, .gt-leader")].flatMap(line => {
            const transform = line.getScreenCTM();
            const start = new DOMPoint(line.x1.baseVal.value, line.y1.baseVal.value).matrixTransform(transform);
            return Math.hypot(start.x - x, start.y - y) <= 1
              ? [new DOMPoint(line.x2.baseVal.value, line.y2.baseVal.value).matrixTransform(transform)] : [];
          });
          const byJunction = visible.find(name => {
            const b = name.getBoundingClientRect();
            const text = name.textContent;
            return (text.startsWith(prefix) || text === short) && distance(b, x, y) <= reach &&
              leaders.some(end => distance(b, end.x, end.y) <= 1);
          });
          const fullName = (byJunction?.title === name || byJunction?.title === `From ${name}`) &&
            (byJunction.textContent === name || byJunction.textContent === short);
          let readable = Boolean(byJunction);
          if (byJunction?.classList.contains("gt-junction-compact")) {
            const range = document.createRange();
            range.setStart(byJunction.firstChild, 0);
            range.setEnd(byJunction.firstChild, 2);
            const padding = parseFloat(getComputedStyle(byJunction).paddingRight);
            readable = range.getBoundingClientRect().right + padding + 8 <= byJunction.getBoundingClientRect().right;
          }
          return { visible: visible.map(n => n.textContent), named: !!byJunction, fullName, readable,
            junctionVisible: !!inPlot(junction),
            ...(!byJunction ? { junction: junction.toJSON(), bounds: bounds.toJSON(),
              names: names.map(n => ({ text: n.textContent, title: n.title, box: n.getBoundingClientRect().toJSON() })) } : {}),
            collisions: byJunction ? obstacles.filter(other => other !== byJunction &&
              overlaps(other.getBoundingClientRect(), byJunction.getBoundingClientRect())).map(el => el.textContent) : [] };
        }, { prefix, short, id, name: predecessorNames[id], vertical: orientation === "vertical",
          junctionSelector: junction, reach: yearPrecision ? 128 : 64 });
        if (!result.fullName || !result.readable || !result.junctionVisible || result.collisions.length)
          failures.push({ width, detail, id, scroll, ...result });
      }
      if (screenshots) await page.screenshot({
        path: join(screenshots, `junctions-${yearPrecision ? "year-" : ""}${width}${font ? `-${font}` : ""}-${detail ? "detail" : "fit"}.png`),
      });
    }
    assert.deepEqual(failures, []);
  });
}

test("A: a long split predecessor wraps into the available plot even above the phone breakpoint", async (t) => {
  const page = await pageFor(t, { viewport: { width: 768, height: 900 } });
  const name = "Regional Federation of Independent Observatories, Marine Archives, Field Research Stations, and Tidal Monitoring Laboratories";
  await page.evaluate(async name => {
    const { createTimeline, resetTimelineView } = await import("/dist/timeline.js");
    const { mountTimeline } = await import("/dist/timeline-browser.js");
    const { stationLog, timelineOptions } = await import("/demo/fixtures.mjs");
    const model = createTimeline({
      nodes: stationLog.nodes.filter(n => n.id === "shoal" || n.id === "east"),
      edges: stationLog.edges.filter(e => e.id === "east-split"),
    }, { ...timelineOptions, lanes: { order: ["shoal", "east"], of: node => node.id } });
    if (!model.ok) throw new Error(JSON.stringify(model.diagnostics));
    const host = document.createElement("main");
    document.body.replaceChildren(host);
    mountTimeline(host, model.value, {
      nodeLabel: n => n.id === "shoal" ? name : n.label,
      initialView: { ...resetTimelineView(model.value), orientation: "horizontal" },
      presentationData: {}, motion: { level: "off" },
    });
  }, name);
  await nextFrame(page);
  const label = page.locator(".gt-labels .gt-route-origin-name");
  assert.equal(await label.textContent({ timeout: 2000 }), name);
  assert.ok(await label.evaluate(el => {
    const plot = el.closest(".gt-viewport");
    const viewport = plot.getBoundingClientRect();
    const axis = el.closest(".graphiti-timeline").querySelector(".gt-axis").getBoundingClientRect();
    const dot = plot.querySelector(".gt-detail-terminals .gt-route-source").getBoundingClientRect();
    const x = dot.x + dot.width / 2, y = dot.y + dot.height / 2;
    const bounds = el.getBoundingClientRect();
    const text = document.createRange();
    text.selectNodeContents(el);
    const lines = Array.from(text.getClientRects());
    const coversCard = [...plot.querySelectorAll(".gt-labels .gt-label")].some(card => {
      const b = card.getBoundingClientRect();
      return b.width && b.height && b.left + .5 < bounds.right && bounds.left + .5 < b.right &&
        b.top + .5 < bounds.bottom && bounds.top + .5 < b.bottom;
    });
    return lines.length > 1 && lines.every(line => line.right <= bounds.right + .5 && line.bottom <= bounds.bottom + .5) &&
      bounds.left >= viewport.left && bounds.right <= viewport.right && bounds.top >= axis.bottom &&
      bounds.bottom <= viewport.bottom && !coversCard &&
      Math.hypot(Math.max(bounds.left - x, 0, x - bounds.right), Math.max(bounds.top - y, 0, y - bounds.bottom)) <= 56;
  }), "the full name fits near the dated source without covering a card");
});

test("L: detail wires retain dated fan-outs and name both tips of a distant connection", async (t) => {
  const page = await pageFor(t, { viewport: { width: 1440, height: 900 },
    permissions: ["clipboard-read", "clipboard-write"] });
  const root = page.locator("#states");
  await page.locator("#states-period").selectOption("1936-01-01/1950-01-01");
  await nextFrame(page);
  const badge = root.locator('.gt-edge-label[data-gt-action*="nazi>zone-us"][data-gt-action*="nazi>zone-su"]');
  assert.doesNotMatch(await badge.innerText(), /Nazi Germany/);
  assert.match(await badge.getAttribute("title"), /Nazi Germany.*four Allied occupation zones.*1945/);
  const [, members] = JSON.parse(await badge.getAttribute("data-gt-action"));
  assert.deepEqual(members, ["nazi>zone-fr", "nazi>zone-su", "nazi>zone-uk", "nazi>zone-us"]);
  const actual = await root.locator('.gt-calendar-route[data-route-ids*="nazi>zone-us"] circle').first()
    .evaluate((dot) => Number(dot.getAttribute("cx")) /
      (Number(dot.ownerSVGElement.getAttribute("width")) - 32));
  const day = Date.parse;
  assert.ok(Math.abs(actual - (day("1945-06-05") - day("1936-01-01")) /
    (day("1950-01-01") - day("1936-01-01"))) < .00001);
  await badge.focus();
  await root.locator(".gt-preview:not([hidden])").waitFor();
  for (const zone of ["American", "British", "French", "Soviet"]) {
    assert.match(await root.locator(".gt-preview").innerText(), new RegExp(`${zone} occupation zone`));
  }
  await root.getByRole("button", { name: "Copy as text" }).click();
  await root.getByText("Relationships copied.").waitFor();
  const copied = await page.evaluate(() => navigator.clipboard.readText());
  assert.equal(copied.match(/5 Jun 1945/g)?.length, 4);
  await page.keyboard.press("Escape");
  const tips = root.locator('.gt-labels .gt-wire-stub[data-gt-action*="cs-first>nazi"]');
  assert.deepEqual((await tips.allTextContents()).sort(), ["From First Czechoslovak Republic", "To Nazi Germany"]);
  await tips.filter({ hasText: "To Nazi Germany" }).focus();
  await page.keyboard.press("Enter");
  await nextFrame(page);
  assert.equal(await page.evaluate(() => document.activeElement?.dataset.gtAction), '["node","nazi"]');
});

test("L: grouped sources connect from the shared lifespan band in both orientations", async t => {
  const page = await pageFor(t, { viewport: { width: 1440, height: 900 } });
  await page.evaluate(async () => {
    const { createTimeline } = await import("/dist/timeline.js");
    const { mountTimeline } = await import("/dist/timeline-browser.js");
    const { states, statesOptions } = await import("/demo/ww2-fixtures.mjs");
    const ids = new Set(["zone-uk", "zone-us", "bizone"]);
    const model = createTimeline({
      nodes: states.nodes.filter(n => ids.has(n.id)),
      edges: states.edges.filter(e => ids.has(e.source) && ids.has(e.target)),
    }, { ...statesOptions, lanes: { ...statesOptions.lanes, order: ["germany"] } });
    if (!model.ok) throw new Error(JSON.stringify(model.diagnostics));
    const host = document.createElement("main");
    document.body.replaceChildren(host);
    window.probe = mountTimeline(host, model.value, { nodeLabel: n => n.label, motion: { level: "off" },
      maxPlotHeight: 800 });
  });
  for (const orientation of ["horizontal", "vertical"]) {
    await page.evaluate(orientation => window.probe.setView({ ...window.probe.getView(), orientation,
      domain: { start: Date.parse("1945-06-05") / 86400000, end: Date.parse("1947-06-05") / 86400000 } }), orientation);
    await nextFrame(page);
    assert.equal(await page.locator('.gt-group-label[data-gt-action*="zone-uk"][data-gt-action*="zone-us"]').count(), 1, orientation);
    assert.equal(await page.locator('.gt-node-label[data-gt-action*= "bizone"]').count(), 1, orientation);
    const cross = orientation === "vertical" ? "x" : "y";
    const band = page.locator('.gt-lifespan[data-gt-mark*="zone-uk"][data-gt-mark*="zone-us"] .gt-lifespan-band');
    assert.equal(await band.count(), 1);
    const track = await band.getAttribute(`${cross}1`);
    const paths = [];
    for (const zone of ["zone-uk", "zone-us"]) {
      const dot = page.locator(`.gt-calendar-route[data-route-ids*="${zone}>bizone"] .gt-route-source`);
      assert.equal(await dot.getAttribute(`c${cross}`), track);
      const path = await page.locator(`.gt-calendar-route[data-route-ids*="${zone}>bizone"] path.gt-route[d*=" C "]`)
        .evaluate(p => {
          const length = p.getTotalLength();
          const at = (offset) => {
            const { x, y } = p.getPointAtLength(offset);
            return [x, y];
          };
          return { start: at(0), middle: at(length / 2), end: at(length) };
        });
      paths.push(path);
    }
    const [british, american] = paths;
    assert.deepEqual(british.start, american.start, "both same-date junctions remain on the shared rail");
    assert.ok(Math.hypot(british.end[0] - american.end[0], british.end[1] - american.end[1]) < .1,
      "both inputs reach the same port");
    assert.ok(Math.hypot(british.middle[0] - american.middle[0], british.middle[1] - american.middle[1]) > 6,
      "the grouped inputs visibly fan apart beyond the paint gap");
  }
});

async function mountHiddenWireProbe(compact = false) {
  const { createTimeline, resetTimelineView } = await import("/dist/timeline.js");
  const { mountTimeline } = await import("/dist/timeline-browser.js");
  const { statesOptions } = await import("/demo/ww2-fixtures.mjs");
  const nodes = [["earlier", "a", "1998-06-01"], ["inside", "a", "2000-02-01"],
    ["member", "b", "2000-05-01"], ["neighbor", "b", "2000-05-02"],
    ["solo", "b", "2000-09-01"], ["later", "b", compact ? "2012-01-01" : "2002-01-01"]]
    .map(([id, lane, value]) => ({ id, kind: "event", lane, at: { kind: "point", date: { value } } }));
  const edges = [["earlier", "solo", "2000-09-01"], ["inside", "member", "2000-05-01"]].map(([source, target, date]) => ({
    id: `${source}-${target}`, source, target, kind: "reference", date,
  }));
  if (compact) {
    nodes.push({ id: "ongoing", kind: "state", lane: "a", at: {
      kind: "interval", start: { value: "1998-06-01" }, end: { kind: "ongoing" },
    } });
    edges.push({ id: "ongoing-solo", source: "ongoing", target: "solo", kind: "reference", date: "2000-09-01" });
  }
  if (!compact) {
    for (let i = 0; i <= 50; i++) nodes.push({ id: `chain-${i}`, kind: "event", lane: "c",
      at: { kind: "point", date: { value: new Date(Date.UTC(1998, 6, 1 + i * 20)).toISOString().slice(0, 10) } } });
    edges.push({ id: "inside-chain", source: "inside", target: "chain-50", kind: "reference", date: "2000-02-01" });
  }
  const model = createTimeline({ nodes, edges }, { ...statesOptions, lanes: { order: compact ? ["a", "b"] : ["c", "a", "b"], of: n => n.lane } });
  if (!model.ok) throw new Error(JSON.stringify(model.diagnostics));
  const host = document.createElement("div");
  document.body.prepend(host);
  host.id = "hidden-wire-probe";
  const index = document.createElement("aside");
  host.after(index);
  window.probe = mountTimeline(host, model.value, { name: "Hidden wire probe", nodeLabel: n => n.id,
    relationshipListHost: index, motion: { glide: false },
    ...(compact ? { density: "compact", maxPlotHeight: 1800 } : {}),
    initialView: { ...resetTimelineView(model.value), domain: {
      start: Date.parse("2000-01-01") / 86400000, end: Date.parse(compact ? "2010-01-01" : "2001-01-01") / 86400000,
    } } });
}

test("L: world routes retain grouped targets and offscreen sources at their real dates", async (t) => {
  const page = await pageFor(t);
  // Keep the target and its neighbor, and the transitive chain, grouped independently of the lane zoom.
  await page.addStyleTag({ content: `#hidden-wire-probe .gt-dated-card:is([aria-label="member"],
    [data-gt-action='["node","member"]'], [aria-label^="chain-"], [data-gt-action^='["node","chain-']) {
    min-block-size: 100px; }` });
  await page.evaluate(mountHiddenWireProbe);
  await nextFrame(page);
  const root = page.locator("#hidden-wire-probe");
  const initial = await viewOf(page);
  assert.equal(await root.locator('.gt-labels [data-gt-action=\'["node","member"]\']').count(), 0);
  assert.equal(await root.locator('.gt-labels .gt-label[data-gt-action=\'["node","solo"]\']').count(), 1);
  for (const edge of ["inside-member", "earlier-solo"]) {
    const curve = root.locator(`.gt-calendar-route[data-route-ids*="${edge}"] path.gt-route[d*=" C "]`);
    assert.ok(await curve.evaluate(p => p.getTotalLength() > 0));
  }
  await root.locator('.gt-group-label[data-gt-action*="member"]').focus();
  await root.locator(".gt-preview").getByRole("button", { name: /^Show: member\./ }).focus();
  await page.keyboard.press("Enter");
  await nextFrame(page);
  assert.deepEqual((await viewOf(page)).selection, { kind: "node", id: "member" });
  await page.keyboard.press("Escape");
  await page.evaluate((view) => window.probe.setView(view), initial);
  await nextFrame(page);
  await root.locator(".gt-lists-toggle").click();
  const viewport = root.locator(".gt-viewport");
  await viewport.scrollIntoViewIfNeeded();
  await nextFrame(page);
  const to = page.locator('.gt-external-list .gt-show-endpoint[title="To solo"]');
  assert.equal(await to.count(), 1);
  assert.equal(await to.isVisible(), false);
  const { x, y, width } = await geometry(viewport);
  const inside = root.locator('.gt-node-label[data-gt-action*= "inside"]');
  const bounds = await inside.boundingBox();
  const leading = (await viewport.boundingBox()).x;
  await page.mouse.move(x + width * .7, y + 8);
  await page.mouse.down();
  await page.mouse.move(x + width * .7 - (bounds.x - leading + 20), y + 8, { steps: 4 });
  await page.mouse.up();
  await nextFrame(page);
  const clipped = await inside.boundingBox();
  assert.ok(clipped.x < leading && clipped.x + clipped.width > leading);
  const partial = page.locator('.gt-external-list .gt-show-endpoint[title="From inside"]').first();
  assert.ok(await partial.isVisible());
  await partial.focus();
  await page.keyboard.press("Enter");
  await nextFrame(page);
  assert.ok((await inside.boundingBox()).x >= leading);
  await page.keyboard.press("Escape");
  await viewport.scrollIntoViewIfNeeded();
  await page.mouse.move(x + width * .2, y + 8);
  await page.mouse.down();
  await page.mouse.move(x + width * .7, y + 8, { steps: 5 });
  await page.mouse.up();
  await nextFrame(page);
  assert.ok((await viewOf(page)).domain.start < initial.domain.start);
  assert.ok(await to.isVisible(), "the retained pan exposes the newly offscreen target action");
  const from = page.locator('.gt-external-list .gt-show-endpoint[title="From earlier"]');
  assert.ok(await from.isVisible());
  await from.focus();
  await page.keyboard.press("Enter");
  await nextFrame(page);
  assert.ok((await viewOf(page)).domain.start <= Date.parse("1998-06-01") / 86400000);
  assert.deepEqual((await viewOf(page)).selection, { kind: "node", id: "earlier" });
  assert.equal(await root.locator('.gt-group-label[data-gt-action*="chain-0"][data-gt-action*="chain-50"]').count(), 1);
  await viewport.evaluate(node => {
    node.style.maxHeight = "155px";
    node.scrollTop = node.scrollHeight;
  });
  await nextFrame(page);
  const anchor = Date.UTC(1998, 6, 1001) / 86400000;
  const visible = () => viewport.evaluate((node, day) => {
    const band = node.querySelector('.gt-lifespan[data-gt-mark*="chain-50"] .gt-lifespan-band');
    const { start, end } = window.probe.getView().domain;
    const svg = node.querySelector(".gt-surface svg");
    const inset = Number(/translate\(([\d.]+)/.exec(band.parentNode.parentNode.parentNode.getAttribute("transform"))[1]);
    const point = new DOMPoint((day - start) / (end - start) * (svg.width.baseVal.value - inset - 16),
      band.y1.baseVal.value).matrixTransform(band.getScreenCTM());
    const plot = node.getBoundingClientRect();
    const axis = node.closest(".graphiti-timeline").querySelector(".gt-axis").getBoundingClientRect();
    return point.y >= axis.bottom && point.y <= plot.bottom && point.x >= plot.left && point.x <= plot.right;
  }, anchor);
  assert.ok(await viewport.evaluate(node => node.scrollTop > 0));
  assert.equal(await visible(), false);
  const grouped = page.locator('.gt-external-list .gt-show-endpoint[title="To chain-50"]');
  await grouped.focus();
  await page.keyboard.press("Enter");
  await nextFrame(page);
  const { domain, selection } = await viewOf(page);
  assert.deepEqual(selection, { kind: "node", id: "chain-50" });
  assert.ok(domain.start <= anchor && anchor < domain.end);
  assert.ok(await visible(), "the requested glyph clears the pinned axis and the plot edges");
  assert.equal(domain.end - domain.start, initial.domain.end - initial.domain.start);
});

test("L: an ongoing detail lifespan remains a visible wire source after its start date leaves the plot", async (t) => {
  const page = await pageFor(t);
  await page.evaluate(mountHiddenWireProbe, true);
  await nextFrame(page);
  const root = page.locator("#hidden-wire-probe");
  await root.locator(".gt-viewport").scrollIntoViewIfNeeded();
  await nextFrame(page);
  assert.ok(await root.locator('.gt-calendar-route[data-route-ids*="ongoing-solo"] path.gt-route[d*=" C "]')
    .evaluate(p => p.getBoundingClientRect().height > 0));
  assert.equal(await root.locator('.gt-wire-stub[data-gt-action*="ongoing-solo"]').count(), 0);
  assert.equal(await root.locator('.gt-calendar-route[data-route-ids*="earlier-solo"] path.gt-route[d*=" C "]').count(), 1);
});

function inspectWirePaint(path) {
  const box = path.getBoundingClientRect();
  if (!box.height || box.bottom <= 0 || box.top >= innerHeight) return { sourceOnTop: false, crossingOnTop: null };
  const matrix = path.getScreenCTM(), total = path.getTotalLength();
  const hit = (length) => {
    const p = path.getPointAtLength(length).matrixTransform(matrix);
    return document.elementsFromPoint(p.x, p.y);
  };
  const origin = hit(0).filter(el => el instanceof SVGGraphicsElement);
  const gap = path.previousElementSibling;
  for (let i = 12; i < total - 12; i++) {
    const stack = hit(i);
    const life = stack.findIndex(el => el.matches(".gt-duration,.gt-hollow-duration"));
    if (life === -1 || !stack.includes(path)) continue;
    return { sourceOnTop: origin[0]?.matches(".gt-route-source"), crossingOnTop: stack.indexOf(gap) >= 0 && stack.indexOf(gap) < life };
  }
  return { sourceOnTop: origin[0]?.matches(".gt-route-source"), crossingOnTop: null };
}

test("L: page scrolling swaps an adjacent-lane curve for the visible endpoint's named tip and restores it", async (t) => {
  const page = await pageFor(t, { viewport: { width: 1440, height: 900 } });
  // Force one conditional tip off the plot regardless of platform font metrics; Key and lists keeps it reachable.
  await page.addStyleTag({ content: '#states .gt-measure [aria-label="To Second Austrian Republic"] { min-width: 100000px; }' });
  await page.locator("#states-period").selectOption("1936-01-01/1950-01-01");
  await nextFrame(page);
  const root = page.locator("#states");
  const curve = root.locator('.gt-calendar-route[data-route-ids*="nazi>at-second"] path.gt-route[d*=" C "]');
  const tips = root.locator('.gt-wire-stub[data-gt-action*="nazi>at-second"]');
  await page.addStyleTag({ content: "#states svg :is(path,line,circle) { pointer-events: visiblePainted; }" });
  const positions = await curve.evaluate((p) => {
    const top = p.ownerSVGElement.getBoundingClientRect().top + scrollY;
    const source = top + p.getPointAtLength(0).y, target = top + p.getPointAtLength(p.getTotalLength()).y;
    return { both: (source + target - innerHeight) / 2, onlySource: target - innerHeight - 24, onlyTarget: source + 24 };
  });
  for (const [position, clipped] of [["both", false], ["onlySource", true], ["onlyTarget", true], ["both", false]]) {
    await page.evaluate((y) => window.scrollTo(0, y), positions[position]);
    await nextFrame(page);
    // A painted vertical SVG stroke can have zero bounding-box width.
    assert.equal(await curve.evaluate(p => p.getBoundingClientRect().height > 0), !clipped, position);
    if (!clipped) {
      assert.equal((await curve.evaluate(inspectWirePaint)).sourceOnTop, true);
      const crossings = [];
      for (const p of await root.locator('.gt-calendar-route path.gt-route[d*=" C "]').all()) {
        const crossing = (await p.evaluate(inspectWirePaint)).crossingOnTop;
        if (crossing !== null) crossings.push(crossing);
      }
      assert.ok(crossings.includes(true), "at least one visible curve crosses a lifespan");
      assert.ok(!crossings.includes(false), "a lifespan must not cover the crossing gap");
    }
    assert.deepEqual(await tips.allTextContents(), position === "onlyTarget" ? ["From Nazi Germany"] : [], position);
  }
  await page.evaluate((y) => window.scrollTo(0, y), positions.onlyTarget);
  await nextFrame(page);
  const from = tips.filter({ hasText: "From Nazi Germany" });
  // Relationships whose tips are clipped stay reachable from the merged list in Key and lists.
  const lists = root.getByRole("button", { name: "Key and lists", exact: true });
  await lists.click();
  const listed = root.locator(`.gt-lists .gt-transition button[data-gt-action='["edge","nazi>at-second"]']`);
  assert.equal(await listed.count(), 1);
  await listed.focus();
  await page.keyboard.press("Enter");
  await nextFrame(page);
  assert.equal(await listed.getAttribute("aria-pressed"), "true");
  await page.keyboard.press("Escape");
  await lists.click();
  await page.locator("#states-period").selectOption("1936-01-01/1950-01-01");
  await nextFrame(page);
  await page.evaluate((y) => window.scrollTo(0, y), positions.onlyTarget);
  await nextFrame(page);
  await from.evaluate((b) => b.focus({ preventScroll: true }));
  await page.keyboard.press("Enter");
  await nextFrame(page);
  assert.equal(await focusedMark(page, "#states"), '["node","nazi"]');
});

test("L / M2: clipping a traced curve keeps its pulse on the visible continuation", async (t) => {
  const page = await pageFor(t, { viewport: { width: 1440, height: 900 }, reducedMotion: "no-preference" });
  await page.locator("#states-period").selectOption("1936-01-01/1950-01-01");
  const root = page.locator("#states");
  const edge = "nazi>at-second";
  const selector = `.gt-calendar-route[data-route-ids*="${edge}"] path.gt-route[d*=" C "]`;
  await root.locator(selector).first().waitFor({ state: "attached" });
  const report = await root.evaluate(async (root, { edge, selector }) => {
    const observe = () => new Promise(requestAnimationFrame);
    const curve = () => root.querySelector(selector);
    const positions = (path) => {
      const top = path.ownerSVGElement.getBoundingClientRect().top + scrollY;
      const source = top + path.getPointAtLength(0).y, target = top + path.getPointAtLength(path.getTotalLength()).y;
      return { both: (source + target - innerHeight) / 2, onlySource: target - innerHeight - 24 };
    };
    const visible = (path) => (path?.getBoundingClientRect().height ?? 0) > 0;
    window.scrollTo(0, positions(curve()).both);
    await observe();
    await observe();
    const node = root.querySelector('.gt-dated-card[data-gt-action=\'["node","at-second"]\']');
    if (node) node.click();
    else {
      root.querySelector('.gt-group-label[data-gt-action*="at-second"]').focus();
      root.querySelector('.gt-preview button[aria-label*="Second Austrian Republic"]').click();
    }
    await observe();
    window.scrollTo(0, positions(curve()).both);
    const pulses = () => [...root.querySelectorAll(`.graphiti-trace-pulse[data-trace-edge="${edge}"]`)];
    for (let frame = 0; frame < 12 && !pulses().length; frame++) await observe();
    const curveBefore = pulses().some((path) => path.getAttribute("d").includes(" C ") && visible(path));
    window.scrollTo(0, positions(curve()).onlySource);
    await observe();
    await observe();
    const tipAfter = pulses().some((path) => path.getAttribute("d").includes(" L ") && visible(path));
    return { curveBefore, curveClipped: !visible(curve()), tipAfter };
  }, { edge, selector });
  assert.deepEqual(report, { curveBefore: true, curveClipped: true, tipAfter: true });
});

test("L: a simple succession preserves its dated action when its decades caption is omitted", async (t) => {
  const page = await pageFor(t, { viewport: { width: 1440, height: 900 } });
  const scope = page.locator("#states");
  const edge = '[data-gt-action=\'["edge","dfy>fpry"]\']';
  for (const [range, plotted] of [["1905-01-01/1962-01-01", false], ["1944-05-01/1946-01-08", true]]) {
    await page.locator("#states-period").evaluate((select, range) => {
      select.add(new Option(range, range)); select.value = range; select.dispatchEvent(new Event("change"));
    }, range);
    await nextFrame(page);
    // An animated level change draws its relationship layer over the following frames.
    if (plotted) await scope.locator(`.gt-labels ${edge}`).waitFor({ state: "attached" });
    else {
      await page.waitForFunction(() => document.querySelector("#states .gt-labels [data-gt-action^='[\"edge\"']"));
      for (let frame = 0; frame < 20; frame++) await nextFrame(page);
    }
    assert.equal(await scope.locator(`.gt-labels ${edge}`).count(), Number(plotted));
    if (!plotted) await scope.getByRole("button", { name: "Key and lists", exact: true }).click();
    const sentence = scope.locator(`${plotted ? ".gt-labels" : ".gt-lists"} ${edge}`);
    if (plotted) {
      assert.match(await sentence.textContent(), /^succession · Nov 1945$/i);
      assert.match(await sentence.getAttribute("title"),
        /Democratic Federal Yugoslavia became Federal People's Republic of Yugoslavia.*Nov 1945/);
      assert.match(await sentence.getAttribute("aria-label"), /Nov 1945/);
    } else assert.match(await sentence.textContent(),
      /1945.*Democratic Federal Yugoslavia became Federal People's Republic of Yugoslavia/);
    if (!plotted) {
      await scope.getByRole("button", { name: "Key and lists", exact: true }).click();
      const tip = scope.locator('.gt-labels .gt-wire-stub[data-gt-action*="nazi>zone-us"]').filter({ hasText: "To American occupation zone" });
      if (await tip.count()) {
        await tip.focus();
        await page.keyboard.press("Enter");
        await page.waitForFunction(() => document.activeElement?.dataset.gtAction === '["node","zone-us"]');
        await page.keyboard.press("Escape");
      }
    }
  }
});

test("L: a wide vertical plot preserves wheel anchors, drag distance and unfocused reveal", async (t) => {
  const page = await pageFor(t);
  await page.evaluate(async () => {
    const { createTimeline } = await import("/dist/timeline.js");
    const { mountTimeline } = await import("/dist/timeline-browser.js");
    const { states, statesOptions } = await import("/demo/ww2-fixtures.mjs");
    const model = createTimeline(states, statesOptions);
    if (!model.ok) throw new Error(JSON.stringify(model.diagnostics));
    const host = document.createElement("div");
    host.id = "probe";
    host.style.width = "340px";
    document.querySelector("main").prepend(host);
    window.probe = mountTimeline(host, model.value, {
      density: "compact", maxPlotHeight: 640, nodeLabel: (node) => node.label,
    });
    window.probe.setOrientation("vertical");
  });
  const plot = page.locator("#probe .gt-viewport");
  await nextFrame(page);
  await plot.evaluate((node) => {
    node.scrollIntoView({ block: "start" });
  });
  assert.equal(await page.locator("#probe .gt-axis").count(), 1);
  assert.ok(await plot.evaluate((node) => node.scrollWidth > node.clientWidth));
  const before = await viewOf(page);
  const { x, y } = await geometry(plot);
  await plot.locator(".gt-surface").dispatchEvent("wheel", {
    clientX: x + 35, clientY: y + 80, deltaY: -160, ctrlKey: true, cancelable: true,
  });
  await nextFrame(page);
  const zoom = await viewOf(page);
  assert.ok(span(zoom.domain) < span(before.domain));
  const anchor = (80 - 16) / (640 - 32);
  assert.ok(Math.abs(dayAt(before.domain, anchor) - dayAt(zoom.domain, anchor)) < span(before.domain) / 608);
  await page.mouse.move(x + 35, y + 310);
  await page.mouse.down();
  await page.mouse.move(x + 35, y + 330);
  await page.mouse.up();
  await nextFrame(page);
  const drag = await viewOf(page);
  assert.ok(Math.abs((zoom.domain.start - drag.domain.start) / span(zoom.domain) - 20 / 608) < .002);
  await page.evaluate(() => window.probe.fit());
  await nextFrame(page);
  const last = plot.locator(".gt-node-label").last();
  await last.evaluate((button) => window.probe.reveal({ kind: "node", id: JSON.parse(button.dataset.gtAction)[1] }));
  await nextFrame(page);
  assert.ok(await plot.evaluate((node) => {
    const box = node.getBoundingClientRect();
    const selected = node.querySelector('.gt-node-label[aria-pressed="true"]');
    const rect = selected.getBoundingClientRect();
    return node.scrollLeft > 0 && rect.left >= box.left && rect.right <= box.right &&
      rect.top >= box.top && rect.bottom <= box.bottom && selected !== document.activeElement;
  }));
});

async function mountNamedHistory(t) {
  const page = await pageFor(t, { viewport: { width: 390, height: 844 }, hasTouch: true,
    permissions: ["clipboard-read", "clipboard-write"] });
  await page.evaluate(async () => {
    const { createTimeline } = await import("/dist/timeline.js");
    const { mountTimeline } = await import("/dist/timeline-browser.js");
    const nodes = [
      { id: "origin", label: "Original Maritime Signal and Communications Station", lane: "coast", date: "1850-01-01" },
      { id: "fern", label: "Fern Watch", lane: "inland", date: "2000-12-31" },
      { id: "heath", label: "Heath Watch", lane: "inland", date: "2001-01-02" },
    ].map((node) => ({ kind: "station", ...node }));
    const edges = [
      { id: "fern-split", source: "origin", target: "fern", kind: "split", title: "Reorganization of the Fern district" },
      { id: "heath-split", source: "origin", target: "heath", kind: "split", title: "Transfer of the Heath service" },
      ...Array.from({ length: 28 }, (_, i) => ({
        id: `relay-${i}`, source: "fern", target: "origin", kind: `relay-${i}`, title: `Relay record ${i}`,
      })),
    ];
    const model = createTimeline({ nodes, edges }, {
      placementOf: ({ date }) => ({ kind: "point", date: { value: date } }),
      edgePlacementOf: () => ({ kind: "point", date: { value: "1952" } }),
      isStructural: (edge) => edge.kind === "split",
      lanes: { order: ["coast", "inland"], of: ({ lane }) => lane },
    });
    if (!model.ok) throw new Error(JSON.stringify(model.diagnostics));
    const host = document.createElement("div");
    host.style.setProperty("--gt-height", "360px");
    document.querySelector("main").prepend(host);
    const register = { marker: 8, name: "Heath transfer register", href: "/#transfer" };
    const audit = { marker: 3, name: "Heath transfer audit", href: "/#transfer-audit" };
    let transferCitations = [register];
    const padded = { ...model.value, extent: { ...model.value.extent, end: Date.UTC(2080, 0, 1) / 86400000 } };
    window.probe = mountTimeline(host, padded, {
      name: "Named history", density: "compact",
      nodeLabel: ({ label }) => label,
      laneTitle: (lane) => lane,
      groupTitle: () => "Inland signal service and watch station foundations",
      edgeLabel: ({ title }) => title,
      edgeTypeLabel: ({ kind }) => kind === "split" ? "Split" : "Signal relay",
      nodeCitations: ({ id }) => id === "heath" ? [
        { marker: "A", name: "Heath station register", href: "/#register" },
      ] : undefined,
      edgeCitations: ({ id }) => id === "heath-split" ? transferCitations : undefined,
    });
    window.refreshNamedHistory = (sources, useDefaultMarkers = false) => {
      const entries = sources === "both" ? [register, audit] :
        sources === "reordered" ? [audit, register] : sources === "audit" ? [audit] : [register];
      transferCitations = useDefaultMarkers ? entries.map(({ name, href }) => ({ name, href })) : entries;
      window.probe.update(padded);
    };
  });
  return page;
}

test("L: calendar names groups, fits route badges and preserves exact relationships across clipped dates", async (t) => {
  const page = await mountNamedHistory(t);
  const root = page.getByRole("region", { name: "Named history" });
  const plot = root.locator(".gt-viewport");
  const detail = root.locator(".gt-inspector");
  for (const [width, height, orientation] of [[390, 844, "vertical"], [1440, 900, "horizontal"]]) {
    await page.setViewportSize({ width, height });
    const before = await viewOf(page);
    await page.evaluate((orientation) => window.probe.setOrientation(orientation), orientation);
    await nextFrame(page);
    assert.deepEqual((await viewOf(page)).domain, before.domain);
    assert.deepEqual((await labelOverlaps(root)).overlaps, []);
    assert.ok(await root.locator(".gt-labels :is(.gt-label, .gt-lane-title, .gt-edge-label)").evaluateAll((labels) =>
      labels.every((e) => e.scrollWidth <= e.clientWidth + 1 && e.scrollHeight <= e.clientHeight + 1)));
    assert.ok(await plot.locator(".gt-calendar-route path[d*=' C ']").count(), "sweeping bends remain on the plot");
    const group = plot.getByRole("button", { name: /Inland signal service.*2 members.*2000.*2001/ })
      .and(plot.locator(".gt-group-label"));
    const preview = root.locator(".gt-preview");
    const unchanged = await viewOf(page);
    await group.hover();
    assert.equal(await preview.locator("li").count(), 2);
    await page.keyboard.press("Escape");
    await preview.waitFor({ state: "hidden" });
    await group.tap();
    await preview.waitFor();
    assert.deepEqual(await viewOf(page), unchanged);
    assert.ok(await preview.getByRole("button", { name: "Show: Heath Watch. Jan 2001" }).isVisible());
    await assertCitations(preview.locator("li").filter({ hasText: "Heath Watch" }).locator("small"),
      [["A", "Heath station register", "/#register"]]);
    if (width < 600) {
      assert.deepEqual(await preview.evaluate((element) => {
        const bounds = element.getBoundingClientRect();
        return [getComputedStyle(element).position, bounds.left,
          bounds.right === document.documentElement.clientWidth, bounds.bottom];
      }), ["fixed", 0, true, height]);
    }
    await page.keyboard.press("Escape");
    await plot.focus();
    await group.focus();
    await page.keyboard.press("Tab");
    const member = preview.getByRole("button", { name: /Fern Watch/ });
    assert.ok(await member.evaluate((button) => button === document.activeElement));
    await page.keyboard.press("Tab");
    const marker = preview.getByRole("link", { name: "Source A: Heath station register" });
    assert.ok(await marker.evaluate((link) => link === document.activeElement));
    await page.evaluate(() => window.refreshNamedHistory());
    await nextFrame(page);
    assert.ok(await marker.evaluate((link) => link === document.activeElement));
    await member.focus();
    await page.keyboard.press("ArrowDown");
    assert.ok(await preview.getByRole("button", { name: /Heath Watch/ }).evaluate((button) =>
      button === document.activeElement));
    await page.keyboard.press("ArrowUp");
    await page.setViewportSize({ width: width + 12, height });
    await nextFrame(page);
    const restored = await preview.evaluate((element) => ({
      visible: !element.hidden, focused: document.activeElement?.getAttribute("aria-label"),
      rows: [...element.querySelectorAll("li button")].map((button) => button.getAttribute("aria-label")),
    }));
    assert.deepEqual(restored, { visible: true, focused: "Show: Fern Watch. Dec 2000",
      rows: ["Show: Fern Watch. Dec 2000", "Show: Heath Watch. Jan 2001"] });
    await page.evaluate(() => window.refreshNamedHistory());
    await nextFrame(page);
    assert.ok(await member.evaluate((button) => button === document.activeElement));
    await page.keyboard.press("Escape");
    assert.ok(await group.evaluate((button) => button === document.activeElement));
    await preview.waitFor({ state: "hidden" });
    await plot.focus();
    await group.focus();
    await preview.getByRole("button", { name: "Open group in place" }).focus();
    await page.keyboard.press("Enter");
    await detail.getByRole("button", { name: "Fern Watch. Dec 2000" }).waitFor();
    await assertCitations(detail.locator("li").filter({ hasText: "Heath Watch." }).locator(".graphiti-cited-control").first(),
      [["A", "Heath station register", "/#register"]]);
    await page.keyboard.press("Escape");
    await nextFrame(page);
    assert.match(await focusedMark(page, '[aria-label="Named history"]') ?? "", /^\["group",/);
    await plot.focus();
    await group.focus();
    await preview.getByRole("button", { name: /^Zoom to / }).click();
    const zoomed = await viewOf(page);
    assert.ok(span(zoomed.domain) < span(unchanged.domain));
    assert.deepEqual({ ...zoomed, domain: unchanged.domain }, unchanged);
    await page.evaluate((view) => window.probe.setView(view), unchanged);
    await nextFrame(page);
    await plot.focus();

    const name = /2 Split relationships: Original Maritime.*\u2192 Inland signal service/;
    const badge = root.getByRole("button", { name });
    assert.equal(await badge.textContent(), "Split \u00b7 1952");
    assert.match(await badge.getAttribute("title"), /Original Maritime.*Split.*Fern Watch.*1952/);
    await badge.hover();
    await preview.getByRole("button", { name: /Select: Original Maritime.*Heath Watch.*Transfer of the Heath service.*1952/ }).waitFor();
    await page.keyboard.press("Escape");
    await badge.tap();
    assert.equal(await preview.locator("li").count(), 2);
    await assertCitations(preview.locator("li").filter({ hasText: "Transfer of the Heath service" }).locator("small"),
      [[8, "Heath transfer register", "/#transfer"]]);
    assert.match(await preview.innerText(), /Transfer of the Heath service.*1952/);
    assert.deepEqual(await viewOf(page), unchanged);
    await preview.getByRole("button", { name: "Show all endpoints" }).click();
    assert.deepEqual((await preview.locator(".gt-preview-endpoints button").allTextContents()).sort(),
      ["Fern Watch", "Heath Watch", "Original Maritime Signal and Communications Station"]);
    await preview.getByRole("button", { name: "Copy as text" }).click();
    await preview.getByRole("status").getByText("Relationships copied.").waitFor();
    const copied = await page.evaluate(() => navigator.clipboard.readText());
    assert.match(copied, /Original Maritime.*Fern Watch.*Reorganization.*1952$/m);
    assert.match(copied, /Original Maritime.*Heath Watch.*Transfer.*1952 \[8\].*\[8\] Heath transfer register \(https?:\/\/[^)]+\/#transfer\)/);
    assert.deepEqual((await viewOf(page)).selection, unchanged.selection);
    await page.evaluate(() => window.refreshNamedHistory("both"));
    await preview.getByRole("link", { name: "Source 3: Heath transfer audit" }).waitFor();
    const register = preview.getByRole("link", { name: "Source 8: Heath transfer register" });
    await register.focus();
    await page.evaluate(() => window.refreshNamedHistory("reordered"));
    await nextFrame(page);
    assert.deepEqual(await preview.getByRole("link").allTextContents(), ["[3]", "[8]"]);
    assert.equal(await page.evaluate(() => document.activeElement?.getAttribute("aria-label")), "Source 8: Heath transfer register");
    await page.evaluate(() => window.refreshNamedHistory("both", true));
    await preview.getByRole("link", { name: "Source 1: Heath transfer register" }).focus();
    await page.evaluate(() => window.refreshNamedHistory("reordered", true));
    const renumberedRegister = preview.getByRole("link", { name: "Source 2: Heath transfer register" });
    assert.ok(await renumberedRegister.evaluate((link) => link === document.activeElement),
      "the same source retains focus when its default marker changes");
    await page.evaluate(() => window.refreshNamedHistory("audit"));
    await renumberedRegister.waitFor({ state: "detached" });
    const transfer = preview.getByRole("button", { name: /Select: Original Maritime.*Heath Watch.*Transfer of the Heath service/ });
    assert.ok(await transfer.evaluate((button) => button === document.activeElement));
    await page.keyboard.press("Escape");
    await plot.focus();
    // A data update lays out in an early task and renders on the next frame; focus between them still previews.
    assert.equal(await root.evaluate((element, label) => new Promise((resolve) => requestAnimationFrame(() => {
      const preview = element.querySelector(".gt-preview");
      const badgeFor = () => [...element.querySelectorAll(".gt-labels button")]
        .find((button) => button.getAttribute("aria-label") === label);
      const painted = badgeFor();
      window.refreshNamedHistory();
      const early = new MessageChannel();
      early.port1.onmessage = () => {
        // The painted badge, unless this frame already rendered its replacement.
        (painted.isConnected ? painted : badgeFor()).focus();
        resolve(preview.querySelectorAll("li").length);
      };
      early.port2.postMessage(null);
    })), await badge.getAttribute("aria-label")), 2);
    await nextFrame(page);
    await page.keyboard.press("Escape");
    await page.evaluate(() => window.refreshNamedHistory());
    await plot.focus();
    await badge.focus();
    assert.equal(await preview.locator("li").count(), 2);
    await page.keyboard.press("Tab");
    await page.keyboard.press("Enter");
    assert.deepEqual((await viewOf(page)).selection, { kind: "edge", id: "fern-split" });
    await detail.getByText("1952", { exact: true }).waitFor();
    await page.keyboard.press("Escape");
  }
  const list = root.locator(".gt-stubs");
  const listsButton = root.getByRole("button", { name: "Key and lists", exact: true });
  await listsButton.click();
  await assertCitations(list.locator("li.gt-transition").filter({ hasText: "Heath Watch" }).locator(".graphiti-cited-control"),
    [[8, "Heath transfer register", "/#transfer"]]);
  await listsButton.click();
  await assertClippedRoutes(page, root, plot);
});

async function assertClippedRoutes(page, root, plot) {
  await page.evaluate(() => {
    const day = (year) => Date.UTC(year, 0, 1) / 86_400_000;
    window.probe.setView({ ...window.probe.getView(), domain: { start: day(1900), end: day(1980) } });
  });
  await nextFrame(page);
  const route = plot.locator('.gt-calendar-route[data-route-ids*="fern-split"] path.gt-route[d*=" C "]').first();
  const points = await route.evaluate(path => {
    const rect = path.closest(".gt-viewport").getBoundingClientRect();
    const end = path.getPointAtLength(path.getTotalLength()).matrixTransform(path.getScreenCTM());
    return { end: end.x, right: rect.right };
  });
  assert.ok(points.end > points.right, "offscreen destination stays beyond the moving plot");
  assert.deepEqual((await labelOverlaps(root)).overlaps, []);
  await root.evaluate(e => e.style.setProperty("--gt-height", "100px"));
  await page.evaluate(() => window.probe.fit());
  await nextFrame(page);
  await plot.evaluate(e => { e.scrollTop = e.scrollHeight; });
  await nextFrame(page);
  assert.ok(await root.locator(".gt-wire-stub").count(), "named tips preserve cross-lane navigation");
}

test("L: preview controls work in shadow roots and survive group and route membership updates", async (t) => {
  const page = await pageFor(t, { viewport: { width: 1440, height: 900 } });
  await page.bringToFront();
  for (const mode of ["open", "closed"]) {
    await page.evaluate(async (mode) => {
      document.querySelector("#shadow-preview-host")?.remove();
      const { createTimeline } = await import("/dist/timeline.js");
      const { mountTimeline } = await import("/dist/timeline-browser.js");
      const nodes = [
        { id: "origin", label: "Origin", lane: "coast", date: "1850-01-01" },
        { id: "fern", label: "Fern Watch", lane: "inland", date: "2000-12-31" },
        { id: "heath", label: "Heath Watch", lane: "inland", date: "2001-01-02" },
        { id: "ivy", label: "Ivy Watch", lane: "inland", date: "2001-01-03" },
      ].map((node) => ({ kind: "station", ...node }));
      const edges = [
        { id: "one", source: "origin", target: "fern", kind: "split" },
        { id: "two", source: "origin", target: "heath", kind: "split" },
        { id: "three", source: "origin", target: "ivy", kind: "split" },
      ];
      const model = (edges, members = nodes) => {
        const result = createTimeline({ nodes: members, edges }, {
          placementOf: ({ date }) => ({ kind: "point", date: { value: date } }),
          edgePlacementOf: () => ({ kind: "point", date: { value: "1952" } }),
          isStructural: () => true,
          lanes: { order: ["coast", "inland"], of: ({ lane }) => lane },
        });
        if (!result.ok) throw new Error(JSON.stringify(result.diagnostics));
        return result.value;
      };
      const host = document.createElement("div");
      host.id = "shadow-preview-host";
      document.querySelector("main").prepend(host);
      const shadow = host.attachShadow({ mode });
      const style = document.createElement("link");
      style.rel = "stylesheet";
      style.href = "/src/timeline-browser.css";
      const loaded = new Promise((resolve, reject) => {
        style.onload = resolve;
        style.onerror = reject;
      });
      const mount = document.createElement("div");
      mount.style.setProperty("--gt-height", "360px");
      shadow.append(style, mount);
      await loaded;
      window.shadowPreview = shadow;
      window.probe = mountTimeline(mount, model(edges), {
        name: "Shadow preview", nodeLabel: ({ label }) => label,
        groupTitle: () => "Watch stations", edgeGroupTitle: () => "Transfer",
      });
      window.reducePreviewRoute = () => window.probe.update(model(edges.slice(0, 2)));
      window.reducePreviewGroup = () => window.probe.update(model(edges.slice(0, 2), nodes.filter(({ id }) => id !== "ivy")));
    }, mode);
    await nextFrame(page);
    const info = await page.evaluate(() => {
      const root = window.shadowPreview;
      const badge = [...root.querySelectorAll(".gt-labels .gt-edge-label[data-gt-action]")].find((button) =>
        JSON.parse(button.dataset.gtAction)[0] === "route");
      root.querySelector(".gt-viewport").focus();
      badge?.focus();
      return { found: !!badge, rows: root.querySelectorAll(".gt-preview li").length };
    });
    assert.deepEqual(info, { found: true, rows: 3 });
    const endpointPoint = await page.evaluate(() => {
      const control = window.shadowPreview.querySelector('[data-gt-preview-key="endpoints"]');
      control.scrollIntoView({ block: "nearest" });
      const box = control.getBoundingClientRect();
      return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
    });
    await page.mouse.click(endpointPoint.x, endpointPoint.y);
    assert.deepEqual(await page.evaluate(() => {
      const root = window.shadowPreview;
      return [root.querySelector(".gt-preview").hidden,
        root.querySelector('[data-gt-preview-key="endpoints"]').getAttribute("aria-expanded")];
    }), [false, "true"], `${mode} shadow pointer must activate the control`);
    await page.evaluate(() => {
      window.shadowPreview.querySelector('[data-gt-preview-key="copy"]').focus();
      window.reducePreviewRoute();
    });
    await nextFrame(page);
    assert.deepEqual(await page.evaluate(() => {
      const root = window.shadowPreview;
      return [root.querySelector(".gt-preview").hidden, root.querySelectorAll(".gt-preview li").length,
        root.activeElement?.dataset.gtPreviewKey,
        root.querySelector('[data-gt-preview-key="endpoints"]')?.getAttribute("aria-expanded")];
    }), [false, 2, "copy", "true"]);
    assert.equal(await page.evaluate(() => {
      const root = window.shadowPreview;
      root.querySelector(".gt-viewport").focus();
      root.querySelector(".gt-group-label").focus();
      const count = root.querySelectorAll(".gt-preview li").length;
      root.querySelector('[data-gt-preview-key="zoom"]').focus();
      window.reducePreviewGroup();
      return count;
    }), 3);
    await nextFrame(page);
    assert.deepEqual(await page.evaluate(() => {
      const root = window.shadowPreview;
      return [root.querySelector(".gt-preview").hidden, root.querySelectorAll(".gt-preview li").length,
        root.activeElement?.dataset.gtPreviewKey];
    }), [false, 2, "zoom"]);
    await page.mouse.click(2, 2);
    assert.equal(await page.evaluate(() => window.shadowPreview.querySelector(".gt-preview").hidden), true);
    await page.evaluate(() => window.probe.destroy());
  }
});

test("L: an out-of-range detour marks both clipped ends without changing visible dated ports", async (t) => {
  const page = await pageFor(t);
  const results = await page.evaluate(async () => {
    const { renderTimelinePlot } = await import("/dist/timeline-plot.js");
    const { layoutTimeAnnotations, timeAnnotations } = await import("/dist/timeline-months.js");
    return ["horizontal", "vertical"].map((orientation) => {
      const vertical = orientation === "vertical";
      const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
      const labels = document.createElement("div"), axis = document.createElement("div");
      const points = [[50, 50], [150, 50], [150, 150], [75, 150]].map(([along, cross]) =>
        vertical ? { x: cross, y: along } : { x: along, y: cross });
      renderTimelinePlot(svg, labels, axis, vertical ? { width: 200, height: 100 } : { width: 100, height: 200 },
        { orientation, domain: { start: 0, end: 100 } }, {
          crossExtent: 200, laneBands: [], marks: [], containers: [],
          routes: [{ points, from: { kind: "node", id: "a" }, to: { kind: "node", id: "b" },
            structural: true, edges: [{ record: { id: "route" } }] }],
        }, () => "", (_kind, _id, name, text) => {
          const button = document.createElement("button");
          button.setAttribute("aria-label", name);
          button.textContent = text;
          return button;
        }, null, () => undefined, () => document.createElement("h3"), {
          axisCross: 0, showGroupContext: false, routeName: () => "Port A to Port B",
          routeType: () => "Transfer", measureRoute: () => ({ width: 45, height: 20 }),
          annotations: layoutTimeAnnotations(timeAnnotations(), { start: 0, end: 100 }, 100, 0,
            "months", vertical, () => ({ width: 0, height: 0 })),
        });
      return {
        continuations: [...svg.querySelectorAll(".gt-route-continuation")].map((e) => e.getAttribute("transform")),
        source: [svg.querySelector(".gt-route-source").getAttribute("cx"), svg.querySelector(".gt-route-source").getAttribute("cy")],
        target: svg.querySelector(".gt-route-arrow").getAttribute("transform"),
        name: labels.querySelector(".gt-edge-label").getAttribute("aria-label"),
      };
    });
  });
  assert.deepEqual(results.map(({ continuations }) => continuations), [
    ["translate(100 50) rotate(0)", "translate(100 150) rotate(0)"],
    ["translate(50 100) rotate(90)", "translate(150 100) rotate(90)"],
  ]);
  assert.deepEqual(results.map(({ source }) => source), [["50", "50"], ["50", "50"]]);
  assert.match(results[0].target, /^translate\(75 150\)/);
  assert.match(results[1].target, /^translate\(150 75\)/);
  for (const { name } of results) assert.match(name, /Port A to Port B.*continues outside the visible date range/);
});
