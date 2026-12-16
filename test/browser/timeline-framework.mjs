import assert from "node:assert/strict";
import { join } from "node:path";
import { states, statesPresentation } from "../../demo/ww2-fixtures.mjs";
import { test } from "node:test";
import { focusedMark, labelOverlaps, nextFrame, pageFor, viewOf } from "./timeline-helpers.mjs";

async function mountFramework(t, mock, theme, width, height, start, end, orientation) {
  const page = await pageFor(t, { viewport: { width, height }, hasTouch: mock === "m14" });
  await page.addStyleTag({ content: `
    body { margin: 0; padding: 8px; }
    body > :not(#framework-probe) { display: none; }
  ` });
  const domain = await page.evaluate(async ({ mock, theme, start, end, orientation, singleLane }) => {
    const { createTimeline, resetTimelineView } = await import("/dist/timeline.js");
    const { mountTimeline } = await import("/dist/timeline-browser.js");
    const { states, statesOptions, statesLanes, statesPresentation, war } = await import("/demo/ww2-fixtures.mjs");
    const day = (date) => Date.parse(date) / 86_400_000;
    const nodes = singleLane ? states.nodes.filter((node) => node.lane === "germany") : states.nodes;
    const ids = new Set(nodes.map(({ id }) => id));
    const model = createTimeline({ nodes, edges: states.edges.filter(({ source, target }) =>
      ids.has(source) && ids.has(target)) }, singleLane ? { ...statesOptions,
      lanes: { order: ["germany"], of: statesOptions.lanes.of } } : statesOptions);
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
      initialView: { ...resetTimelineView(timeline), domain, orientation },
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
  }, { mock, theme, start, end, orientation, singleLane: mock === "m14" });
  return { page, domain };
}

