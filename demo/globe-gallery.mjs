import { mountGlobe } from "../dist/globe-browser.js";

const point = (longitude, latitude) => ({ longitude, latitude });
const amber = point(-52, 29);
const meridian = point(7, 45);
const tide = point(64, -22);
const night = point(142, 13);
const beacon = (id, label, point) => ({ id, label, geometry: { type: "point", point } });
const route = (id, label, ...points) => ({ id, label, geometry: { type: "line", points } });
const features = [
  route("northern", "Northern arc", amber, meridian, point(76, 51), night),
  route("tidal", "Tidal arc", amber, point(-7, -21), tide, night),
  route("loop", "Return arc", night, point(-153, -35), point(-112, -15), amber),
  beacon("amber", "Amber Beacon", amber),
  beacon("meridian", "Meridian Relay", meridian),
  beacon("tide", "Tide Station", tide),
  beacon("night", "Night Signal", night),
];

const selection = document.querySelector("#selection");
const globe = mountGlobe(document.querySelector("#globe"), {
  features,
  selection: "northern",
  view: { longitude: 18, latitude: 12, zoom: 1 },
  onSelect(id) {
    globe.update(features, id);
    selection.textContent = `Selected: ${features.find((feature) => feature.id === id).label}`;
  },
});
selection.textContent = "Selected: Northern arc";
