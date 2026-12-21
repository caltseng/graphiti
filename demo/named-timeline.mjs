import { createTimeline } from "/dist/timeline.js";
import { mountTimeline } from "/dist/timeline-browser.js";
import { demoMotion, watchDemoMotion } from "./motion-panel.mjs";

const traditions = ["Eastern", "Western", "Lutheran", "Reformed", "Anglican", "Anabaptist",
  "Baptist", "Friends", "Methodist", "Restoration", "Adventist", "Holiness",
  "Pentecostal", "Independent", "Ecumenical", "United"];
const date = year => ({ value: String(year).padStart(4, "0") });
const point = year => ({ kind: "point", date: date(year) });
const church = (id, lane, label, start, end) => ({
  id, lane, label, kind: "church",
  placement: { kind: "interval", start: date(start),
    end: end ? { kind: "known", date: date(end) } : { kind: "ongoing" } },
});
const family = [
  church("reformation", "Lutheran", "Lutheran Reformation", 1517, 1700),
  church("northern", "Lutheran", "Northern Lutheran Congregations", 1630, 1870),
  church("continental", "Lutheran", "Continental Lutheran Congregations", 1680, 1880),
  church("augustana", "Lutheran", "Augustana Lutheran Conference", 1848, 1988),
  church("american", "Lutheran", "American Lutheran Fellowship", 1860, 1988),
  church("association", "Lutheran", "Association of Lutheran Congregations", 1875, 1988),
  church("evangelical", "Lutheran", "Evangelical Lutheran Communion", 1988),
  church("valley", "Lutheran", "Valley Lutheran Synod", 1908),
  church("mission", "Lutheran", "Lutheran Mission Fellowship", 1995),
];
const edge = (source, target, year, kind, phrase) => ({
  id: `${source}-${target}`, source, target, kind, phrase, placement: point(year),
});
const landmarkEdges = [
  edge("seed-0", "seed-1", 1054, "split", "became distinct from"),
  edge("seed-1", "reformation", 1517, "split", "split into"),
  edge("seed-4", "seed-8", 1745, "influence", "influenced"),
];
export function lineageFixture(size = 1500) {
  const nodes = [...family], edges = [
    edge("reformation", "northern", 1630, "split", "gave rise to"),
    edge("reformation", "continental", 1680, "split", "gave rise to"),
    edge("northern", "augustana", 1848, "split", "gave rise to"),
    edge("continental", "american", 1860, "split", "gave rise to"),
    edge("continental", "association", 1875, "split", "gave rise to"),
    ...["augustana", "american", "association"].map(id => edge(id, "evangelical", 1988, "merger", "merged into")),
    edge("american", "valley", 1908, "influence", "influenced"),
    edge("evangelical", "mission", 1995, "split", "gave rise to"),
    ...landmarkEdges,
  ];
  const eras = [
    { lane: "Lutheran", title: "Reformation and European expansion", start: date(1517), end: date(1846) },
    { lane: "Lutheran", title: "National conventions and new fellowships", start: date(1847), end: date(1987) },
    { lane: "Lutheran", title: "Synod mergers and realignment", start: date(1988), end: date(2025) },
  ];
  const other = traditions.filter(lane => lane !== "Lutheran");
  for (const [index, lane] of traditions.entries()) {
    if (lane === "Lutheran") continue;
    const start = [800, 1054, 1517, 1520, 1535, 1580, 1610, 1650, 1745, 1800, 1830, 1850, 1900, 1920, 1940, 1970][index];
    nodes.push(church(`seed-${index}`, lane, `${lane} Founding Congregation`, start));
    const middle = Math.floor((start + 2026) / 2);
    eras.push({ lane, title: `${lane} settlements and early gatherings`, start: date(start), end: date(middle - 1) },
      { lane, title: `${lane} networks and regional assemblies`, start: date(middle), end: date(2025) });
  }
  for (let i = 0, count = size - nodes.length - 1; i < count; i++) {
    const lane = other[i % other.length], index = traditions.indexOf(lane);
    const year = 1970 + i % 53;
    const id = `congregation-${i}`;
    nodes.push(church(id, lane, `${lane} Regional Congregation ${i + 1}`, year, year + 1));
    edges.push(edge(`seed-${index}`, id, year, "split", "gave rise to"));
  }
  nodes.push({ id: "register", lane: "United", kind: "church", label: "Year-end register",
    placement: point(2025) });
  const result = createTimeline({ nodes, edges }, {
    placementOf: record => record.placement,
    edgePlacementOf: record => record.placement,
    isStructural: record => record.kind !== "influence",
    lanes: { order: traditions, of: record => record.lane },
  });
  if (!result.ok) throw new Error(result.diagnostics.map(({ message }) => message).join(" "));
  return { timeline: result.value, eras, nodes, edges,
    landmarks: landmarkEdges.map(({ id, source, target, phrase }) => ({
      edgeId: id, name: `${nodes.find(node => node.id === source).label} ${phrase} ${nodes.find(node => node.id === target).label}`,
    })) };
}

const host = document.getElementById("named-timeline");
if (host) {
  const form = document.getElementById("named-timeline-options");
  const details = document.getElementById("named-timeline-details");
  let chart;
  watchDemoMotion(() => chart);
  const observer = new IntersectionObserver(([entry]) => {
    if (!entry.isIntersecting) return;
    observer.disconnect();
    const { timeline, eras, landmarks, nodes, edges } = lineageFixture();
    const options = () => {
      const fields = new FormData(form);
      const value = Object.fromEntries(fields);
      for (const name of ["minRowHeight", "minColumnWidth", "rowHeaderWidth", "columnHeaderWidth"]) {
        value[name] = Number(value[name]);
      }
      return { ...value, showLineageNote: fields.has("showLineageNote"),
        landmarks: value.landmarks === "custom" ? landmarks.slice(0, 1) : value.landmarks === "on" };
    };
    chart = mountTimeline(host, timeline, {
      name: "Named lineage gallery", maxPlotHeight: 580, inspector: false, motion: demoMotion,
      namedLineage: options(), nodeLabel: node => node.label,
      presentationData: { eras, headlineRelationships: landmarks, relationshipPhrase: record => record.phrase },
      onViewChange: view => {
        const record = view.selection?.kind === "node" && nodes.find(node => node.id === view.selection.id);
        const relationships = record && edges.filter(({ source, target }) => source === record.id || target === record.id)
          .map(({ source, target, phrase }) => `${nodes.find(node => node.id === source).label} ${phrase} ${nodes.find(node => node.id === target).label}`);
        details.textContent = record ? [record.label, ...relationships].join(". ") : "Select a church to see its details.";
      },
    });
    form.addEventListener("submit", event => event.preventDefault());
    form.addEventListener("change", () => { if (form.checkValidity()) chart.setNamedLineage(options()); });
  });
  host.style.minHeight = "1px";
  observer.observe(host);
}
