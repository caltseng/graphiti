import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { timelineLevel } from "../dist/timeline-level.js";
import { curatedGroupTitle, detailMembership } from "../dist/timeline-groups.js";
import { layoutTimeAnnotations, timeAnnotations } from "../dist/timeline-months.js";
import { describeMonthDate } from "../dist/timeline-annotations.js";
import { calendarTicks } from "../dist/timeline-calendar.js";
import { layoutOverview } from "../dist/timeline-overview.js";
import { selectedStory, storyEmphasis } from "../dist/timeline-story.js";
import { createTimeline, resetTimelineView, timeScale } from "../dist/timeline.js";
import { states, statesOptions, statesPresentation } from "../demo/ww2-fixtures.mjs";

const domain = (years) => ({ start: 0, end: years * 365.2425 });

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
  assert.equal(layoutTimeAnnotations(annotations, domain, 1000, 20, "years", false,
    () => ({ width: 130, height: 24 })).events.length, 0);
  assert.throws(() => timeAnnotations([], [events[0], events[0]]), /unique nonempty/);
  assert.throws(() => timeAnnotations([], [], "  "), /heading must not be blank/);
  assert.throws(() => timeAnnotations([{ label: "Bad", start: date("1945-02-31"), end: date("1945") }]),
    /Invalid timeline annotation/);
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
  assert.equal(storyEmphasis(story, "node", "pl-exile"), "quiet");
  assert.equal(storyEmphasis(story, "route", JSON.stringify(zones.edges.map(({ record }) => record.id))), "member");
  assert.equal(selectedStory(model, "missing", phrase), undefined);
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
