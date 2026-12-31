# Geographic globe

The globe does not depend on graph records, host routing or external map data.
Use `graphiti/globe` for the pure model, `graphiti/globe-browser`
for the framework-neutral canvas mount and `graphiti/globe.css` for its styles.

```ts
import { mountGlobe, type GlobeBrowserFeature } from "graphiti/globe-browser";
import "graphiti/globe.css";

const features: readonly GlobeBrowserFeature[] = [{
  id: "relay",
  label: "Fictional relay",
  geometry: { type: "point", point: { longitude: 24, latitude: 16 } },
}];
const globe = mountGlobe(host, {
  features,
  autoRotate: false, // show an opt-in rotation toggle
  onPick: ({ id }) => globe.update(features, id),
});
// When the host unmounts: globe.destroy();
```

The mount renders selection (highlight and pressed state) from the `selection`
option or the ID passed to `update`. Picking only notifies the host; it does not
change that selection by itself. The host decides whether to update the mount and
owns any application state, routing or detail presentation.

## Globe contract (G1-G8)

| Requirement | Contract |
| --- | --- |
| G1 Projection | Orthographic, north up. Inputs are longitude and latitude in degrees; longitude wraps and latitude must be between −90 and 90. `projectGlobePoint` returns unit-disc coordinates (positive x right, positive y down), or `null` behind the limb. |
| G2 Clipping | `projectGlobeLine` takes a polyline of minor great-circle arcs and returns separate visible paths clipped to the limb. Exact or numerically near-antipodal neighbors are ambiguous and rejected; supply a waypoint. Textures and ground imagery are not supported; see G6 for filled areas. |
| G3 Selection | `hitTest({ x, y }, tolerancePx = 9)` uses canvas-local CSS pixels and returns `{ id, kind: "marker" \| "line" \| "area" }` or `null`. Markers beat lines, which beat areas. Nearest markers or lines win, with later features winning ties. For areas the last painted containing polygon wins; tolerance never enlarges a polygon into its holes or onto neighboring water. `onPick` emits the typed result for pointer or list activation; legacy `onSelect` still receives the ID. The host owns selection and can activate any feature via the keyboard-accessible list, including features behind the globe. |
| G4 View | Drag with mouse, pen or one finger to rotate; pinch, scroll the wheel over the canvas, or use buttons to zoom about its center. Pinch scales relative to the pair's initial separation. Modified wheel events with Control or Command are left to the browser. Focus the canvas for arrows, `+`, `-` and `Home`; reset uses longitude and latitude 0 and zoom 1. `getView()` returns a copy and `setView()` accepts a saved view. Zoom clamps to 1–4. |
| G5 Lifecycle | `update(features, selection?)` copies features and their coordinates into a snapshot while retaining the camera and, unless supplied, selection. Mutating the caller's geometry does not change the snapshot. Pass `null` when removing the selected feature. Invalid coordinates, empty labels/IDs, duplicate IDs, short lines, or an unknown selection throw before replacing the current render. Buttons use text labels and expose selection independent of color. A focused feature button keeps focus by ID; if removed, focus moves to the canvas. This also applies in open and closed shadow roots and never takes focus from outside the globe. Teardown affects only this mount. |
| G6 Filled areas | `projectGlobePolygon({ exterior, holes? }, view)` projects an exterior ring and optional hole rings of at least three distinct vertices joined by minor great-circle arcs (a closing repeat is optional). Each ring bounds its smaller side regardless of winding; it must enclose less than a hemisphere, and holes must lie inside the exterior. The result is closed contours in G1 coordinates, clipped to the limb and preserving disconnected pieces. Hidden areas return `[]`. Antimeridian crossings need no special handling; there-and-back spikes such as a pole edge from longitude 180 to −180 are removed. Near-antipodal neighbors throw as in G2. Limb arcs are sampled at most 3° apart. The mount accepts `GlobeAreaFeature` with `geometry: { type: "polygon", exterior, holes? }` and `fill: "base" \| "highlighted" \| "covered" \| "selected"` (default `"base"`). The selected ID overrides the fill; selected areas also have a heavier outline. The mount paints areas beneath lines and markers using `evenodd` and picks with `globeAreaContains` on the same contours. Supply a separate area per polygon in a MultiPolygon. |
| G7 Labels and theme | Marker names appear at `labelMinZoom` (default 1.5) and above; a selected marker is labeled whenever its center is on screen. Labels are placed in selected-first, then reverse feature order; colliding labels are omitted, not their markers or list entries. Canvas resolution follows device pixel ratio up to 2. |
| G8 Motion | `flyTo(view, durationMs = 600)` eases longitude along the shortest wrap and interpolates latitude and zoom. Zero duration or reduced motion applies the final view immediately. `autoRotate: true` starts rotation when permitted; `false` exposes the same toggle without starting rotation; omission hides it. `setAutoRotate(boolean)` controls rotation programmatically. Drag/tap, wheel, view controls, list activation and explicit camera changes stop the current motion. Rotation stays paused until explicitly enabled. Reduced motion disables rotation and finishes any flight already in progress. `onAutoRotateChange` reports actual state changes and `onViewChange` reports changed normalized views. |

