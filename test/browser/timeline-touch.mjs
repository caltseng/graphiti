import assert from "node:assert/strict";
import { states, statesOptions, statesPresentation, war, warOptions } from "../../demo/ww2-fixtures.mjs";
import { test } from "node:test";
import { dayAt, focusedMark, geometry, labelOverlaps, mountProbe, nextFrame, pageFor, span, viewOf } from "./timeline-helpers.mjs";

const longLabel = "Index of remote coastal stations and historical beacon locations";
const longNodeName = `${longLabel}. 2020-01-09`;

test("D/E/H: anchored wheel, label drag without selection, resize/orientation, and isolated teardown", async (t) => {
  const page = await pageFor(t);
  const plot = await mountProbe(page);
  const untouched = await page.locator("#long-view output").textContent();
  const start = await viewOf(page);
  const box = await geometry(plot);
  const cursor = Math.round(box.x + .35 * box.width);
  const fraction = (cursor - box.x) / box.width;
  await page.mouse.move(cursor, box.y + 8);
  await page.mouse.wheel(0, -240);
  await page.waitForFunction((original) => window.probe.getView().domain.start > original, start.domain.start);
  const zoomed = await viewOf(page);
  assert.ok(span(zoomed.domain) < span(start.domain));
  assert.ok(Math.abs(dayAt(zoomed.domain, fraction) - dayAt(start.domain, fraction)) < 1e-8);

  const root = page.locator("#probe");
  const background = await geometry(plot);
  const dragX = background.x + background.width * .65;
  await page.mouse.move(dragX, background.y + 8);
  await page.mouse.down();
  await page.mouse.move(dragX - 34, background.y + 8, { steps: 4 });
  await page.mouse.up();
  assert.ok((await viewOf(page)).domain.start > zoomed.domain.start);
  const backgroundPanned = await viewOf(page);
  await nextFrame(page);
  const label = root.locator(".gt-node-label").first();
  await label.scrollIntoViewIfNeeded();
  const mark = await label.boundingBox();
  assert.ok(mark);
  await page.mouse.move(mark.x + mark.width / 2, mark.y + mark.height / 2);
  await page.mouse.down();
  await page.mouse.move(mark.x + mark.width / 2 - 24, mark.y + mark.height / 2, { steps: 3 });
  await page.mouse.up();
  const moved = await viewOf(page);
  assert.equal(moved.selection, null);
  assert.ok(moved.domain.start > backgroundPanned.domain.start);
  assert.equal(await root.locator(".gt-inspector").isVisible(), false);

  await page.evaluate(() => {
    const view = window.probe.getView();
    window.probe.setView({ ...view, selection: { kind: "node", id: "notebook" } });
  });
  await root.getByRole("button", { name: "Switch timeline orientation" }).click();
  await page.setViewportSize({ width: 720, height: 410 });
  await nextFrame(page);
  const reoriented = await viewOf(page);
  assert.equal(reoriented.orientation, "vertical");
  assert.deepEqual(reoriented.domain, moved.domain);
  assert.deepEqual(reoriented.selection, { kind: "node", id: "notebook" });
  assert.equal(await page.locator("#long-view output").textContent(), untouched);
  await page.evaluate(async () => {
    const { createTimeline } = await import("/dist/timeline.js");
    const result = createTimeline({ nodes: [], edges: [] }, { placementOf: () => undefined, isStructural: () => false });
    if (!result.ok) throw new Error(JSON.stringify(result.diagnostics));
    window.probe.update(result.value);
  });
  assert.equal((await viewOf(page)).selection, null);
  assert.deepEqual((await viewOf(page)).domain, moved.domain);
  await root.getByText("No dated entries").waitFor();
  await page.evaluate(() => window.probe.destroy());
  assert.equal(await root.locator(".graphiti-timeline").count(), 0);
  await page.locator("#long-view").getByRole("button", { name: "Zoom in" }).click();
  await page.waitForFunction((before) => document.querySelector("#long-view output").textContent !== before, untouched);
});

