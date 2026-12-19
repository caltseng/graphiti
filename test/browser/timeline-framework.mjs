import assert from "node:assert/strict";
import { join } from "node:path";
import { states, statesOptions, war } from "../../demo/ww2-fixtures.mjs";
import { test } from "node:test";
import { labelOverlaps, nextFrame, pageFor } from "./timeline-helpers.mjs";

async function mountFramework(t, mock, theme, width, height, start, end, orientation) {
  const page = await pageFor(t, { viewport: { width, height }, hasTouch: mock === "m14" });
  await page.addStyleTag({ content: `
    body { margin: 0; padding: 8px; }
    body > :not(#framework-probe) { display: none; }
  ` });
  const domain = await page.evaluate(async ({ mock, theme, start, end, orientation }) => {
    const { createTimeline, resetTimelineView } = await import("/dist/timeline.js");
    const { mountTimeline } = await import("/dist/timeline-browser.js");
    const { states, statesOptions, statesLanes, statesPresentation, war } = await import("/demo/ww2-fixtures.mjs");
    const day = (date) => Date.parse(date) / 86_400_000;
    const model = createTimeline(states, statesOptions);
    if (!model.ok) throw new Error(JSON.stringify(model.diagnostics));
    const domain = { start: day(start), end: day(end) };
    // The overview mock includes empty years outside the record extent. Add
    // camera padding for capture, not synthetic nodes or dates.
    const extent = model.value.extent;
    const timeline = { ...model.value, extent: { start: Math.min(extent.start, domain.start),
      end: Math.max(extent.end, domain.end) } };
    const host = document.createElement("div");
    host.id = "framework-probe";
    document.body.prepend(host);
    window.levelChanges = [];
    const viewChanges = [];
    let redirect;
    window.probe = mountTimeline(host, timeline, {
      name: "WWII calendar framework", theme, density: "compact",
      nodeLabel: (node) => node.label,
      laneTitle: (id) => statesLanes.find((lane) => lane.id === id)?.title,
      initialView: { ...resetTimelineView(timeline), domain, orientation, ...(mock === "m14" ? { focusedLane: "germany" } : {}) },
      presentationData: {
        ...statesPresentation,
        relationshipPhrase: (edge) => edge.phrase,
        ...(mock === "m4" || mock === "m6" ? {
          ...(mock === "m4" ? { events: war.nodes.map((node) =>
            ({ id: node.id, label: node.label, placement: node.at })) } : {}),
          contextPeriods: [{ label: "Second World War",
            start: { value: "1939-09-01" }, end: { value: "1945-09-02" } }],
        } : {}),
      },
      onLevelChange: (change) => {
        window.levelChanges.push(change);
        if (redirect) {
          const domain = redirect;
          redirect = undefined;
          window.probe.setView({ ...window.probe.getView(), domain });
        }
      },
      onViewChange: (view) => viewChanges.push(view),
    });
    window.redirectOnNextLevelChange = (domain) => {
      viewChanges.length = 0;
      redirect = domain;
      return viewChanges;
    };
    return window.probe.getView().domain;
  }, { mock, theme, start, end, orientation });
  return { page, domain };
}

async function assertCalendarCards(root, domain, orientation, mock) {
  const cards = await root.locator(".gt-labels .gt-label").evaluateAll(elements => elements.map(card => {
    const [kind, key] = JSON.parse(card.dataset.gtAction);
    const svg = card.closest(".gt-surface").querySelector("svg");
    const origin = svg.querySelector("g").getScreenCTM();
    const box = card.getBoundingClientRect();
    return { ids: kind === "node" ? [key] : key, text: card.innerText,
      x: box.left - origin.e, y: box.top - origin.f,
      width: Number(svg.getAttribute("width")) - origin.e + svg.getBoundingClientRect().left - 16,
      height: Number(svg.getAttribute("height")) - 32,
      clipped: card.scrollWidth > card.clientWidth + 1 || card.scrollHeight > card.clientHeight + 1 };
  }));
  const nodes = states.nodes.filter(n => mock !== "m14" || statesOptions.lanes.of(n) === "germany");
  assert.deepEqual(cards.flatMap(card => card.ids).sort(), nodes.map(node => node.id).sort());
  for (const card of cards) {
    const start = Math.min(...card.ids.map(id => Date.parse(nodes.find(n => n.id === id).at.start.value) / 86400000));
    const vertical = orientation === "vertical";
    const expected = (start - domain.start) / (domain.end - domain.start) * (vertical ? card.height : card.width);
    assert.ok(Math.abs((vertical ? card.y : card.x) - expected) <= 2, card.text);
    assert.ok(!card.clipped && /\d{4}/.test(card.text) && !/\d{4}-\d\d-\d\d/.test(card.text), card.text);
  }
  const zones = cards.find(card => card.ids.includes("zone-us"));
  assert.ok(["zone-uk", "zone-su", "zone-fr"].every(id => zones.ids.includes(id)));
  assert.match(zones.text, /members/);
  assert.deepEqual((await labelOverlaps(root)).overlaps, []);
  assert.equal(await root.locator(".gt-column-leader, .gt-context-card").count(), 0);
}

