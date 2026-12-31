# Interactive 3D architecture

This is the architecture for the
[3D requirements](../spec/interactive-3d-requirements.md). The
[timeline](#timeline-adapter), [pie](#pie-adapter) and [network](#network-adapter)
adapters have public experimental entry points;
the spatial foundation stays private. Retain the existing models and 2D mounts. Write small chart-specific adapters
from validated layout/geometry to indexed triangles, lines built as ribbons
where width matters, and semantic mark IDs. Land a private camera and renderer
first, exercised by a minimal synthetic harness with overlapping marks. Defer
chart adapters and any public mounts to their owning slices; expose an entry
point only once its contract is exercised. No scene graph, plugin framework,
external chart, graph, physics or rendering engine.

## Private foundation

The spatial camera, renderer and input mount are internal modules, with no
package entry point. The camera and chart adapters share private `vec3`
operations for geometry and colors. The host supplies a CSS-sized, borderless canvas with
`touch-action: none` on the canvas only, centered finite world geometry inside
its supplied fitting sphere, a separate DOM list, and named native controls.
The host owns selection and labels; callbacks provide mark IDs and fallback
state, not HTML. Use DOM text APIs for labels. Movement is immediate, without
animation or inertia, including under reduced motion.

The camera fits a padded sphere at yaw 0.28 and pitch 0.20 radians, clamps
distance to 0.1–256 fitting radii and pan to 16 radii, and stops pitch
0.02 radians short of either pole. The fit has a minimum radius of 0.01
world units; very narrow viewports can reach the distance cap. Ordinary
resize keeps the pose; reset refits. Drag starts at 5 CSS pixels. A pinch
rebases on contact-count changes, cancellation (including Escape) ends the entire gesture, and
Ctrl/Meta wheel remains with the browser. Pinch and dolly stop before crossing
an anchored surface. Mouse button chords cannot activate or continue a drag.

The renderer expands indexed input into a single draw stream, limited to
300,000 submitted vertices. Visible color and ID/depth passes reuse the same
24-bit depth buffer, geometry, projection and raster size (up to 2× DPR and
2,048 pixels per side). Exact depth ties favor the earlier stable ID, then
decoration; closer decoration still occludes. A gesture that needs a surface
anchor reads one encoded depth pixel; selection reads one ID pixel. Input and
draw are suspended on loss or GPU failure. The host keeps the list usable and
on context restoration may enable explicit retry; there is no auto-restore.
Synchronous invalid mesh/bounds updates throw before changing the view.
Changed fitting bounds recenter and refit while retaining orbit; unchanged
bounds keep the full camera pose. Fallback focus stays within the affected mount
only if that mount already owned focus.

A scene may supply its own reset `pose` and `background`. `frame(focus,
keepOrbit)` fits a focus sphere inside the scene's limits, at the scene pose
or the current orbit; `onFrame` runs after each drawn frame so a host can
place DOM overlays without per-frame readbacks; `project` and `size` map world
points to canvas CSS pixels.

## Timeline adapter

`graphiti/timeline-3d` exports the pure `buildTimelineScene(timeline, options)`
and the browser `mountTimeline3D(host, model, options)`; load
`graphiti/timeline.css` as for 2D. Options mirror the 2D mount (`name`,
`nodeLabel`, `initialView`, `emptyDomain`, `onViewChange`, `edgeLabel`,
`edgeTypeLabel`, and `presentationData.relationshipPhrase`) plus optional
`laneLabel` and `onFallback`. The mount returns `available`, `getView`,
`setView`, `reveal`, `locate`, `fit`, `reset`, `resize`, `refreshTheme`,
`update` and `destroy`, and uses the 2D version 1 view shape.

The timeline stylesheet sizes the existing camera buttons for coarse pointers
and keeps the grouped toolbar wrapping. The 2D/3D switch belongs to the host;
the gallery applies the same target minimum to its switch without changing
fine-pointer layout. See [3D-02](../spec/interactive-3d-requirements.md#shared-acceptance).

- **Mapping.** World X is linear elapsed days from the extent midpoint, with
  the full extent spanning 100 units (`origin`, `unitsPerDay`). Posts stand at
  exact starts and ends, a bar joins them only when both are exact, dashed
  windows show imprecise or uncertain dates, and fixed-size caps mark ongoing
  (pyramid) or unknown (cube) ends without encoding elapsed time. Depth rows
  hold the host's lanes front to back, adding first-fit rows only where world
  footprints would overlap; height, thickness and row distance carry no time,
  value or ancestry. Typed relationships are one route per edge identity,
  solid when structural and dashed otherwise, with arrowheads; edges with an
  undated endpoint are listed as omitted, not drawn. Scenes over 300,000
  vertices throw a `RangeError` from the scene builder; an oversized `update`
  is rejected before changing the current view.
- **Labels and grouping.** Labels are DOM buttons placed from projected anchors
  after each frame. Same-lane labels whose measured boxes overlap collapse
  into an "N entries" group button (with a 6 CSS-pixel exit hysteresis); its
  details list every member and internal relationship. The selected label is
  always pinned. Ticks and lane names are decorative; the list, details and
  named controls carry the semantics.
- **Continuity.** Selection carries between modes. Entering 3D frames the
  carried 2D time domain; camera moves never rewrite that domain, and `fit`
  frames the whole extent. The gallery reframes only when the 2D domain
  changed and reveals a record selected in 3D on return to 2D.
  Both mounts use the private `timeline-selection` controller for the inspector,
  catalogue, relationship names and focus restoration. Each mount owns how
  Reveal moves its viewport or camera.
- **Limits.** The closest zoom spans about one tenth of the extent, so very
  short spans stay true-scale but small; read exact days in details, the list
  or the 2D view. Without WebGL2, on context loss or for an unsupported scene,
  the stage is hidden, the list opens, focus moves to the selected entry if
  the mount owned focus, `onFallback` is called and the 2D view remains the
  supported plotted view. Catalogue selections still open details and call
  `onViewChange` without rebuilding geometry. In fallback, `reveal` selects
  the record but returns `false` because it cannot frame it, and `refreshTheme`
  saves the palette for the next scene. After context restoration, **Retry 3D**
  clears the mounted timeline's fallback status on success. The gallery
  uses that status directly rather than announcing a second warning.
  Retry uses the latest model, selection and palette, including a model the host
  supplied synchronously from `onFallback`. Nested model replacements report
  the final selection and domain changes once to `onViewChange`. If the initial
  scene could not be built, updating with a supported model starts 3D again if
  WebGL2 is available.

## Pie adapter

`graphiti/pie-3d` exports `mountPie3D`, `buildPieScene`, `Pie3D`,
`Pie3DOptions`, `PieScene`, `pieSceneThickness` and `pieSceneSegmentLimit`.
Load `graphiti/pie.css`. No rendering library or consumer-specific data is
included. The existing `mountPie` signature, defaults and state shape remain
unchanged; both mounts delegate semantic navigation and text/focus handling
to the private `pie-mount` controller.

```ts
import { mountPie3D } from "graphiti/pie-3d";
// model is a successful createPieModel result; host belongs to the caller.
const mounted = mountPie3D(host, model, {
  radii: { outer: 1, inner: 0.58 }, // inner: 0 selects solid pie
  initialMode: "2d", // optional; mountPie3D itself defaults to "3d"
  onDetail: (record) => showHostDetails(record),
});
if (!mounted.ok) showDiagnostics(mounted.diagnostics);
else {
  mounted.value.setMode("3d");
  // On host teardown:
  mounted.value.destroy();
}
```

Options include the same `name`, `radii`, `initialState`, `onStateChange`,
`onDetail` and `describeMetadata` as 2D, plus `initialMode`, `onModeChange`
and `onFallback`. The returned instance retains `getState`, `setState`,
`update`, `back`, `reset`, `resize`, `destroy`, adding:

| API | Meaning |
| --- | --- |
| `available` | True after a successful WebGL2 mount and before failure/destroy; false before lazy initialization in 2D. |
| `getMode()` / `setMode("2d" \| "3d")` | One controller, same path, exact rows and leaf highlight; return false when unavailable/destroyed. Entering 3D lazily allocates GPU resources. Switching suspends drawing and cancels gestures, without changing camera or semantic state. |
| `resetCamera()` | Refit at yaw 0.18, pitch 0.85 radians; unlike semantic `reset()`, does not leave the drill path. |
| `locate(id)` | Project a current sector's anchor into canvas CSS pixels. This is not a visibility/pick guarantee; occluded anchors and tiny sectors still use the list. |
| `buildPieScene(panel, radii?, highlightedId?)` | Pure triangle meshes/bounds/reset pose and category anchors. Invalid radii or excess tessellation throw `RangeError`; model diagnostics remain on the existing model/mount results. |

Mode switches preserve focus on visible controls. The detail panel changes
layout without moving in the DOM, preserving focus even inside a custom
detail component's shadow root. If the focused control within the
pie is hidden or removed, focus moves to the matching exact-value row for a
category callout, otherwise to the highlighted or first row. Focus outside
the pie is left alone, including in open and
closed shadow roots.

- **Geometry.** Model angles map clockwise from twelve o'clock to the XZ
  plane at unit outer radius; arbitrary valid radii supply only the hole ratio.
  Every sector has top/bottom and outer/inner walls plus radial walls for
  partial turns. Full circles close exactly without radial seams or a filled
  hole. Constant Y thickness is 0.18 world units, never another quantity.
  Curve tessellation is at most 1.875 degrees per chord, without minimum
  angle inflation. The bound is 4,096 total segments (at most 147,456 submitted
  vertices including sector end walls), below the shared renderer budget.
  A scene that exceeds it falls back explicitly, not by dropping categories.
- **Meaning and picking.** Every face uses its original category ID;
  back/bottom faces become selectable when visible. The same depth-tested
  frontmost ID pass handles top, side and underside. The open hole has no
  fill or hit target. The alternating neutral coverage gap writes depth but
  no category ID; its disclosure distinguishes unitemized and rounding gaps.
  Known/geometry totals, original denominator/display strings, overflow,
  missing/threshold/suppression reasons and zero rows come from `PiePanel`.
- **Inspectability.** A fixed readable exact-value callout follows current
  focus/leaf highlight rather than projecting overlapping text onto faces.
  Every category, including hidden, tiny, zero and missing values, remains
  in the keyboard-operable list. Thin rings/subpixel sectors are not enlarged;
  extreme ratios can disappear at GPU precision and use the exact list/2D.
  The shared camera limits above apply; no inertia or animated camera moves.
  Spatial zoom never drills, and semantic Back/Up/Reset never changes values.
- **Lifecycle and failure.** Model/radii/path failures are atomic and retain
  the last valid view. Scene/GPU failure displays the same 2D plot and list,
  cancels camera input and announces the reason once per failure message.
  Focus owned by the camera controls or the 3D Up control moves to the highlighted exact list action
  (or the first when none is highlighted);
  leaf highlight and drill state persist. Context restoration enables an
  explicit Retry button; there is no automatic switch back. Updates replace
  current geometry synchronously, cancel outstanding gestures and interrupt
  2D transitions; highlight-only recolouring (hover/focus/selection) keeps an
  in-progress pointer contact so the first click or drag from the list survives.
  Destroy disposes resources/listeners/observers independently.

See [3D pie evidence and remaining limits](../validation.md#3d-pie-evidence);
the segment cap is a resource bound, not a supported interactive workload.

## Network adapter

[`graphiti/network-3d`](network.md#3d-browser-component) adds native 3D camera
controls and a 2D fallback to the existing network layout. Both modes share
`network-mount`'s typed selection, observation, picker and details; the 2D
entry point imports no spatial runtime. `network-scene` is private and maps
radial placements to solid meshes, directed curved tubes and reference rings.
Only the declared observation bands are encoded by the radius; elevation and
route arch height are nonmetric. The complete picker and exact host details
are the alternatives to overlapping marks; the renderer never infers edges.

## Coordinates and camera

- Right-handed world: +X right, +Y up, +Z toward the viewer at reset. Each
  adapter supplies fitting bounds and explicitly maps its existing model plane,
  axes and units; center coordinates before creating GPU buffers. Use an
  explicit timeline time origin and linear days scale, pie angles in the model's
  direction and network radii in model order. Depth offsets, thickness and
  lighting are presentation, not input data. Distinct nonmetric surfaces
  should not obscure the canonical pose.
- Store a target, yaw, pitch and positive camera distance per mount. Orbit
  about the target with a fixed up direction; clamp pitch away from the poles
  and limit distance and near/far clipping to valid fitted bounds. At reset,
  fit a documented pose that exposes depth while leaving the reference plane
  easy to read. Provide exact dates/values and a 2D reading option without
  requiring a particular angle. On resize, recompute aspect/clipping without
  resetting a user-selected pose; refit when reset is explicitly requested.
- Project world through view and perspective matrices into device pixels for
  drawing and CSS pixels (origin top-left) for HTML overlays. Convert pointer
  client coordinates through the canvas bounds to normalized device coordinates
  before unprojecting a ray; test DPR, resize and edges of the viewport.
  Pan by keeping a ray intersection on the camera-facing plane through the
  target fixed under the pointer. Zoom by dollying and translating to preserve
  the intersection on a camera-facing plane through the picked surface point
  (target plane on empty space). For pinch, use the starting centroid as the
  anchor and the current centroid as its destination. Bound degenerate rays
  and stop at limits without a jump; button/keyboard zoom anchors at center.

## Draw, pick and label

Use **native WebGL2** with opaque depth-tested mark geometry and a DOM overlay.
Depth testing handles wedges, routes and markers that overlap or intersect
under orbit without painter-order errors; SVG or Canvas2D would require
building that visibility mechanism, while WebGPU is unnecessary for this
geometry and availability contract. Keep low-poly silhouettes, batched
buffers and a single dirty-frame request per mount; do not redraw idle scenes.

Use a depth-tested offscreen ID pass on activation with the same transforms,
viewport, clipping and depth rules as visible marks. Encode stable mark IDs via
an instance-local lookup (not input text); use exact colors with blending and
multisampling disabled. Read one pixel, not the full buffer; measure the
readback. Decorative occluders use the same depth policy without returning a
selectable ID. Any enlarged hit region for narrow marks may only apply to
visible geometry without overriding foreground hits; tiny/occluded items
always remain selectable from the list. No per-frame readbacks for labels:
project a bounded set of priority anchors, cull overlap/offscreen labels and
put the selected label in an accessible DOM callout or fixed detail region
if its mark isn't clearly visible. Reference axes and legends remain legible
outside the canvas where necessary. Canvas graphics are not the semantic
tree; DOM controls, list and details provide equivalent access.

## Input ownership, state and failure

Pointer Events own gestures only on the interactive surface, not controls,
links, list or surrounding page. Use pointer capture once a drag is recognized;
prevent native competition only within the owned surface, do not intercept
browser zoom shortcuts, and suppress activation once movement crosses the
documented CSS-pixel threshold or a second pointer participates. Rebase when
pointer count changes; release/reset on `pointercancel`, lost capture, blur
or mode switch so stale deltas can't move the next gesture. Focus stays on
the initiating control or matching record; announce selections and mode
changes, not frame-by-frame camera motion. Named DOM buttons provide orbit
and pan in both axes, zoom in/out and reset; native keyboard access doesn't
require focus on the canvas or a modifier chord.
Timeline, pie and network share one action table and step sizes for buttons
and shortcuts. On the focused 3D surface, arrows orbit, Shift+arrows pan,
plus/equal and minus zoom, and Home invokes the chart's fit or reset button.

Keep camera state separate from semantic selection, time domain, drill path
and evidence context. Use the existing typed identities when mapping mode
switches, data updates and list activation. Validate before replacing buffers
or semantic state; document any added camera serialization separately.
Cancel input and draw on context loss, show the supported 2D/list state
immediately, and rebuild only after explicit user retry with current validated
data. Delete GL handles on teardown where valid and discard invalidated handles
on loss; remove events/observers and pending frames. Test two mounts so resizing,
losing a context or destroying one never changes the other.

## Risks to resolve in the owning PR

The [integrated gallery acceptance](../validation.md#integrated-3d-gallery-acceptance)
exercises these mitigations across all five 3D exhibits together. Its
pick-buffer probe records how many record anchors another mark covers at the
reading and rotated poses, which is why the list, picker or network
**Reveal selection** remains the guaranteed route to every record.

| Risk | Mitigation and verification |
| --- | --- |
| Perspective distorts quantitative perception | Canonical pose, axis/legend and persistent exact values; compare the same records at reset and oblique views and keep 2D one action away. |
| Overdraw, tiny marks, occluded labels or incorrect picks | Depth-tested ID pass, bounded DOM labels and full list; exercise front/back, holes, overlap, DPR and label readability. |
| Camera steals scroll or becomes disorienting | Owned surface and cancellation, visible help/reset, no inertia under reduced motion; verify physical touch, short viewport and outside scrolling. |
| GPU support, readback stalls or large allocations | Bound buffers/DPR to measured limits, draw on demand, log workload and p95, and keep equivalent usable fallback. |
| Cross-mode drift or regressions in 2D | Shared validated semantic models and stable IDs, mode round-trip tests, retained 2D checks and incremental exact-head review. |
