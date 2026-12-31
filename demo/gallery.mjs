import { createTimeline } from "/dist/timeline.js";
import { mountTimeline } from "/dist/timeline-browser.js";
import { mountTimeline3D } from "/dist/timeline-3d.js";
import { longView, stationLog, timelineOptions } from "./fixtures.mjs";
import "./network-gallery.mjs";
import { demoMotion, watchDemoMotion } from "./motion-panel.mjs";

const laneNames = { stations: "Stations", "field-notes": "Field notes" };
const exhibits = [];

for (const disclosure of document.querySelectorAll(".atlas-actions details")) {
  disclosure.addEventListener("focusout", (event) => {
    if (event.relatedTarget && !disclosure.contains(event.relatedTarget)) disclosure.open = false;
  });
  disclosure.addEventListener("keydown", (event) => {
    if (event.key !== "Escape" || !disclosure.open) return;
    disclosure.open = false;
    disclosure.querySelector("summary").focus();
  });
}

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
  const model = result.value;
  const nodeLabel = (node) => node.label;
  const flat = mountTimeline(host, model, { name, nodeLabel, motion: demoMotion });
  watchDemoMotion(flat);
  const bar = document.createElement("div");
  bar.className = "mode-bar";
  const group = document.createElement("div");
  group.className = "mode-switch";
  group.setAttribute("role", "group");
  group.setAttribute("aria-label", `${name} view`);
  const note = document.createElement("p");
  note.className = "mode-note";
  note.setAttribute("aria-live", "polite");
  const buttons = ["2D", "3D"].map((label) => {
    const button = document.createElement("button");
    button.type = "button";
    button.textContent = label;
    button.setAttribute("aria-pressed", String(label === "2D"));
    group.append(button);
    return button;
  });
  bar.append(group, note);
  (id === "station-log" ? document.querySelector(".station-heading .legend") : host).before(bar);
  const spatialHost = document.createElement("div");
  spatialHost.id = `${id}-3d`;
  spatialHost.hidden = true;
  host.after(spatialHost);
  let spatial;
  watchDemoMotion(() => spatial);
  let mode = "2D";
  // Continuity: selection carries both ways. Entering 3D frames the 2D time
  // domain when it changed since 3D was last shown; otherwise the 3D camera is
  // kept. 3D camera moves never rewrite the 2D domain; a record selected in 3D
  // is revealed when returning to 2D.
  const setMode = (next) => {
    if (next === mode) return;
    if (next === "3D") {
      const view = flat.getView();
      host.hidden = true;
      spatialHost.hidden = false;
      if (!spatial) {
        spatial = mountTimeline3D(spatialHost, model, {
          motion: demoMotion,
          name: `${name} in 3D`, nodeLabel, laneLabel: (lane) => laneNames[lane] ?? lane, initialView: view,
          onFallback: () => {
            note.textContent = "3D is unavailable here. The list in this panel and the 2D view keep every entry.";
          },
        });
      } else {
        spatial.setView(view);
        spatial.resize();
      }
    } else {
      const before = flat.getView().selection;
      const view = spatial.getView();
      spatialHost.hidden = true;
      host.hidden = false;
      flat.setView(view);
      if (view.selection && (view.selection.id !== before?.id || view.selection.kind !== before?.kind)) {
        flat.reveal(view.selection);
      }
    }
    mode = next;
    for (const button of buttons) button.setAttribute("aria-pressed", String(button.textContent === mode));
  };
  for (const button of buttons) button.addEventListener("click", () => setMode(button.textContent));
  exhibits.push({ id, flat, setMode, get spatial() { return spatial; } });
}
window.graphitiTimelines = exhibits;

const theme = document.getElementById("theme");
const preference = matchMedia("(prefers-color-scheme: dark)");
function setTheme(dark) {
  document.documentElement.dataset.theme = dark ? "dark" : "light";
  theme.setAttribute("aria-pressed", String(dark));
  for (const exhibit of exhibits) exhibit.spatial?.refreshTheme();
}
setTheme(preference.matches);
theme.addEventListener("click", () => setTheme(theme.getAttribute("aria-pressed") !== "true"));
