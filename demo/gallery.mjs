import { createTimeline } from "/dist/timeline.js";
import { mountTimeline } from "/dist/timeline-browser.js";
import { longView, stationLog, timelineOptions } from "./fixtures.mjs";
import "./network-gallery.mjs";

for (const [id, name, data] of [
  ["station-log", "Station log timeline", stationLog],
  ["long-view", "Long view timeline", longView],
]) {
  const result = createTimeline(data, timelineOptions);
  const host = document.getElementById(id);
  if (!result.ok) {
    host.textContent = result.diagnostics.map(({ message }) => message).join(" ");
    throw new Error(`Invalid fixture: ${id}`);
  }
  mountTimeline(host, result.value, { name, nodeLabel: (node) => node.label });
}

const theme = document.getElementById("theme");
const preference = matchMedia("(prefers-color-scheme: dark)");
function setTheme(dark) {
  document.documentElement.dataset.theme = dark ? "dark" : "light";
  theme.setAttribute("aria-pressed", String(dark));
}
setTheme(preference.matches);
theme.addEventListener("click", () => setTheme(theme.getAttribute("aria-pressed") !== "true"));
