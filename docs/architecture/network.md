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
from the top or from the band's optional finite `rotationOffset` in radians.
For two adjacent bands with the same count `n`, a relative offset of `Math.PI / n`
staggers straight center spokes halfway between inner marks. This is a placement
control, not general edge-obstacle routing. Ring radii expand to clear the
previous ring and to keep neighboring node disks at least the requested gap
apart. A single radius bounds all base node footprints; renderers account for
decorations and label fit separately. There is no fixed ring capacity, pagination, truncation, or claim of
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

## Static SVG

`renderNetworkSvg(layout, title, options?)` from `graphiti/static` uses the
same placements without needing a DOM, CSS or scripts. The two-argument form
keeps tooltip-only labels, no images or badges, and directed edges. Direct,
activity and membership paths are solid, dashed and dotted, respectively.

```js
import { renderNetworkSvg } from "graphiti/static";

const svg = renderNetworkSvg(layout, "Signal routes", {
  ringCaptions: true,
  node: (node) => ({
    label: node.label,
    className: `station-${node.role}`,
    dataAttributes: { "data-station": node.id },
  }),
  edge: (edge) => ({ directed: edge.role !== "membership" }),
});
```

Both callbacks receive the original typed record and can return `undefined`
to keep defaults. Node `caption` adds a smaller second line; `badges` maps
`top-left`, `top-right`, `bottom-left` and `bottom-right` to short text.
`className` and `dataAttributes` go on the node or edge mark.
Attribute names must start with `data-` followed by a lowercase ASCII letter
and can then contain lowercase ASCII letters, digits, underscores or hyphens.
The `data-graphiti-` namespace is reserved. Text and attribute values are
escaped, not interpreted as HTML. Setting `directed: false` omits the arrow
path without changing the original edge, endpoints, role or evidence.

For node `image`, pass a base64 `data:image/` URI (PNG, JPEG, GIF, WebP or AVIF)
and set a document-unique `idPrefix` in the options. The image covers and is
clipped to the node's role shape, with its border and badges above the photo.
No external image URL or script is needed; use `img-src 'self' data:` when
embedding images under CSP. `ringCaptions: true` uses each band label and
labels the outer thread ring **Threads**. Captions move right of obstructing
node content near the ring's top, and the SVG viewBox expands for text and
badges. Bounds reserve room for glyphs without font measurement; dense node
labels are not individually deconflicted. Keep a host-owned text alternative
for exact records and provenance.

### Interactive links

The default SVG is an image (`role="img"`) with no tab stops. When embedded
inline in HTML, the optional `interactive: { hrefForMark }` changes the root
to a named group and each edge and node mark to a named SVG link. The callback
receives the mark's `kind` and original `id`, and must return a nonempty
relative, fragment, or HTTP(S) URL for every mark. Invalid URLs or other
schemes throw `TypeError` with the mark's identity. Graphiti escapes URLs for
SVG markup; hosts own destination selection and should encode IDs used in
URL components.

