import { createTimeline, resetTimelineView } from "/dist/timeline.js";
import { mountTimeline } from "/dist/timeline-browser.js";
import { demoMotion, watchDemoMotion } from "./motion-panel.mjs";

const lanes = Array.from({ length: 18 }, (_, i) => `Observatory district ${i + 1}`);
const names = ["Workshop", "Survey Bureau", "Signal Station", "Archive",
  "Navigation School", "Weather Service"];
const date = (year, month = 1, day = 1) => ({
  value: `${String(year).padStart(4, "0")}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`,
});
const nodes = lanes.flatMap((lane, i) => names.map((name, j) => {
  const year = [1000 + i * 41, 1710 + i * 8, 1850 + i * 6, 1910 + i * 3, 1950 + i, 1970][j];
  const start = date(year, j === 5 ? i % 12 + 1 : 1, j === 5 ? i + 1 : 1);
  const end = j === 4 ? { kind: "unknown" } : j === 0 || j === 5 ? { kind: "ongoing" } :
    { kind: "known", date: date(year + 35) };
  return { id: `district-${i}-${j}`, lane, kind: "station", label: `${lane} ${name}`,
    placement: { kind: "interval", start, end } };
}));
const edges = lanes.flatMap((_, i) => names.slice(1).map((_, j) => ({
  id: `transfer-${i}-${j}`, source: `district-${j === 3 ? (i + 17) % 18 : i}-${j}`,
  target: `district-${i}-${j + 1}`, kind: "transfer", phrase: j === 3 ? "trained staff for" : "established",
  placement: { kind: "point", date: nodes[i * names.length + j + 1].placement.start },
})));
const events = Array.from({ length: 40 }, (_, i) => ({
  id: `bulletin-${i}`, label: `Published survey bulletin ${i + 1}`,
  placement: { kind: "point", date: i === 39 ? date(2025, 12, 31) :
    i < 12 ? date(1100 + i * 65) : date(1969 + (i % 3), i % 12 + 1, i % 28 + 1) },
}));
// The final record fixes the chart's span; annotations intentionally do not extend the graph domain.
nodes.push({ id: "final-record", lane: lanes[17], kind: "station", label: "Digital archive accession",
  placement: { kind: "point", date: date(2025, 12, 31) } });

export const productionScale = {
  lanes: lanes.length, records: nodes.length, relationships: edges.length, events: events.length,
  start: nodes[0].placement.start.value, end: nodes.at(-1).placement.date.value,
};

export const observatorySpans = { overview: 90, decades: 38, years: 12, months: 3 };

export function observatoryDomain(years) {
  const span = years * 365.2425;
  const start = Date.UTC(1970, 0, 1) / 86_400_000 - span / 2;
  return { start, end: start + span };
}

function observatoryGraph(records) {
  if (records === productionScale.records) return { nodes, edges };
  if (records !== 1000 && records !== 10000) throw new RangeError(`Unknown observatory fixture: ${records}`);
  const additions = records - nodes.length;
  const extraNodes = [], extraEdges = [];
  for (let i = 0; i < additions; i++) {
    const laneIndex = i % lanes.length;
    const step = Math.floor(i / lanes.length);
    const steps = Math.ceil((additions - laneIndex) / lanes.length);
    const early = Math.floor(steps * .55);
    // Spread records over centuries, then bunch several branches on the same days near 1970.
    const firstYear = 1020 + laneIndex * 41;
    const clusters = Math.ceil((steps - early) / 4);
    const cluster = Math.floor((step - early) / 4);
    const year = step < early ? firstYear + Math.floor((1875 - firstYear) * step / early) :
      1970 + Math.trunc((cluster - Math.floor(clusters / 2)) * 36 / clusters);
    const start = step < early ? date(year) : date(year, 6, 10);
    const lane = lanes[laneIndex];
    const id = `annex-${i}`;
    const end = step % 11 === 0 ? { kind: "unknown" } :
      { kind: "known", date: date(year + 4 + step % 13) };
    extraNodes.push({ id, lane, kind: "station", label: `${lane} Survey Annex ${step + 1}`,
      placement: { kind: "interval", start, end } });
    // Each 12-record segment extends the main chain, with four siblings branching from its midpoint.
    const slot = step % 12;
    const parent = step - (slot === 0 ? 5 : slot >= 8 ? slot - 3 : 1);
    extraEdges.push({ id: `annex-transfer-${i}`,
      source: parent < 0 ? `district-${laneIndex}-0` : `annex-${parent * lanes.length + laneIndex}`,
      target: id, kind: "transfer", phrase: "established", placement: { kind: "point", date: start } });
  }
  return { nodes: [...nodes, ...extraNodes], edges: [...edges, ...extraEdges] };
}

