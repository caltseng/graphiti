import { createTimeline, resetTimelineView } from "/dist/timeline.js";
import { mountTimeline } from "/dist/timeline-browser.js";

// Synthetic records shaped like a sparse regional church history: 635 to 2024 with
// centuries-long empty spans and year-precision clusters of 3 to 17 members.
const year = (value) => ({ value: String(value).padStart(4, "0") });
const lanes = ["Eastern mission", "Western orders", "Reformed societies", "Local churches"];
const clusters = [
  { lane: 0, years: [635, 638, 640] },
  { lane: 0, years: [781, 781, 781, 782] },
  { lane: 1, years: [1294, 1299, 1305, 1307, 1313] },
  { lane: 0, years: [1289, 1291, 1294] },
  { lane: 1, years: [1582, 1583, 1583, 1584, 1588, 1589, 1595, 1598, 1600, 1601, 1601, 1605, 1610] },
  { lane: 1, years: [1692, 1693, 1700, 1704, 1715, 1724] },
  { lane: 2, years: [1807, 1807, 1809, 1813, 1819, 1823, 1830, 1834, 1835, 1842, 1842, 1843, 1844, 1847, 1850, 1853, 1858] },
  { lane: 2, years: [1865, 1866, 1872, 1877, 1888, 1890, 1895] },
  { lane: 3, years: [1900, 1900, 1907, 1911, 1922, 1927] },
  { lane: 3, years: [1949, 1950, 1951, 1954, 1958, 1966, 1976, 1979, 1980] },
  { lane: 3, years: [2005, 2018, 2024] },
];
const subjects = ["Arrival reported", "Mission founded", "School opened", "Press established", "Synod convened",
  "Hospital opened", "Translation printed", "Community registered", "Seminary founded"];

const nodes = clusters.flatMap(({ lane, years }, c) => years.map((value, i) => ({
  id: `sparse-${c}-${i}`, lane: lanes[lane], kind: "event",
  label: `${subjects[(c + i) % subjects.length]} ${c + 1}.${i + 1}`,
  placement: { kind: "point", date: year(value) },
})));

export const sparseHistoryScale = {
  lanes: lanes.length, records: nodes.length, start: 635, end: 2024,
  clusters: clusters.map(({ years }) => years.length),
};

export function sparseHistoryTimeline() {
  const model = createTimeline({ nodes, edges: [] }, {
    placementOf: (record) => record.placement,
    edgePlacementOf: () => ({ kind: "unplaced" }),
    isStructural: () => false,
    lanes: { order: lanes, of: (record) => record.lane },
  });
  if (!model.ok) throw new Error(model.diagnostics.map(({ message }) => message).join(" "));
  return model.value;
}

export function mountSparseHistory(host, { orientation = "horizontal", ...options } = {}) {
  const model = sparseHistoryTimeline();
  return mountTimeline(host, model, {
    name: "Sparse regional history",
    presentationData: { eras: [
      { lane: lanes[0], title: "First missions and schools", start: year(635), end: year(782) },
      { lane: lanes[1], title: "Reform and renewal", start: year(1582), end: year(1724) },
      { lane: lanes[2], title: "Nineteenth-century revival", start: year(1807), end: year(1895) },
      { lane: lanes[3], title: "Local congregations and unions", start: year(1900), end: year(2024) },
    ] },
    density: "compact",
    nodeLabel: (record) => record.label,
    laneTitle: (lane) => lane,
    initialView: { ...resetTimelineView(model), orientation },
    ...options,
  });
}