Tab follows drawing order: the layout's edges first, then its nodes. Links
keep the marks' styling hooks and tooltip names, including both endpoints
in source-to-target order for directed edges. The browser supplies the visible
focus outline and normal link activation with Enter. Links need no script,
stylesheet or extra CSP allowance; host styles must not suppress the focus
indicator. The optional [report highlight picker](../../README.md#static-reports)
still recognizes the same mark keys. Use the browser mounts for camera or
selection state.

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

### Network over time

Supply `snapshot.periods` (typed as `readonly NetworkPeriod[]`) and opt into
`motion: { networkTime: true }`. Each period has a real, strictly increasing
`YYYY-MM-DD` date, an optional visible `label` (for example a window and time
zone), `observedEdgeIds`, and optional `peerBands` mapping peer IDs to band IDs.
The host computes period boundaries, evidence inclusion and activity bands;
Graphiti does not derive observations from labels, dates or missing evidence.
An edge listed in any period is dated and only appears in the periods listing
it. An edge listed in none is undated, stays available and is labeled as such.
An omitted peer override uses its snapshot band, not the preceding period's band.
The picker and inspector reflect the displayed marks; evidence keys and custom
details still refer to the supplied source records and snapshot observation.

The native slider steps through the supplied periods; `view.setDate(isoDate)`
selects an exact period and returns `false` without changing the view when that
date is unavailable or the feature is inactive. The first period is shown on
enable unless the view's last chosen date still exists. `setMotion` toggles the
capability without remounting. Disabling restores the unsliced observation.
In `mountNetwork3D`, the slider is available in 2D only; 3D always shows the
unsliced snapshot. Version 1 saved camera/selection state is unchanged.

The chart reserves fixed peer slots across periods. Only opacity changes:
relationships and band placements fade for 220 ms, retargeting on rapid input;
reduced motion is instant. No visual treatment encodes relationship strength.

## 3D browser component

Load the same `graphiti/network.css` with the experimental `mountNetwork3D`.
It accepts the same snapshot and options as the 2D mount, plus optional
`initialMode` (defaults to `"3d"`) and `onFallback(error)`.

```ts
import { mountNetwork3D } from "graphiti/network-3d";

const mounted = mountNetwork3D(host, snapshot, {
  name: "Signal routes",
  layout: { nodeRadius: 9, gap: 18 },
  initialMode: "2d",
  describeObservation: (observation) => `Observation: ${observation.id}`,
  renderDetails(container, { record }, observation) {
    container.textContent = `${record.label} in ${observation.id}`;
  },
});
if (!mounted.ok) reportDiagnostics(mounted.diagnostics);
else mounted.value.setMode("3d"); // The built-in 2D / 3D buttons do the same.
```

- **Mapping:** layout X/Y become world X/Z at a single scale; the center and
  supplied band radii (including empty bands) and outer dashed thread ring
  are unchanged. World Y raises a cube (center), faceted sphere (peer) or
  diamond (thread) in a deterministic stagger. Heights, arched routes and
  perspective do not encode frequency, time, certainty, contact or closeness.
  Direct, activity and membership tubes use solid, dashed and dotted strokes
  and a directed arrowhead. Every face of a record has the same typed ID;
  rings have none. Depth picks the visible foreground geometry, not the
  nearest projected anchor. All original evidence remains in the picker,
  including missing dates, covered zeros, lower bounds and same-name IDs.
- **Navigation:** orbit by dragging, Shift+drag to pan and wheel to zoom
  against the surface under the pointer. One finger orbits; two pan and pinch.
  Use named buttons or arrows (Shift pans), plus/minus and Home to reset.
  **Fit 3D** frames all marks at the current angle. **Reset 3D** restores
  yaw -0.32 and pitch 0.91 radians. **Reveal selection** centers the node or
  relationship at that pose without changing selection. A fixed label and the
  shared inspector avoid overlapping projected text. Camera moves do not
  change facts, steal focus or animate.
- **Lifecycle:** `mode`, `setMode`, `locate({ kind, id })` and `resize()` are
  added to the usual `getState`, `update` and `destroy`. `locate` returns
  canvas-relative CSS pixels for an on-screen anchor (not a visibility
  guarantee). State version 1 stores the 2D camera and shared selection,
  not the 3D pose. The 3D camera is instance-local; switching retains both
  cameras, and resizing preserves pose. Changes to fitting bounds refit
  the 3D scene while retaining orbit. All input validation and spatial
  budget failures leave the previous observation and selection intact.
- **Fallback:** entering 3D allocates WebGL2 lazily. GPU failure switches to
  the same 2D view and picker with a single reason and moves focus only if
  the 3D controls or stage owned it. Context restoration enables an explicit
  **3D** retry; it never switches automatically. A scene beyond the shared
  300,000 submitted-vertex budget or an unrepresentable node-to-scene ratio
  returns an `invalid-bounds` diagnostic instead of dropping records.
  Use `mountNetwork` for those snapshots. The geometry budget is not a
  supported mark count or latency guarantee.
