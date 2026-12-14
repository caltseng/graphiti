# Geographic globe

The globe does not depend on graph records, host routing, external map data or
ChurchTree. Use `graphiti/globe` for the pure model, `graphiti/globe-browser`
for the framework-neutral canvas mount and `graphiti/globe.css` for its styles.

```ts
import { mountGlobe } from "graphiti/globe-browser";
import type { GlobeFeature } from "graphiti/globe";
import "graphiti/globe.css";

const features: readonly GlobeFeature[] = [{
  id: "relay",
  label: "Fictional relay",
  geometry: { type: "point", point: { longitude: 24, latitude: 16 } },
}];
const globe = mountGlobe(host, {
  features,
  onSelect: (id) => globe.update(features, id),
});
// When the host unmounts: globe.destroy();
```

| Requirement | Contract |
| --- | --- |
| G1 Projection | Orthographic, north up. Inputs are longitude and latitude in degrees; longitude wraps and latitude must be between −90 and 90. `projectGlobePoint` returns unit-disc coordinates (positive x right, positive y down), or `null` behind the limb. |
| G2 Clipping | `projectGlobeLine` takes a polyline of minor great-circle arcs and returns separate visible paths clipped to the limb. Exact or numerically near-antipodal neighbors are ambiguous and rejected; supply a waypoint. Textures and ground imagery are not supported; see G6 for filled areas. |
| G3 Selection | Markers and visible line segments are hit-testable. A nearby marker wins over a line so relays are selectable at route intersections. Within the same kind the closest wins, with later features winning ties. The mount only emits an ID. The host owns selection and can select any feature via the list, including features behind the globe. |
| G4 View | Drag with mouse, pen or one finger to rotate; pinch or use buttons to zoom about the canvas center. Pinch scales relative to the pair's initial separation. Focus the canvas for arrows, `+`, `-` and `Home`; reset uses longitude and latitude 0 and zoom 1. `getView()` returns a copy and `setView()` accepts a saved view. Zoom clamps to 1–4. |
| G5 Lifecycle | `update(features, selection?)` copies features and their coordinates into a snapshot while retaining the camera and, unless supplied, selection. Mutating the caller's geometry does not change the snapshot. Pass `null` when removing the selected feature. Invalid coordinates, empty labels/IDs, duplicate IDs, short lines, or an unknown selection throw before replacing the current render. Buttons use text labels, expose selection independent of color, and preserve focus by ID. Teardown affects only this mount. |
| G6 Filled areas | `projectGlobePolygon({ exterior, holes? }, view)` projects one polygon: an exterior ring and optional hole rings of at least three distinct vertices joined by minor great-circle arcs (a closing repeat is optional). Winding is ignored: each ring bounds the smaller of the two regions it divides, so a ring must enclose less than a hemisphere and holes must lie inside the exterior. It returns closed contours (first point repeated last) in G1 coordinates: visible ring pieces joined along the limb, preserving disconnected pieces, and `[]` when the polygon is hidden. Rings are compared as 3D vectors, so polygons crossing or split at the antimeridian need no special handling, and there-and-back spikes such as a pole edge from longitude 180 to −180 are removed. Near-antipodal neighbors throw as in G2. Paint all contours of one polygon in one path with the `evenodd` fill rule. `globeAreaContains(contours, point)` uses the same even-odd rule on the same contours, so it is true for the painted interior and false for holes, ocean, hidden land and points outside the disc. Limb arcs are sampled at most 3° apart; containment follows those sampled contours. Hosts flatten MultiPolygons into polygons and choose precedence among areas; test markers and lines with `hitTestGlobe` first to keep marker-first selection. The canvas mount does not render filled areas. |

Point geometry, polylines and polygons are caller-owned; the demo supplies only invented
routes and beacons. No geographic dataset, external renderer, or third-party
asset is needed. See [validation](../validation.md) for available evidence.