async function assertFrameworkInteractions(page, root, key, mock) {
  if (mock === "m4") {
    await page.evaluate(() => {
      const view = window.probe.getView();
      window.probe.setView({ ...view, domain: {
        start: Date.parse("1941-01-01") / 86_400_000, end: Date.parse("1944-12-01") / 86_400_000,
      } });
    });
    await nextFrame(page);
    const position = await root.locator(".gt-viewport").evaluate((plot) => {
      const svg = plot.querySelector(".gt-surface svg");
      const origin = svg.querySelector("g").getScreenCTM().e;
      return { x: origin + (svg.getBoundingClientRect().right - 16 - origin) * .4,
        y: plot.getBoundingClientRect().top + 50 };
    });
    const atPointer = () => root.locator(".gt-viewport").evaluate((plot, x) => {
      const svg = plot.querySelector(".gt-surface svg");
      const origin = svg.querySelector("g").getScreenCTM().e;
      const { start, end } = window.probe.getView().domain;
      return start + (x - origin) / (svg.getBoundingClientRect().right - 16 - origin) * (end - start);
    }, position.x);
    let anchor = await atPointer();
    for (const [deltaY, expectedLevel] of [[100, "years"], [-140, "months"]]) {
      await root.locator(".gt-surface").dispatchEvent("wheel", {
        bubbles: true, cancelable: true, ctrlKey: true, deltaY, clientX: position.x, clientY: position.y,
      });
      await nextFrame(page);
      assert.equal(await page.evaluate(() => window.probe.getLevel()), expectedLevel);
      const nextAnchor = await atPointer();
      assert.ok(Math.abs(nextAnchor - anchor) < 1, `${expectedLevel}: ${nextAnchor - anchor} days`);
      anchor = nextAnchor;
    }
  }

  if (mock === "m2") {
    const badge = root.locator('.gt-edge-label[data-gt-action*="nazi>zone-us"]');
    const copy = root.locator('.gt-preview [data-gt-preview-key="copy"]');
    const changeFanout = async (mode) => {
      const { createTimeline } = await import("/dist/timeline.js");
      const { states, statesOptions } = await import("/demo/ww2-fixtures.mjs");
      const edges = mode === "split" ? states.edges.map(edge => edge.id === "nazi>zone-fr"
        ? { ...edge, phrase: "came under French occupation as" } : edge) : mode === "remove"
        ? states.edges.filter(edge => edge.id !== "nazi>zone-fr") : states.edges;
      const model = createTimeline({ ...states, edges }, statesOptions);
      if (!model.ok) throw new Error(JSON.stringify(model.diagnostics));
      window.probe.update(model.value);
    };
    await page.evaluate(() => window.probe.setView({ ...window.probe.getView(), domain: {
      start: Date.UTC(1936, 0, 1) / 86400000, end: Date.UTC(1950, 0, 1) / 86400000,
    } }));
    await nextFrame(page);
    await badge.focus();
    await copy.focus();
    await page.evaluate(changeFanout, "split");
    await nextFrame(page);
    assert.equal(await root.locator(`.gt-calendar-route[data-route-ids='["nazi>zone-fr"]'] path.gt-route:not(.gt-route-arrow)`).count(), 1);
    assert.ok(await root.locator(".gt-preview").isHidden());
    await page.evaluate(changeFanout, "restore");
    await nextFrame(page);
    await badge.focus();
    await copy.focus();
    await page.evaluate(changeFanout, "remove");
    await nextFrame(page);
    assert.equal(await root.locator(".gt-preview li").count(), 3);
    assert.ok(await copy.evaluate(button => button === document.activeElement));
  }

  if (mock === "m3") {
    await page.evaluate(() => window.probe.setView({ ...window.probe.getView(), domain: {
      start: Date.UTC(1945, 6, 1) / 86_400_000, end: Date.UTC(1945, 7, 1) / 86_400_000,
    } }));
    await nextFrame(page);
    assert.equal(await key.getAttribute("data-level"), "months");
    for (const id of ["at-second", "at-occupied"]) {
      assert.equal(await root.locator(`.gt-node-label[data-gt-action='["node","${id}"]']`).count(), 1);
    }
    const curve = root.locator('.gt-calendar-route[data-route-ids*="at-second>at-occupied"] path.gt-route[d*=" C "]');
    assert.ok(await curve.evaluate(path => path.getTotalLength() > 0));
  }

  if (mock === "m1") {
    await root.getByRole("button", { name: "Key and lists", exact: true }).click();
    const ordinary = root.locator('.gt-transition button[data-gt-action*="weimar>nazi"]');
    await ordinary.focus();
    await page.keyboard.press("Enter");
    await root.getByRole("button", { name: "Reveal on timeline" }).focus();
    await page.keyboard.press("Enter");
    await nextFrame(page);
    const [kind, members] = await page.evaluate(() => JSON.parse(document.activeElement.dataset.gtAction));
    assert.equal(kind, "group");
    assert.ok(members.includes("weimar") && members.includes("nazi"));
    assert.deepEqual(await page.evaluate(() => window.probe.getView().selection), { kind: "edge", id: "weimar>nazi" });
  }
  if (mock === "m12") {
    await page.evaluate(() => {
      const day = (year) => Date.UTC(year, 0, 1) / 86_400_000;
      const set = (start, end) => window.probe.setView({ ...window.probe.getView(),
        domain: { start: day(start), end: day(end) } });
      set(1905, 1962); // 57-year span crosses into decades.
      set(1901, 1964); // 63 years is still decades.
      set(1890, 1964); // 74 years crosses back out.
    });
    await nextFrame(page);
    assert.equal(await key.getAttribute("data-level"), "overview");
    assert.deepEqual(await page.evaluate(() => window.levelChanges.map(({ previousLevel, level }) =>
      [previousLevel, level])), [["overview", "decades"], ["decades", "overview"]]);
    const redirected = await page.evaluate(() => {
      const day = (year) => Date.UTC(year, 0, 1) / 86_400_000;
      const viewChanges = window.redirectOnNextLevelChange({ start: day(1910), end: day(1965) });
      window.probe.setView({ ...window.probe.getView(), domain: { start: day(1905), end: day(1962) } });
      return { reported: viewChanges.map(({ domain }) => domain), actual: window.probe.getView().domain };
    });
    assert.deepEqual(redirected.reported, [redirected.actual]);
  }
}