test("L: a card swept under a resting cursor keeps the focused card's preview", async (t) => {
  const page = await pageFor(t);
  await mountProbe(page);
  const root = page.locator("#probe");
  const preview = root.locator(".gt-preview");
  const cards = await root.locator(".gt-labels").evaluate((labels) => [...labels.querySelectorAll("button.gt-node-label")]
    .flatMap((card) => {
      const { x, y, width, height } = card.getBoundingClientRect();
      const point = { x: Math.round(x + width / 2), y: Math.round(y + height / 2) };
      return card.contains(document.elementFromPoint(point.x, point.y)) ? [{ ...point, action: card.dataset.gtAction }] : [];
    }));
  const card = (action) => root.locator(`.gt-node-label[data-gt-action=${JSON.stringify(action)}]`);
  const previewing = [];
  for (const candidate of cards) {
    await page.mouse.move(candidate.x, candidate.y);
    if (await card(candidate.action).getAttribute("aria-expanded") === "true") previewing.push(candidate);
    if (previewing.length === 2) break;
  }
  assert.equal(previewing.length, 2, "two plotted cards open hover previews");
  const [hovered, focused] = previewing;
  await page.mouse.move(hovered.x, hovered.y);
  await card(focused.action).focus();
  const name = await preview.getAttribute("aria-label");
  assert.equal(await card(focused.action).getAttribute("aria-expanded"), "true");
  // Chromium sends this when layout or scrolling moves a card under a stationary cursor.
  await card(hovered.action).dispatchEvent("pointerover", {
    pointerType: "mouse", bubbles: true, composed: true, clientX: hovered.x, clientY: hovered.y,
  });
  assert.equal(await preview.getAttribute("aria-label"), name);
  assert.equal(await card(focused.action).getAttribute("aria-expanded"), "true");
  await page.mouse.move(hovered.x + 1, hovered.y);
  assert.equal(await card(hovered.action).getAttribute("aria-expanded"), "true", "moving the pointer still previews");
});

test("B/C/F/G: measured grouping, keyboard details and focus return, internal edge and full unplaced labels", async (t) => {
  const page = await pageFor(t);
  const root = page.locator("#station-log");
  const group = root.locator(".gt-group-label").last();
  const details = root.locator(".gt-inspector");
  const groupName = await group.getAttribute("aria-label");
  assert.match(groupName, /Group: (?!\d+ entries).+ \+ \d+ more/);
  const groupMark = await group.getAttribute("data-gt-action");
  await group.focus();
  await page.keyboard.press("Enter");
  assert.equal(await focusedMark(page, "#station-log"), groupMark);
  await page.keyboard.press("F2");
  assert.equal(await details.locator("h3").evaluate((h) => h === document.activeElement), true);
  const scrollBeforeClose = await page.evaluate(() => scrollY);
  await page.keyboard.press("Escape");
  assert.equal(await focusedMark(page, "#station-log"), groupMark);
  assert.equal(await page.evaluate(() => scrollY), scrollBeforeClose);
  await page.keyboard.press("Enter");
  await details.getByRole("button", { name: longNodeName, exact: true }).waitFor();
  await details.getByRole("button", { name: /Tide log opened.*Index of remote.*references/ }).click();
  await details.getByText("logs-index", { exact: true }).waitFor();
  await details.getByRole("button", { name: "Reveal on timeline" }).click();
  await nextFrame(page);
  assert.equal(await focusedMark(page, "#station-log"), groupMark);
  await details.getByRole("button", { name: "Close details" }).click();
  assert.equal(await focusedMark(page, "#station-log"), groupMark);
  // Clearing the selection repaints every label; focus must stay on the original mark.
  await nextFrame(page);
  assert.equal(await focusedMark(page, "#station-log"), groupMark);

  const oldRange = await root.locator("output").textContent();
  await group.focus();
  await page.keyboard.press("Shift+Equal");
  await page.waitForFunction((range) => document.querySelector("#station-log output").textContent !== range, oldRange);
  await root.getByRole("button", { name: "Fit timeline" }).click();
  await root.getByRole("button", { name: "Key and lists", exact: true }).click();
  const lists = root.getByRole("dialog", { name: "Key and lists", exact: true });
  await lists.getByRole("button", { name: /· Undated field notebook\.$/ }).click();
  await details.getByText("Date not supplied", { exact: true }).waitFor();
  await details.getByRole("button", { name: /Undated field notebook.*Atlas Field Program.*references/ }).click();
  await details.getByText("No plotted route: an endpoint is undated.", { exact: true }).waitFor();
  assert.equal(await details.getByRole("button", { name: "Reveal on timeline" }).count(), 0);
  const catalogueEntry = lists.getByRole("button", { name: /· Shoal Observatory\.$/ });
  await catalogueEntry.focus();
  await page.keyboard.press("Enter");
  await details.getByRole("button", { name: "Reveal on timeline" }).focus();
  await page.keyboard.press("Enter");
  await nextFrame(page);
  await page.keyboard.press("Escape");
  assert.equal(await catalogueEntry.evaluate((button) => button === document.activeElement), true);

  const plot = await mountProbe(page);
  const base = (await viewOf(page)).domain;
  const mapNode = plot.getByRole("button", { name: "First coastwide signal map. 2010-08-11", exact: true });
  assert.equal(await mapNode.count(), 0);
  await page.evaluate(() => {
    const state = window.probe.getView();
    window.probe.setView({ ...state, domain: { start: 10000, end: state.domain.end } });
  });
  await nextFrame(page);
  await plot.getByRole("button", { name: /^Relay commissioned\./ }).waitFor();
  await mapNode.waitFor();
  await plot.getByRole("button", { name: /^Group:/ }).waitFor();
  const dates = await plot.locator(".gt-duration:not(.gt-overscan *, .gt-tiles *)").evaluateAll((lines) => lines.map((line) =>
    Math.abs(Number(line.getAttribute("x2")) - Number(line.getAttribute("x1")))));
  assert.ok(base.start < 10000);
  assert.equal(dates.length, 0, "no known duration extends into the late window");
  await page.evaluate(() => window.probe.fit());
  await nextFrame(page);
  assert.equal(await mapNode.count(), 0);
  const lengths = await plot.locator(".gt-duration").evaluateAll((lines) => lines.map((line) =>
    Math.abs(Number(line.getAttribute("x2")) - Number(line.getAttribute("x1")))));
  assert.ok(lengths.some((n) => n > 200) && lengths.some((n) => n > 0 && n < 1));
  const windowLine = plot.locator(".gt-window.gt-dashed");
  const timeBounds = (line) => [line.getAttribute("x1"), line.getAttribute("x2")];
  const originalWindow = await windowLine.evaluate(timeBounds);
  await page.evaluate(async () => {
    const { createTimeline } = await import("/dist/timeline.js");
    const { stationLog, timelineOptions } = await import("/demo/fixtures.mjs");
    const nodes = stationLog.nodes.map((node) => node.id !== "survey" ? node : {
      ...node, at: { ...node.at, earliest: { ...node.at.earliest, approximate: true } },
    });
    const result = createTimeline({ nodes, edges: stationLog.edges }, timelineOptions);
    if (!result.ok) throw new Error(JSON.stringify(result.diagnostics));
    window.probe.update(result.value);
  });
  await plot.getByText("Uncertain window; Earliest: Approximate · month precision; Latest: month precision",
    { exact: true }).waitFor();
  assert.deepEqual(await windowLine.evaluate(timeBounds), originalWindow);
});

