import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { normalizeTemporal } from "../dist/temporal.js";
import { timelineLevel } from "../dist/timeline-level.js";
import { curatedGroupTitle, detailMembership } from "../dist/timeline-groups.js";
import { clusterNamer } from "../dist/timeline-names.js";
import { layoutTimeAnnotations, timeAnnotations } from "../dist/timeline-months.js";
import { describeDateRange, describeMonthDate } from "../dist/timeline-annotations.js";
import { detailCardContent } from "../dist/timeline-detail-cards.js";
import { calendarTicks } from "../dist/timeline-calendar.js";
import { layoutOverview } from "../dist/timeline-overview.js";
import { chooseColumns, layoutVerticalColumns, narrowDetailOrientation } from "../dist/timeline-vertical.js";
import { selectedStory, storyEmphasis } from "../dist/timeline-story.js";
import { createTimeline, resetTimelineView, timeScale } from "../dist/timeline.js";
import { anchoredLayout } from "../dist/timeline-anchored.js";
import { states, statesOptions, statesPresentation } from "../demo/ww2-fixtures.mjs";

const domain = (years) => ({ start: 0, end: years * 365.2425 });

test("P0-04: exact set, containing lane era, callback, then meaningful members", () => {
  const model = createTimeline(states, statesOptions).value;
  const members = (...ids) => model.nodes.filter(n => ids.includes(n.record.id));
  const title = (nodes, custom) => clusterNamer(statesPresentation, () => custom)(nodes, n => n.label, 220, "Germany");
  assert.equal(title(members("frg", "gdr"), "Other"), "The two German states");
  assert.equal(title(members("zone-uk", "gdr"), "Other"), "Allied occupation of Germany");
  assert.equal(title(members("nazi", "gdr"), "Regime change"), "Regime change");
  for (const invalid of ["Germany", "Germany - 2 bodies", "2 entries", "2 members", "2"]) {
    assert.match(title(members("nazi", "gdr"), invalid), /Nazi Germany.*German Democratic Republic/);
  }
  assert.throws(() => clusterNamer({ eras: [{ lane: "germany", title: "Invalid",
    start: { value: "1950" }, end: { value: "1949" } }] }), /Invalid timeline era/);
});

test("F: detail cards distinguish known, ongoing, unknown and uncertain dates", () => {
  const date = value => ({ value });
  const cases = [
    [{ kind: "interval", start: date("1850"), end: { kind: "ongoing" } }, "1850–now"],
    [{ kind: "interval", start: date("1831"), end: { kind: "unknown" } }, "1831–?"],
    [{ kind: "interval", start: date("1606"), end: { kind: "known", date: date("1609") } }, "1606–1609"],
    [{ kind: "uncertain", earliest: date("1831"), latest: date("1850") }, "Uncertain: 1831–1850"],
  ];
  for (const [original, expected] of cases) {
    const result = normalizeTemporal([{ id: "card" }], () => original);
    assert.ok(result.ok, JSON.stringify(result.diagnostics));
    const [{ placement }] = result.value;
    assert.equal(detailCardContent(placement, { start: -200000, end: 0 }).dates, expected);
    if (original.kind === "interval" && original.end.kind !== "known") {
      const context = detailCardContent(placement, domain(4));
      assert.equal(context.context, false);
      assert.equal(context.dates, expected);
    }
  }
});

test("L: overview bars, member ticks and landmark ports keep the real days and endpoint records", () => {
  const { value: model } = createTimeline(states, statesOptions);
  const view = resetTimelineView(model);
  const layout = layoutOverview(model, view, 1200, 20, statesPresentation, n => n.label, n => n.label,
    () => ({ width: 140, height: 30 }), () => undefined);
  const { bands, landmarks } = layout.overviewBands;
  const day = date => Date.parse(date) / 86400000;
  const { project } = timeScale(view.domain, 1200);
  const { bar } = bands.find(b => b.id === "nazi");
  assert.equal(bar.x, project(day("1933-01-30")));
  assert.equal(bar.width, project(day("1945-05-08")) - bar.x);
  const era = bands.find(b => b.title === "Allied occupation of Germany");
  const starts = JSON.parse(era.id).map(id => project(day(states.nodes.find(n => n.id === id).at.start.value)));
  assert.deepEqual([...era.ticks].sort((a, b) => a - b), starts.sort((a, b) => a - b));
  const links = new Map(landmarks.map(l => [l.id, l]));
  for (const [id, stub] of [["at-federal>nazi", false], ["cs-first>nazi", true]]) {
    const edge = states.edges.find(e => e.id === id);
    assert.equal(links.get(id).x, project(day(edge.date)));
    assert.equal(links.get(id).stub, stub);
    assert.ok(layout.routes.some(r => r.edges.some(e => e.record === edge)));
  }
});