async function assertPhoneOverview(page, root, domain, day) {
  const plot = root.locator(".gt-viewport");
  const strips = plot.locator(".gt-phone-strip");
  assert.equal(await strips.count(), 10);
  const first = strips.first();
  const era = statesPresentation.curatedGroups[0];
  const members = era.members.map((id) => states.nodes.find((node) => node.id === id));
  const mark = first.locator(".gt-overview-era");
  const band = await mark.evaluate((node) => ({
    start: Number(node.getAttribute("x")) / node.ownerSVGElement.clientWidth,
    end: (Number(node.getAttribute("x")) + Number(node.getAttribute("width"))) / node.ownerSVGElement.clientWidth,
  }));
  const days = domain.end - domain.start;
  const a = Math.min(...members.map((node) => day(node.at.start.value)));
  const b = Math.max(...members.map((node) => day(node.at.end.date.value)));
  assert.ok(Math.abs(band.start - (a - domain.start) / days) < 1e-8);
  assert.ok(Math.abs(band.end - (b - domain.start) / days) < 1e-8);
  const ticks = await first.locator(".gt-overview-tick").evaluateAll(nodes =>
    nodes.map(node => Number(node.getAttribute("x1")) / node.ownerSVGElement.clientWidth));
  assert.equal(ticks.length, members.length);
  for (const { at } of members) {
    assert.ok(ticks.some(x => Math.abs(x - (day(at.start.value) - domain.start) / days) < 1e-8));
  }
  const row = (id) => plot.locator(`[data-gt-action='${JSON.stringify(["node", id])}']`);
  const empire = row("de-empire");
  const weimar = row("weimar");
  const roles = {
    gdr: "Parallel body", "zone-us": "occupation administration", "zone-uk": "occupation administration",
    "zone-fr": "occupation administration", "zone-su": "occupation administration",
    usamgik: "southern occupation government", sca: "northern occupation administration",
    "free-france": "in exile",
  };
  for (const [id, role] of Object.entries(roles)) {
    const accessible = await row(id).getAttribute("aria-label");
    assert.match(accessible, /\d{4}-\d{2}-\d{2}/);
    assert.ok(accessible.endsWith(`. ${role}`), accessible);
    assert.equal(await row(id).evaluate((node) => node.hasAttribute("data-parallel")), true);
    assert.equal((await row(id).locator(".gt-phone-context").innerText()).trim(), `· ${role}`);
  }
  assert.match(await row("gdr").getAttribute("aria-label"), /1949-10-07 to 1990-10-03/);
  assert.equal(await row("rtrp").evaluate((node) => node.hasAttribute("data-parallel")), false);
  assert.equal(await row("rtrp").locator(".gt-phone-context").count(), 0);
  await empire.focus();
  await page.keyboard.press("Tab");
  assert.equal(await weimar.evaluate((node) => node === document.activeElement), true);
  const member = row("zone-us");
  const eraRow = plot.getByRole("button", { name: /^Named era: Allied occupation of Germany/ });
  await eraRow.focus();
  await page.keyboard.press("Tab");
  assert.equal(await member.evaluate((node) => node === document.activeElement), true);
  await eraRow.focus();
  await page.keyboard.press("ArrowDown");
  const preview = root.getByRole("region", { name: /^Timeline preview: Allied occupation of Germany$/ });
  const firstPreviewMember = preview.getByRole("button", { name: /^Show: American occupation zone/ });
  assert.equal(await firstPreviewMember.evaluate((node) => node === document.activeElement), true);
  await page.keyboard.press("Shift+Tab");
  assert.equal(await eraRow.evaluate((node) => node === document.activeElement), true);
  await page.keyboard.press("ArrowDown");
  assert.equal(await firstPreviewMember.evaluate((node) => node === document.activeElement), true);
  await page.keyboard.press("Escape");
  assert.equal(await eraRow.evaluate((node) => node === document.activeElement), true);
  assert.equal(await preview.isVisible(), false);
  await member.focus();
  await page.keyboard.press("Enter");
  const selected = await viewOf(page);
  assert.deepEqual(selected.domain, domain);
  assert.deepEqual(selected.selection, { kind: "node", id: "zone-us" });
  await root.getByRole("button", { name: "Reveal on timeline" }).click();
  await nextFrame(page);
  assert.equal(await member.evaluate((node) => node === document.activeElement), true);
  await plot.getByRole("button", { name: /^Named era: Free French/ }).hover();
  assert.equal(await root.locator(".gt-preview").isVisible(), false);
  await root.getByRole("button", { name: "Close details" }).click();
  await nextFrame(page);
  assert.equal(await member.evaluate((node) => node === document.activeElement), true);
  await page.evaluate(() => {
    document.activeElement.blur();
    window.scrollTo(0, 0);
  });
}