test("E: Chromium touch pinch, one-finger continuation, cancellation and fresh tap", async (t) => {
  const page = await pageFor(t, { hasTouch: true, isMobile: true, viewport: { width: 390, height: 780 } });
  const plot = await mountProbe(page);
  const box = await geometry(plot);
  const cdp = await page.context().newCDPSession(page);
  const cx = Math.round(box.x + box.width / 2);
  const y = Math.round(box.y + 9);
  const finger = (id, x) => ({ id, x, y });
  const send = (type, ...touchPoints) => cdp.send("Input.dispatchTouchEvent", { type, touchPoints });
  const initial = (await viewOf(page)).domain;
  await send("touchStart", finger(1, cx - 25));
  await send("touchStart", finger(2, cx + 25));
  await send("touchMove", finger(1, cx - 60), finger(2, cx + 60));
  await page.waitForFunction((width) => {
    const { start, end } = window.probe.getView().domain;
    return end - start < width * .85;
  }, span(initial));
  const pinched = (await viewOf(page)).domain;
  await send("touchEnd", finger(2, cx + 60));
  assert.deepEqual((await viewOf(page)).domain, pinched);
  await send("touchMove", finger(1, cx - 78));
  await page.waitForFunction(() =>
    Number.parseFloat(document.querySelector("#probe .gt-frame").style.getPropertyValue("--gt-pan")) < 0);
  assert.deepEqual((await viewOf(page)).domain, pinched, "the one-finger continuation does not relayout mid-drag");
  await send("touchCancel");
  const canceled = await viewOf(page);
  assert.equal(canceled.selection, null);
  assert.equal(await plot.locator(".is-panning").count(), 0);

  await page.evaluate(() => window.probe.fit());
  await nextFrame(page);
  await send("touchStart", finger(1, cx - 50));
  await send("touchStart", finger(2, cx + 50));
  await send("touchMove", finger(1, cx - 30), finger(2, cx + 50));
  await send("touchMove", finger(1, cx - 30), finger(2, cx + 70));
  await nextFrame(page);
  assert.equal(await plot.locator(".is-panning").count(), 1);
  assert.deepEqual((await viewOf(page)).domain, initial);
  await send("touchCancel");

  // With the right contact moving left, clamping the intermediate zoom would move the anchored day.
  await page.evaluate(({ start, end }) => {
    const view = window.probe.getView();
    const width = end - start;
    window.probe.setView({ ...view, domain: { start: start + .24 * width, end: start + .64 * width } });
  }, initial);
  await nextFrame(page);
  const x1 = Math.round(box.x + .55 * box.width);
  const x2 = Math.round(box.x + .95 * box.width);
  const x3 = Math.round(box.x + .75 * box.width);
  const previousFraction = ((x1 + x2) / 2 - box.x) / box.width;
  const nextFraction = ((x1 + x3) / 2 - box.x) / box.width;
  const beforeBoundaryZoom = (await viewOf(page)).domain;
  await send("touchStart", finger(1, x1));
  await send("touchStart", finger(2, x2));
  await send("touchMove", finger(1, x1), finger(2, x3));
  await page.waitForFunction((width) => {
    const { start, end } = window.probe.getView().domain;
    return end - start > width * 1.8;
  }, span(beforeBoundaryZoom));
  const boundaryZoom = (await viewOf(page)).domain;
  assert.ok(boundaryZoom.start > initial.start);
  assert.ok(Math.abs(dayAt(boundaryZoom, nextFraction) - dayAt(beforeBoundaryZoom, previousFraction)) < 1e-8);
  await send("touchCancel");
  await page.locator("#probe").getByRole("button", { name: "Fit timeline" }).tap();
  await nextFrame(page);
  await plot.locator(".gt-node-label").first().tap();
  assert.equal((await viewOf(page)).selection?.kind, "node");
});

