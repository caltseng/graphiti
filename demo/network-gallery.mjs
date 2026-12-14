import { mountNetwork } from "/dist/network-browser.js";
import { frequency, networkOptions, recency } from "./network-fixtures.mjs";

for (const [id, name, data] of [
  ["frequency-map", "Period frequency network", frequency],
  ["recency-map", "Snapshot recency network", recency],
]) {
  const host = document.getElementById(id);
  const result = mountNetwork(host, data, {
    name,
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
}
