import { createTimeline, resetTimelineView } from "/dist/timeline.js";
import { mountTimeline } from "/dist/timeline-browser.js";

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

export function mountProductionTimeline(host, orientation = "horizontal") {
  const model = createTimeline({ nodes, edges }, {
    placementOf: (record) => record.placement,
    edgePlacementOf: (record) => record.placement,
    isStructural: (edge) => edge.phrase === "established",
    lanes: { order: lanes, of: (record) => record.lane },
  });
  if (!model.ok) throw new Error(model.diagnostics.map(({ message }) => message).join(" "));
  return mountTimeline(host, model.value, {
    name: "Observatory network timeline",
    density: "compact",
    maxPlotHeight: 620,
    nodeLabel: (record) => record.label,
    laneTitle: (lane) => lane,
    initialView: { ...resetTimelineView(model.value), orientation },
    presentationData: {
      shortLabel: (record) => record.label.replace(/^Observatory district \d+ /, ""),
      relationshipPhrase: (edge) => edge.phrase,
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
  exhibit.style.minHeight = "1px";
  const observer = new IntersectionObserver(([entry]) => {
    if (!entry.isIntersecting) return;
    observer.disconnect();
    mountProductionTimeline(exhibit);
  });
  observer.observe(exhibit);
}