test("G: desktop, short landscape and 320px portrait, dark mode and untruncated labels", async (t) => {
  const page = await pageFor(t, { colorScheme: "light" });
  await page.locator("#station-log .gt-labels").getByText(
    "Uncertain window; Earliest: month precision; Latest: month precision", { exact: true },
  ).waitFor();
  await page.locator("#long-view .gt-labels").getByText("year precision", { exact: true }).waitFor();
  await page.locator("#long-view .gt-labels").getByText("Approximate · year precision", { exact: true }).waitFor();
  for (const [width, height] of [[1280, 900], [667, 320], [320, 680]]) {
    await page.setViewportSize({ width, height });
    await nextFrame(page);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
      `page overflows at ${width}x${height}`);
    assert.ok(await page.locator("#station-log .gt-viewport").evaluate((node) => node.clientHeight >= 130));
    assert.ok(await page.locator("#station-log .gt-label").evaluateAll((labels) =>
      labels.length > 0 && labels.every((button) => button.scrollWidth <= button.clientWidth + 1 &&
        button.scrollHeight <= button.clientHeight + 1)));
  }
  await page.getByRole("button", { name: "Dark theme" }).click();
  assert.equal(await page.locator("html").getAttribute("data-theme"), "dark");
  const station = page.locator("#station-log");
  await station.getByRole("button", { name: "Key and lists", exact: true }).click();
  await station.getByRole("dialog", { name: "Key and lists", exact: true }).getByRole("button", {
    name: `2020-01-09 · ${longLabel}.`, exact: true,
  }).click();
  assert.equal(await station.locator(".gt-inspector h3").textContent(), longLabel);
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth === window.innerWidth));
});


test("L: coarse-pointer landscape overview retains compact touch targets", async (t) => {
  const page = await pageFor(t, { hasTouch: true, isMobile: true, viewport: { width: 1024, height: 768 } });
  const root = page.locator("#states");
  await root.locator(".gt-lane-title").first().waitFor();
  assert.equal(await root.locator(".graphiti-timeline").getAttribute("data-level"), "overview");
  const boxes = await root.locator(".gt-labels .gt-label").evaluateAll(nodes =>
    nodes.map(n => [n.offsetWidth, n.offsetHeight]));
  assert.ok(boxes.length && boxes.every(([w, h]) => w >= 44 && h >= 44));
});

