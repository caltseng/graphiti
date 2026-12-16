import { mountGlobe } from "../dist/globe-browser.js";
import { demoMotion, watchDemoMotion } from "./motion-panel.mjs";

const point = (longitude, latitude) => ({ longitude, latitude });
const amber = point(-52, 29);
const meridian = point(7, 45);
const tide = point(64, -22);
const night = point(142, 13);
const beacon = (id, label, point) => ({ id, label, geometry: { type: "point", point } });
const route = (id, label, ...points) => ({ id, label, geometry: { type: "line", points } });
const ring = (...coordinates) => coordinates.map(([longitude, latitude]) => point(longitude, latitude));
export const features = [
  {
    id: "shelf", label: "Western shelf", fill: "highlighted",
    geometry: {
      type: "polygon",
      exterior: ring([-62, -31], [-6, -30], [1, 27], [-61, 32]),
      holes: [ring([-38, -9], [-20, -9], [-20, 9], [-38, 9])],
    },
  },
  {
    id: "reserve", label: "Eastern reserve", fill: "covered",
    geometry: { type: "polygon", exterior: ring([34, -34], [83, -37], [86, 7], [32, 15]) },
  },
  route("northern", "Northern arc", amber, meridian, point(76, 51), night),
  route("tidal", "Tidal arc", amber, point(-7, -21), tide, night),
  route("loop", "Return arc", night, point(-153, -35), point(-112, -15), amber),
  beacon("amber", "Amber Beacon", amber),
  beacon("meridian", "Meridian Relay", meridian),
  beacon("tide", "Tide Station", tide),
  beacon("night", "Night Signal", night),
];

const selection = document.querySelector("#selection");
const alternate = features.filter(({ id }) => id !== "loop" && id !== "reserve");
let visible = features;
let selected = "northern";
const globe = mountGlobe(document.querySelector("#globe"), {
  motion: demoMotion,
  features,
  journey: ["amber", "meridian", "tide", "night"],
  selection: "northern",
  view: { longitude: 18, latitude: 12, zoom: 1 },
  labelMinZoom: 1,
  autoRotate: false,
  onPick({ id }) {
    selected = id;
    globe.update(visible, selected);
    selection.textContent = `Selected: ${visible.find((feature) => feature.id === id).label}`;
  },
});
watchDemoMotion(globe);
document.querySelector("#return-to-atlas").addEventListener("click", () => {
  globe.flyTo({ longitude: 18, latitude: 12, zoom: 1 });
});
const observation = document.querySelector("#globe-observation");
observation.addEventListener("click", () => {
  visible = visible === features ? alternate : features;
  if (!visible.some(({ id }) => id === selected)) selected = "northern";
  globe.update(visible, selected);
  selection.textContent = `Selected: ${visible.find(({ id }) => id === selected).label}`;
  observation.setAttribute("aria-pressed", String(visible === alternate));
});
selection.textContent = "Selected: Northern arc";