export function productionTimeline(records = productionScale.records, filtered = false) {
  const graph = observatoryGraph(records);
  const visible = new Set(filtered ? lanes.filter((_, index) => index % 2 === 1) : lanes);
  const selected = filtered ? graph.nodes.filter(({ lane }) => visible.has(lane)) : graph.nodes;
  const ids = filtered ? new Set(selected.map(({ id }) => id)) : undefined;
  const model = createTimeline({
    nodes: selected, edges: ids ? graph.edges.filter(({ source, target }) => ids.has(source) && ids.has(target)) : graph.edges,
  }, {
    placementOf: (record) => record.placement,
    edgePlacementOf: (record) => record.placement,
    isStructural: (edge) => edge.phrase === "established",
    lanes: { order: [...visible], of: (record) => record.lane },
  });
  if (!model.ok) throw new Error(model.diagnostics.map(({ message }) => message).join(" "));
  return model.value;
}

export function mountProductionTimeline(host, orientation = "horizontal", {
  records = productionScale.records, onLevelChange, relationshipListHost, inspector, curatedGroups, motion, headerButtons, initialPresentation,
} = {}) {
  const model = productionTimeline(records);
  return mountTimeline(host, model, {
    name: "Observatory network timeline",
    density: "compact",
    maxPlotHeight: 620,
    nodeLabel: (record) => record.label,
    laneTitle: (lane) => lane,
    initialView: { ...resetTimelineView(model), orientation },
    onLevelChange,
    relationshipListHost,
    inspector,
    motion,
    headerButtons,
    ...(initialPresentation ? { initialPresentation } : {}),
    presentationData: {
      shortLabel: (record) => record.label.replace(/^Observatory district \d+ /, ""),
      relationshipPhrase: (edge) => edge.phrase,
      curatedGroups,
      eras: lanes.map(lane => ({ lane, title: "From signals to weather forecasting",
        start: date(1850), end: date(1970, 12, 31) })),
      events,
      eventHeading: "Survey bulletins",
      contextPeriods: [
        { label: "Regional surveys", start: date(1100), end: date(1600) },
        { label: "Printed catalogues", start: date(1650), end: date(1850) },
        { label: "Coordinated surveys", start: date(1900), end: date(2000) },
        { label: "Digital accessions", start: date(2000), end: date(2025) },
      ],
    },
  });
}

const exhibit = document.getElementById("production-timeline");
if (exhibit) {
  const fixture = document.getElementById("observatory-fixture");
  const level = document.getElementById("observatory-level");
  const filter = document.getElementById("observatory-filter");
  let chart;
  watchDemoMotion(() => chart);
  exhibit.style.minHeight = "1px";
  const observer = new IntersectionObserver(([entry]) => {
    if (entry.isIntersecting && !chart) load();
  });
  function load() {
    observer.disconnect();
    const orientation = chart?.getView().orientation ?? "horizontal";
    chart?.destroy();
    chart = mountProductionTimeline(exhibit, orientation, {
      records: Number(fixture.value),
      motion: demoMotion,
      onLevelChange: ({ level: current }) => { level.value = current; },
    });
    level.value = chart.getLevel();
    filter.setAttribute("aria-pressed", "false");
  }
  fixture.addEventListener("change", load);
  document.getElementById("observatory-jump").addEventListener("click", () => {
    const domain = observatoryDomain(observatorySpans[level.value]);
    if (!chart) load();
    chart.setView({ ...chart.getView(), domain });
  });
  filter.addEventListener("click", () => {
    if (!chart) load();
    const filtered = filter.getAttribute("aria-pressed") !== "true";
    chart.update(productionTimeline(Number(fixture.value), filtered));
    filter.setAttribute("aria-pressed", String(filtered));
  });
  observer.observe(exhibit);
}
