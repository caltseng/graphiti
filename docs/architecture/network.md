# Pure radial network model

`graphiti/network` exports `layoutNetwork({ nodes, edges, bands, observation },
{ nodeRadius, gap })`. It returns either a whole layout or diagnostics. A host
should retain its last valid layout when a replacement fails. Empty input
returns a null center; a nonempty network requires exactly one center. A peer
references a band by ID; a thread belongs to a separate outer ring. The host
supplies band IDs, labels and inside-to-outside order, including empty bands.

`kind` and `metadata` retain host vocabulary and typing; `role` governs model
constraints. Direct edges join distinct center/peer nodes. Activity and
membership edges each join a center/peer and a thread, in either direction.
Directed cycles and parallel edges are allowed, but self-edges are not. The
model never inserts a relationship. `observation` is a host record with a stable
ID and any application fields (such as period, zone, as-of, sources and revision).
An explicit mismatching record `observationId` is rejected; untagged records
are accepted as part of the supplied batch. The host owns evidence keys, data
coverage, dates, precision and band classification. Frequency and recency are
different configurations; neither distance nor band order implies closeness or
importance. Original observation, node and edge records are shared read-only
references, not deep copies; replace records instead of mutating them.

Within a ring, IDs sort by code-unit order; positions are equally spaced clockwise
from the top. Ring radii expand to clear the previous ring and to keep neighboring
node disks at least the requested gap apart. A single radius bounds all node
footprints; a renderer must fit marks inside those disks and handle label fit
separately. There is no fixed ring capacity, pagination, truncation, or claim of
supported scale. The full `nodes` array and `incidentEdges(id)` remain available
independently of a viewport, so a renderer can fit/pan/zoom the growing scene
and expose the same records through a list. Extremely large or numerically
unsupported geometry returns a bounds diagnostic.

Routes give a quadratic control point and the original directed endpoint
placements. Parallel and reciprocal edges fan apart in stable ID order; models
do not guarantee cross-edge or edge-node collision avoidance. Renderers own
endpoint clipping, markers, label treatment, and hit targeting. Layout does
not implement camera/state persistence or accessible controls. See the
[coverage breakdown](../spec/network-component-requirements.md#model-coverage).

## Browser component

Load `graphiti/network.css` through your stylesheet tooling (or serve the
stylesheet separately). The browser mount owns a child of the host element,
not the host or its other children:

```ts
import { mountNetwork } from "graphiti/network-browser";

const mounted = mountNetwork(host, snapshot, {
  name: "Signal routes",
  layout: { nodeRadius: 9, gap: 18 },
  describeObservation: (observation) => `Observation: ${observation.id}`,
  renderDetails(container, selection, observation) {
    container.textContent = `${selection.record.label} in ${observation.id}`;
  },
});
if (mounted.ok) {
  const view = mounted.value;
  const saved = view.getState(); // Pass as `state` when mounting a saved view.
  const replacement = view.update(nextSnapshot);
  if (!replacement.ok) reportDiagnostics(replacement.diagnostics);
  // Persist `saved` if appropriate, and call view.destroy() when unmounting.
} else {
  reportDiagnostics(mounted.diagnostics);
}
```

The snapshot contains `nodes`, `edges`, `bands` and `observation`; invalid
graphs return model diagnostics without replacing a valid view or mutating the
host on failed initial mount. Successful updates retain selection by typed ID
and re-render evidence against the replacement observation. A missing selection
is announced and focus leaves the now-hidden inspector. Clear restores focus to
the picker or map, whichever opened the inspector. Use unique mount names when
several maps share a page. Details callbacks should render synchronously into
their supplied container, using safe text or explicitly trusted DOM; the
container is replaced when the details change. Callers own side effects and
cleanup outside that container.

Version 1 state stores the logical layout center, zoom relative to the fit scale
(0.5–32), and an optional node or edge ID. Resize and successful update preserve
the logical center and relative zoom, not the exact screen projection. Reordered
or reclassified nodes may move. Reveal centers the selected node or edge,
scrolling only when the map center is offscreen or clipped by its host. Fit resets the camera against
the actual layout bounds, independent of the chosen layout units. The SVG has
no tab stops: a labeled map region accepts arrow
keys, `+`, `-` and `Home`, and the separately labeled picker exposes every node
and original directed edge with its role and ID. This is the overflow strategy:
marks are not dropped, but dense labels are kept in the picker and inspector
rather than painted on top of each other. The visible map label is the center
or selected node; every mark has a tooltip. The legend stays outside the camera.
Background drag, anchored wheel and pinch use no animation. Modified browser
zoom gestures are left to the page; touch movement over the map controls the map.

`npm run test:browser:network` covers gallery inputs and responsive layouts in
Chromium, including injected touch and cancel events. It does not establish
physical touch, assistive-technology, cross-browser, scale or WCAG claims.