for (const [width, height] of [[1440, 900], [390, 844]]) {
  test(`L/M: WWII calendar names, dates and plotted relationships at ${width}x${height}`, async (t) => {
    const page = await pageFor(t, { viewport: { width, height }, hasTouch: width === 390 });
    for (const [id, data] of [["states", states], ["war", war]]) {
      const root = page.locator(`#${id}`);
      const plot = root.locator(".gt-viewport");
      const periods = id === "states" ? ["", "1936-01-01/1950-01-01", "1943-01-01/1946-01-01",
        "1945-04-01/1945-11-01", "1945-06-05/1945-06-06"] : ["", "1944-04-01/1945-10-01"];
      const switcher = root.getByRole("button", { name: "Switch timeline orientation" });
      for (const orientation of ["horizontal", "vertical"]) {
        // Narrow detail levels default to vertical; choosing an orientation explicitly keeps it.
        if (await plot.getAttribute("data-orientation") !== orientation) await switcher.click();
        else if (width < 600) {
          await switcher.click();
          await switcher.click();
        }
        for (const period of periods) {
          await page.locator(`#${id}-period`).selectOption(period);
          await nextFrame(page);
          const label = `${id} ${orientation} ${period || "fit"}`;
          const [start, end] = period.split("/");
          const [columns, level] = await root.locator(".graphiti-timeline").evaluate((node) =>
            [node.hasAttribute("data-columns"), node.dataset.level]);
          assert.equal(await root.locator(".gt-lane-picker").count(), 0, label);
          const shown = await root.locator(".gt-lane[data-lane]:not(.gt-tiles *)")
            .evaluateAll((lanes) => lanes.map((lane) => lane.dataset.lane));
          assert.equal(columns, orientation === "vertical" && level !== "overview", label);
          const laneOf = (id === "states" ? statesOptions : warOptions).lanes.of;
          const expected = data.nodes.filter((node) => {
            const { at } = node;
            const first = (at.date ?? at.start).value;
            const last = at.end?.date?.value ?? first;
            return (!columns || shown.includes(laneOf(node))) && (!period || first < end && (last >= start ||
              (columns || id === "states" && orientation === "horizontal") && at.end?.kind === "ongoing"));
          });
          await plot.evaluate((node) => node.scrollTo(0, 0));
          await nextFrame(page);
          const result = await plot.evaluate((node) => {
            // Overscan tiles hold inert copies of neighbouring spans; only the painted drawing is read here.
            const all = (selector) => [...node.querySelectorAll(selector)].filter((e) => !e.closest(".gt-tiles"));
            const phone = node.closest("[data-phone-overview]") !== null;
            const cards = phone ? all(".gt-phone-row") : all(".gt-label, .gt-edge-label, .gt-lane-title");
            const frame = node.getBoundingClientRect();
            const surface = node.querySelector(".gt-surface").getBoundingClientRect();
            return {
              orientation: node.dataset.orientation,
              phone,
              lanes: all(".gt-lane-title, .gt-phone-title").length,
              overflow: document.documentElement.scrollWidth > innerWidth ||
                (node.dataset.orientation === "horizontal" ? node.scrollWidth > node.clientWidth :
                  node.scrollHeight > node.clientHeight),
              clipped: cards.filter((e) => {
                const rect = e.getBoundingClientRect();
                return !rect.width || !rect.height || rect.left < surface.left || rect.right > surface.right ||
                  rect.top < Math.min(frame.top, surface.top) || rect.bottom > surface.bottom || e.scrollWidth > e.clientWidth + 1 ||
                  e.scrollHeight > e.clientHeight + 1 || getComputedStyle(e).writingMode !== "horizontal-tb";
              }).map((e) => e.innerText),
              entries: all(phone ? ".gt-phone-row:not([data-kind='edge'])" : ".gt-label")
                .map((e) => [...JSON.parse(e.dataset.gtAction), e.innerText]),
              badges: all(phone ? ".gt-phone-row[data-kind='edge']" : ".gt-edge-label").map((e) => e.innerText),
            };
          });
          assert.equal(result.orientation, orientation);
          assert.equal(result.overflow, false, label);
          assert.deepEqual(result.clipped, [], label);
          assert.deepEqual((await labelOverlaps(root)).overlaps, [], label);
          assert.equal(result.lanes, columns ? shown.length : id === "states" ? 10 : 5);
          const names = new Map(expected.map((node) => [node.id, node.label]));
          const individual = new Set();
          const represented = [];
          for (const [kind, key, text] of result.entries) {
            const members = kind === "node" ? [key] : key;
            if (!result.phone || kind === "node") represented.push(...members);
            if (kind === "node") individual.add(key);
            const named = (member) => names.has(member) && (text.includes(names.get(member)) ||
              (id === "states" && text.includes(statesPresentation.shortLabel({ id: member }) ?? "\0")));
            const curated = id === "states" && kind === "group" && statesPresentation.curatedGroups.find(g =>
              g.members.length === members.length && g.members.every(m => members.includes(m)) && text.includes(g.title));
            assert.ok(curated || members.some(named), `${label}: ${text}`);
            if (period && !curated) for (const member of members) assert.ok(named(member), `${label}: ${member}`);
            assert.match(text, /\d{4}/);
            assert.doesNotMatch(text, /^\s*\d+ entries\b/i);
          }
          assert.deepEqual(represented.sort(), [...names.keys()].sort(), label);
          const minimum = !period && !columns ? (id === "states" ? 25 : 20) :
            period.startsWith("1936") || !period ? Math.ceil(.8 * expected.length) : expected.length;
          assert.ok(individual.size >= minimum, `${label}: ${individual.size}/${expected.length}`);
          if (id === "states" && orientation === "vertical" && period === "1943-01-01/1946-01-01" && !result.phone &&
              names.has("at-second")) {
            const card = plot.locator(`.gt-node-label[data-gt-action='["node","at-second"]']`);
            assert.match(await card.innerText(), /Apr 1945 \u2192/, label);
            assert.doesNotMatch(await card.innerText(), /1945-04-27/, label);
            assert.match(await card.getAttribute("aria-label"), /1945-04-27 to ongoing/, label);
          }
          for (const badge of result.badges) assert.doesNotMatch(badge, /^(?:Link|\d+(?: links?| × .+)?)$|↗/i);
          if (result.phone) {
            assert.equal(await plot.locator(".gt-phone-row").evaluateAll(rows => rows.every(row => {
              const box = row.getBoundingClientRect();
              return box.width >= 44 && box.height >= 44 && Number.parseFloat(getComputedStyle(row).fontSize) >= 12;
            })), true);
            const era = statesPresentation.curatedGroups[0];
            assert.deepEqual(result.entries.filter(([kind]) => kind === "group").map(([, members]) => JSON.stringify(members)).sort(),
              statesPresentation.curatedGroups.map(({ members }) => JSON.stringify([...members].sort())).sort());
            assert.equal(result.badges.length, statesPresentation.headlineRelationships.length);
            assert.ok(result.badges.some(text => /1938-03-13.*Anschluss.*Nazi Germany/s.test(text)));
            await plot.getByRole("button", { name: new RegExp(`^Named era: ${era.title}`) }).tap();
            const preview = await root.locator(".gt-preview").innerText();
            for (const id of era.members) {
              const member = names.get(id);
              assert.ok(preview.includes(member), member);
              assert.ok(preview.includes(data.nodes.find(node => node.id === id).at.start.value));
            }
            await root.getByRole("button", { name: "Close preview" }).click();
          } else if (id === "states" && !period) {
            const lists = root.getByRole("button", { name: "Key and lists", exact: true });
            await lists.click();
            await root.locator(".gt-stubs h3").waitFor();
            // Offscreen list rows skip rendering (content-visibility), so read text rather than innerText.
            const strip = await root.locator(".gt-stubs").textContent();
            await lists.click();
            for (const edge of states.edges.filter(({ source, target }) => target === "cfln" ||
              source === "gdr" || (source === "pl-exile" && target === "trjn") || target.startsWith("zone-"))) {
              for (const text of [names.get(edge.source), edge.phrase, names.get(edge.target), edge.date]) {
                assert.ok(strip.includes(text), `${label}: ${text}`);
              }
            }
          }
          if (period.startsWith("1945")) {
            for (const zone of ["us", "uk", "fr", "su"]) assert.ok(individual.has(`zone-${zone}`));
            const card = plot.locator('.gt-node-label[data-gt-action*="zone-us"]');
            await plot.focus();
            await card.focus();
            const previewCard = root.getByRole("region", { name: /Timeline preview: American occupation zone/ });
            await previewCard.waitFor();
            const preview = await previewCard.innerText();
            for (const text of ["Nazi Germany", "American occupation zone", "occupied as", "1945-06-05"]) {
              assert.ok(preview.includes(text), `${label}: ${text}`);
            }
            await page.keyboard.press("Escape");
          }
        }
      }
    }
  });
}