test("P0-12: calendar levels use visible span and a 15% return margin", () => {
  for (const [years, closer, wider] of [
    [4, "months", "years"], [20, "years", "decades"], [60, "decades", "overview"],
  ]) {
    assert.equal(timelineLevel(domain(years)), closer);
    assert.equal(timelineLevel(domain(years + .05)), wider);
    assert.equal(timelineLevel(domain(years), wider), closer);
    assert.equal(timelineLevel(domain(years * 1.14), closer), closer);
    assert.equal(timelineLevel(domain(years * 1.16), closer), wider);
  }
  assert.equal(timelineLevel(domain(2), "overview"), "months");
  assert.equal(timelineLevel(domain(130), "months"), "overview");
  assert.equal(timelineLevel({ start: 1_000_000, end: 1_002_000 }), "years");
});

test("P0-04: curated names match only the complete, unique measured membership", () => {
  const groups = [{ title: "Duplicate", members: ["us", "uk", "uk"] },
    { title: "Occupation zones", members: ["uk", "fr", "us"] }];
  assert.equal(curatedGroupTitle(groups, ["us", "fr", "uk"]), "Occupation zones");
  assert.equal(curatedGroupTitle(groups, ["us", "uk"]), undefined);
  assert.equal(curatedGroupTitle(groups, ["us", "uk", "fr", "su"]), undefined);
});

test("P0-12 Scenario M: event tracks retain source precision and reserve labels and spans", () => {
  const date = (value, approximate = false) => ({ value, approximate });
  const events = [
    { id: "span", label: "Campaign", placement: { kind: "interval", start: date("1945-04-01"),
      end: { kind: "known", date: date("1945-06-22") } } },
    { id: "point", label: "Surrender", placement: { kind: "point", date: date("1945-05-08") } },
    { id: "approx", label: "Approximate", placement: { kind: "point", date: date("1945", true) } },
  ];
  const annotations = timeAnnotations([], events);
  assert.equal(annotations.events[2].placement.date.anchorDay, null);
  assert.equal(annotations.events[2].placement.date.precision, "year");
  assert.equal(describeMonthDate(annotations.events[2].placement.date), "About 1945");
  assert.equal(describeMonthDate(annotations.events[1].placement.date), "May 1945");
  const day = (value) => Date.parse(value) / 86_400_000;
  const domain = { start: day("1945-01-01"), end: day("1946-01-01") };
  const m4Ticks = calendarTicks({ start: day("1944-05-01"), end: day("1946-01-08") }, 1300);
  assert.equal(m4Ticks.step, 2);
  assert.equal(m4Ticks.ticks[0].label, "May 1944");
  for (const vertical of [false, true]) {
    const layout = layoutTimeAnnotations(annotations, domain, 1000, 20, "months", vertical,
      () => ({ width: 130, height: 24 }));
    assert.equal(layout.events.length, 3);
    assert.equal(new Set(layout.events.map((event) => event.row)).size, 3);
    assert.equal(layout.events.find(({ event }) => event.record.id === "span").end,
      (day("1945-06-22") - domain.start) / (domain.end - domain.start) * 1000);
    assert.ok(layout.crossStart > 20);
    if (!vertical) {
      assert.ok(layout.eventRowCross <= 36);
      // The 10px point diamond (centred 6px above the row end) must clear a label clamped over it.
      assert.ok(layout.eventRowCross - 6 - 5 >= 24);
    }
  }
  // Vertical labels wrap across lanes rather than extending the time axis.
  const stacked = layoutTimeAnnotations(annotations, domain, 100, 20, "months", true,
    () => ({ width: 130, height: 24 }), false, true);
  assert.deepEqual(stacked.events.map(({ row }) => row), [0, 1, 2]);
  assert.equal(stacked.crossStart, 20 + stacked.eventHeadingCross + 3 * stacked.eventRowCross);
  for (const event of stacked.events) assert.equal(event.labelAlong, event.start);
  assert.equal(layoutTimeAnnotations(annotations, domain, 1000, 20, "years", false,
    () => ({ width: 130, height: 24 })).events.length, 0);
  assert.throws(() => timeAnnotations([], [events[0], events[0]]), /unique nonempty/);
  assert.throws(() => timeAnnotations([], [], "  "), /heading must not be blank/);
  assert.throws(() => timeAnnotations([{ label: "Bad", start: date("1945-02-31"), end: date("1945") }]),
    /Invalid timeline annotation/);
});

