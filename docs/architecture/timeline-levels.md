# Calendar level framework

The 2D `graphiti/timeline-browser` mount takes `theme: "light" | "dark"` (light
by default) and optional `presentationData`. It publishes the current
`TimelineLevel` through `getLevel()`, `data-level`, and `onLevelChange`
(`{ previousLevel, level, domain }`). Mount does not emit a change;
programmatic view changes, gestures, Fit/Reset, and model updates share the
same span decision. Panning without a span change, rotating, resizing, and
changing selection do not by themselves change level. The level is derived, not
stored in the serialized `TimelineView`.

The [Observatory exhibit](../../demo/production-timeline.mjs) is a host example:
its **Jump to level** action requests a centered date window through `setView`,
even when the selected level already matches Fit. `getLevel()` and
`onLevelChange` reflect the level the calendar actually renders. Changing the
fixture replaces the mount, retaining orientation in one chart.

Initial spans at or below 4, 20 and 60 mean Gregorian years select months,
years and decades respectively; wider spans select overview. Zooming in uses
the same boundaries; zooming out switches only once the corresponding boundary
is exceeded by 15%. A jump can cross several thresholds, with one notification
for the final level. The decision does not snap dates, change the graph or
restart a gesture.
If `onLevelChange` changes the view synchronously, `onViewChange` reports
the resulting view rather than the superseded snapshot.

The calendar derives lane zoom from the visible span relative to the data
extent: every doubling adds 25% of the fit lane dimension, capped at twice
fit. In vertical plots narrower than 600 CSS px, the lane-width budget and
the total lifespan rail each grow by at most 16 CSS px to leave neighboring
lanes in view. A zoomed narrow lane that would still cluster may widen, up to
the uncapped growth and the plot's lane budget, and narrow its cards to no
less than 64 CSS px to open a second track when that dissolves a whole cluster. The lane axis uses the chart's existing scrollbar; hosts do not
need a second scroller, a scale setting, or a new serialized field. Wheel and pinch
keep the date and the fractional position in the lane under the gesture;
buttons and keys use the plot center. Domain and scroll limits still apply.
Typography stays fixed, and plotted names (including a host's supplied
`shortLabel`) wrap rather than being clipped with an ellipsis.
At all plot widths, the continuation-name placement pass treats measured sticky
lane titles as obstacles. It caches their layout boxes (not their animated
positions) with the visible plot bounds and applies the current pan offset
without reading title geometry on each drag or glide frame.

## Motion and focus

