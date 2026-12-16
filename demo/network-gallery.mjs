import { mountNetwork3D } from "/dist/network-3d.js";
import { frequency, networkOptions, recency } from "./network-fixtures.mjs";
import { demoMotion, watchDemoMotion } from "./motion-panel.mjs";

const networks = [];
for (const [id, name, data] of [
  ["frequency-map", "Period frequency network", frequency],
  ["recency-map", "Snapshot recency network", recency],
]) {
  const host = document.getElementById(id);
  const result = mountNetwork3D(host, data, {
    name,
    motion: demoMotion,
    initialMode: "2d",
    layout: networkOptions,
    describeObservation: ({ description }) => description,
    renderDetails(container, { record }) {
      if (!record.note) return;
      const note = document.createElement("p");
      note.textContent = record.note;
      container.append(note);
    },
  });
  if (!result.ok) {
    host.textContent = result.diagnostics.map(({ message }) => message).join(" ");
    throw new Error(`Invalid fixture: ${id}`);
  }
  networks.push({ id, view: result.value });
  watchDemoMotion(result.value);
}
window.graphitiNetworks = networks;