test("L: an aggregated route caption ranges mixed-precision dates chronologically and skips unplaced edges", () => {
  const point = (id, value, firstDay, approximate = false) =>
    ({ record: { id }, placement: { kind: "point", date: { firstDay, original: { value, approximate } } } });
  const unplaced = { record: { id: "a" }, placement: { kind: "unplaced" } };
  assert.equal(describeDateRange([point("b", "1950", 7305), unplaced, point("c", "1940", 3652, true)]),
    "About 1940–1950");
  assert.equal(describeDateRange([unplaced, point("b", "1950", 7305)]), "1950");
});

test("P0-12 Scenario M: structured event citations reject invalid names and destinations with the event ID", () => {
  const event = { id: "cited", label: "Event", placement: { kind: "point", date: { value: "1945" } } };
  const sourceLink = { label: "Event archive", href: "https://example.org/citation" };
  const getterEvent = new (class {
    get id() { return event.id; }
    get label() { return event.label; }
    get placement() { return event.placement; }
    get sourceLink() { return sourceLink; }
  })();
  const annotations = timeAnnotations([], [getterEvent]);
  assert.equal(annotations.events[0].record, getterEvent);
  assert.equal(annotations.events[0].placement.date.precision, "year");
  assert.deepEqual(annotations.eventCitations.get(event.id),
    [{ marker: "1", name: sourceLink.label, href: sourceLink.href }]);
  const links = timeAnnotations([], [{ ...event, source: "Ledger", sourceLink: { label: "[8]", href: "#ledger" },
    citations: [{ name: "Register", href: "#register" }] }]).eventCitations.get(event.id);
  assert.deepEqual(links, [
    { marker: "8", name: "Ledger", href: "#ledger" }, { marker: "2", name: "Register", href: "#register" },
  ]);
  assert.throws(() => timeAnnotations([], [{ ...event, citations: [{ name: "Register", href: "" }] }]),
    /"cited" citations\[0\]\.href/);
  assert.throws(() => timeAnnotations([], [{ ...event, sourceLink: { ...sourceLink, label: " " } }]),
    /"cited" sourceLink\.label/);
  for (const href of ["", "https://[", "java\tscript:alert(1)", "data:text/html,test"]) {
    assert.throws(() => timeAnnotations([], [{ ...event, sourceLink: { ...sourceLink, href } }]),
      /"cited" sourceLink\.href/);
  }
});

test("P0-04: partial host sets never acquire their curated identity; crowded same-date starts stay lane-local", () => {
  const nodes = [["a", "west", 1], ["b", "west", 2], ["c", "east", 1], ["d", "west", 1], ["e", "west", 1]]
    .map(([id, lane, start]) => ({ record: { id }, lane, bounds: { start, end: start + 1 } }));
  const groups = [{ members: ["b", "missing"] }, { members: ["a", "c"] }];
  const sets = detailMembership(nodes, groups, 2);
  assert.deepEqual([...sets.keys()].sort(), ["a", "d", "e"]);
  assert.deepEqual(JSON.parse(sets.get("d")), ["a", "d", "e"]);
  assert.equal(detailMembership(nodes, groups, 3).size, 0);
  assert.deepEqual([...detailMembership(nodes, [{members:["a", "b"]}], 2).keys()].sort(), ["a", "b"]);
});