test("V: explicit phone detail fits proportional time at 390 and 320px", async (t) => {
  const page = await pageFor(t, { hasTouch: true, isMobile: true, viewport: { width: 390, height: 844 } },
    { launch: { ignoreDefaultArgs: ["--hide-scrollbars"] } });
  const root = page.locator("#states");
  const plot = root.locator(".gt-viewport");
  const switcher = root.getByRole("button", { name: "Switch timeline orientation" });
  for (const [expected, period] of [
    ["months", "1944-05-01/1946-01-08"],
    ["years", "1936-07-01/1950-08-08"],
    ["decades", "1905-01-01/1962-01-01"],
  ]) {
    await page.locator("#states-period").evaluate((select, value) => {
      const option = new Option("Phone comparison", value);
      select.add(option);
      select.value = value;
      select.dispatchEvent(new Event("change"));
      option.remove();
    }, period);
    await nextFrame(page);
    if (expected === "months") {
      assert.equal(await plot.getAttribute("data-orientation"), "vertical");
      await switcher.click();
    }
    for (const width of [390, 320]) {
      await page.setViewportSize({ width, height: 844 });
      await nextFrame(page);
      const [start, end] = period.split("/").map(Date.parse);
      const result = await plot.evaluate((node) => {
        const surface = node.querySelector(".gt-surface");
        const axis = node.parentElement.querySelector(".gt-axis");
        const box = surface.getBoundingClientRect();
        const dates = [...axis.querySelectorAll(".gt-date")];
        const labels = [...surface.querySelectorAll(".gt-labels :is(.gt-label, .gt-group-heading, .gt-lane-title, .gt-edge-label)")];
        return {
          level: node.closest(".graphiti-timeline").dataset.level,
          length: Number(surface.querySelector("svg").getAttribute("width")) - 32,
          client: node.clientWidth,
          scrollbar: node.offsetHeight - node.clientHeight - 2 * node.clientTop,
          page: document.documentElement.scrollWidth,
          dates: dates.map(e => [e.textContent, parseFloat(e.style.left) - 16]),
          small: [...labels, ...dates].filter(e => parseFloat(getComputedStyle(e).fontSize) < 12).length,
          clipped: labels.filter(e => {
            const rect = e.getBoundingClientRect();
            return rect.left < box.left - 1 || rect.right > box.right + 1 || rect.top < box.top - 1 ||
              rect.bottom > box.bottom + 1 || e.scrollWidth > e.clientWidth + 1 || e.scrollHeight > e.clientHeight + 1;
          }).map(e => e.textContent),
        };
      });
      assert.equal(result.level, expected);
      assert.equal(result.page, width);
      assert.equal(result.scrollbar, 0);
      assert.equal(result.length + 32, result.client);
      assert.equal(result.small, 0);
      assert.deepEqual(result.clipped, []);
      assert.deepEqual((await labelOverlaps(root)).overlaps, []);
      assert.ok(result.dates.length > 0);
      for (const [label, x] of result.dates) {
        const date = Date.parse(/^\d{4}$/.test(label) ? `${label}-01-01` : `1 ${label} UTC`);
        assert.ok(Math.abs(x - (date - start) / (end - start) * result.length) < .1, label);
      }
      await plot.evaluate((node) => { node.scrollLeft = node.scrollWidth; });
      await nextFrame(page);
      const [scroll, axisScroll, pageScroll] = await plot.evaluate((node) =>
        [node.scrollLeft, node.parentElement.querySelector(".gt-axis").scrollLeft, scrollX]);
      assert.equal(scroll, 0);
      assert.equal(axisScroll, scroll);
      assert.equal(pageScroll, 0);
      await plot.evaluate((node) => { node.scrollLeft = 0; });
    }
  }
  await page.setViewportSize({ width: 390, height: 844 });
  await plot.evaluate((node) => node.scrollIntoView({ block: "start" }));
  const box = await plot.boundingBox();
  const cdp = await page.context().newCDPSession(page);
  const touch = (type, x) => cdp.send("Input.dispatchTouchEvent", { type,
    touchPoints: x === undefined ? [] : [{ x, y: box.y + 90 }] });
  const range = root.locator(".gt-range");
  const before = await range.innerText();
  await touch("touchStart", box.x + 250);
  for (const dx of [210, 160, 100]) await touch("touchMove", box.x + dx);
  await touch("touchEnd");
  await nextFrame(page);
  const dragged = await range.innerText();
  assert.notEqual(dragged, before);
  await plot.focus();
  await plot.press("ArrowLeft");
  await nextFrame(page);
  assert.notEqual(await range.innerText(), dragged);
  assert.equal(await plot.evaluate(node => node.scrollLeft), 0);
  await plot.press("Home");
  await nextFrame(page);
  assert.equal(await root.locator(".graphiti-timeline").getAttribute("data-phone-overview"), "");
});

