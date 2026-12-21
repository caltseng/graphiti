import { mountNetwork3D } from "/dist/network-3d.js";
import { mountNetwork } from "/dist/network-browser.js";
import { frequency, networkOptions, packedBandColors, packedNetwork, packedNetworkOptions, recency } from "./network-fixtures.mjs";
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
const packedHost = document.getElementById("packed-network-map");
const packedTrigger = packedHost.querySelector(".packed-map-trigger");
const shadeBands = document.getElementById("packed-band-shading");
let packedView;
shadeBands.addEventListener("change", () => {
  const update = packedView?.update(packedNetwork);
  if (update && !update.ok) throw new Error(JSON.stringify(update.diagnostics));
});
watchDemoMotion(() => packedView);
const packedObserver = new IntersectionObserver(([entry]) => {
  if (!entry.isIntersecting) return;
  packedObserver.disconnect();
  packedTrigger.remove();
  const packed = mountNetwork(packedHost, packedNetwork, {
    ...packedNetworkOptions, motion: demoMotion,
    presentRing(ring) {
      const style = packedNetworkOptions.presentRing(ring);
      const color = shadeBands.checked && ring.kind === "band" && packedBandColors.get(ring.band.id);
      return color ? { ...style, fill: { color, opacity: 0.45 } } : style;
    },
  });
  if (!packed.ok) {
    packedHost.textContent = packed.diagnostics.map(({ message }) => message).join(" ");
    throw new Error("Invalid fixture: packed-network-map");
  }
  window.graphitiPackedNetwork = packedView = packed.value;
});
packedObserver.observe(packedTrigger);
window.graphitiNetworks = networks;
