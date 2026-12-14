import { createTimeline } from "/dist/timeline.js";
import { mountTimeline } from "/dist/timeline-browser.js";
import { denseLanes, denseOptions, denseRegistry } from "./dense-fixtures.mjs";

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
let timeline = mountTimeline(host, result.value, { ...options, density });
toggle.addEventListener("click", () => {
  const view = timeline.getView();
  timeline.destroy();
  density = density === "compact" ? "comfortable" : "compact";
  timeline = mountTimeline(host, result.value, { ...options, density, initialView: view });
  toggle.setAttribute("aria-pressed", String(density === "compact"));
});
window.graphitiDense = { get timeline() { return timeline; } };