Point geometry, polylines and polygons are caller-owned; the demo uses only invented
areas, routes and beacons. The pure `GlobeFeature` remains point/line only; use
`GlobeBrowserFeature` for a mount with areas. No dataset or third-party renderer is needed.

The canvas uses light/dark defaults based on `prefers-color-scheme`. Hosts can set
inherited `--graphiti-globe-*` custom properties to concrete CSS colors:
`backdrop`, `surface`, `limb`, `area-base`, `area-highlighted`, `area-covered`,
`area-selected`, `area-outline`, `line`, `marker`, `selected`, `label-background`
and `label-text`. Set both label tokens as a pair. The canvas reads these colors
when it draws; changing an inherited token alone does not schedule a canvas
redraw. A host that needs an immediate redraw can call `update` with its current
features and omit the selection argument. This rebuilds the feature snapshot and
list while retaining selection, camera and motion; there is no dedicated theme
refresh method.

`setView(globe.getView())` also redraws, but is a camera operation even when the
normalized view is unchanged: it cancels any in-flight `flyTo` at the current
view and pauses active auto-rotation until explicitly enabled again.
`onAutoRotateChange(false)` fires if rotation was active; cancelling a flight
alone does not emit a rotation callback. `onViewChange` fires only when the
normalized view actually changes.

## Journeys (M6)

Set `journey: ["first-marker", "second-marker", "third-marker"]` in the mount
options and opt in with `motion: { journeys: true }`. Stop IDs reference point
features in order (at least two); revisits are allowed. Unknown or non-point
IDs and antipodal legs throw before changing the chart. Add a waypoint for an
antipodal leg. `setJourney(ids)` replaces and resets the itinerary without
remounting; `setJourney(null)` clears it. Clear or replace the itinerary before
an `update` that removes a referenced marker; such an update throws before it
stops a glide, zoom settle or journey leg, and leaves the features, selection
and itinerary unchanged. Changing a stop's coordinates or
label resets the journey; an unrelated feature update stops any in-flight leg.

Play explicitly with the itinerary's **Play journey** button or
`globe.playJourney()`. `playJourney(index)` visits an individual zero-based
stop, like activating its itinerary button. The camera turns over 800 ms per
stop at 1x, and the incoming great-circle arc draws as it turns. Each arrival
announces the stop and pulses twice before resting with a ring; the journey
does not change the host's feature selection or fire `onPick`. Playback offers
pause, resume, stop and 0.5x–4x speeds. Globe input interrupts the current
journey without resetting the camera; another stop retargets from the current
camera. The globe never starts a journey on mount or on `setMotion`.

The itinerary controls and their listeners exist only while journeys are
enabled. Reduced motion (including the OS preference) skips directly to the
requested stop, or the last stop for Play, with no pulses or intermediate views.
When disabled or off, a host's explicit `playJourney` reaches the same static
canvas result without rendering the itinerary or scheduling animation. Turning
motion off or reducing it in flight finishes the requested journey immediately.

## Scroll stories (M3)

With `motion: { stories: true }`, `globe.story.set(steps, { triggers })`
accepts steps whose `view` is a camera view and whose `selection` is a feature
ID (or `null`). A step view uses the same checks as `flyTo`: finite longitude,
latitude from −90 to 90 inclusive and positive zoom. An invalid step rejects the
whole set and keeps the current story, its controls and any running flight.
Entering a step selects the feature and flies the camera there
for 650 ms at motion level full; reduced motion and level off jump. Globe input
stops a story flight where it is. Globe steps reject `highlights`. A step is
resolved against the accepted features before anything changes: if its feature
has left the data, `go` returns `false` and the caption, current step,
selection, camera and any running flight stay as they were. A story jump
reports `onViewChange` once, after the step is current. See the
[shared story contract](README.md#scroll-stories).

Run `npm run demo` and visit `http://127.0.0.1:4173/globe` for the
[standalone globe demo](../../demo/globe.html).
See the [local globe browser check](../library-guide.md#globe-browser-check) and
[validation](../validation.md) for evidence and limits.
