import { createBarModel } from "/dist/bars.js";
import { mountBars } from "/dist/bars-browser.js";
import { demoMotion, watchDemoMotion } from "./motion-panel.mjs";

export const barInput = {
  groups: [{ id: "north", label: "Northern stations" }, { id: "south", label: "Southern stations" }],
  records: [
    { id: "cliff", groupId: "north", label: "Clifftop lookout", value: 45, display: "45%", metadata: "Synthetic log A; share of 200 observation days." },
    { id: "inlet", groupId: "north", label: "Long inlet beneath the old navigation beacon", value: 100, display: "100%", metadata: "Synthetic log B; share of 80 observation days." },
    { id: "shelf", groupId: "north", label: "Outer shelf", value: { kind: "unplotted", reason: "Published below the reporting threshold; no numeric estimate." }, display: "<1%", metadata: "Synthetic log C; separate station denominator." },
    { id: "harbor", groupId: "south", label: "Harbor watch", value: 0, display: "0%", metadata: "Synthetic log D; share of 50 observation days." },
    { id: "island", groupId: "south", label: "Island outpost", value: { kind: "unplotted", reason: "Withheld because the fictional log is incomplete." }, display: "Withheld", metadata: "Synthetic log E; no numeric observation published." },
    { id: "dune", groupId: "south", label: "Dune station", value: 72.5, display: "72.5%", metadata: "Synthetic log F; share of 40 observation days." },
  ],
};
const result = createBarModel(barInput);
if (!result.ok) throw new Error(JSON.stringify(result.diagnostics));
const bars = mountBars(document.querySelector("#observation-bars"), result.value, {
  motion: demoMotion,
  caption: "Observation-day coverage by station",
  axisLabel: (value) => `${value}%`,
  describeMetadata: (record) => record.metadata,
});
watchDemoMotion(bars);
const orientation = document.querySelector("#bar-orientation");
const observation = document.querySelector("#bar-observation");
let alternate = false;
function update() {
  const records = alternate ? barInput.records.map((record) => {
    if (typeof record.value !== "number") return record;
    const value = 100 - record.value;
    return { ...record, value, display: `${value}%`, metadata: "Alternate synthetic observation." };
  }).reverse() : barInput.records;
  const next = createBarModel({ ...barInput, records, orientation: orientation.value });
  if (!next.ok) throw new Error(JSON.stringify(next.diagnostics));
  bars.update(next.value);
}
orientation.addEventListener("change", update);
observation.addEventListener("click", () => {
  alternate = !alternate;
  observation.setAttribute("aria-pressed", String(alternate));
  update();
});
