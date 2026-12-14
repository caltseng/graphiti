# Interactive 3D architecture

This is the planned architecture for the
[3D requirements](../spec/interactive-3d-requirements.md), not a public API.
Retain the existing models and 2D mounts. Write small chart-specific adapters
from validated layout/geometry to indexed triangles, lines built as ribbons
where width matters, and semantic mark IDs. Land a private camera and renderer
first, exercised by a minimal synthetic harness with overlapping marks. Defer
chart adapters and any public mounts to their owning slices; expose an entry
point only once its contract is exercised. No scene graph, plugin framework,
external chart, graph, physics or rendering engine.

## Private foundation

The spatial camera, renderer and input mount are internal modules, with no
package entry point. The host supplies a CSS-sized, borderless canvas with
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

| Risk | Mitigation and verification |
| --- | --- |
| Perspective distorts quantitative perception | Canonical pose, axis/legend and persistent exact values; compare the same records at reset and oblique views and keep 2D one action away. |
| Overdraw, tiny marks, occluded labels or incorrect picks | Depth-tested ID pass, bounded DOM labels and full list; exercise front/back, holes, overlap, DPR and label readability. |
| Camera steals scroll or becomes disorienting | Owned surface and cancellation, visible help/reset, no inertia under reduced motion; verify physical touch, short viewport and outside scrolling. |
| GPU support, readback stalls or large allocations | Bound buffers/DPR to measured limits, draw on demand, log workload and p95, and keep equivalent usable fallback. |
| Cross-mode drift or regressions in 2D | Shared validated semantic models and stable IDs, mode round-trip tests, retained 2D checks and incremental exact-head review. |