The [motion spec](../design/timeline-zoom-design.md#transitions-between-levels)
applies to the presentation, not the camera. The latest view renders its
actual proportional dates and interactive controls immediately. Only card
chrome, context-line reveal, and outgoing labels and wires animate; the
outgoing paint is inert and dated wires are reprojected onto the current
time scale. A group morph matches the exact member-set ID. Its member cards
use the folded presentation as a starting or ending point; their date
anchors and relationship identities do not take part in that movement.
When the phone layout changes axis, its list and column crossfade rather
than translating controls between incompatible axes.

Zoom steps ease out over 220 ms; a preview opens over 160 ms. Wheel and
pinch drive progress in either direction from span at the committed
boundary; a pause in wheel input or the end of a pinch settles the
remaining motion. A single input that skips the entire scrub range
settles like a zoom step. In the same level, a context line starts its
timed reveal as soon as the body's start goes offscreen. Reduced
motion uses a 100 ms opacity-only crossfade instead of scrubbing or moving
the presentation. Neither change delays the level callback. Focus transfers
by action identity: a folded member uses its group and member preview, a
bundled relationship uses its route, and a temporarily absent control uses
the plot. When the original becomes available, it regains focus if the
reader is still on the replacement. Selection is unchanged.

Selecting an already plotted node in settled vertical detail columns updates
pressed state and the inspector without rebuilding the plot when lineage
tracing is off and no relationship selection needs to be cleared. Reveals,
geometry changes and route-priority changes still go through the full paint.
Enabling lineage tracing repaints the selected node's continuation strokes.

## Host data

### Named lineage

Pass `namedLineage: {}` to `mountTimeline` for named tradition, era and record
tracks in the calendar presentation, or omit it to keep the existing layout.
In Key and lists, **On screen now** uses the actual visible record rails and
relationship wires, not overview headers or era bands. Named paints refresh the
shared index and filter after camera, cross-scroll and model changes.
`setNamedLineage(options)` replaces the options without remounting. The
`TimelineNamedLineageOptions` type is exported from `graphiti/timeline-browser`.

| Option | Default | Effect |
| --- | --- | --- |
| `reveal` | `"eras-first"` | `"churches-by-era"` skips the era-only level and groups records below era headings. Unassigned records remain visible. |
| `minRowHeight`, `minColumnWidth` | `62`, `148` | Minimum cross-axis pixels used to decide when to reveal records and size their tracks. Extra tracks use the single cross-axis scrollbar. |
| `rowHeaderWidth`, `columnHeaderWidth` | `260`, `156` | Horizontal header width (clamped to the viewport) and preferred minimum width of vertical record columns. Names wrap. |
| `showLineageNote` | `true` | Wraps a complete relationship phrase beside the record dates when named counterparts are available. An incoming merger names every recorded predecessor. Turn off to omit the visible note and keep it as an accessible description. |
| `landmarks` | `true` | Uses `presentationData.headlineRelationships`; pass `false` or a replacement list of `{ edgeId, name }` entries. |
| `eraNames` | `"shorten"` | Fit full names inside their bands first, then wrap at word boundaries in nearby clear space with a leader back to the band. If neither fits, try dropping only the standalone words “a”, “an”, “and”, “for”, “in”, “of”, “the” and “to”, preserving order and at least two words. `"full"` skips abbreviation and reserves more cross-axis room for captions. On narrow horizontal plots, only rows with connectors in both halves can reserve extra space after the dated axis. Only when no safe placement fits does the full title appear solely in the band tooltip and the Eras section of Key and lists. |
| `defaultOrientation` | `"horizontal"` | Initial orientation if no initial view is provided; used again on reset. A changed explicit runtime value also switches the current view. |

Supply dated era bands in `presentationData.eras`, a `relationshipPhrase`
as a verb phrase that connects source to target (for example `merged into`),
and `nodeLabel` for full names. Use `inspector: false`
with `onViewChange` to render selection in a host sidebar. In named mode, the
fixed headers and dated connections replace the in-plot label and split/merger
glyph guidance below. An explicit era drill opens record tracks and adds 4.5%
padding per end of the supplied era range, independently of ordinary zoom-reveal
thresholds. Earlier continuing records keep their full names and dates. See
[named-lineage design](../design/timeline-named-lineage.md).

Named-calendar connectors paint horizontal, wrapping captions on their visible
segments. A caption combines `relationshipPhrase`, then `edgeTypeLabel`, then
the edge kind with the destination `shortLabel` (falling back to `nodeLabel`).
Named-lineage merger captions, generated connector titles, selection details, and
list entries say `may have merged into` for a reference merger without a more
specific phrase, and `merged into` for a definite merger. Reference mergers
retain custom phrases, marked `Unconfirmed:` unless the phrase already uses
`may have merged into`. Explicit host connector or detail titles remain intact;
the list also retains a host title when no relationship phrase is supplied.
It includes the source short/full name unless that source's complete, readable
header is already visible. At overview, curated landmarks use their supplied
name; member-level captions never prefix a duplicate landmark sentence. The full
`edgeLabel` remains in the connector tooltip and existing accessible relationship
list/details; the plotted caption does not parse or repeat a full narrative label.
Merger captions share the header-note qualification: unconfirmed generic mergers
read `may have merged into`, already-qualified phrases stay qualified, and other
custom reference-merger phrases retain the `Unconfirmed:` prefix.
Caption placement uses the current scrollport, not the whole connector's midpoint,
and is recomputed on lane scroll, pan, zoom and resize. It keeps existing era
captions in place, favors clear space beside the wire, and gives selected
relationships first placement, then relationships from readable visible sources.
For each wrapping width, placement tries the direct wire anchors and the nearest
fallbacks, discarding duplicate positions after clamping to the scrollport. It
scores at most twelve time positions by fourteen cross-axis positions per width.
Caption boxes never overlap; additional captions yield when the bounded search
finds no free slot.
Captions paint above wires and share their wire's selection contrast
and theme tokens; they never intercept a pointer gesture. Extremely constrained
plots still depend on the existing relationship list for full text.

The whole tradition trunk, including its era-band bodies, activates the same
drill as its keyboard-accessible header. In a focused tradition, an era body
opens that era's members; a member rail selects that member. Pointer capture
stays with the SVG track until the drag threshold, then transfers to the pan
surface. No new host API or option is required for either behavior.

Import `TimelinePresentationData<N, E>` from `graphiti/timeline-browser`; the
canonical typed contract is [`src/timeline-presentation.ts`](../../src/timeline-presentation.ts).
Every field is optional; curated-group members and headline `edgeId`s refer to
existing record IDs, while periods and events are standalone annotations:

```ts
import type { TimelinePresentationData } from "graphiti/timeline-browser";

type Body = { id: string; kind: string; label: string; shortName?: string };
type Change = { id: string; kind: string; source: string; target: string; phrase?: string };

const presentationData: TimelinePresentationData<Body, Change> = {
  shortLabel: (body) => body.shortName,
  relationshipPhrase: (change) => change.phrase,
  // edgeId names an existing edge record; name is the overview landmark label.
  headlineRelationships: [{ edgeId: "at-federal>nazi", name: "Anschluss" }],
  contextPeriods: [{
    label: "Second World War",
    start: { value: "1939-09-01" },
    end: { value: "1945-09-02" },
    source: "Host-authored period note",
  }],
  // Events are their own records, not graph nodes or edges.
  eventHeading: "Wartime events",
  events: [{
    id: "munich",
    label: "Munich Agreement",
    placement: { kind: "point", date: { value: "1938-09-30" } },
    source: "Host-authored source credits",
    citations: [{ marker: 8, name: "Munich Agreement (host source page)", href: "sources/munich" }],
  }],
};
```

Pass it as the `presentationData` mount option. The
[WWII gallery](../../demo/ww2-fixtures.mjs) supplies the same headline shape.
The required `nodeLabel` supplies the full name. A supplied `shortLabel(node)`
is the plotted card's display name and leads its accessible name, followed by
the full name and placement. A
`relationshipPhrase(edge)` reads between the real source and target names and
does not replace the edge type, identity, or normalized date. Missing dates
stay unplaced; the framework does not infer dates from targets.

Collision membership is independent of naming metadata. In 2D and 3D, an exact
`curatedGroups` member set wins, then the first matching `presentationData.eras`
entry in declaration order. Each `TimelineEra` has `lane` (ID), `title`,
`start` and `end` (`CalendarDate`), and optional `source` (string). For example:
`{ lane: "germany", title: "Allied occupation of Germany", start: { value: "1945" }, end: { value: "1949" } }`.
Every member must start in that lane and span, including the full end year,
month or day. Lifespans may continue past the era. A cluster straddling eras
without a containing span falls back to `groupTitle(members)`, then member
names. Lane names and counts are not titles.

Hosts may keep chosen records visible at their true dates where cards would
otherwise collide. List record IDs in `presentationData.milestones`, or set
`milestone: true` on an era so that the era's earliest same-lane record
starting inside its span becomes a milestone. A milestone never joins an earlier
card: it starts its own card, or a cluster of later colliding records named as
usual, exactly at its date. When its footprint overlaps an earlier card, the
lane opens another card track across time (below in horizontal views, beside in
vertical ones); nothing moves along time, overlaps, docks or is omitted, and an
earlier cluster keeps its own start and name. Without milestones a lane keeps
one card track, so other hosts see no change. Milestones apply to the 2D
calendar at every level; 3D and static exports cluster as before.
`role(node)` and `headlineRelationships`
are read by their owning layers. Each headline pairs an original `edgeId`
with a landmark `name`; the overview layers below draw or list dated headline
edges and keep the edge's own identity, endpoints and date. The phone calendar
also draws same-lane year junctions as described below. In the detail cards, a nonblank
role names a parallel body (such as a government in exile) and gives an interval
a hollow lifespan instead of a filled one.
`start`/`end` use the same `CalendarDate` shape as the graph, preserving
precision and approximation. Supply actual record IDs, explicit editorial
roles, named periods and source evidence; omit metadata rather than
inventing dates, relationships or names.

`contextPeriods` takes named, bounded `start`/`end` dates and an optional
plain-text `source`, included in period titles, accessible names and the vertical key; periods have no link field.
Periods and events also take an optional nonblank `lane` ID that scopes them
under [lane focus](#lane-focus). Periods shade the plot behind its marks; labels are backed by paper
for contrast even when bands overlap. Horizontal labels sit at the band;
vertical views name the periods and their original dates in the key, avoiding
an extra wide column that would crowd lanes. `events` takes unique nonempty
`id` and `label`, a point or bounded interval `placement`, and optional
source metadata. Events appear in the months level as an independent lane, not as
graph nodes, and do not change graph membership or the fit domain. An optional
nonblank `eventHeading` names that lane; it defaults to "Events". Activating
one opens its original dates and source without changing selection; closing it
returns focus. Invalid annotations cause an actionable `TypeError` at mount.
In wide horizontal flowing month views, a measured heading gutter aligns the
event lane with graph lane titles; the date axis starts after that gutter.

Use `TimelineEvent.citations` for [inline markers](README.md#inline-citations)
in calendar details. A supplied `source` remains visible as plain credit on
the detail line; markers follow it. Graphiti does not auto-link credit text.
The legacy `sourceLink: { label, href }` still works and precedes any entries
in `citations`. An already-bracketed legacy label retains its marker text and
uses `source` (or the destination if no credit is supplied) as its accessible
source name. Other legacy labels name the source and use the default `[1]`.
Relative links resolve against the host document's base URL.

The month axis uses calendar ticks, including two-month intervals when space
permits. Plotted month labels never imply a day that the source did not give:
year-only and approximate values remain qualified, while exact-day events
retain their original anchors even when labels show only the month. A true day
anchor has a diamond, a bounded event has a proportional line, and an
imprecise date uses a dashed window without an invented point. Measured event
tracks reserve both text and span space in either orientation.
Vertical event labels occupy separate tracks before the lanes. A body card
never moves along time to make room for an event or another body.
The domain fits the client height after borders and lane scrollbar. Wheel and
pinch zoom use the pointer date, not a native scroll offset.
Month-level relationship captions use the recorded date's month when known,
without changing source dates in anchors or bundles.

`timeline-anchored.ts` measures the whole calendar before projection and clipping.
At every zoom in both orientations, each card starts within 2 px of its date;
clusters start at the earliest member. Measure wrapped cards across the complete lane.
Only collisions at the current scale and lane width create clusters; only split when
members fit at their own dates. After grouping, assign the card and its lifespan to the
same track, reserving space for the caption and for the span. A closed group draws one
band; routes to its members retain their record dates on that band. `timeline-plot.ts`
places continuation controls at record-relative positions. Drag and glide translate
the retained plot; the clipping pass changes which occurrence of a name is available
without reallocating tracks or pinning a name to the viewport. The axis and lane
headings are the fixed chrome.

### Initial viewport

Vertical lanes pin each title beside its rail. When preferred cards would overflow the plot,
titles wrap between words and cards narrow down to 72 px, even when some lanes must still scroll.
Additional milestone tracks share the whole plot's width budget and keep the same card floor.
Narrowed cards wrap titles to two lines before shortening them; the full title remains in the
accessible name and tooltip, and dates are not shortened to fit.
On the initial full-data fit, a vertical plot can scroll across lanes just enough to expose a
designated milestone if none is fully visible after any scrollbar resize. If removing a classic
horizontal scrollbar brings back the track that required it, retain the gutter. On a resize,
recheck the fit before replacing cards so details for surviving groups stay open. For a
host-supplied time window, start at scroll origin if a card starting in-window or an event or
context label is already visible there;
otherwise reveal the first lane in stored order with a card starting in-window. In narrow
vertical years views, compare offsets that fully fit an in-window card and prefer the one
that puts the nearest gap in visible starts farthest from the initial window. The search
looks up to two window lengths in either direction and breaks ties by uninterrupted
coverage, then by coverage from fully visible cards.
Partly visible neighbors count toward coverage, but at least one initial card must fit fully.
Never scroll a visible annotation out of view or override an initial selection or lane focus. This does not
reorder lanes, move cards along time, or scroll across lanes while panning or settling.

After selection, F2 enters built-in details. The phone overview section title
is also a lane focus button; a focused section lists named stubs for
relationships that cross out of it.
Other relationships remain available in the Key and lists merged list and
node context. The phone treatment does not set or change orientation at detail
levels. Mixed, uncertain, month/year-precision, vertical and wide coarse-pointer
timelines retain the foundation representation.

Narrow compact page-flow detail defaults to vertical. If the reader chooses
horizontal, time fits the client width. Drag, swipe or use Left and Right
to pan the domain. Only overflowing lanes scroll, never time. See the
[host height and dated-list contract](README.md#browser-timeline).

### Lane focus

The stage V vertical calendar and dark phone m14 use pinned lane titles, not a
picker. The mount scopes the plotted lanes, not the underlying graph, so route
stubs and details still know the hidden endpoint names. Focusing a lane retains
the current range and selection. Explicitly revealing a record outside the
focused lane exits focus to make the destination visible. Clearing focus
restores the prior lane scroll; the painted title regains keyboard focus when
exiting via the chip, Escape or the title. This uses the M4 data-change path,
not the zoom transition. The `focusedLane` field stores the lane ID, not the
local scroll position.

Focus also scopes annotations and the index. A context period or event with an
optional `lane` (a lane ID) belongs to that lane: while another lane is focused
it is neither laid out, shaded, labelled nor named in the vertical key, in
either orientation. Periods and events without `lane` are shared context and
stay visible. A `lane` that matches no lane in the timeline hides under every
focus. Hosts that derive a period from a record should pass that
record's lane. Key and lists *Entries and relationships* shows only the
focused lane's entries plus relationships with an endpoint in it; the other
endpoint keeps its name, like the plot's stub chips, and the summary counts
the scoped rows. Clearing focus restores every period, event and row.

## Rendering ownership

These modules are private implementation seams, not package exports.
The browser mount owns viewport state, activation, focus restoration, and
one scrollable chart frame with a single date axis. Three seams are shared across rendering layers:

- **Actions.** `timeline-action.ts` is the one key codec for DOM controls,
  focus restoration, motion and 3D mark identity. A record key carries one
  node, edge or event ID; group, route and stub keys carry their member IDs
  directly as an array. Model and selection IDs are unchanged.
- **Selection.** `timeline-selection.ts` (`bindTimelineSelection`) owns the
  inspector, catalogue, relationship naming and close-focus restoration for both
  `mountTimeline` and `mountTimeline3D`. Each mount supplies its own Reveal,
  fallback focus and revealable-edge test.
- **Paint.** `timeline-browser.ts` paints in phases: `preparePaint` snapshots
  the viewport, focus and motion; `measurePaint` reuses measurements keyed by
  their sizing constraints; `layoutPaint` produces one layout for all visible
  lanes and event tracks. When a vertical column level change prepares early,
  it also plans relationship bundles and normally measures route captions in the
  measurement container; `renderPaint` still places and mounts all marks,
  using the same measurement fallback if preparation was invalidated. When
  such an animated level change has no plot selection, focus or preview, and
  is not a selected story or playback paint, its relationship wires and captions
  are drawn in a message task after the paint. A newer paint drops pending
  work. Scroll-story camera changes use the same scheduling and reapply
  highlights when the routes arrive. A pan flushes unbatched route work
  before moving the plot.
  Vertical calendar zoom steps (a button press or a discrete Ctrl+wheel notch,
  not a pinch) that keep the level, with no selection or lane
  focus change, prepare layout and build the plot in separate tasks before the
  browser paints; level changes keep their in-frame FLIP paint. When no
  plot focus, preview, story or playback cursor needs the relationship layer
  immediately, route controls and wires are built off-DOM in slices of about
  20 ms and mounted together. Dense vertical steps that change levels also
  use these slices, starting after the marks and axis get a frame. They
  measure the captions they actually draw instead of probing all possible
  captions before the plot.
  A drag keeps those slices yielding under its pan transform instead of
  drawing them in the input handler. A second step before the frame prepares
  the newest view in its own task again.
  Focused and selected routes retain their synchronous restoration path.
  `restorePaintFocus`
  and `finishPaint` restore focus and hand the frame to motion. Drag offsets
  transform the drawing and tick labels, leaving lane headers pinned along time;
  settlement commits the domain, playback mask and tab stops and retains the
  drawing's translation. Panning permits just enough trailing space to expose
  the final measured card without stretching the data extent or changing fit. The
  next paint projects the same data against the committed domain. Beyond
  three viewport lengths the camera rebases to refresh the tick buffer.
  Cards, lifespans and routes have a single representation in `.gt-surface`;
  use the viewport rectangle, not DOM presence, to determine visibility.

Dense vertical Overview, Decades and Months plots (more than 1,000 plotted
records, including group members) retain the full layout and route collision
geometry but window the rendered plot in both axes.
`timeline-visibility.ts` mounts nearby cards and lifespan groups in their
original order, keeps focused and explicitly revealed controls and open
inspector triggers, and skips layout of distant route layers. Lane scroll,
page scroll and the live pan transform move that window; the buffer avoids remounting on
every drag frame. Cached node cards restore their current pressed state when
they re-enter the DOM. The date axis, lane extent and complete catalogue do
not depend on which marks are mounted.

The [shared architecture](README.md) places selection identity and focus/list
equivalents in shared browser primitives. At runtime the following exceptions apply:

- The selection controller and action codec are timeline-specific; other
  charts keep their own controllers (for example `pie-mount` and `network-mount`).
- The 3D mount reuses selection and action keys, but draws its own scene
  through the `spatial-view` camera and controls shared with the pie and
  network 3D mounts, not the 2D paint phases, calendar levels or motion. Its
  `presentationData` accepts `relationshipPhrase`, `curatedGroups` and `eras`;
  `milestones` and era `milestone` apply only to the 2D calendar.
- Motion runs only for the calendar presentation; the relationships
  presentation stops it.

The plot supplies projected marks, separate occupied card
rectangles and hit rectangles, original identities, and `PlotMarks` drawing
primitives. `MarkRenderer` supplies the projected mark, level, known role,
stable action builder and card placement; `renderFoundation` is the current
presentation fallback. Keep time coordinates and membership in the model;
these renderers may move card rectangles but not anchors. A renderer that adds
an encoding calls `noteEncoding({ id, label })` **when drawn**; the per-level
key deduplicates encodings and filters foundation marks by presence.
Style each additional swatch in the owning layer. The shared foundation
vocabulary remains available to each level.

Detail and overview route geometry is computed in JavaScript from the same
curves as the painted path data, so paints never query SVG path geometry.
Selection still reruns caption placement in priority order against the
current cards and clips; neither the painted elements nor the placement
result is cached.

| Stage | Owner module and seam |
| --- | --- |
| O | `timeline-overview.ts`: `layoutOverview` and `renderOverviewMark`; timed marks enter with their original positions, and headline metadata references original edge IDs. |
| P | `timeline-preview.ts`: controller resolves a measured group with exact members/bounds or a list of original dated routed edges. Member/edge buttons go through existing activation; its scope owns preview focus, open state, clipboard text and reveal controls. `zoomTo` applies group bounds without synthesizing dates. Open in place must keep a local exact member set; endpoint actions use the route edges' source/target IDs. |
| D1 | `timeline-detail-cards.ts`: `usesDetailCards`, shared `detailCardContent`/`decorateDatedCard` for measurement and rendering, and `renderDetailMark` using `MarkRenderer.detail`, `placeCard` and `placeHit`. Role is presentation only. Titles wrap at word boundaries, breaking inside a word only when necessary. |
| D2 | `timeline-groups.ts`: exact-set names and `renderGroupMark`, independent of body cards; consumed groups are the layout's actual groups. |
| D3 | `timeline-route-plot.ts`: `renderTimelineRoutes` receives the original route/edge identities, label obstacles and drawing layers; keeps continuations and overflow as typed results. |
| D4 | `timeline-months.ts`: `timelineAxis`, `layoutTimeAnnotations`, `renderTimeAnnotations` and `renderTimeAxis` own period/event layout and the background/axis pass before marks and routes. Vertical columns begin after the reserved event and period cross-space. |
| V | `timeline-vertical.ts`: `usesVerticalColumns`, `narrowDetailOrientation`, `packVerticalLabels`, `layoutVerticalColumns` and `renderVerticalMark`/`columnCurve`. Vertical detail places time downward at one proportional pixels-per-day scale; every visible lane has 12px lifespan tracks plus shared card columns. The layout can exceed the viewport width without repeating the time axis or dropping lanes. Marks keep the true projected start (`origin.y`); leaders join anchor to card. Exact sets from `detailMembership` stack at decades only when complete in view. |
| S | `timeline-story.ts`: `selectedStory` builds ordered structural neighbor lists in one pass for ancestor and descendant walks. It retains the original structural edge order for contributor discovery and edge collection. `storyEmphasis` marks plot actions, mark groups and detail routes `member` or `quiet`, and detail routes bundle story and non-story edges separately so a story edge is never quieted by its siblings; `storySentences` builds the inspector panel from original edges through the existing edge action. Active only with host `presentationData`. |
| PO | `timeline-phone-overview.ts`: uses overview geometry, complete normalized record dates and the existing action contract. The list owns the controls; ordinary wheel/touch vertical movement scrolls the page. |

### Detail card dates

Horizontal and vertical detail cards use `1606 – 1609` for a known range,
`1850 →` for an ongoing interval, and `1831 – ?` for an unknown end. The
timeline key explains the open-end symbols when their cards are shown. Date
precision and uncertainty still come from the placement; accessible names,
tooltips, inspector text, and stories retain full wording. Hosts should use
the placement data, not parse the visible caption.
| T | `timeline-motion.ts` owns interruptible presentation effects, driven by `timeline-level.ts` and `timeline-gestures.ts`. The mount restores focus using real action IDs; cloned paint never participates. |

## Tokens and evidence

A selected story (m5) starts from the selected node: its transitive structural
ancestors and descendants, plus each direct structural source of an edge into
that line, named a contributor (an annexation or merger input), never an
ancestor. Claims and other non-structural links neither extend nor appear in
the story. Its relationships are exactly the structural edges between members;
the panel bundles edges with the same source, phrase and exact date into one
chronological sentence whose targets stay separate edge controls. Selecting a
story edge keeps its story; any other selection replaces it. The story is
derived from the selection, not serialized in the view. In horizontal page
flow the plot reads an overview span at decades scale with every member as its
own card; other bodies keep a grey lifespan line and a focusable minimal hit,
and their relationship captions move to the overflow list. Vertical plots and
viewports narrower than 1200px show the panel with the unchanged plot; hosts
without presentation data keep the previous inspector.

Horizontal compact page-flow calendars use anchored cards at decades, years and months.
The layout projects true dates, clamps only card boxes at plot edges, and adds
rows when a measured box or lifespan would overlap. Card bounds and hit bounds
are separate routing inputs. Group cards sit above overlapping lifespan hit
areas, so the full card opens the group while exposed lifespan targets remain
interactive. Earlier bodies that started more than half a
visible span before the left edge get a named context line with source dates.
Exact dates get dots, imprecise dates retain their uncertainty windows,
ongoing intervals point beyond the visible domain, and unknown ends get no
invented duration. The days, overview and fixed-height
fallbacks keep their existing body presentation. Vertical page-flow detail
levels use the V columns described above, with the same precision rules: a
year-precision start draws its dashed window and no dot, and the solid track
begins after that window. At decades a stack lists the
members, count and inclusive years. At years and months an outlined, named
region reserves adjacent rows; its heading distinguishes intersecting from
total members. Member cards and relationship endpoints retain individual IDs.
`layoutTimeline` accepts `detailGroups` with `anchorCards`: its membership map
keys each node to the JSON-encoded sorted IDs of its exact set. `open` returns
separate measured `containers` rather than collapsing node marks and routes.
The [detail relationship layer](README.md#browser-timeline) owns captions,
bundles, curves and named wire tips; month axes remain D4.

### Split and merger junctions

Structural `split`, `merge` and `merger` relationships name the predecessor at
the source end of the wire. A short, heavier segment leads into the junction
only where the predecessor really has a lifespan. A split leaves the rest of
the rail intact; merger inputs take separate curves to the new record even
when grouped predecessors share a rail and date. The
junction does not turn an imprecise or missing date into an exact one.
On dense phone plots, anchored layout gives overlapping year sources separate
cross-axis slots ahead of the card tracks. A slot is reused only when the
projected gap beyond the source's lifespan and all its junctions (including
exact-day junctions) leaves room for the markers at the current zoom. Grouped
members keep their card and its actions, but each source wire uses that
member's own rail with its lifespan endpoints and uncertainty. Prefer the
host's short caption on these rails to leave room for adjacent names. The
landscape height breakpoint updates an already mounted plot.
At phone Fit, the route planner and gutter use the same edge set: curated
headlines plus same-lane structural year splits and mergers in the current
graph. Non-headline junctions keep their named rails and appear in Key and
lists without adding headline badges. The filter is unchanged on desktop and
does not add day-precision relationships.
When these supplemental rails make a mixed-precision landscape overview
overflow, their pitch can shrink from 24 to 16 CSS px to leave more room for
the curated day endpoints. Fit against both bounds of the window and ancestor
clips at the current lane scroll, using the continuation renderer's bounds.
Preserve already-visible day ports and do not shorten the visible part of a
one-ended continuation unless the full curve can be shown. Refit on a window
resize even if the plot box is unchanged. Lanes still scroll if the available
space is insufficient.
For visible day- and year-precision junctions, predecessor names and incoming `From`
continuations take priority over optional relationship captions and outgoing
tips, but never displace cards. Fixed captions are placed once per plot;
scrolling hides and restores only the fixed captions that intersect the
required name placements. Names try the full text, a wrap, the host's
`shortLabel`, then an ellipsis. If names compete for a slot, placement retries
with compact names before giving up the nearby slot. Leaders stay anchored to
their marks and normally span at most 64 plot CSS px for names at source junctions.
Year-precision starts retain their uncertainty window and hollow junction
marker; reserving a name does not supply an exact day. When coarse-year cards
fill the nearby gap, the plain-caption fallback can reach up to 128 plot CSS px,
the same bound as an incoming tip, after reserving source names that already fit.
The relationship's accessible name and the relationship list retain the full
name. If both lanes cannot fit, the visible end names the offscreen endpoint.
When the actual source dot is offscreen, an incoming continuation's compact
fallback can use a leader up to 128 plot CSS px from the stub tip to the
button's edge. Inputs at the same tip can share a row or stack of separate
compact buttons when placing them individually would divide the only clear
slot. Compact buttons reduce side padding before they shorten the name. When
single-line buttons do not fit, `From` can wrap above each name, including
when the only available gaps are separate. If no button fits within that
reach, as on a dense 320 px phone, the tip shows a plain caption
(`gt-route-origin-name`) with a short leader instead: the full name, a wrap,
the host `shortLabel`, then a truncated name. Its title gives the full name,
and the Key and lists relationship action still reveals the predecessor.
Buttons are unchanged wherever they fit.
At a visible time boundary, both names and continuation tips
stay inside the plot while their anchors stay at their dates. A tip that no
longer fits leaves the tab order until
it fits again; a focused tip hands focus to the viewport without scrolling
the chart. Quiet routes in a selected story
retain the source treatment in the quiet color; unrelated route captions
still move to the relationship list.

### Theme and evidence

`timeline-browser.css` contains the light and dark tokens. Body teal,
relationship blue and time ochre are distinct from ink focus and leader lines.
Group outlines are solid; dotted relationship lines distinguish non-structural
edges without using the uncertainty dash. Grid and hairlines are decorative.
Preserve the minimum 12px rendered type. Dark overview alternate bands
(#2a6e5f) draw a `--gt-body-outline` stroke against paper: the
fill alone measures 2.96:1 against dark paper, even though its white text
passes. The CSS contrast check verifies text at 4.5:1 and meaningful boundaries
at 3:1, including the composited time band.

The timeline Chromium suite captures the calendar at the mock ranges
for m2 (1905–1962, 1440×900), m3 (July 1936–August 1950, 1440×900), m6
(1910–1992, 390×844),
m12 (1860–1993, 1440×900), and m14 (Germany,
1930–1960, vertical, 390×844). Test-only camera padding gives m12 its empty
start and end years without adding historical records. The m2 and m3 cases
also verify the detail-card layer. For the implemented desktop overview see
the [matched m1/m12 comparisons](../validation.md#desktop-overview).