test("S: a selected story follows structural lineage, names contributors without ancestry and keeps every edge", () => {
  const { value: model } = createTimeline(states, statesOptions);
  const phrase = (edge) => statesPresentation.relationshipPhrase?.(edge) ?? edge.kind;
  const story = selectedStory(model, "de-empire", phrase);
  assert.equal(story.members.size, 16);
  assert.equal(story.lanes.size, 3);
  assert.equal(story.edges.size, 19);
  assert.equal(story.members.get("de-empire"), "selected");
  assert.equal(story.members.get("cs-first"), "contributor");
  assert.equal(story.members.get("at-federal"), "contributor");
  assert.equal(story.members.has("at-first"), false, "a contributor's own predecessors are not pulled in");
  const claims = new Set(states.edges.filter((edge) => edge.kind === "claim").map((edge) => edge.id));
  assert.ok([...story.edges].every((id) => !claims.has(id)));
  const sentenced = story.sentences.flatMap((sentence) => sentence.edges.map(({ record }) => record.id));
  assert.deepEqual(sentenced.toSorted(), [...story.edges].sort(), "each original edge appears exactly once");
  const days = story.sentences.map(({ day }) => day);
  assert.deepEqual(days, days.toSorted((a, b) => a - b));
  for (const { edges, source } of story.sentences) {
    assert.ok(edges.every(({ record, placement }) => record.source === source &&
      JSON.stringify(placement) === JSON.stringify(edges[0].placement)));
  }
  const zones = story.sentences.find(({ source, edges }) => source === "nazi" && edges.length > 1);
  assert.equal(zones.edges.length, 4);
  const split = createTimeline({ ...states, edges: states.edges.map(edge =>
    edge.id === "nazi>zone-us" ? { ...edge, date: "1945-06-06" } : edge) }, statesOptions);
  assert.ok(split.ok);
  const occupation = selectedStory(split.value, "de-empire", phrase).sentences.filter(s =>
    s.source === "nazi" && s.phrase === zones.phrase);
  assert.deepEqual(occupation.map(s => s.edges.length), [3, 1], "same-year events on distinct days stay separate");
  assert.equal(storyEmphasis(story, "node", "pl-exile"), "quiet");
  assert.equal(storyEmphasis(story, "route", JSON.stringify(zones.edges.map(({ record }) => record.id))), "member");
  assert.equal(selectedStory(model, "missing", phrase), undefined);
});

test("S: story walks preserve discovery order, cycles, and parallel edges", () => {
  const nodes = ["anchor", "a", "b", "p", "q", "r", "s", "c", "prior", "x", "y"]
    .map(id => ({ record: { id }, lane: id }));
  const links = [
    ["1", "a", "anchor"], ["2", "b", "anchor"], ["3", "anchor", "b"],
    ["4", "anchor", "p"], ["5", "anchor", "p"], ["6", "anchor", "q"],
    ["7", "p", "r"], ["8", "q", "s"], ["9", "c", "r"], ["10", "prior", "c"],
    ["11", "x", "y"], ["12", "r", "y", false],
  ];
  const edges = links.map(([id, source, target, structural = true]) =>
    ({ record: { id, source, target }, structural, placement: { kind: "unplaced" } }));
  const selected = selectedStory({ nodes, edges }, "anchor", () => "split into");
  assert.deepEqual([...selected.members], [
    ["anchor", "selected"], ["a", "ancestor"], ["b", "ancestor"], ["p", "descendant"],
    ["q", "descendant"], ["s", "descendant"], ["r", "descendant"], ["c", "contributor"],
  ]);
  assert.deepEqual([...selected.lanes], [...selected.members.keys()]);
  assert.deepEqual([...selected.edges], links.slice(0, 9).map(([id]) => id));
  assert.deepEqual(selected.sentences.map(({ edges }) => edges[0].record.id), [...selected.edges]);
});

test("S: story endpoint reads grow linearly on a long chain", (t) => {
  const edgeCount = 2048;
  const nodes = Array.from({ length: edgeCount + 1 }, (_, id) => ({ record: { id: String(id) }, lane: "chain" }));
  let sourceReads = 0;
  const edges = Array.from({ length: edgeCount }, (_, id) => ({
    record: { id: String(id), get source() { sourceReads++; return String(id); }, target: String(id + 1) },
    structural: true,
    placement: { kind: "unplaced" },
  }));
  const story = selectedStory({ nodes, edges }, String(edgeCount / 2), () => "continues as");
  assert.equal(story.members.size, edgeCount + 1);
  assert.equal(story.edges.size, edgeCount);
  t.diagnostic(`${sourceReads} source endpoint reads for ${edgeCount} edges`);
  assert.ok(sourceReads <= 4 * edgeCount, "indexing and story assembly should read each source at most four times");
});

