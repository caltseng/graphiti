import { createTimeline } from "/dist/timeline.js";
import { mountTimeline } from "/dist/timeline-browser.js";
import { demoMotion, watchDemoMotion } from "./motion-panel.mjs";
import { denseLanes, denseOptions, denseRegistry, lifespanLanes, lifespanOptions, lifespanRegistry } from "./dense-fixtures.mjs";

const host = document.getElementById("dense-registry");
const toggle = document.getElementById("dense-density");
const result = createTimeline(denseRegistry, denseOptions);
if (!result.ok) {
  host.textContent = result.diagnostics.map(({ message }) => message).join(" ");
  throw new Error("Invalid fixture: dense-registry");
}
const titles = new Map(denseLanes.map(({ id, title }) => [id, title]));
const options = {
  name: "Station families timeline",
  nodeLabel: (node) => node.label,
  laneTitle: (lane) => titles.get(lane),
};
let density = "compact";
let timeline = mountTimeline(host, result.value, { ...options, density, motion: demoMotion });
watchDemoMotion(() => timeline);
toggle.addEventListener("click", () => {
  const view = timeline.getView();
  timeline.destroy();
  density = density === "compact" ? "comfortable" : "compact";
  timeline = mountTimeline(host, result.value, { ...options, density, initialView: view, motion: demoMotion });
  toggle.setAttribute("aria-pressed", String(density === "compact"));
});
window.graphitiDense = { get timeline() { return timeline; } };

const lifespans = createTimeline(lifespanRegistry, lifespanOptions);
if (!lifespans.ok) {
  document.getElementById("lifespan-registry").textContent = lifespans.diagnostics.map(({ message }) => message).join(" ");
  throw new Error("Invalid fixture: lifespan-registry");
}
const guildTitles = new Map(lifespanLanes.map(({ id, title }) => [id, title]));
window.graphitiLifespan = mountTimeline(document.getElementById("lifespan-registry"), lifespans.value, {
  motion: demoMotion,
  name: "Guild lifespans timeline",
  rotateLabels: true,
  nodeLabel: (node) => node.label,
  laneTitle: (lane) => guildTitles.get(lane),
  density: "compact",
});
watchDemoMotion(window.graphitiLifespan);
