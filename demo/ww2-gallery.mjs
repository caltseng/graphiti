import { createTimeline } from "/dist/timeline.js";
import { mountTimeline } from "/dist/timeline-browser.js";
import { demoMotion, watchDemoMotion } from "./motion-panel.mjs";
import { states, statesLanes, statesOptions, statesPresentation, war, warLanes, warOptions } from "./ww2-fixtures.mjs";

function exhibit(id, name, data, options, lanes) {
  const host = document.getElementById(id);
  const result = createTimeline(data, options);
  if (!result.ok) {
    host.textContent = result.diagnostics.map(({ message }) => message).join(" ");
    throw new Error(`Invalid fixture: ${id}`);
  }
  const titles = new Map(lanes.map(({ id, title }) => [id, title]));
  const timeline = mountTimeline(host, result.value, {
    motion: demoMotion,
    name,
    density: "compact",
    ...(id === "states" ? { presentationData: {
      ...statesPresentation,
      relationshipPhrase: (edge) => edge.phrase,
      eventHeading: "WARTIME EVENTS",
      contextPeriods: [
        { label: "First World War", start: { value: "1914-07-28" }, end: { value: "1918-11-11" } },
        { label: "Second World War", start: { value: "1939-09-01" }, end: { value: "1945-09-02" } },
      ],
      events: war.nodes.map((node) => ({ id: node.id, label: node.label, placement: node.at,
        source: ["Timeline of World War II", node.note].filter(Boolean).join(" · ") })),
    }, lanePickerLabel: "Countries" } : {}),
    nodeLabel: (node) => node.label,
    laneTitle: (lane) => titles.get(lane),
    maxPlotHeight: 6000,
    ...(id === "states" ? {
      edgeGroupTitle: (edges) => edges.length === 4 && edges.every((edge) => edge.source === "nazi" &&
        ["zone-us", "zone-uk", "zone-fr", "zone-su"].includes(edge.target))
        ? "Nazi Germany was divided into four Allied occupation zones" : undefined,
    } : {}),
    edgeTypeLabel: (edge) => edge.kind,
    edgeLabel: (edge) => edge.phrase,
  });
  watchDemoMotion(timeline);
  const period = document.getElementById(`${id}-period`);
  period.value = "choose";
  period.addEventListener("change", () => {
    if (!period.value) {
      timeline.fit();
    } else {
      const [start, end] = period.value.split("/").map((date) => Date.parse(date) / 86400000);
      timeline.setView({ ...timeline.getView(), domain: { start, end } });
    }
    period.value = "choose";
  });
}

exhibit("states", "States and governments", states, statesOptions, statesLanes);
exhibit("war", "Campaigns and conferences", war, warOptions, warLanes);