test("P0-12: actual CSS tokens meet text and meaningful-mark contrast in both themes", () => {
  const css = readFileSync(new URL("../src/timeline-browser.css", import.meta.url), "utf8");
  const tokens = (selector) => Object.fromEntries(
    [...css.split(`${selector} {`)[1].split("}")[0].matchAll(/--gt-([\w-]+):\s*([^;]+);/g)]
      .map(([, name, value]) => [name, value]),
  );
  const rgb = (hex) => {
    assert.match(hex, /^#[\da-f]{6}$/i);
    return hex.slice(1).match(/../g).map((n) => Number.parseInt(n, 16));
  };
  const luminance = (components) => components
    .map((v) => v / 255)
    .map((v) => v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4)
    .reduce((sum, component, i) => sum + component * [.2126, .7152, .0722][i], 0);
  const light = tokens(".graphiti-timeline[data-theme]");
  const dark = { ...light, ...tokens('.graphiti-timeline[data-theme="dark"]') };
  for (const [theme, palette] of Object.entries({ light, dark })) {
    const paper = rgb(palette.paper);
    const rgba = palette.period.match(/[\d.]+/g).map(Number);
    const color = (token) => {
      if (token === "period") return paper.map((p, i) => p * (1 - rgba[3]) + rgba[i] * rgba[3]);
      const value = palette[token];
      const alias = /^var\(--gt-([\w-]+)\)$/.exec(value);
      return rgb(alias ? palette[alias[1]] : value);
    };
    const check = (fg, bg, minimum) => {
      const a = luminance(color(fg)), b = luminance(color(bg));
      const ratio = (Math.max(a, b) + .05) / (Math.min(a, b) + .05);
      assert.ok(ratio >= minimum, `${theme} ${fg}/${bg}: ${ratio.toFixed(3)} < ${minimum}`);
    };
    for (const bg of ["paper", "card", "tint"]) {
      for (const fg of ["ink", "muted", "group", "rel"]) check(fg, bg, 4.5);
    }
    for (const bg of ["body", "body-alt"]) check("on-body", bg, 4.5);
    for (const bg of ["paper", "period", "card"]) check("time", bg, 4.5);
    for (const fg of ["ink", "muted"]) check(fg, "period", 4.5);
    for (const bg of ["paper", "card"]) {
      for (const fg of ["body", "group", "rel", "leader", "ink"]) check(fg, bg, 3);
    }
    check("body-outline", "paper", 3);
    check("group", "tint", 3);
    check("ink", "tint", 3);
  }
});

test("V: narrow detail levels read top to bottom unless the reader chose an orientation", () => {
  assert.equal(narrowDetailOrientation("decades", 390, "horizontal", false), "vertical");
  assert.equal(narrowDetailOrientation("overview", 390, "vertical", false), "vertical");
  assert.equal(narrowDetailOrientation("months", 390, "horizontal", true), "horizontal");
  assert.equal(narrowDetailOrientation("years", 1440, "horizontal", false), "horizontal");
  assert.deepEqual(chooseColumns(["a", "b", "c"], [], 2, (lane) => lane !== "a"), ["b", "c"]);
  assert.deepEqual(chooseColumns(["a", "b", "c"], ["c", "a", "b"], 2, () => true), ["a", "b"]);
});

test("V: vertical columns anchor every body at its true start and share one card column per lane", () => {
  const { value: model } = createTimeline(states, statesOptions);
  const day = date => Date.parse(date) / 86400000;
  const view = { ...resetTimelineView(model), orientation: "vertical", domain: { start: day("1930-01-01"), end: day("1960-01-01") } };
  const length = 1900;
  const membership = detailMembership(model.nodes, statesPresentation.curatedGroups, Number.MAX_SAFE_INTEGER);
  const layout = layoutVerticalColumns(model, view, {
    lanes: ["germany", "poland"], length, crossStart: 40, width: 1000, header: 0, narrow: false, membership,
    groupTitle: (members) => curatedGroupTitle(statesPresentation.curatedGroups, members.map(m => m.record.id)) ?? "group",
    measureCard: () => ({ width: 150, height: 44 }), measureGroup: () => ({ width: 150, height: 90 }),
    measureLaneTitle: () => ({ width: 100, height: 20 }),
  });
  const { project } = timeScale(view.domain, length);
  assert.ok(layout.fits);
  const nazi = layout.marks.find(({ entry }) => entry.kind === "node" && entry.node.record.id === "nazi");
  assert.equal(nazi.origin.y, project(day("1933-01-30")));
  const occupation = layout.marks.find(({ entry }) => entry.kind === "group" && entry.title === "Allied occupation of Germany");
  assert.equal(occupation.entry.members.length, 6);
  for (const lane of ["germany", "poland"]) {
    const column = layout.marks.filter(({ entry }) => (entry.kind === "group" ? entry.lane : entry.node.lane) === lane)
      .sort((a, b) => a.label.y - b.label.y);
    assert.equal(new Set(column.map(({ label }) => label.x)).size, 1, lane);
    for (const [i, { label, origin }] of column.entries()) {
      assert.ok(label.y >= Math.max(0, Math.min(length, origin.y)) - 8 - 1e-9, `${lane} card above its start`);
      if (i) assert.ok(label.y >= column[i - 1].label.y + column[i - 1].label.height, `${lane} overlapping cards`);
      assert.ok(origin.x < label.x, `${lane} track right of card`);
    }
  }
  assert.ok(layout.marks.every(({ label }) => label.y + label.height <= length));
});

test("P0-04: horizontal Fit keeps measured cards from overlapping at their true dates", () => {
  const day = (date) => Date.parse(date) / 86400000;
  const first = "1900-01-01", second = "1900-07-10";
  const point = (id, value) => ({ id, kind: "event", at: { kind: "point", date: { value } } });
  const { value: model } = createTimeline({ nodes: [point("wide", first), point("later", second)], edges: [] },
    { placementOf: n => n.at, isStructural: () => false, lanes: { order: ["lane"], of: () => "lane" } });
  const domain = { start: day(first), end: day(first) + 1000 };
  const view = { ...resetTimelineView(model, domain), domain };
  const layout = anchoredLayout(model, view, 1000, 0, 158, () => "Cluster", (entries) => entries.map(e => ({
    width: e.kind === "node" && e.node.record.id === "wide" ? 240 : 158, height: 42,
  })), () => undefined);
  const [wide, later] = layout.marks;
  assert.equal(layout.marks.length, 2);
  assert.equal(wide.label.x, 0);
  assert.equal(later.label.x, 190);
  assert.ok(later.label.y >= wide.label.y + wide.label.height, "the wider card needs its own track");
});

test("P0-04: zoomed lanes place cards on the tracks that packing fitted within the lane", () => {
  const point = (id, year) => ({ id, kind: "event", lane: "church", at: { kind: "point", date: { value: year } } });
  const depth = { england: 41, reformation: 84, settlement: 84 };
  const build = (...nodes) => createTimeline({ nodes, edges: [] }, { placementOf: (n) => n.at, edgePlacementOf: (e) => e.at, isStructural: () => false,
    lanes: { order: ["church"], of: (n) => n.lane } }).value;
  const lay = (timeline) => anchoredLayout(timeline, resetTimelineView(timeline, { start: 0, end: 1 }, "horizontal"),
    1000, 0, 100, () => "Cluster",
    (entries) => entries.map(e => ({ width: 100, height: e.kind === "node" ? depth[e.node.record.id] : 84 })),
    () => undefined, new Set(), 2);
  const pair = lay(build(point("reformation", "1534"), point("england", "1534")));
  const all = lay(build(point("reformation", "1534"), point("england", "1534"), point("settlement", "1560")));
  assert.equal(all.marks.length, 3, "the co-dated pair stays separate");
  assert.equal(all.crossExtent, pair.crossExtent, "a later card that fits an existing track does not grow the lane");
  const across = (id) => all.marks.find(m => m.entry.kind === "node" && m.entry.node.record.id === id).label.y;
  assert.equal(across("settlement"), across("reformation"));
});

test("P0-04: a narrow zoomed lane splits a co-dated pair without peeling a larger cluster", () => {
  const point = (id, year) => ({ id, kind: "event", lane: "church", at: { kind: "point", date: { value: year } } });
  const build = (...nodes) => createTimeline({ nodes, edges: [] }, { placementOf: (n) => n.at, edgePlacementOf: (e) => e.at, isStructural: () => false,
    lanes: { order: ["church"], of: (n) => n.lane } }).value;
  const lay = (timeline, trackLimit) => anchoredLayout(timeline, resetTimelineView(timeline, { start: 0, end: 1 }, "vertical"),
    1000, 0, 116, () => "Cluster",
    (entries, cardWidth) => entries.map(e => ({ width: cardWidth("church"), height: 40 })),
    () => undefined, new Set(), 2, 100, undefined, Infinity, 16, trackLimit);
  const cards = (layout) => layout.marks.map(m => m.entry.kind === "node" ? m.entry.node.record.id
    : m.entry.members.map(n => n.record.id).sort().join("+")).sort();
  const pair = [point("a", "1534"), point("b", "1534")];
  assert.deepEqual(cards(lay(build(...pair), 0)), ["a+b"]);
  assert.deepEqual(cards(lay(build(...pair), 300)), ["a", "b"]);
  const crowded = build(...pair, point("c", "1600"), point("d", "1600"), point("e", "1600"));
  assert.deepEqual(cards(lay(crowded, 300)), ["a+b", "c+d+e"]);
});
