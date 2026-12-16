import { motionDefaults } from "/dist/motion.js";

export const demoMotion = {};
const charts = [];
export function watchDemoMotion(handle) {
  charts.push(typeof handle === "function" ? handle : () => handle);
}

const panel = document.getElementById("motion-panel");
if (panel) {
  const level = panel.querySelector("select");
  const capabilities = panel.querySelector("fieldset");
  function update(key, value) {
    demoMotion[key] = value;
    for (const chart of charts) {
      const result = chart()?.setMotion(demoMotion);
      if (result && !result.ok) throw new Error(JSON.stringify(result.diagnostics));
    }
  }
  level.addEventListener("change", () => update("level", level.value));
  for (const [key, enabled] of Object.entries(motionDefaults)) {
    const label = document.createElement("label");
    const input = document.createElement("input");
    input.type = "checkbox";
    input.checked = enabled;
    input.addEventListener("change", () => update(key, input.checked));
    label.append(input, ` ${key}`);
    capabilities.append(label);
  }
}
