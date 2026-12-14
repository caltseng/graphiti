import { createPieModel } from "/dist/pie.js";
import { mountPie } from "/dist/pie-browser.js";
import { sampleInventory } from "./pie-fixtures.mjs";

function unwrap(result) {
  if (!result.ok) throw new Error(JSON.stringify(result.diagnostics));
  return result.value;
}

const host = document.getElementById("sample-inventory");
const trail = document.getElementById("sample-trail");
const detail = document.getElementById("sample-detail");
const variant = document.getElementById("sample-variant");
const labels = new Map(sampleInventory.records.map(({ id, label }) => [id, label]));
const model = unwrap(createPieModel(sampleInventory));
const browser = unwrap(mountPie(host, model, {
  name: "Coastal sample breakdown",
  describeMetadata: (record) => record.metadata,
  onStateChange: showPath,
  onDetail(record) {
    detail.textContent = `${record.label}: ${record.value.display}. ${record.metadata ?? "No finer breakdown is recorded."}`;
  },
}));

function showPath(state) {
  detail.textContent = "Select a leaf to read its field note.";
  trail.replaceChildren();
  state.path.forEach((id, index) => {
    const control = document.createElement("button");
    control.type = "button";
    control.textContent = labels.get(id);
    if (index === state.path.length - 1) {
      control.disabled = true;
      control.setAttribute("aria-current", "location");
    }
    control.addEventListener("click", () => {
      unwrap(browser.setState({ ...state, path: state.path.slice(0, index + 1) }));
      host.querySelector(".gp-title").focus();
    });
    trail.append(control);
  });
}
showPath(browser.getState());

variant.addEventListener("click", () => {
  const solid = variant.getAttribute("aria-pressed") !== "true";
  unwrap(browser.update(model, undefined, { outer: 1, inner: solid ? 0 : 0.58 }));
  variant.setAttribute("aria-pressed", String(solid));
});
