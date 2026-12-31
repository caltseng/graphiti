# Interactive 3D chart requirements

**Status: experimental 3D timeline, pie/donut and network implemented.**
`graphiti/network-3d` adds both network modes from one radial layout and shared
evidence picker; see [network evidence and limits](../validation.md#3d-network-evidence).
`graphiti/pie-3d` adds solid/open-hole sector geometry and
the sample-register 2D/3D switch; [pie evidence and gaps](../validation.md#3d-pie-evidence)
remain distinct from release acceptance. `graphiti/timeline-3d` and both timeline exhibits cover 3D-01
through 3D-06 and 3D-T with the automated evidence and gaps recorded in
[validation](../validation.md#3d-timeline-evidence); manual touch, assistive
technology and cross-engine acceptance remain open. The 3D views are optional presentations of
the existing [timeline](timeline-library-requirements.md),
[pie/donut](pie-component-requirements.md) and
[relationship network](network-component-requirements.md). Those contracts
remain authoritative for data, validation and the 2D views. Existing 2D APIs,
defaults, gestures and serialized state remain compatible. The local synthetic
gallery offers visible **2D / 3D** controls and a readable list on both
views. Include both timeline exhibits, both pie variants, and both frequency
and recency network examples. No new data, consumer migration, hosting,
publication or license work.

## Shared acceptance

| ID | Observable requirement |
| --- | --- |
| 3D-01: Spatial truth | Actual perspective, orbit, pan and anchored zoom, not a flat view with shadows. A visible hint explains what depth means (presentation only unless expressly encoded by the existing model) and that apparent lengths, areas and distances change with viewpoint (superseded by [UI guidance](../design/ui-guidance.md) rule 5: put this explanation in an info popover or the key, not as text on the stage). Axes, legends, exact values and evidence stay available; reset restores the canonical reading pose. |
| 3D-02: Predictable controls | Visible, named controls operate orbit, pan, zoom and reset by keyboard and touch, with visible focus and discoverable mouse/touch help. On coarse-pointer phones, timeline camera controls and the 2D/3D switch have independent hit areas of at least 44 by 44 CSS pixels. Camera shortcuts match the corresponding buttons and use the same step sizes across charts. Mouse drag orbits, Shift+drag pans, and wheel zooms over the engaged surface. One touch orbits; two touches pan and pinch. Activation is distinct from a drag, pinch or canceled gesture. The rest of the page still scrolls, zooms and navigates normally. Reduced motion disables animated moves and inertia, not direct control. |
| 3D-03: Precise selection | Pick the frontmost eligible mark at the pointer; a hidden mark cannot steal a hit. For ties use stable IDs and prefer the visible foreground mark over its decorative geometry. A separate list reaches every record, including hidden labels, occluded or unplaced marks and tiny or zero values. Details identify the exact record and mark any uncertainty or missing evidence. Camera movement never changes selection or grabs focus. |
| 3D-04: Equivalent fallback | Unsupported GPU, allocation failure and context loss return users to working 2D/list with a concise, non-repeating explanation. A failed retry leaves one current explanation; a successful retry clears it. Preserve selection and focus on the same record or move to the equivalent list control; if the record was removed, focus the list heading/control and announce the change. Do not retry or switch back mid-gesture. An explicit retry is available only when supported. |
| 3D-05: Reusable lifecycle | Framework-neutral, domain-neutral exports separate from demo composition. Independent mounts own camera, focus and resources. Invalid updates leave the last valid view intact with the relevant diagnostics. Resize preserves target and selection; destroy cancels drawing and input, disposes resources and detaches observers and listeners. Host text goes through safe DOM text APIs. |
| 3D-06: Delight without friction | Apply restrained graffiti accents from the [brand guide](../brand/README.md) to framing, not axes, marks, focus or evidence. On desktop, 320px mobile and short landscape, in both themes, the resting view has a recognizable silhouette, readable title/legend/help and visible controls that do not cover the plot or each other. In orbit, selected labels remain readable via a leader or details; avoid overlapping ordinary labels rather than shrinking text. A first-time reviewer can enter 3D, orbit, select a suggested record, reset and return to 2D without coaching. Capture resting and rotated views and record actual interaction outcomes; images alone do not pass this criterion. |

## Chart-specific acceptance

For the timeline, a scene that exceeds the geometry budget at mount still
supports catalogue selection, exact-date details and host view notifications.
Changing theme or selection must not retry the unsupported scene. A supported
replacement model can restore plotting without losing a surviving selection.

| ID | Fixture and pass condition |
| --- | --- |
| 3D-T: Timeline | Use the station log and long view plus a focused split/merge and short/uncertain-span fixture. World time is linear in elapsed days; neither lane coordinate nor depth invents chronology or ancestry. Keep both 2D orientations, dated anchors, interval and endpoint distinctions, unplaced list, original routes and group membership. Compare unequal durations at reset and orbit to confirm the underlying positions and exact dates do not change; check that a tiny item stays reachable without growing its span. Spatial zoom does not silently rewrite the saved 2D time domain. Any existing semantic grouping uses measured screen bounds with hysteresis and still exposes every member and internal edge. |
| 3D-P: Pie/donut | Use the sample register in both variants, with a tiny slice, full circle, gap, rounded overflow, zero and missing states. Build sectors in the model's angles/radii with constant decorative thickness; the donut hole stays open and sidewalls do not add value or get separate identities. Inspect the exact display value, published denominator, geometry total and missing/suppression reason; never turn a gap into an estimated category. Check top/side/empty-hole picks at multiple poses. Drill only known children, preserve drill path/selection when changing camera or variant, and keep Back and leaf details available from the list. Spatial zoom is not drill-down. |

| 3D-N: Network | Use both period frequency and snapshot recency, including the dense recency example. At reset, keep center, peer, thread, ring and band meanings; any visual depth is non-data. Rotate through overlap, verify exact frontmost selection, then reach the hidden peer and its evidence through the full-cohort list. Direction, role, membership, provenance and window-specific bands persist. Covered zero, lower bound and unknown remain distinct. No visual proximity, crossing or depth creates edges, inferred contact, closeness or recency. |

On a pie mode switch, retain visible focus, including in shadow-based details.
If the focused chart control is hidden or removed, move focus to the equivalent
exact-value control. Leave outside focus alone. Check this in light DOM and in
both open and closed shadow roots.

## Release evidence and limits

The [integrated gallery measurements](../validation.md#3d-benchmark) are the
first 3D results. In hosted SwiftShader Chromium at 1280x900, every gallery
workload met the targets below. The largest is the 61-node, 48-edge recency
map. That is regression evidence for those fixtures only, not a supported
capacity or a device result; 3D stays experimental. The
[existing 2D benchmark](../validation.md#hosted-baseline) is historical
context, not a 3D baseline or a method for measuring continuous drawing.
Use matched 2D/3D runs on the same revision, viewport, display refresh and
device. Record browser/OS, DPR, GPU/driver or software rendering, input,
record/edge/sector counts and coalescing or fallback. Separate cold mount,
mode switch, continuous camera frame intervals, input-to-visible selection,
resize and context loss/retry. Report sample counts, median and p95 (including
dropped frames/long tasks), and the largest measured passing workload per
chart and platform, not the largest one that merely mounted.

Initial release targets for the gallery fixtures, **not results or
guarantees**: on each declared browser/device, measure three 10-second
orbit/pan/zoom runs and at least 20 selections. Target p95 frame interval
at most 33 ms and p95 input-to-visible selection at most 100 ms; time
from cold mode switch to first usable frame at most 1 second in each of
five samples. Repeat with representative dense/branching, many-sector and
dense-network workloads before raising limits. Record pass/fail by workload in
[validation](../validation.md); publish explicit caps and fallback guidance,
or keep 3D experimental where those bounds are not demonstrated. Hosted
Chromium is regression evidence, not proof for real devices. A supported release
needs physical touch, keyboard and screen-reader walkthroughs, cross-engine
checks on claimed targets, reduced-motion and context-loss evidence, and no
claim of WCAG certification.