async function assertCalendarCards(page, root, key, domain, mock) {
  const expectedIds = states.nodes.filter(({ at }) =>
    Date.parse(at.start.value) / 86_400_000 < domain.end &&
    (at.end.kind === "ongoing" || Date.parse((at.end.date ?? at.start).value) / 86_400_000 + 1 > domain.start))
    .map(({ id }) => id).sort();
  const cards = root.locator(".gt-labels .gt-dated-card");
  const actual = await cards.evaluateAll((elements) => elements.map((card) => ({
    id: JSON.parse(card.dataset.gtAction)[1], label: card.innerText,
    clipped: card.scrollWidth > card.clientWidth + 1 || card.scrollHeight > card.clientHeight + 1,
  })));
  const stacks = root.locator(".gt-labels .gt-group-stack");
  const folded = await stacks.evaluateAll((buttons) =>
    buttons.flatMap(button => JSON.parse(button.dataset.gtAction)[1]));
  assert.deepEqual(actual.map(({ id }) => id).concat(folded).sort(), expectedIds);
  if (mock === "m2") {
    const occupation = stacks.filter({ hasText: "Allied occupation of Germany" });
    assert.match(await occupation.innerText(), /American occupation zone/);
    assert.match(await occupation.innerText(), /6 members.*1945.*1949/s);
  } else {
    const heading = root.locator(".gt-labels .gt-group-heading").filter({ hasText: "Allied occupation of Germany" });
    assert.match(await heading.innerText(), /6 members/);
    const contained = await root.locator("rect.gt-group-region").evaluateAll(regions => regions.map(region => {
      const box = region.getBoundingClientRect();
      return [...region.closest(".gt-surface").querySelectorAll(".gt-dated-card")].filter(card => {
        const r = card.getBoundingClientRect();
        return r.x >= box.x - 1 && r.right <= box.right + 1 && r.y >= box.y && r.bottom <= box.bottom;
      }).map(card => JSON.parse(card.dataset.gtAction)[1]).sort();
    }));
    assert.ok(contained.some(ids => JSON.stringify(ids) === JSON.stringify(
      ["bizone", "trizone", "zone-fr", "zone-su", "zone-uk", "zone-us"])));
  }
  assert.ok(actual.every(({ label, clipped }) => !clipped && /\d{4}-\d{2}-\d{2}/.test(label)));
  assert.deepEqual((await labelOverlaps(root)).overlaps, []);
  assert.match(await root.locator(".gt-context-card").first().innerText(), /Since \d{4}/);
  const exile = root.locator('.gt-parallel-card[data-gt-action*="pl-exile"]');
  assert.match(await exile.innerText(), /in exile/);
  assert.ok(await root.locator(".gt-hollow-duration").count() > 0);
  assert.ok(await key.locator(".gt-key-parallel").count());
  const start = Date.UTC(1945, 5, 5) / 86_400_000;
  const span = domain.end - domain.start;
  const starts = await root.locator(".gt-surface .gt-anchor").evaluateAll((dots) =>
    dots.map((dot) => Number(dot.getAttribute("cx")) / (Number(dot.ownerSVGElement.getAttribute("width")) - 32)));
  if (mock === "m3") {
    assert.ok(starts.filter((x) => Math.abs(x - (start - domain.start) / span) < 1e-8).length >= 4);
    await exile.focus();
    await page.keyboard.press("Enter");
    assert.deepEqual((await viewOf(page)).selection, { kind: "node", id: "pl-exile" });
    await exile.focus();
    await page.evaluate(() => {
      const view = window.probe.getView();
      window.probe.setView({ ...view, domain: { start: view.domain.start + 1, end: view.domain.end + 1 } });
    });
    await nextFrame(page);
    assert.equal(await exile.getAttribute("aria-pressed"), "true");
    assert.equal(await focusedMark(page, "#framework-probe"), '["node","pl-exile"]');
    await page.evaluate(({ start, end }) => {
      const view = window.probe.getView();
      window.probe.setView({ ...view, domain: { start, end }, selection: null });
      document.activeElement?.blur();
      window.scrollTo(0, 0);
    }, domain);
  }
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
    await badge.focus();
    await copy.focus();
    await page.evaluate(changeFanout, "split");
    await nextFrame(page);
    assert.equal(await root.locator(`button[data-gt-action='["edge","nazi>zone-fr"]']`)
      .and(root.locator(".gt-labels button, .gt-route-overflow button")).count(), 1);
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
    await root.locator(".gt-dated-relationships summary").click();
    const ordinary = root.locator('.gt-transition button[data-gt-action*="weimar>nazi"]');
    await ordinary.focus();
    await page.keyboard.press("Enter");
    await root.getByRole("button", { name: "Reveal on timeline" }).focus();
    await page.keyboard.press("Enter");
    await nextFrame(page);
    assert.deepEqual(await page.evaluate(() => JSON.parse(document.activeElement.dataset.gtAction)),
      ["edge", "weimar>nazi"]);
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
      assert.equal(await root.locator(".gt-event-label").count(), 11);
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
      const occupation = root.locator('.gt-edge-label[data-gt-action*="nazi>zone-us"][data-gt-action*="nazi>zone-su"], .gt-route-overflow button[data-gt-action*="nazi>zone-us"][data-gt-action*="nazi>zone-su"]');
      assert.match(await occupation.textContent(), /Jun 1945/);
      assert.match(await occupation.getAttribute("aria-label"), /1945-06-05/);
    }
    if (mock === "m6") {
      assert.ok(await root.locator(".gt-phone-strip .gt-period-band").count() > 0);
      assert.match(await key.locator(".gt-key-period").textContent(), /Second World War/);
    }
    for (const [entry, selector] of [
      ["group", ".gt-labels .gt-group-label:not(.gt-overview-label)"], ["uncertain", ".gt-surface .gt-window.gt-dashed"],
      ["structural", ".gt-surface .gt-structural"], ["reference", ".gt-surface .gt-reference"],
    ]) {
      assert.equal(Boolean(await key.locator(`.gt-key-${entry}`).count()), Boolean(await root.locator(selector).count()));
    }
    if (mock === "m14") {
      const card = root.locator('.gt-node-label[data-gt-action*="gdr"]');
      assert.match(await card.textContent(), /^East Germany/);
      assert.match(await card.getAttribute("aria-label"), /^East Germany \(German Democratic Republic\)\. 1949-10-07/);
      await root.locator(".gt-dated-relationships summary").click();
      await root.locator(".gt-transition").filter({ hasText: "occupied as" }).first().waitFor();
      await root.locator(".gt-dated-relationships summary").click();
      // V: one shared card column, thin tracks, upright text and leaders from true start dates at one scale.
      assert.equal(await root.getAttribute("data-columns"), "");
      assert.deepEqual((await labelOverlaps(root)).overlaps, []);
      const geometry = await root.evaluate((node) => {
        const starts = Object.fromEntries([...node.querySelectorAll(".gt-anchor[data-node]")]
          .map((dot) => [dot.dataset.node, Number(dot.getAttribute("cy"))]));
        const leaders = Object.fromEntries([...node.querySelectorAll(".gt-column-leader[data-node]")]
          .map((path) => [path.dataset.node, Number(path.getAttribute("d").split(/[ MH]/).filter(Boolean)[1])]));
        const cards = [...node.querySelectorAll(".gt-labels :is(.gt-dated-card, .gt-group-stack)")].map((card) => {
          const box = card.getBoundingClientRect();
          return { left: Math.round(box.left), mode: getComputedStyle(card).writingMode };
        });
        return { starts, leaders, cards };
      });
      const day = (date) => Date.parse(date) / 86_400_000;
      const { starts, leaders, cards } = geometry;
      const scale = (starts.gdr - starts.nazi) / (day("1949-10-07") - day("1933-01-30"));
      assert.ok(scale > 0);
      assert.ok(Math.abs(starts.frg - starts.nazi - scale * (day("1949-05-23") - day("1933-01-30"))) < .5);
      for (const id of ["nazi", "frg", "gdr"]) assert.ok(Math.abs(leaders[id] - starts[id]) < .5, id);
      assert.equal(new Set(cards.map(({ left }) => left)).size, 1);
      assert.ok(cards.every(({ mode }) => mode === "horizontal-tb"));
    }
    if (expected === "overview" && mock !== "m6") {
      const era = root.locator('.gt-overview-label.gt-group-label').filter({ hasText: "Allied occupation of Germany" });
      assert.match(await era.innerText(), /6 entries.*1945.*1949/s);
      assert.equal(await root.locator(".gt-overview-tick").count(),
        statesPresentation.curatedGroups.reduce((sum, group) => sum + group.members.length, 0));
      const arrows = root.locator(".gt-overview-arrow");
      assert.equal(await arrows.count(), 3);
      const stubs = root.locator(".gt-overview-event").filter({ hasText: "Munich Agreement" });
      assert.match(await stubs.innerText(), /1938.*Nazi Germany/);
      assert.deepEqual(JSON.parse(await stubs.getAttribute("data-gt-action")), ["edge", "cs-first>nazi"]);
      assert.match(await stubs.getAttribute("aria-label"), /1938-10-01/);
      assert.deepEqual((await labelOverlaps(root)).overlaps, []);
      assert.ok(await root.locator(".gt-overview-secondary").count());
    }
    if (mock === "m6") await assertPhoneOverview(page, root, domain, day);
    if (mock === "m2" || mock === "m3") await assertCalendarCards(page, root, key, domain, mock);
    const screenshots = process.env.GRAPHITI_TIMELINE_SCREENSHOTS;
    if (screenshots) await page.screenshot({ path: join(screenshots, `framework-${mock}.png`),
      fullPage: mock === "m2" || mock === "m3" || mock === "m4" || mock === "m6" });
    await assertFrameworkInteractions(page, root, key, mock);
  });
}
