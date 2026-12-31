# Architecture and component boundaries

The [typed core](#typed-core) supports separate model/browser pairs:
[timeline](#browser-timeline), [pie/donut](#browser-pie) and
[network](network.md#browser-component), plus [ordinal lineage](lineage.md) and
independent [fixed quantitative bars](bars.md).

The [interactive 3D architecture](interactive-3d.md) describes optional adapters
over these models. Only the experimental
[3D timeline mount](interactive-3d.md#timeline-adapter) (`graphiti/timeline-3d`)
is exported alongside optional pie/donut and network 3D mounts.

| Layer | Owns | Does not own |
| --- | --- | --- |
| Shared pure core | Stable domain-neutral node/edge IDs, typed relationships and metadata, deterministic ordering, reference diagnostics, atomic updates | Temporal fields, part-whole arithmetic, band policy or browser state |
| Timeline | Time normalization, proportional placement, branch lanes, typed routing, measured-bounds semantic grouping and temporal viewport mapping | Fabricated dates, inferred ancestry or additive totals |
| Pie/donut | Explicit hierarchy and display/geometry values, arc geometry, drill paths and transition targets | General graph traversal or a spatial camera |
| [Fixed bars](bars.md) | Explicit zero-based domain, independent numeric or unplotted measurements, table-backed horizontal/vertical marks | Automatic scaling, stacking, totals or consumer source policy |
| [Network](network.md) | Explicit roles, supplied evidence and band policy, deterministic radial placement, [browser camera and full-cohort evidence access](network.md#browser-component) | Collection, identity matching, message aggregation or inferred closeness |
| [Lineage](lineage.md) | Ordinal cards and branch lanes, explicit directed split/context edges, clear-card routes, host-owned aggregate scope and SVG interaction | Elapsed-time scales, inferred or automatically collapsed ancestry, consumer-specific family policy |
| Shared browser primitives | Spatial camera where applicable, stable selection identity, safe text, focus/list equivalents, resize and lifecycle cleanup | Routing, host details content or fixed product vocabulary |
| Synthetic gallery | Curated fixtures, responsive themes, component examples and host composition | Runtime exports, real data, telemetry or accounts |

The host supplies validated data and composes selection/details, optional
controls and persistence. Pure layouts accept explicit options and measurable
bounds and return deterministic positions, routes or arcs; the browser owns
measurement and events. IDs and meaning survive filtering, resize and
clustering. Each mount owns listeners, observers, gestures and focus. Updates
validate before replacing active state; destroy cleans up only that instance.
Serialized state is versioned per view rather than exposing mutable DOM state.

Use the internal DOM helpers for element creation and shadow-root-aware focus
lookup. Keep chart-specific labels and behavior in the mounts.

See the [chart lifecycle plan](chart-lifecycle-plan.md) for proposed follow-up
work on pie and globe story updates. The plan does not change current contracts.

Timeline, network and lineage share pointer tracking, drag/pinch transitions
and click suppression. Their adapters retain coordinate projection, camera
updates and native scroll policies. Globe and spatial views share wheel-unit
conversion with those adapters but keep their own gesture handling.

## Inline citations

Browser charts take ordered `ChartCitation` values (the type is exported from
`graphiti`). For example:

```ts
const citations = [
  { marker: 3, name: "Field register, folio 2", href: "#field-register" },
  { marker: 8, name: "Published audit", href: "/sources/audit" },
];
```

Graphiti appends `[3][8]` to the cited line. A marker is a short number or
unbracketed label; if omitted, it defaults to the citation's 1-based position
on that line. Supply explicit markers to match a shared source list across
records. The source name or full credit is plain text in the accessible name
and link tooltip. A destination is required; use a relative or HTTP(S) URL.
Graphiti leaves source documents and source-list destinations to the host.
At narrow widths long sequences may wrap between complete markers. Timeline's
relationship preview includes the same markers, credits and destinations when
copied as text. On refresh the preview keeps keyboard focus on the same source
in its row, even if a default marker changes, when its name and destination
uniquely identify it. If you serve chart CSS directly instead of bundling it, keep
`citations-browser.css` alongside the chart stylesheets so their imports load.

| Browser mount | Where to supply citations | Cited content |
|---|---|---|
| Timeline calendar | `presentationData.events[].citations` | Event detail line, including when the graph inspector is disabled |
| Timeline 2D and 3D | `nodeCitations(record)`, `edgeCitations(record)` | Record details, preview rows and textual record/relationship lists where present |
| Pie 2D and 3D | `citations(record)` | Group coverage and category list entries |
| Bars, including text-only | `citations(record)` | Published values |
| Network 2D and 3D | `citations(selection, observation)` | Inspector record in the current observation |

Omit citations when there is no linked source. Existing plain credits, notes,
network evidence keys and host-rendered details are not inferred to be links
or rewritten. Globe and lineage do not emit source details; hosts that render
their own details should follow [UI guidance rule 5b](../design/ui-guidance.md).

## Chart motion

Set `motion: { level: "full", transitions: false }` in a chart's mount options.
`MotionOptions`, `MotionLevel`, `MotionCapability`, `MotionHandle`, and
`MotionDiagnostic` are exported from `graphiti`. All timeline, pie, bars, lineage,
network, globe and experimental 3D mounts accept the same keys; those without a
corresponding implementation ignore the key after validating it.

| Default | Options |
| --- | --- |
| Full | `level`: `"full"`, `"reduced"`, or `"off"` |
| On | `entrance`, `feedback`, `dataChanges`, `trace`, `glide`, `transitions`, `autoRotate` |
| Off | `stillGoing`, `playback`, `journeys`, `networkTime`, `stories`, `compactPlayback` |

`setMotion(options)` replaces the current configuration without remounting:
omit a key to restore its default, or call `setMotion()` to reset all of them.
Invalid settings return an `invalid-motion` diagnostic with a `motion.*`
field, without applying any change. Mounts that already return a `Result` return
these diagnostics on failure; direct-return mounts throw `MotionOptionsError`
with the same `diagnostics` array before touching the DOM.
When declaring options separately for a `Result` mount, intersect its options
type with `MotionOption` from `graphiti` to include `motion`. Calls without
motion retain their original diagnostic types.

The live operating-system preference can reduce `"full"` to `"reduced"`, never
the reverse. Reduced motion uses instant changes or an opacity-only crossfade.
`"off"` skips optional motion but keeps interaction, focus paths, and final
values. Lineage's legacy `reducedMotion: true` supplies the default level when
no explicit level is set; `false` cannot override the OS. The globe's legacy
top-level `autoRotate: true` still requests initial rotation; the nested
`motion.autoRotate: false` overrides it, removes the control, and disallows
starting rotation. An explicit nested `true` exposes the control without
starting rotation. The globe's imperative `flyTo` snaps to the requested view
in reduced or off mode.

`dataChanges` animates state changes, not initial paint. Timeline cards and lanes
move on model or lane-filter updates, retargeting from the painted positions
if a level-change FLIP is running. Vertical column updates reuse unchanged
card controls while recomputing positions and relationship routes. Bars move and resize on model updates;
`textOnly` bars stay instant. Pie sectors sweep on updates, and plain integer
counts interpolate without changing their accessible values mid-animation.
Network and lineage nodes move between observations and scopes, respectively.
Globe feature updates crossfade the old and new projected canvas without rerunning
projection per frame. The experimental 3D views continue to update instantly.
M4 uses 220 ms ease-in-out in full motion and snaps for reduced motion. Legacy
timeline zoom takes precedence when `transitions` is enabled. Pie drill/up
uses only `transitions`; `dataChanges` does not override its opt-out. The drill
effect shares the clipped-sector renderer but maps child start angles and sweeps
into the parent wedge for its 360 ms expand/collapse.

The 2D timeline, pie, bars, lineage, network and globe use `entrance` on mount
and data replacement, not on camera or layout changes. When `dataChanges` is
enabled, a data replacement on a chart that already shows marks animates as an
M4 data change instead of replaying the entrance, so one change never animates
twice; with `dataChanges` off the replacement replays the entrance. Toggling it off cancels
an in-flight entrance; toggling it back on applies to the next data replacement.
`feedback` enables hover, press and keyboard-focus cues without changing the
selection or chart values. Reduced motion skips entrance and uses stationary
highlighting (the timeline preview may crossfade for 100 ms).

Other shipped effects are timeline level/context transitions,
[selected-lineage traces](../spec/motion-requirements.md#m2-trace-behavior) on timeline
and lineage, pie drill/up, globe rotation and flight, glide and the still-going cue. Other
capabilities are reserved for the later [M1–M10 stages](../spec/motion-requirements.md).
The internal `src/motion.ts` policy resolves levels once per mounted chart and owns timing,
easing, interruptible value sampling, the shared glide engine, and capability-scoped
effect setup/cleanup.

`glide` (M8) runs only at level `"full"`. On the timeline, network and globe a
released drag keeps its velocity (up to 2.4 px/ms), decays over at most 1.2 s, and
springs softly back when it passes the extent, landing on the extent without
swinging past it inward. Dragging past the extent moves at
35% of the pointer. The motion then eases for 220 ms onto a round value. The timeline
pan rests with its leading edge on the axis tick unit in view (day, month, year,
decade, century). After a wheel or pinch zoom, the timeline settles the same way
once input has been idle for 260 ms. Network and globe zoom settle to the nearest
1, 1.5, 2, 3, 4, 5, 6 or 8 × 10ⁿ within their zoom range. The globe turns freely
in longitude and rests at the poles. Glide paints only a transform or the canvas
camera, and the timeline repaints its layout once at rest. A pointer press, key,
wheel, pinch or toolbar step stops a glide where it is, and the next step starts
from there; so does a selection or orientation change. An absolute `setView`,
`update` or host camera call replaces the glide with the requested view.
A press that stops a glide does not activate what is under it; drags from cards
and still clicks behave as before. A press holds a glide or spring-back at its
painted value, even past the extent. Lifting without a drag settles from there,
springing back if it is past the extent, and a new drag continues from there. A release that passed the extent
always rests exactly on the extent, not on a round unit inside it, so the
leading lane titles and cards are never left clipped. A key or wheel during a
spring-back past the extent clamps it to the extent at once. The timeline also
keeps its time-axis scroll offset at 0, so a programmatic scroll of the hidden
time overflow cannot leave its leading edge cut off. Disabling `glide` at
runtime commits a running glide.
With `glide: false`, level `"reduced"` or `"off"`, or a reduced OS preference,
release, rubber band and zoom keep their unanimated behavior: the view is
clamped to the extent with no movement. In that case no glide listener or timer
exists.

`stillGoing` (M9, timeline only, off by default) runs one intersection observer while
it is enabled at level `"full"`. The first time an ongoing body's end arrow comes into
view, a glint makes three 1 s passes into the arrow, then it is removed. Each body
is cued once per mount, so the cue never loops. Only transform and opacity animate.
The glint color follows `--gt-glint`, which defaults to white.

Extract shared primitives from concrete needs, not speculative future graph
types or a plug-in framework. Reuse first-party code, but do not copy or depend
on third-party graph or charting implementations.

## Pie model

`graphiti/pie` exports `createPieModel({ id, records })`. Each hierarchy has one
root (`parentId: null`); all other records name one parent, and each parent declares
a breakdown. Children retain input order. Supply a separate hierarchy ID for each
alternate view. The result retains the original record, display, denominator and
metadata references; treat passed records and nested values as immutable for the
life of the model. Construction is atomic: a duplicate, dangling parent, cycle,
invalid numeric value or other semantic error returns diagnostics, not a partial
model. Decode external data before using these typed contracts.

- `known-sum` normalizes to known child values alone, even when a published
  denominator is provided for reference. `denominator-or-sum` requires a
  denominator and uses the larger of it and the known sum. A finite zero
  denominator is valid and disclosed as overflow if the known sum is positive.
  Hosts supply comparable numeric values; the model does not convert units,
  interpret display text or use a parent record's value as a denominator.
  A child sum outside the finite numeric range is rejected.
- A `partial` breakdown may have nonnumeric rows or omit observations. A
  `complete` breakdown declares numeric itemization and any denominator
  shortfall as rounding; nonnumeric children require `partial`. If geometry
  leaves uncovered extent, `gap` describes a hatch (`unitemized` or `rounding`),
  not a record, value estimate or invented `Other` category. `overflow` discloses
  when the known sum exceeds the published denominator without changing either.
- `model.panel(state, radii?)` defaults to a unit solid circle. Geometry uses
  clockwise radians from twelve o'clock. Positive numeric values alone produce
  slices. All rows remain accessible to a renderer; `all-zero` means at least one
  numeric observation and none positive (possibly alongside missing rows).
  `no-numeric-values` covers empty and all-nonnumeric rows. Very small arcs
  keep their proportional sweep to floating-point precision; `path: null`
  means coincident SVG endpoints, not a cue to inflate the angle.
- `initialState` is also the reset state. `activate` on a child with known
  children returns the deeper path; a leaf returns the original record for
  host-owned detail. `back` returns the parent path and stays at the root if
  already there. For breadcrumbs a host can use a prefix of the current path.
  Save `{ version: 1, hierarchyId, path }` to restore navigation. Validate the
  path on the candidate model before an atomic update; a foreign, moved or
  removed branch is reported as invalid, not silently redirected. A host may
  then explicitly reset or choose a valid ancestor.

See [the pie spec](../spec/pie-component-requirements.md) for requirements and
acceptance scenarios. The model does not own labels, focus, animation or DOM.

## Browser pie

Load `graphiti/pie.css` in the document or shadow root. From a validated model:

```ts
import { mountPie } from "graphiti/pie-browser";
import "graphiti/pie.css";

const mounted = mountPie(host, model, {
  name: "Sample breakdown",
  radii: { outer: 1, inner: 0.58 },
  onStateChange: savePath,
  onDetail: showRecord,
  describeMetadata: (record) => record.metadata?.source,
});
if (!mounted.ok) throw new Error(JSON.stringify(mounted.diagnostics));
const pie = mounted.value;
```

The mount appends only its own DOM. `initialState` restores a saved path on
mount; `getState` returns a detached snapshot. Use `setState` with a validated
prefix for host breadcrumbs. `back` and `reset` preserve host ownership of
navigation history and details. `update` retains the current path and radii by
default, returning diagnostics without visual or state changes if either is
invalid on the replacement. Pass an explicit state to switch hierarchies and
new radii to switch variants (`inner: 0` is solid). `onStateChange` runs only
when the path or hierarchy changes. The browser uses the inner/outer radius
ratio in a unit SVG; the host controls rendered size through CSS. Leaf selection
leaves the path unchanged. Re-activating a leaf whose detail is already open
does not recreate detail or fire callbacks. `renderDetail` may return a DOM
node for an in-chart detail, or use `onDetail` and `onDetailClear` to show and
clear details in the host's adjacent panel. Both leaf callbacks that render the selection receive the
original typed record. Metadata descriptions are plain text, not injected
markup; hosts own source links and the safety of any custom detail nodes.
`resize` refreshes label fit and connector placement after a host style change, and `destroy`
disconnects observation, cancels motion and removes only this mount.

The view reports the published denominator, known sum and coverage separately.
Visual slices use the model's exact paths; hatching identifies uncovered extent,
not an interactive category. The 2D mount measures each full name at a readable
size, wraps it to two lines if needed, and paints it inside its own slice only
when the text clears the rim, hole and slice edges. These names do not
intercept slice input or add tab stops. Each printed name has a halo in its
own slice color, so it stays legible if a host fades inactive slices. Hosts
that dim slices should target `.gp-slice`, not `.gp-names text`.
On wide charts each side has up to four fallback callouts: one for its largest
remaining slice and the rest for tiny slices, with leaders to the slices. At
narrow widths each side has up to six: first up to four wedges large enough to
show their matching number, then the largest remaining and tiniest slices;
the callouts wrap below the chart
(shipped behavior superseded by [UI guidance](../design/ui-guidance.md) rule 3:
narrow layouts should open them behind a compact header button instead).
The full numbered catalogue exposes every category, including nonnumeric and
subpixel categories, independent of color, hover or the callout budget. If
resizing replaces a focused callout with an in-slice name, focus moves to its
catalogue control without scrolling. If the host hides the catalogue, the
focused callout stays until it loses focus. Use the
arrows/Home/End within callouts or within the catalogue; Enter/Space activate
the native button. Interactive drill sends focus to the new heading, and
Back/Reset/Up restore it to the corresponding parent row. Host state calls
do not move focus from outside the component.
Below the root, the 2D Up button fills the circular hole when its rendered
diameter is at least 44 CSS pixels. Use toolbar Back for a solid pie or a smaller
hole. Drill/collapse animate the final marks without changing the angles; a
drilled donut fades without scaling so its sectors stay aligned with Up.
Interruption, update, reduced motion and destruction cancel the active effect.

The [local gallery](../../README.md#local-development) exercises three levels
of coastal samples, partial and rounded totals, safe field notes and both
variants. `npm run test:browser:pie` covers the PIE-A through PIE-J fixtures
in Chromium. This is not physical touch, assistive-technology, cross-browser or
WCAG conformance evidence. Supported scale and latency remain unmeasured.

## Typed core

- `graphiti` exports `createGraph({ nodes, edges })`. Node and edge IDs are
  nonblank, case-sensitive strings with separate uniqueness namespaces. Node
  and edge `kind` are nonblank host-defined strings. Edges explicitly name
  directed `source` and `target` node IDs. Snapshot arrays retain input order;
  `node(id)` and `edge(id)` retain the supplied types and record/metadata
  references. Arrays are copied, not record objects: treat records, including
  identity fields, as immutable for the life of a snapshot.
- Generic graphs permit cycles, self-loops and multiple parents. A timeline may
  call `validateLineage(snapshot, isStructural)` before accepting a candidate.
  The selected directed subset must be acyclic; multiple predecessors and
  successors remain valid. Nonstructural links, including influence and
  membership, do not participate. Diagnostics identify cycle-closing edges, not
  every member of every possible cycle.
- `graphiti/temporal` exports `normalizeTemporal(records, placementOf)`. It
  returns entries in input order with the original record and placement
  references. Normalize graph nodes and edges independently; an edge date does
  not overwrite a node date. An absent placement and explicit `unplaced` both
  normalize without bounds, while their original inputs remain distinguishable.
- These are typed-data contracts, not arbitrary JSON decoders. Hosts decode
  external data before calling the core. Semantic failures return diagnostics
  with an ID, index, field, code and message (and collection for graph errors).
  A missing array record uses its index and a null ID.
  There is no partial snapshot or temporal batch on failure. For atomic
  updates, validate the entire replacement, including any view-specific
  checks, before swapping it in. Keep the prior snapshot on failure; empty
  graphs and empty or all-unplaced temporal batches are successful.

### Calendar and boundary semantics

Dates use the proleptic Gregorian calendar, years `0001` through `9999`,
and exactly `YYYY`, `YYYY-MM` or `YYYY-MM-DD`. Year zero, signed/extended
years, timestamps and nonexistent calendar dates are unsupported.
Coordinates are integer days since `1970-01-01`, using UTC Gregorian
arithmetic, never the viewer's time zone. Every date supplies nominal
half-open precision bounds `[firstDay, afterLastDay)` (the last possible
calendar day is included). The final exclusive boundary can represent
`10000-01-01`, which is not an accepted input.

Only a nonapproximate day has an `anchorDay` (the start of that UTC day).
Partial dates describe precision, not an actual duration. `approximate`
preserves a qualification without assigning a numerical tolerance or a
definite anchor. An `uncertain` placement gives explicit earliest and latest
values; the normalized window includes every day from the earliest value's
first day through the latest value's last day. That window is not a lifespan.

An `interval` describes actual duration, with independently normalized
endpoints. For two exact day anchors, elapsed days are end minus start:
the end day is a boundary, so equal endpoints yield zero elapsed days.
For partial or approximate endpoints, retain the bounds/qualification
instead of substituting an exact span. An interval or window is rejected if
its nominal ending bounds precede all possible starting days; overlapping
precision bounds are valid. `ongoing` and `unknown` preserve different meanings
and neither supplies a fabricated ending date.

## Pure timeline

`graphiti/timeline` exports `createTimeline`, `layoutTimeline` and viewport
functions. Construct and validate a complete replacement before swapping it in.
Hosts provide node/edge placements independently, an explicit structural-edge
predicate and, optionally, an ordered category assignment. Duplicate and
unknown category IDs are diagnostics. Without categories, walk the structural
DAG in deterministic topological order: the earliest child by nominal start
and then ID can inherit a parent's lane. If several parents can continue into
a merger, the earliest eligible parent wins the lane, but every edge is retained.
Unplaced nodes sort last. Branch assignment uses the whole snapshot (not the
visible subset), and nonstructural edges do not participate.

`layoutTimeline` projects the visible elapsed-day domain linearly along x or y,
including offscreen coordinates. It returns separate glyph, label and hit
geometry. The foundation and vertical columns share the glyph projection.
Both exact interval endpoints determine true duration, even for
zero-day spans. Ongoing/unknown endings have distinct tags and no time-axis end;
the layout never assumes an observation date. Partial/approximate dates expose
nominal bounds rather than precise anchors. A mark's origin at a nominal
boundary is then a presentation port, not an asserted date. Precision ranges,
uncertainty windows and group envelopes are never durations. Overlapping marks
and measured labels are packed into cross-axis subtracks with ordered lane
bands; neither a displaced
subtrack nor a 24 px hit target extends a duration.

The host measures node and group label rectangles in screen pixels for the
active orientation. Point labels and hit targets in the same lane and optional
host partition are swept along the projected time axis. Touching intervals
join transitively; supplying the previous frame's membership allows 6 px of
separation before the retained group splits. Lifespan and uncertainty marks
stay visible rather than being collapsed. Group IDs derive from sorted
member IDs and are distinct from node IDs; group records include host titles
and enclosing nominal day bounds. Even at maximum zoom, coincident entries
have list access through `members`, or individual geometry via `expandGroups`.
With `density: "compact"` and a positive integer `compactRows`, layout packs
measured names across that many rows per lane before combining adjacent dates.
A nonnegative integer `compactRowPool` turns that per-lane split into a shared
pool: each lane keeps up to `compactRows` rows it needs, then spare rows go
first to lanes whose clusters would otherwise merge (fewest missing rows first)
and then to lanes whose cards would otherwise leave their dates. Sparse lanes
take one row and dense lanes wrap, and groups form only when the pool runs out.
The mount derives the pool from the free plot height (horizontal) or width
(vertical). A flowing vertical paint starts from the last fitted pool for the
same width, lane count and level. It drops tracks when the measured layout
overflows, or probes back toward the width-derived pool, keeping only growth
that fits. The last of at most three extra builds tries one more track when
larger probes fail. At the minimum, this can remove a group wide enough to
overflow where its individual cards fit. Overscan tiles start from that
paint's final pool. If a tile overflows the clip, it samples up to three
smaller pools during preparation, including one track above the minimum
before the minimum itself. A tile keeps its track widths throughout the paint.
Off-domain ports stay available to routes. Leaders connect displaced labels
to unchanged time coordinates; overlapping durations use separate rails.

Routes travel along rails outside the label bands and cross at a time coordinate
clear of measured label rectangles. A structural split from an exact interval
can attach along its true span toward the child's placement port. Ports and bends are
presentation geometry, not independent edge dates. Nearby cross-lane rails
can separate without moving either port. Group routes aggregate only
matching direction, kind and structural status, retaining each original edge
and its dates; group details retain internal edges. Routes can share segments
and detours can extend offscreen. Filtered or unplaced endpoints produce
explicit omissions rather than synthetic ancestry. The snapshot remains a
complete reading index including unplaced and offscreen records.

### Timeline view state

Persist the version 1 JSON shape `{ version: 1, orientation, domain: { start,
end }, selection }`. The domain stores fractional Gregorian UTC days, not
pixel offsets or zoom factors. `selection` is `null` or a stable
`{ kind: "node" | "edge", id }`; group selection and hysteresis belong to the
host's transient presentation. `parseTimelineView` checks shape and bounds.
Viewport helpers throw on malformed ranges, zoom parameters or dimensions.
Layout rejects coordinates that cannot represent its one-pixel route clearance.
Changing orientation or viewport dimensions does not change the state.

Fit uses the enclosing population bounds of known node and edge dates. An
empty/all-undated model has no extent; reset takes a host-provided empty
domain. Pan and zoom report their effective domain and clamping; limits are
the full extent and a configurable minimum of one day by default (or the
full extent when narrower). Anchored zoom keeps the time under the requested
axis fraction unless an extent boundary forces translation. On replacement,
retain the prior domain when possible, otherwise clamp to the new extent;
with no new time extent retain the prior domain. Invalidate a selection
only if its ID disappeared from its namespace, not merely from the filter.
Reveal moves or widens the domain to contain the selected placement; for an
undated edge use available endpoint bounds. With no bounds it selects the
record for list/details without moving time.

The pure fixtures in `test/timeline.test.mjs` exercise A/B/C/F/I in both
orientations and D's transforms. Whole-snapshot projection and per-route
obstacle scans are not a claim of large-data performance.

## Browser timeline

The [calendar level framework](timeline-levels.md) describes theme and host
presentation options, level-change notifications, motion, and
[rendering ownership](timeline-levels.md#rendering-ownership), including the
shared action, selection and paint seams.

Load `graphiti/timeline.css` in the document (or the host's shadow root) and
mount into a sized element. With a bundler, a host can use:

```ts
import { createTimeline } from "graphiti/timeline";
import { mountTimeline } from "graphiti/timeline-browser";
import "graphiti/timeline.css";

const data = {
  nodes: [{ id: "sample", kind: "event", label: "Sample record" }],
  edges: [],
};
const model = createTimeline(data, {
  placementOf: () => ({ kind: "point", date: { value: "2024-02-29" } }),
  isStructural: () => false,
});
if (!model.ok) throw new Error(JSON.stringify(model.diagnostics));
const browser = mountTimeline(host, model.value, {
  name: "Sample timeline",
  nodeLabel: (node) => node.label,
  onViewChange: (view) => { /* save state or use selection in host details */ },
});
```

Each mount owns its DOM, observers, gestures, and state. `getView` / `setView`
use the version 1 shape above; `initialView` restores it before first render.
`setOrientation` and observed resize preserve the time domain and selection.
Calendar selection does not move focus or scroll the page or host. The
selection is highlighted and announced in a polite live region. The inspector
uses the preview card beside the selected mark, or a bottom sheet below
600 CSS px, without taking layout space. It can scroll its own longer content.
Set `inspector: false` to omit it entirely while keeping selection and
`onViewChange` available for a host-owned details panel. A calendar list reveal
commits its measured range before opening the inspector or notifying the host,
so a host may open a modal directly from the callback. Hover previews and the
Key and lists merged list are independent of this option. Group and combined-route
previews still provide member selection, and annotation events keep access to
their citations because they are not graph selections.
`resize` remeasures after host font/style changes. `fit` resets the domain only;
`reset` also restores horizontal orientation and clears the selection.
`reveal` selects a node/edge and brings its plotted time bounds into view; an
edge uses both endpoint bounds and can reveal a group or an aggregate route.
The relationship index and inspector's reveal action prefer the recorded
relationship date, showing a dated guide when no route control is drawn.
It returns false without moving time if the node or either edge endpoint is
unplaced. `update` accepts a successfully validated full
replacement, clamps time or clears invalid selections as above, and notifies the
host when the view actually changes. Invalid replacement data remains a
`createTimeline` diagnostic; do not call `update` with a failed result.
`destroy` removes only that mount. Hosts can compose editorial details from
the original snapshot and selection callback; groups and aggregated routes
have built-in transient inspection, not serialized IDs.

### Restoring a saved timeline range

For the 2D `mountTimeline`, save the version 1 view from `browser.getView()`
and remount with `{ initialView: savedView, initialViewDomain: "exact" }`
alongside your normal mount options. Both domain endpoints are preserved,
including fractional days and padding before or after the model's extent.
Dates outside JavaScript's calendar range retain their numeric day offsets,
but that part of the axis has no calendar ticks.
The view still undergoes normal validation, and missing selection or lane IDs
are cleared as usual.

Omit `initialViewDomain` to keep the existing initial framing rules. The option
only affects `initialView` at mount; it does not change `setView`, data updates,
or the normal bounds for zoom, pan, and playback scrubbing.

### Timeline playback

Set `motion: { playback: true }` to add a compact **Play** button (accessible
name "Play history") to the chart header row, beside the range and zoom
controls, in a dated 2D calendar. Enabling never starts playback. While playing
or paused mid-way, a slim strip at most 40px tall overlays the bottom edge of
the chart frame with pause/resume, Stop, speed (0.5x to 4x) and the date
scrubber; it never changes layout and disappears when playback stops (focus in
the strip returns to the header button). Nothing renders below the frame. Hosts can explicitly call `browser.playback.play()`,
`pause()`, `seek(day)` or `stop()`. A seek pauses and clamps a finite UTC epoch day
to the visible domain; `play()` and `seek()` return `false` when the feature is
disabled, the chart is undated or the calendar is not visible. The cursor is
transient and is not included in `getView()` or emitted by `onViewChange`.

Position labels (the date on the strip, its `aria-valuetext` and the
cursor) follow the finest start-date precision in the model: year-only data
reads `1054`, month-only data `Jul 1054`, and any day-precision date keeps ISO
`1054-07-04`. Each Playback steps entry and announcement uses the finest
precision among the records starting on that date. The Playback steps list is
in the **Key and lists** panel; the polite live-region caption overlays the
frame above the strip, so announcements survive the strip hiding.

The play/pause control is one toggle button whose accessible name stays
"Play history"; `aria-pressed="true"` and `data-gt-state="playing"` mark it
while playing (`"false"` and `"paused"` otherwise). Its glyph switches between
play and pause, and hosts can style either state through the data attribute.

Set `motion: { playback: true, compactPlayback: true }` for icon controls in
narrow or short layouts (for example 390×844 phones or plots 500px tall or
less). Pause, Stop and speed become at least 44px wide and 38px tall with a
44px hit area, still inside the 40px strip; below 600px the strip always uses
icons. Visible text labels are visually hidden, not removed, so
names, keyboard order and screen-reader output are unchanged. `compactPlayback`
is off by default, has no effect unless `playback` is on, and can be switched
at runtime with `setMotion`.

The sweep keeps the existing axis, layout, and selection. The SVG rail and
its pointer target share the same date cutoff; a continuation name appears
and becomes a Tab stop only after the cursor passes its full label. If a
backward seek conceals the focused name, focus returns to the plot. Dated
bodies and routes are revealed using their plotted calendar dates; relationship sentences
are announced and appear in the ordered Playback steps list. Unknown dates do
not invent steps. On the compact phone list, the scrubber indicates time while
existing rows are revealed in place rather than drawing a second time axis.
Reduced motion jumps between dated steps without interpolation. Chart input
pauses the sweep, and zoom/pan retains the paused date when it is still visible;
when the visible span no longer contains it, the ordinary chart returns.
Stop, model replacement, and turning playback off restore the ordinary chart.
Stop returns focus from the hidden playback strip to **Play history**, including
in open and closed shadow roots. Focus outside the strip is left alone.
`setMotion({ playback: false })` or motion level `off` removes playback controls,
listeners and scheduled work without remounting.

### Scroll stories

Set `motion: { stories: true }` and call `browser.story.set(steps, options)` on
a timeline, pie or globe handle; `StoryStep`, `StoryOptions`, `StoryHandle` and
`StoryDiagnostic` are exported from `graphiti`, and `TimelineStoryStep`,
`PieStoryStep` and `GlobeStoryStep` from each browser entry. A step has a
`caption` (plain text), an optional `title`, and optional `view`, `selection`
(`null` clears it) and `highlights`; an omitted field keeps the chart's current
value. `set` validates every step against the current chart and returns
`invalid-story` diagnostics without changing anything; it is accepted while
stories are off, and nothing mounts until the key is on.

`options.triggers` gives one host element per step, in order, observed inside
`options.scrollRoot` (the document by default). A step starts when its element
crosses the middle tenth of the scroll root; of the elements crossing together
the last in order wins, so scrolling back re-enters earlier steps. Without
triggers, call `go(index)`, `next()` or `previous()`. The chart adds a
navigation landmark (named by `options.label`, default `Story`) with Previous
step and Next step buttons, a polite caption, and a "Story steps" list whose
current entry has `aria-current="step"`. The story never moves focus.

Timeline views are `{ domain }` or `{ focus: ids }`. Focus frames the records'
calendar bounds (with padding, clamped to the data) and scrolls the plot so their
cards are in view, using layout offsets rather than transformed boxes.
Highlights dim every other plotted mark to the trace's .35 opacity; an edge
whose endpoints are both highlighted stays prominent. Selection is a timeline
selection. At motion level full a step moves cards and lanes with the M4 keyed
FLIP for 650 ms and fades HTML card and label emphasis through `opacity` for
220 ms. SVG marks dim through paint opacity, which is never animated, so they
change instantly. Reduced motion jumps. Pointer,
wheel or key input on the chart stops a running move where it is, and a new
step retargets from the current position. Pie views are pie states and
selection is a leaf record shown at that level. A step that names only a leaf uses the
nearest earlier explicit level or, if there is none, the active panel when
`story.set` accepted the story. A step with `selection: null` and no view clears
selection on the current panel. The drill transition animates the level change.
After a successful model replacement, the story list stays but no step is
current. Navigation or direct retry validates the target panel and leaf against
the current model: an invalid step returns `false` without applying its panel,
selection or caption. If a detail-clear callback supersedes the move, the old
step cannot overwrite the callback's changes. On a successful story-driven
panel change, `onStateChange` runs after selection and caption are committed.
If restoring focus cancels the story but leaves the new panel active,
`onStateChange` still reports that panel change.
Install a new story for a different hierarchy, even if it
reuses record IDs. Globe views are camera views and selection is a feature ID
(the camera flies for 650 ms). A globe step whose feature is no longer in the
accepted data returns `false` without changing the caption, current step,
selection or camera, and without stopping a running flight; once the data
includes that ID again, possibly for a different feature, the step shows the
feature with that ID. A story-driven `onViewChange` runs after the step is current
and captioned. Pie and globe reject `highlights`. Lineage,
network and bars have no host-settable view and ignore the key.

**Story adapter rule.** A chart's story adapter resolves the step against the
chart's current accepted data before it changes selection, stops motion or lets
`story.ts` publish the index and caption. A step it cannot show returns `false`
and changes nothing. Host notifications of the applied step's state (pie
`onStateChange`, globe `onViewChange`) run only after the step is published;
globe's existing `onAutoRotateChange` still runs while a step stops rotation.
Pie and globe follow this through the `tryShow` adapter; timeline keeps the
older `show` path, which publishes first so its synchronous `onViewChange`
already sees the new step. Reject a review that adds a `show` implementation
which skips a failed lookup and still advances the caption, or which
selects the same ID in a different hierarchy. The guards are the M3 cases in
`test/browser/pie.mjs` (reused-ID replacement) and `test/browser/globe.mjs`
("a globe story step commits only after the chart accepts it"); both read the
caption, current step, pressed row and chart state again after each command.

`clear()` removes the story and keeps the reached view. Turning `stories` off
or motion level `off` removes the story controls, observer, listeners and
emphasis without remounting; the chart keeps the view it reached.

### Calendar rendering and integration

The component measures the same wrapped buttons used for labels, using the DOM
font and width for the current orientation. Native SVG draws proportional
durations, precision/uncertainty, relationship rails and directions, while DOM
buttons handle access to nodes, groups and routes. All visible text is inserted
as text, not HTML. Visible label qualifiers distinguish date precision,
approximation, uncertainty, and open ends. The merged list in **Key and lists**
covers offscreen, grouped and undated records and edges with no plotted route. Press `F2` on the current selection
(including one set by the host) to reach the inspector heading. Calendar and
relationship-first details both open beside the selection or as a phone sheet.
On browsers with the Popover API, the inspector and activated aggregate previews
use the browser's top layer so transformed or scrolling hosts do not clip them.
`Escape` or **Close details**
returns focus without scrolling, falling back to the plot if the control is
gone. Plot focus follows a replaced node or group where possible.
CSS variables on `.graphiti-timeline` define theme colors and `--gt-height`
sets the plot height. Level transitions follow the
[motion rules](timeline-levels.md#motion-and-focus).

Set `initialPresentation: "relationships"` to start with named, dated entry
cards joined by labeled, directed curves, or `"calendar"` to
start on the proportional plot with the same switch available. Omitting the
option keeps the calendar-only UI. The icon button has the stable
`.gt-presentation-switch` class and uses the same action name for its tooltip
and accessible name. Read the active panel with `handle.presentation()` and
use `onPresentationChange(presentation)` to observe changes, including
**Reveal on timeline**. Mounting does not emit a change. Optional
`edgeTypeLabel(edge)` supplies a short type for the calendar badge, falling
back to the edge kind. Optional
`edgeLabel(edge)` supplies the fuller recorded subject for tooltips and details.
With both options the relationship cards show the type and subject separately.
The entry picker includes
undated entries. Narrow plots show the same incoming/outgoing cards and link
controls without the curves. Inspecting an edge keeps both named endpoints and its
direction; exploring an adjacent entry changes the local neighborhood. One row
represents one recorded edge, including parallel edges. Date labels describe
records, not distances or inferred relationships.

Both views share the same selection and calendar domain; switching displays
does not change either or emit a view-change notification. Presentation and
the current fallback neighborhood are not serialized. `Reveal on timeline`
explicitly opens the calendar for a dated selection. Calendar routes keep their
dated ports, use rounded bends and gaps at crossings, and mark sources and
targets with dots and arrows. Double chevrons mark routes continuing beyond the
visible date range. A badge shows the short type and, for an aggregate, its
count. Its name describes both endpoints. Aggregate details list the original
relationships, including their titles and individual endpoints. Badges that
cannot fit clear of labels stay reachable in the **Key and lists** merged list
(use **On screen now** to narrow it to what is drawn); focus or selection
emphasizes the corresponding wire. Cross-axis lanes remain
scrollable, and a route can lead to a lane outside the current scroll position.

The date axis is a non-scrolling overlay pinned to the top (horizontal) or left
(vertical) of the plot. It stays visible while lanes scroll, and pointer input
passes through it. Layout reserves its band so nothing starts hidden. The browser
axis draws ticks only in the representable portion of the viewport, without
changing its range or scale. Ticks snap to days, months,
years, decades, centuries or millennia, chosen by zoom, with at most 400 ticks.
The public `calendarTicks` helper (exported with `formatYear`, `formatCalendarDay`
and `formatCalendarRange` from `graphiti/timeline`) takes UTC day offsets, not
millisecond timestamps. It throws
`RangeError` for endpoints outside the inclusive ECMAScript Date range
(-100,000,000 to 100,000,000 days from 1970-01-01), or when the inputs cannot
produce a finite, positive step. Year-scale views label
years, not ISO days. Display years at or before astronomical year 0 read as
`1 BCE`, `2 BCE` and so on; input dates remain 0001-9999. The optional
`laneTitle(lane)` option returns a title per lane. Each non-blank title renders
as an `h3` lane heading in the accessible order. `density: "compact"` changes card styling, not temporal positions.
Use `groupTitle(members)` to supply an era name from the original nodes.
At every zoom in both orientations, each card starts within 2 px of its date;
clusters start at the earliest member. Measure wrapped cards across the complete lane.
Only collisions at the current scale and lane width create clusters; only split when
members fit at their own dates. Closed clusters draw one era-named band. See the
[calendar layout](timeline-levels.md) for lifespan marks, route origins and named
continuations that travel with the retained world during pan.
Only overflowing lanes get a native scrollbar (down for horizontal time,
sideways for vertical time). The pinned date axis fits the viewport's client
box after borders and any scrollbar; pan and zoom move time. Lane headings
stay clear of cards. Give the mount a definite height to bound the complete
calendar, even with `overflow: auto`: the header row (orientation, zoom,
**Play**, **Key and lists** and the range) sits above the frame, and the frame
takes all remaining height. Nothing renders below the frame other than the lane
scrollbar. Do not add a vertical scroller around the chart. With auto height
the phone overview follows page flow.

The header **Key and lists** button (`.gt-lists-toggle`, `aria-expanded`) opens
one panel (`role="dialog"`, named "Key and lists"): a popover anchored to the
button on desktop and a bottom sheet below 600px. It holds the timeline key,
the Playback steps when playback is enabled, and one merged list of entries
and relationships. The panel never scrolls the page or the chart; Escape,
**Close key and lists** or the button close it and return focus to the button.
The list is rendered only while the panel is open.

Pass `relationshipListHost: HTMLElement` to `mountTimeline` to render the same
panel inside a host element instead of floating it, outside the height budget.
The mount appends its own themed container, shows it while the panel is open,
hides it in relationship mode and removes only that container on `destroy()`.

Pass `headerButtons: { play: false }` to omit the Play button (the
`playback` handle still works) and `headerButtons: { lists: false }` to keep
**Key and lists** in the keyboard order but visually hidden until it has focus:
Shift+Tab from the plot reaches it, so the lists stay accessible.

The merged list title shows the verified date span. Entries and relationships
are oldest first in one column (an entry before a relationship on the same
date); undated and uncertain/approximate records have their own heading and
count. Totals cover the model, not the zoom window. **On screen now** shows how
many rows are drawn in the visible plot at the current zoom and lane position
and, when checked, filters the list to them. Activating an entry or sentence
reveals the recorded date (or endpoint bounds when undated) on the chart
without scrolling the host or page, and **Show … on chart** reveals a dated
offscreen endpoint.

Upright compact vertical views size ticks together, including shared card
columns. Views without shared columns also batch node labels and lane titles
before placement. Intrinsic title width, any word fallback and final wrapping
are separate passes. Group dimensions
still depend on which members fit together. Overview route captions and their
fallback labels are measured together, but each route still claims space in
the original order. See [the phone layout measurements](../validation.md#compact-vertical-phone-layout).

In upright detail calendars, `presentationData.relationshipPhrase` reads
between the original endpoint names. Without a phrase the caption names the
type and preserves the recorded title; dates retain their original precision.
Exact point dates position the source on the time scale, even when a recorded
transition falls after the source lifespan. This does not lengthen that lifespan.
Same-source, same-phrase, same-type, same-date fan-outs to one lane share a
caption and preview, not a fictional target. Distant lanes have named reveal
buttons at the wire ends. Crowded captions
use a leader or the relationship overflow list, never a shortened type/count.

Other calendar badges prefer `edgeLabel`, then `edgeTypeLabel` or the kind.
`edgeGroupTitle(edges)` receives the original edge records in a combined route;
return `undefined` for a representative pair, remainder and types. Dates are
appended. Hover or focus a group or combined route to preview dated originals
without changing the camera or selection. Activating it opens details in place.
At widths below 600 CSS px the preview and details use a fixed bottom sheet.
Tab enters the preview,
Up/Down move between dated rows, Enter activates the focused control, and
Escape or Close dismisses the preview and returns focus to its trigger.
**Show** and **Select** select the original record. **Open group in place**
opens the existing inspector without changing the date window; **Zoom to**
changes only the date window. **Show all endpoints** lists distinct original
endpoints without adding links, and **Copy as text** copies the displayed
relationship sentences and dates using the browser clipboard when permitted.
The transition list provides named reveal controls
for hidden endpoints without inventing relationships.

Drag along the plot's time axis to pan, including when starting on a card or
group, and roll the wheel/trackpad to zoom at the pointer. The drag threshold
separates release activation from a pan. The camera dismisses hover previews
at that threshold rather than relying on pointer exit during capture. Hover
resumes on fresh pointer movement, not capture release or focus restoration.
Moving from a trigger into its preview has a 160 ms grace period.
The drawing translates before the layout catches up at settle. One finger pans;
adding a second finger starts the pinch from both latest contact positions, even
before the first finger crosses the drag threshold. Lifting one finger preserves
the current scale and continues panning from the remaining contact; the idle
round-unit settle waits until the final contact lifts, including extra touches
that did not steer the pinch. Drag across the plot to scroll tracks.
Outside the plot the page keeps native gestures; Shift+wheel is not intercepted.
Use the toolbar or focus the plot and press its time-axis arrows, `+`/`-`, or
Home. The date range reports inclusive dates touched by the visible domain;
exact fractional bounds are available from `getView`.

The [local gallery](../../README.md#local-development) shows interval lengths,
distinct open ends, uncertainty, split/merge relationships, a same-day group,
and a second independent timeline across centuries. `test/browser/timeline.mjs`
loads the focused timeline suites from the same directory. They share one
browser harness and exercise B–H in Chromium: grouping and relationship
inspection, measured duration, domain/zoom, pointer drag and CDP touch transitions/cancel, keyboard
and focus, three viewport sizes, themes, and independent mounts. This is not
physical touch-device, assistive-technology, cross-browser or WCAG evidence.
The renderer still recomputes whole-snapshot layout. Dense wires can share
segments; use badges or the Key and lists merged list for exact reading.
Supported workload sizes and latency have not been measured.
# Private package boundary

The installed package exposes the model/browser entry points and matching CSS
listed in the [development reference](../library-guide.md#development-reference). Its tarball
excludes the gallery, test fixtures and implementation sources other than the
stylesheet exports. Component contracts describe the current private preview;
the [validation record](../validation.md) separates tested behavior from
release and compatibility promises.

`graphiti/static` serializes validated network layouts, timeline layouts and pie
panels without creating DOM nodes or interpolating host HTML. It reuses route,
tick and arc geometry from the existing models/renderers. Static views do not
replace the browser mounts or evidence catalogues. The fixed inline script
reads mark keys and updates SVG presentation attributes only within each
wrapper. The host owns report content, data disclosure, document-unique
timeline and pie prefixes, the accessible fallback list and the exact-byte CSP hash.
The [classic-script asset](../library-guide.md#commonjs-and-hash-pinned-browser-redraws)
bundles the same renderers with `layoutNetwork` for host-managed redraws without
modules, network fetches or automatic mounting. CommonJS builds of
`graphiti/network` and `graphiti/static` use the same implementation.
