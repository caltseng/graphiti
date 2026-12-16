import { createTimeline } from "/dist/timeline.js";
import { mountTimeline } from "/dist/timeline-browser.js";
import { demoMotion, watchDemoMotion } from "./motion-panel.mjs";
import { states, statesLanes, statesOptions, statesPresentation } from "./ww2-fixtures.mjs";

// This page exists to show stories, so the gallery opts in; the settings panel can still turn it off.
demoMotion.stories = true;
for (const label of document.querySelectorAll("#motion-panel label")) {
  const input = label.querySelector("input");
  if (input && label.textContent.trim() === "stories") input.checked = true;
}

const day = (date) => Date.parse(date) / 86400000;
const result = createTimeline(states, statesOptions);
if (!result.ok) throw new Error(result.diagnostics.map(({ message }) => message).join(" "));
const titles = new Map(statesLanes.map(({ id, title }) => [id, title]));
const timeline = mountTimeline(document.getElementById("story-chart"), result.value, {
  motion: demoMotion,
  name: "Germany, 1918–1949",
  density: "compact",
  presentationData: { ...statesPresentation, relationshipPhrase: (edge) => edge.phrase },
  nodeLabel: (node) => node.label,
  laneTitle: (lane) => titles.get(lane),
  edgeTypeLabel: (edge) => edge.kind,
  edgeLabel: (edge) => edge.phrase,
  initialView: { version: 1, domain: { start: day("1916-01-01"), end: day("1952-01-01") }, selection: null, orientation: "horizontal" },
});
watchDemoMotion(timeline);

const zones = ["zone-us", "zone-uk", "zone-fr", "zone-su"];
const steps = [
  { title: "1918–1939", caption: "Republics replace empires.",
    view: { domain: { start: day("1916-01-01"), end: day("1941-01-01") } }, highlights: ["weimar", "at-first", "cs-first"] },
  { title: "1933", caption: "The Weimar Republic becomes Nazi Germany.", view: { focus: ["weimar", "nazi"] },
    highlights: ["weimar", "nazi"] },
  { title: "1938", caption: "Austria annexed, the Sudetenland ceded.", view: { focus: ["at-federal", "cs-first", "nazi"] },
    highlights: ["at-federal", "cs-first", "nazi"] },
  { title: "1945", caption: "Four occupation zones.", view: { focus: ["nazi", ...zones] }, highlights: ["nazi", ...zones] },
  { title: "1949", caption: "Two German states.", view: { focus: ["frg", "gdr", ...zones] }, highlights: ["frg", "gdr", ...zones] },
];
const story = timeline.story.set(steps, { triggers: [...document.querySelectorAll(".story-step")], label: "Germany, 1918–1949" });
if (!story.ok) throw new Error(JSON.stringify(story.diagnostics));
window.graphitiStory = timeline;