for (const [mock, theme, width, height, start, end, orientation, expected] of [
  ["m1", "light", 1440, 900, "1860-01-01", "1993-01-01", "horizontal", "overview"],
  ["m2", "light", 1440, 900, "1905-01-01", "1962-01-01", "horizontal", "decades"],
  ["m3", "light", 1440, 900, "1936-07-01", "1950-08-08", "horizontal", "years"],
  ["m4", "light", 1440, 900, "1944-05-01", "1946-01-08", "horizontal", "months"],
  ["m6", "light", 390, 844, "1910-01-01", "1992-01-01", "horizontal", "overview"],
  ["m12", "dark", 1440, 900, "1860-01-01", "1993-01-01", "horizontal", "overview"],
  ["m14", "dark", 390, 844, "1930-01-01", "1960-01-01", "vertical", "decades"],
]) {
  test(`P0-12 framework ${mock}: ${theme} ${expected} at ${width}x${height}`, async (t) => {
    const { page, domain } = await mountFramework(t, mock, theme, width, height, start, end, orientation);
    const day = (date) => Date.parse(date) / 86_400_000;
    assert.deepEqual(domain, { start: day(start), end: day(end) });
    const root = page.getByRole("region", { name: "WWII calendar framework" });
    const key = root.locator(".gt-calendar-help");
    assert.equal(await root.getAttribute("data-theme"), theme);
    assert.equal(await key.getAttribute("data-level"), expected);
    assert.deepEqual(await page.evaluate(() => window.levelChanges), []);
    const fontSizes = await root.evaluate((element) => Array.from(
      element.querySelectorAll(".gt-date, .gt-label, .gt-edge-label, .gt-event-label, .gt-period-label, .gt-calendar-help span"),
      (label) => Number.parseFloat(getComputedStyle(label).fontSize)));
    assert.ok(fontSizes.length && Math.min(...fontSizes) >= 12, `${mock}: ${Math.min(...fontSizes)}px`);
    if (mock === "m4") {
      assert.equal(await root.locator(".gt-event-label:not(.gt-tiles *)").count(), war.nodes.length);
      assert.match(await key.locator(".gt-key-period").textContent(), /Shaded period/);
      assert.equal(await root.locator(".gt-event-heading").textContent(), "Events");
      const headings = await root.locator(".gt-viewport").evaluate((plot) => {
        const origin = plot.querySelector(".gt-surface svg > g").getScreenCTM().e;
        return [...plot.querySelectorAll(".gt-event-heading, .gt-lane-title")].map((node) => {
          const box = node.getBoundingClientRect();
          return { left: box.left, right: box.right, origin,
            clipped: node.scrollWidth > node.clientWidth + 1 || node.scrollHeight > node.clientHeight + 1 };
        });
      });
      assert.ok(headings.length > 1 && headings.every((heading) => !heading.clipped &&
        heading.right <= heading.origin && Math.abs(heading.left - headings[0].left) < 1));
      const occupation = root.locator('.gt-edge-label[data-gt-action*="nazi>zone-us"][data-gt-action*="nazi>zone-su"]');
      assert.match(await occupation.textContent(), /Jun 1945/);
      assert.match(await occupation.getAttribute("aria-label"), /Jun 1945/);
    }
    if (mock === "m6") {
      assert.ok(await root.locator(".gt-period-band").count() > 0);
      assert.match(await key.locator(".gt-key-period").textContent(), /Second World War/);
    }
    for (const [entry, selector] of [
      ["group", ".gt-labels .gt-group-label:not(.gt-overview-label)"], ["uncertain", ".gt-surface .gt-window.gt-dashed"],
      ["structural", ".gt-surface .gt-structural"], ["reference", ".gt-surface .gt-reference"],
    ]) {
      assert.equal(Boolean(await key.locator(`.gt-key-${entry}`).count()), Boolean(await root.locator(selector).count()));
    }
    if (mock === "m14") {
      assert.match(await root.locator(".gt-lane-focus-chip").textContent(), /Showing Germany only/i);
      assert.equal(await root.getAttribute("data-columns"), "");
      const division = root.locator('.gt-lifespan[data-gt-mark*="gdr"]');
      assert.match(await root.locator('.gt-group-label[data-gt-action*="gdr"]').textContent(), /^Occupation and German division/);
      assert.equal(await division.locator(".gt-lifespan-band").count(), 1);
      assert.equal(await division.locator(".gt-anchor").count(), 1);
      assert.equal(await root.locator(".gt-anchor[data-node='gdr']").count(), 0);
      const lists = root.getByRole("button", { name: "Key and lists", exact: true });
      await lists.click();
      await root.locator(".gt-transition").filter({ hasText: "occupied as" }).first().waitFor();
      await lists.click();
    }
    await assertCalendarCards(root, domain, await root.locator(".gt-viewport").getAttribute("data-orientation"), mock);
    if (mock === "m2" || mock === "m3") {
      assert.ok(await root.locator(".gt-hollow-duration").count());
      assert.ok(await key.locator(".gt-key-parallel").count());
    }
    if (expected === "overview") {
      const cluster = root.locator('.gt-group-label[data-gt-action*="zone-us"]');
      await cluster.focus();
      const members = JSON.parse(await cluster.getAttribute("data-gt-action"))[1];
      assert.equal(await root.locator(".gt-preview li").count(), members.length);
      await page.keyboard.press("Escape");
    }
    const screenshots = process.env.GRAPHITI_TIMELINE_SCREENSHOTS;
    if (screenshots) await page.screenshot({ path: join(screenshots, `framework-${mock}.png`),
      fullPage: mock === "m2" || mock === "m3" || mock === "m4" || mock === "m6" });
    await assertFrameworkInteractions(page, root, key, mock);
  });
}