test("V: phone horizontal zoom and drag change the domain; resize and orientation retain state", async (t) => {
  const page = await pageFor(t, { hasTouch: true, isMobile: true, viewport: { width: 390, height: 844 } });
  await page.evaluate(async () => {
    const { createTimeline } = await import("/dist/timeline.js");
    const { mountTimeline } = await import("/dist/timeline-browser.js");
    const { states, statesOptions, statesPresentation } = await import("/demo/ww2-fixtures.mjs");
    const model = createTimeline(states, statesOptions);
    if (!model.ok) throw new Error(JSON.stringify(model.diagnostics));
    const host = document.createElement("div");
    host.id = "probe";
    document.querySelector("main").prepend(host);
    const probe = window.probe = mountTimeline(host, model.value, {
      density: "compact", nodeLabel: n => n.label, presentationData: statesPresentation, initialLanes: ["germany"],
    });
    const day = date => Date.parse(date) / 86_400_000;
    probe.setView({ ...probe.getView(), selection: { kind: "node", id: "zone-us" },
      domain: { start: day("1939-01-01"), end: day("1951-01-01") } });
  });
  const plot = page.locator("#probe .gt-viewport");
  await nextFrame(page);
  await page.evaluate(() => window.probe.setOrientation("horizontal"));
  await nextFrame(page);
  await plot.evaluate((node) => node.scrollIntoView({ block: "start" }));
  await nextFrame(page);
  const pointer = await plot.evaluate((node) => {
    const rect = node.getBoundingClientRect();
    return { x: Math.round(rect.left + 125), y: Math.round(rect.top + 100) };
  });
  const under = () => plot.evaluate((node, x) => {
    const { start, end } = window.probe.getView().domain;
    const surface = node.querySelector(".gt-surface");
    const length = (node.closest(".graphiti-timeline").hasAttribute("data-phone-overview") ? node.clientWidth :
      Number(surface.querySelector("svg").getAttribute("width"))) - 32;
    const daysPerPixel = (end - start) / length;
    return { day: start + daysPerPixel * (x - surface.getBoundingClientRect().left - 16), daysPerPixel };
  }, pointer.x);
  const assertAnchored = async (before) => {
    const { day, daysPerPixel } = await under();
    assert.ok(Math.abs(day - before.day) <= daysPerPixel, "the date under the pointer stays within one rendered pixel");
  };
  const before = await viewOf(page);
  const anchor = await under();
  await plot.evaluate((node, { x, y }) => node.querySelector(".gt-surface").dispatchEvent(new WheelEvent("wheel", {
    clientX: x, clientY: y, deltaY: -150, ctrlKey: true, bubbles: true, cancelable: true,
  })), pointer);
  await nextFrame(page);
  const zoomed = await viewOf(page);
  assert.ok(span(zoomed.domain) < span(before.domain));
  await assertAnchored(anchor);
  await page.mouse.move(pointer.x, pointer.y);
  await page.mouse.down();
  await page.mouse.move(pointer.x - 45, pointer.y, { steps: 3 });
  await page.mouse.up();
  await nextFrame(page);
  assert.equal(await plot.evaluate(e => e.scrollLeft), 0);
  assert.ok((await viewOf(page)).domain.start > zoomed.domain.start);
  await page.evaluate(view => window.probe.setView(view), zoomed);
  await nextFrame(page);
  // Use a real dated member, rather than the plot container, to exercise identity-based focus restoration.
  await plot.locator('.gt-node-label[data-gt-action=\'["node","zone-us"]\']').focus();
  const focus = () => focusedMark(page, "#probe");
  assert.equal(await focus(), '["node","zone-us"]');
  await page.setViewportSize({ width: 760, height: 844 });
  await nextFrame(page);
  assert.equal(await plot.evaluate(node => node.scrollWidth - node.clientWidth), 0);
  assert.equal(await focus(), '["node","zone-us"]');
  await page.setViewportSize({ width: 320, height: 844 });
  await nextFrame(page);
  assert.equal(await plot.evaluate(node => node.scrollWidth - node.clientWidth), 0);
  assert.equal(await focus(), '["node","zone-us"]');
  await page.evaluate(() => window.probe.setOrientation("vertical"));
  await nextFrame(page);
  assert.equal(await plot.evaluate(node => node.scrollHeight - node.clientHeight), 0);
  assert.deepEqual(await viewOf(page), { ...zoomed, orientation: "vertical" });
  assert.equal(await focus(), '["node","zone-us"]');
  await page.evaluate(() => window.probe.setOrientation("horizontal"));
  await nextFrame(page);
  assert.deepEqual(await viewOf(page), zoomed);
  assert.equal(await focus(), '["node","zone-us"]');
  await plot.focus();
  const transitionAnchor = await under();
  await plot.evaluate((node, x) => node.querySelector(".gt-surface").dispatchEvent(new WheelEvent("wheel", {
    clientX: x, clientY: node.getBoundingClientRect().top + 100, deltaY: -180, ctrlKey: true, bubbles: true, cancelable: true,
  })), pointer.x);
  await nextFrame(page);
  assert.equal(await page.evaluate(() => window.probe.getLevel()), "months");
  await assertAnchored(transitionAnchor);

  await page.setViewportSize({ width: 390, height: 844 });
  await page.evaluate(() => {
    const day = date => Date.parse(date) / 86_400_000;
    window.probe.setView({ ...window.probe.getView(), domain: { start: day("1905-01-01"), end: day("1962-01-01") } });
  });
  await nextFrame(page);
  await plot.evaluate((node) => {
    node.scrollIntoView({ block: "start" });
  });
  const pinchBox = await plot.boundingBox();
  pointer.x = Math.round(pinchBox.x + pinchBox.width / 2);
  const pinchAnchor = await under();
  const pinch = await page.context().newCDPSession(page);
  const pinchTouch = (type, radius) => pinch.send("Input.dispatchTouchEvent", { type,
    touchPoints: radius === undefined ? [] : [-1, 1].map((side, id) => ({
      id, x: pointer.x + side * radius, y: pinchBox.y + 100,
    })),
  });
  assert.equal(await page.evaluate(() => window.probe.getLevel()), "decades");
  await pinchTouch("touchStart", 100);
  await pinchTouch("touchMove", 80);
  await nextFrame(page);
  assert.equal(await page.evaluate(() => window.probe.getLevel()), "overview");
  await assertAnchored(pinchAnchor);
  const firstOverview = (await viewOf(page)).domain;
  await pinchTouch("touchMove", 73);
  await nextFrame(page);
  await pinchTouch("touchEnd");
  assert.ok(span((await viewOf(page)).domain) > span(firstOverview));
  await assertAnchored(pinchAnchor);

  pointer.x = await plot.evaluate((node) => node.getBoundingClientRect().left + node.clientLeft + node.clientWidth / 2);
  const overviewCenter = await under();
  await plot.focus();
  await plot.press("+");
  await nextFrame(page);
  assert.equal(await page.evaluate(() => window.probe.getLevel()), "decades");
  assert.equal(await plot.evaluate(node => node.scrollLeft), 0);
  await assertAnchored(overviewCenter);
});
