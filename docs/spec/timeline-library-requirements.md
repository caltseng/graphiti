# Time-aware relationship timeline requirements

The public `calendarTicks` helper must reject out-of-range UTC day offsets with a
`RangeError` and terminate for valid boundary dates. See the
[date-axis contract](../architecture/README.md#browser-timeline).

**Status:** requirements baseline for staged Graphiti implementation. The
[pure timeline](../architecture/README.md#pure-timeline) supplies geometry,
semantic groups and viewport transforms; this is not browser acceptance.
P0 denotes MVP scope;
P1 denotes follow-on scope. Open choices remain recommendations until resolved
and documented with the relevant implementation. The
[UI guidance](../design/ui-guidance.md) applies to every requirement here and
overrides conflicting presentation text, which is marked superseded.

The requirements and acceptance IDs build on
[ChurchTree's timeline library RFC](https://github.com/caltseng/churchtree/blob/5befa67adf1a3b43a6ffad97dea3eed372a644d2/docs/spec/timeline-library-requirements.md).

## Proposition and boundaries

Build a domain-neutral **time-aware relationship graph**: truthful chronology,
readable density, branching and merging, and navigation that preserves context.
Readers should discover connections across centuries without confusing visual
grouping with ancestry or uncertainty with duration.

ChurchTree/Main Branch is a case study, not Graphiti's data model or a universal
product survey. Organizational histories, scientific developments and other dated
chronologies must not require church-specific vocabulary. Graphiti's generic
graph model and component contracts must not require timeline-only fields.
Timeline is the first implementation. [Hierarchical pie/donut](pie-component-requirements.md)
and the [relationship network](network-component-requirements.md) have independent
contracts, not modeled as timeline data.

Keep the model, layout, routing, semantic zoom, viewport interaction and
rendering in Graphiti. Do not base them on third-party visualization libraries
(including D3, Cytoscape, React Flow, vis-timeline, dagre/ELK). Native browser
SVG/DOM/Canvas APIs and ordinary build/type-check/test tooling are acceptable.
Keep dependencies minimal; justify any runtime dependency outside this core.

Non-goals are Gantt scheduling, task/dependency editing, resource allocation,
historical ingestion or scraping, a CMS, hosted accounts, and automated claims of
historical truth or causation. Do not introduce speculative plugin frameworks
or unused engines.

## Case-study observations and evidence

These observations describe ChurchTree at the linked revision. Graphiti's
requirements below extend that behavior.

| Evidence | Observed behavior or constraint |
| --- | --- |
| [Product specification](https://github.com/caltseng/churchtree/blob/63801cfa1944071b280a14553accefe76ab230ca/docs/spec/product-spec.md), Current experience; [user scenarios](https://github.com/caltseng/churchtree/blob/63801cfa1944071b280a14553accefe76ab230ca/docs/user-scenarios.md), GRAPH-02, TIME-01 through TIME-03 | Proportional vertical/horizontal views coexist with nonproportional Compact lineage; readers need splits, mergers, meaningful clusters and retained date context. Scenarios express expectations, not certification. |
| [Data model](https://github.com/caltseng/churchtree/blob/63801cfa1944071b280a14553accefe76ab230ca/docs/architecture/data-model.md), Semantics | Multiple parents/children, dated edges, influence distinct from parentage, precise citation locators and active/ended/unknown distinctions. Canonical denomination nodes currently require integer start years. |
| [Temporal model](https://github.com/caltseng/churchtree/blob/63801cfa1944071b280a14553accefe76ab230ca/shared/timeline-model.js), `cluster`, `connections`, `branchLanes`, `timelineLanes` | Screen-space distance and partitions drive grouping; relationships aggregate between groups. Same-cluster edges are skipped. Church family ordering and special IDs remain embedded. |
| [Vertical renderer](https://github.com/caltseng/churchtree/blob/63801cfa1944071b280a14553accefe76ab230ca/shared/timeline.js), `draw`, `fit`, returned controls; [horizontal renderer](https://github.com/caltseng/churchtree/blob/63801cfa1944071b280a14553accefe76ab230ca/shared/horizontal-timeline.js), `draw`, `domain`, `zoom`, `fit` | Linear time scales, interval presentation hooks, fixed clustering gaps of 54/225 pixels, callbacks and snapshot/reveal/destroy controls. These are not rendered-bound collision guarantees; SVG IDs and horizontal state are not instance-isolated. |
| [Explorer](https://github.com/caltseng/churchtree/blob/63801cfa1944071b280a14553accefe76ab230ca/shared/explorer.js), `renderTimeline`, `changeOrientation`, `showEdge`; temporal model `touch` | Domain snapshots bridge orientation changes; groups expose member selection; edge details and touch rebasing/suppression are interaction precedents. Browser globals and page-owned controls are application coupling. |
| [Historical dates](https://github.com/caltseng/churchtree/blob/63801cfa1944071b280a14553accefe76ab230ca/shared/historical-dates.js), `period`, `bounds`, `label`; [country controller](https://github.com/caltseng/churchtree/blob/63801cfa1944071b280a14553accefe76ab230ca/country-history/controller.js), mapping, `filtered`, `presentation` | Country timelines adapt year/month/day dates, duration/uncertain/unknown kinds, custom category lanes and unplaced records. Fractional-year coordinates do not establish an arbitrary-calendar elapsed-time contract. |
| [Model tests](https://github.com/caltseng/churchtree/blob/63801cfa1944071b280a14553accefe76ab230ca/scripts/test-timeline-model.cjs); [country date tests](https://github.com/caltseng/churchtree/blob/63801cfa1944071b280a14553accefe76ab230ca/country-history/test-data.cjs), first test | Existing assertions cover membership conservation, same-date grouping, aggregation, branching, calendar validation and unknown bounds; they are narrower than the proposed library release bar. |

The previously discussed ChurchTree `docs/second-historical-timeline.md` is absent
at that revision. Its future participants/cross-links are not evidence of shipped
support. Current country code, not that missing guide or older bucket/force-layout
descriptions, informed the source RFC.

## MVP requirements

The [browser timeline architecture](../architecture/README.md#browser-timeline)
describes the implemented interactions, focused Chromium scenarios and remaining
evidence gaps. The acceptance criteria below remain the product target.

Each P0 item has observable acceptance obligations. Evidence references name the
case-study observations above, not dependencies on their implementations.

### P0-01: Domain-neutral records and relationships

Accept stable IDs for entities, point events, lifespan intervals, groups/lanes and
typed directed relationships. Permit multiple parents and children; relationship
dates are independent of foundation dates. Category membership is not ancestry.
Separate structural lineage from influence/cross-links so the latter cannot alter
structural layout. Preserve arbitrary host metadata through typed adapters or
accessors, including citation locators. Keep generic graph records separate from
optional temporal descriptions.

The [selected-lineage trace](motion-requirements.md#m2-trace-behavior) follows
structural ancestry. A tentative link can be shown without turning it into
a structural predecessor or successor.

**Accept when:** a continuing parent can split, several predecessors can merge,
and foundation, relationship, ending and origin-context dates remain distinct
through updates and selection. Unknown endings never imply ongoing existence.
Detail cards distinguish ongoing (`→`) from unknown ends (`– ?`) in their
visible date captions. The key explains the symbols; accessible names,
tooltips, inspector details and story text retain full descriptions.
Evidence: data-model semantics and country `presentation`.

### P0-02: Honest temporal semantics

See the implemented [calendar and boundary contract](../architecture/README.md#calendar-and-boundary-semantics)
for accepted date syntax, day bounds and anchor rules. Rendering acceptance
remains separate from normalization.

Both orientations must use proportional elapsed time over a documented supported
calendar range. Distinguish an actual interval, an uncertain placement window,
partial precision and an approximate date; one ambiguous start/end pair is
insufficient. Support year/month/day precision with explicit calendar, boundary
inclusivity and date interpretation, independent of the viewer's timezone.
Preserve original date values and qualifications.

**Accept when:** equal elapsed spans have equal distances in either orientation;
At every zoom in both orientations, each card starts within 2 px of its date;
clusters start at the earliest member. Measure wrapped cards across the complete lane.
Only collisions at the current scale and lane width create clusters; only split when
members fit at their own dates. A closed group uses one named band; it does not draw
individual member lifespans or mark an imprecise group start as exact. Drag and glide
translate cards, tracks, routes, labels and
markers together. Only the axis and lane headings stay fixed. Earlier lifespans enter
from the edge with names attached to their own line, not docked in chrome. Settling
never reallocates rows or moves surviving marks more than 2 px.
Long-running and short actual durations coexist with truthful proportional
lengths. Short items remain accessible through separate hit targets, leaders or
list access without inflating their temporal duration. Lifespan, ongoing/unknown
end and uncertainty are visually and accessibly distinct. Undated records remain
reachable in an unplaced/list view, never assigned fake years. Unsupported dates
produce diagnostics. Evidence: renderer scales and historical-date helpers; their
present limits are not the library contract.

### P0-03: Relationship-aware, repeatable layout

Show splits diverging and mergers converging from every represented parent;
a split does not terminate its parent. Separate caller-ordered category tracks
from topology-driven branch lanes. Produce deterministic layout for identical
inputs/options and minimize unnecessary movement during zoom/filtering.

**Accept when:** edges retain inspectable identities and route around labels;
influence is distinguishable from continuation without color alone. At Fit and
detail, including 320px phone layouts, each split and merger identifies the
originating record by name close to its junction without covering cards or
requiring hover, including at a visible time boundary. Long names wrap if
needed. Merger inputs stay distinct even if they share a grouped rail. When
a lane is clipped, the visible endpoint names the hidden one within the
visible window. Hiding an intermediate ancestor either
omits its path explicitly or shows labeled collapsed context retaining original
relationships, never a falsely direct relationship.
Evidence: `branchLanes`, `timelineLanes` and GRAPH-02; routing/filtering guarantees
are generalization requirements.

### P0-04: Semantic zoom without data loss

Base collision decisions on screen-space rendered bounds, including actual fonts
and wrapping, rather than fixed year buckets. Group only compatible
lanes/partitions. Allow host-provided meaningful titles; expose counts and actual
date ranges. A cluster is a presentation object, never a domain entity.
**Name the era, not the lane.** In 2D, 3D and previews, prefer exact curated
membership, then the first `presentationData.eras` span in the same lane
containing every start (inclusive at the end's precision). If a cluster
straddles eras without a containing span, use host `groupTitle` for
   the members; otherwise use names that fit, a shared stem, or significant member names.
   Count and span are secondary. Reject bare counts, lane names and lane-plus-count labels.
   Owner: “Even "Germany - 9 bodies" isn't meaningful because it's in the germany swimlane so it's obvoius. It should actulaly be a meaningful representation of the era if possible.”

**Accept when:** every in-scope member appears exactly once, every member remains
inspectable even at maximum zoom, and aggregate connections retain types, counts
and original IDs. A host-designated milestone record, or the earliest record of a
milestone era, keeps its own card (or a cluster it starts) at its true date on
another card track of its lane instead of joining an earlier card; earlier
members keep their own start and name. At fit, non-milestone cards share one
track per lane. Zoom allocates additional tracks when their measured footprints
fit across the lane, including for co-dated cards. Wrap card names without
ellipses and keep every date qualifier intact. On the initial vertical fit, expose an in-window designated
milestone using cross-axis scrolling when wrapping and narrowing cannot bring it
fully into view. Internal edges remain accessible through details even when not
drawn. Expansion preserves dates and membership; repeated small threshold
crossings do not cause distracting flicker. Geometry, hysteresis and the exact
deterministic algorithm remain implementation decisions.
Evidence: `cluster`, `connections` and model tests; internal-edge access is a gap.

### P0-05: Context-preserving viewport and state

Vertical/horizontal views share data, filters, selection and semantics. Preserve
the visible time domain, not raw zoom factor, across orientation, resize and
host detail-panel changes, subject to reported limits. Provide pan, zoom, fit,
reset and reveal-by-ID; reject invalid ranges explicitly.

**Accept when:** pointer/pinch zoom preserves its temporal and lane anchors
within 2 CSS px when the domain and scroll bounds permit it; callbacks
report the actual resulting domain. State serialization has a documented stable
schema for host history/deep links. Dataset updates follow documented clamp/reset
rules and report selection invalidation instead of inheriting stale globals.
An explicit time-window mount keeps its cross-scroll origin if an in-window card,
event label or context label is already visible. Otherwise it may reveal a lane
with a true start in the window, without hiding visible annotations. At narrow
vertical years layouts, favor an alignment that fully fits an in-window card and
keeps starts visible over nearby time pans without further cross-scroll.
The host, not the library, owns routing.
Evidence: explorer `changeOrientation`, renderer controls and horizontal state.

### P0-06: Predictable input

Support mouse/trackpad, relevant native scrolling, primary-button click-and-drag
pan, one-finger pan, two-finger pinch and finger-transition/cancellation rebasing.
Adding or lifting a contact must preserve scale until the pinch separation changes,
including when touch samples arrive before the next paint.
Zoom around the pointer or pinch midpoint on both axes, and around the plot
center for keyboard and button zoom. Wheel and pinch must not snap away from
that anchor at idle. Expose keyboard and button-operable earlier/later, zoom and fit actions.
Distinguish activation from gestures.

**Accept when:** a primary-button drag starting anywhere in the plot, including
on cards, labels and group labels, pans in both orientations. Pressing a mark
does not activate it until release with less than 5 CSS pixels of movement;
crossing that threshold makes the gesture a drag rather than an activation.
Dismiss hover previews at pan start and keep them closed until the pointer
moves onto a target after release. A card that layout or scrolling moves under
a resting cursor does not replace the focused card's preview until the pointer
moves. Leaving both target and preview closes
hover without changing click, tap or keyboard activation (scenario N).
While a drag or glide moves the view, the chart stays fully drawn and its range
label, ticks and paused playback date follow the view (P0-11 content continuity,
scenario N).
Cancellation/release ends the drag cleanly. Pinch reversal, finger addition/removal
and cancellation never cause an uncommanded jump or accidental detail activation.
Intercept gestures only within the component; browser zoom and page navigation
remain available outside it. Respect reduced motion.
Evidence: `touch`, renderer zoom handlers, MOBILE-03 and GRAPH-04.

### P0-07: Accessible reading and focus

All records, relationships and evidence affordances must be reachable without
dragging, hovering, color discrimination or precise pointing. Supply a
host-composable list/table contract covering culled, clustered and undated data.
Announce dates, uncertainty and group counts meaningfully.

**Accept when:** keyboard users reveal/select nodes, edges and groups and return
from details with sensible focus. Reflow/reclustering never silently loses focus:
retain the target or announce and focus its replacement. Controls have accessible
names, visible focus, sufficient contrast and logical order. Target WCAG 2.2 AA;
neither this document nor emulation constitutes conformance certification.
Evidence: user scenarios and country text-view precedent.

### P0-08: Responsive, composable presentation

Prioritize the graph at 320px portrait and short landscape while supporting
desktop split resizing. Render one continuous chart with one shared time axis.
Fit the visible time span inside the viewport after borders and native scrollbar
space. Only pan and zoom change time. Show one native scrollbar for overflowing
lanes (down for horizontal time, sideways for vertical time), none when lanes fit.
Never nest vertical scrolling around the chart. Keep lane titles pinned clear of
cards. A definite-height host must fit the header row and frame at rest even with
`overflow: auto`, and the frame takes the remaining height. Render nothing below
the frame other than the lane scrollbar: no footer. The header row holds the
range and zoom controls plus a compact **Play** button (when playback is
enabled) and one **Key and lists** button. On desktop its buttons are about 32 px
tall in one row; coarse pointers keep 44 px hit areas through an invisible target
extension rather than larger buttons. The mount shows one range label and no
instructional sentences; usage help lives in the Key and lists panel. Key and lists opens one panel (a
popover anchored to the button on desktop, a bottom sheet on phones, or the
`relationshipListHost` element) containing the timeline key, the playback steps
when playback is enabled, and one merged list of entries and relationships. The
panel never scrolls the page or the chart, and Escape or the button closes it and
returns focus to the button. Hosts can hide either button through
`headerButtons`; a hidden Key and lists button stays in the keyboard order and
appears on focus. Give the merged list a visible title and date span, one
chronological column of dated entries and date–subject–phrase–object sentences,
a separate group for undated or unverified records, counts covering the full
model and an **On screen now** filter with the count drawn at the current zoom
and lane position. In the named calendar, count visible record rails and
relationship wires in either orientation. Refresh an open list when the chart
scrolls or its data changes; keep a surviving focused row until focus leaves it,
and return focus to the filter if that row is removed. Label actions that reveal
offscreen endpoints. List activation selects and reveals on the plot by moving
the chart, not the host or page.
The reveal settles before presenting details; closing details and returning focus
must preserve that range.
Wheel zoom works anywhere over the plot, including parts a narrow drawing leaves bare.
Pointer, touch and keyboard selection retain focus and highlighting on the
activated chart control and announce the selection politely. Show built-in
details beside the mark or in a phone bottom sheet, without moving either
scroll position. While the floating Key and lists panel is open, details never
cover its controls: on desktop they sit beside the panel, and on phones the
lists sheet shortens so the details sheet stacks above it. Document an explicit
key to enter details and return focus to
the selected control on close. Let hosts opt out of the inspector without
opting out of selection, highlighting, announcements or callbacks.
A host filter may narrow the visible lane set. Wrap/truncate labels
without losing reachable full accessible text.
Use semantic theme tokens and non-color relationship cues.

> **Superseded in part by the [UI guidance](../design/ui-guidance.md)
> (rules 3, 4 and 14):** the key or legend, playback and relationship index
> open behind compact buttons in the chart header row instead of resting in
> the height budget below the plot, and lanes filter by clicking a lane title
> (with a visible way out), not through a picker row.

**Accept when:** host-composed compact controls and details remain keyboard/touch
usable in both orientations at narrow and desktop sizes. The library imposes no
site header or router. Default text rendering is DOM-safe; custom renderers have
explicit escaping/trusted-content responsibilities. Evidence: MOBILE-04,
DESKTOP-01 and renderer label/presentation hooks. Scenario J adds a pinned
calendar axis, host-supplied accessible lane titles and an opt-in compact density.
No calendar level or orientation renders a lane picker row. Lane title buttons
have visible hover and focus states and focus one lane without changing the
domain, zoom or an in-lane selection. Focused columns use the freed width;
relationships to hidden lanes keep named endpoint stubs. In both orientations,
the plot, axis and annotation layout drop context periods and events owned by
another lane (their `lane` field); unowned ones stay as shared context. Key and
lists then lists only the focused lane's entries and relationships touching it,
still naming cross-lane endpoints. The header's
**Showing [lane] only** chip, Escape (after any open details or preview), or
activating the title again restores all lanes, periods, events, the full list
and the previous lane scroll.
Focus and exit use M4 data-change motion only when enabled and not reduced.

### P0-09: Integration and lifecycle contract

Publish a typed public contract for data adapters, node/group/edge selection and
view-change callbacks, plus fit/reveal/state/update/destroy operations. Support
static applications without a backend, login, required CDN or telemetry.

**Accept when:** two instances mount, resize, update and destroy independently;
listeners, observers and owned DOM are cleaned up, IDs do not collide, and no
shared mutable globals leak state. Hosts own editorial content, search, sourcing
and routing; metadata survives round-trips and supports accessible evidence/detail
affordances. Evidence: renderer contracts and their global-state limits.
The version 1 view optionally serializes `focusedLane` through `initialView`,
`getView`, `setView` and `onViewChange`; absent or removed lane IDs restore the
unfocused view. Hosts can opt out with `laneFocus: false`.
The 2D mount supports [exact saved-range restoration](../architecture/README.md#restoring-a-saved-timeline-range)
at either model boundary, without changing default framing or navigation limits.

### P0-10: Diagnostics and total states

Report duplicate IDs, dangling endpoints, invalid ranges, unsupported dates and
structural invalidity with offending IDs/fields. Document a structural-cycle
policy separately from permitted nonstructural cycles. Never silently discard
records or infer causation from temporal proximity.

**Accept when:** malformed input has actionable errors and documented atomic
update behavior; empty, filtered-empty and all-undated inputs produce usable
navigation/reading states. Unsupported structures are explained, not partially
rendered as success. Evidence: data validation, historical-date errors and
renderers' no-dated states.

### P0-11: Measured reliability and scale

Dense vertical Overview, Decades and Months views may keep distant marks out of
the render tree or layout. A lifespan spanning the window remains visible even
if both endpoints are outside it. Panning and scrolling reveal the same dated rails, cards and
routes without changing their geometry, accessible names or selection.

Provide deterministic fixtures and invariant tests for chronology, membership,
relationship identity and state, plus real browser interaction coverage.
Use viewport culling and efficient hit testing without removing list/keyboard
access; implementation strategy remains open.

**Accept when:** the production-scale fixture (at least the published Church
History lane, record, relationship and event counts and date span) passes
Scenario N at 1440x900 on the hosted Chromium runner in both orientations.

| Phase | Regression gate |
| --- | --- |
| Initial render | No main-thread task over 300 ms |
| Pan gesture | No main-thread task over 50 ms; p95 frame interval under 20 ms |
| Pan release (settle layout) | No main-thread task over 150 ms, as for a zoom step; with glide (M8), no task over 50 ms from release to the settled layout |
| Button, wheel and pinch zoom steps | First updated paint within 100 ms; no main-thread task over 150 ms |
| Calendar level change | First updated level paint within 250 ms |

The [click-zoom long-task regression](../validation.md#phone-calendar-click-zoom)
also requires no main-thread task of 50 ms or more during the first click zoom
from the fitted vertical calendar at 390x844 and at 1280x720 at 1.5x scale,
or when a second click lands before the first renders, including deferred relationship drawing.
The same holds for a click and then a Ctrl+wheel notch over the plot background at 1440x900 and 390x844.

The [10,000-record scale benchmark](../validation.md#timeline-scale-benchmark)
separately gates the click-to-axis-and-plot repaint time per vertical zoom level
on hosted Chromium. It does not replace the click-zoom long-task check.

**Content continuity while panning (Scenario N).** Preserve P0-02 geometry in the
moving and settled frames. A continuation name travels with its line; when it leaves
the visible slice another name on the same line takes over without pinning a card.
At all plot widths, place continuation names outside the sticky lane title boxes.
The range, ticks and paused playback date follow the view live. Settle within 100 ms
after glide. Keep the pan gate above; never restyle every mark per frame.
Publish timings,
hardware/runner context, browser, viewport, fixture counts and density in
[integrated validation](../validation.md). These are regression gates for that
recorded environment, not universal capacity or latency guarantees.
The [compact vertical phone comparison](../validation.md#compact-vertical-phone-layout)
isolates browser layout work without changing these gates.

The 1,000- and 10,000-record stress fixtures add dense date clusters, deep
chains and branches to the production fixture. Load either in the gallery
without splitting the chart. Run the [scale benchmark](../validation.md#timeline-scale-benchmark)
on hosted Chromium at each zoom level in both orientations. Record first
render, drag frame timing and zoom paint; ineffective interactions fail the
check, but stress-tier latency is report-only.

### P0-12: Readable at every zoom

The optional named-lineage calendar uses named rows horizontally and named
columns vertically. At fit it shows one track per tradition with dated era
bands and curated cross-tradition landmarks. Focusing or zooming reveals eras
and then members, without omitting members of the open tradition. A host may
instead reveal members grouped by era. Names wrap in fixed header chrome
alongside compact dates and an optional lineage note naming its counterpart
or, for a merger successor, every named predecessor in one complete phrase.
Stacked vertical church buttons fit their visible content with a minimum
44 px hit area. The shared time axis starts below the tallest header. A
visually hidden lineage note remains available as an accessible description.
Ongoing traditions and members use `1831–now`, not the current domain's end.
Neither orientation splits words or truncates names or notes. An era caption
shows the full name in the band when it fits, or wraps it in nearby free space
with a leader to that band, without crossing a connector. In full-name mode,
narrow horizontal plots use the available dated width rather than reserving
extra space for captions that have an open half-row. Only eras with no
safe visible placement fall back to the band tooltip and
the header's Key and lists control. Opening a tradition fits its own extent;
opening an era fits its own dates with no more than 15% added span. Earlier lifespans still active
in that view enter from its edge and retain their header names. The time gutter
is outside the lane scrollport, so it cannot obscure pinned headers. True-date
connectors explain starts, splits and mergers; influence is dashed. The previous
tooltip-only relationship wording is superseded: each displayed connector
also paints supplied relationship wording and named destination context
beside its visible segment, even when an endpoint or its geometric midpoint is
offscreen. Captions wrap without shrinking the type, prefer host short names,
retain selected contrast, and follow the visible segment on scroll, pan, zoom
and resize in both orientations. Include the source name unless its complete
readable header is visible. Captions cannot overlap each other or be cut by a
later connector; selected incident captions take priority over additional
captions when space is saturated. Search nearby placements with a bounded budget
so dense lane scrolling does not stall; additional captions may yield when no
slot is found within that budget. The complete recorded relationship remains in
the accessible list/details. Generated named-lineage merger wording must retain
uncertainty in the caption, connector title, details and list.
Tradition trunk bodies activate the same drill as
their accessible headers; focused era bodies open members. A stationary mouse
click or tap must activate, while crossing the drag threshold must pan without
drilling (P0-05). Selecting a member reports the selection without moving
the camera. See the [named-lineage design](../design/timeline-named-lineage.md).

The [calendar level framework](../architecture/timeline-levels.md) defines
visible-span thresholds, hysteresis, and the light/dark token and key
contracts, including host-supplied month events and context periods. Its
fallback calendar does not claim the complete zoom ladder.

Host-supplied citations in event and record details, previews and lists end
the supported line as consecutive, named native links (`[3][8]`), not a
separate `Source:` line. Each link has a visible keyboard focus indicator
and names the source. Full event credits remain visible with or without a
link. See [UI guidance rule 5b](../design/ui-guidance.md).

The calendar timeline must be understandable without opening details, at the default fit
and when zoomed in, in both orientations. This adds obligations; it does not relax P0-02
(proportional time, unmoved anchors) or P0-04 (exact membership).

1. **A group summarizes its members.** **Name the era, not the lane.** Use an exact curated era or host `groupTitle` for
   the members; otherwise use names that fit, a shared stem, or significant member names.
   Count and span are secondary. Reject bare counts, lane names and lane-plus-count labels.
   Owner: “Even "Germany - 9 bodies" isn't meaningful because it's in the germany swimlane so it's obvoius. It should actulaly be a meaningful representation of the era if possible.”
   - Every group provides an in-place preview of member names and dates on hover, keyboard
     focus and tap, without navigating away or changing the view. Activating a member in the
     preview selects or reveals it. Offer separate actions to open the group in place or zoom
     to its dates. Hover is not required.
   - The summary describes membership only; it must not imply that members are related to
     each other or that category membership is ancestry.
2. **Cluster at collisions.** Keep P0-02 geometry. Show one band carrying the era name
   while the group is closed; when zoom separates the cards, show the individual named
   lifespans.
   Let readers inspect any lifespan name, dates and details action with a pointer,
   touch or keyboard. Show which card and line belong together and persist that
   indication for the selection.
3. **No avoidable truncation.** Wrap names to a second line before shortening. Never truncate dates. Show `1814–1846`,
   `1935–now`, `1517–?` or `1054`; at months use at most abbreviated month and year.
   Speak ranges and endings in accessible names, e.g. “1935 to present”.
   Wrap vertical lane headings between words and narrow cards on all tracks, down to
   the 72 px floor, before relying on cross-axis overflow.
4. **Entries read as name plus dates.** Distinguish uncertainty in text, not color alone.
5. **Relationship meaning is visible, including for combined routes.**
   - In an upright detail calendar a marker names the source, relationship, target and recorded
     date. The short type (`edgeTypeLabel`, e.g. `split`) does not replace a host-supplied
     relationship phrase. Move a sentence to overflow rather than clipping or reducing it to
     `Link`, `N links`, `↗` or a bare number.
   - A combined route uses a host summary when supplied (an edge-group summary option
     receiving the member relationships). Otherwise derive a summary naming the shared
     endpoint, relationship types and other endpoints while they fit (`Nazi Germany split into
     American, British, French and Soviet occupation zones, 1945`), or name the most significant
     relationship plus the remainder (`Nazi Germany → American occupation zone + 3 more splits`).
     For mixed types, list each type (e.g. `2 mergers, 1 succession`) as part of the summary.
     Show the date or date range. A type and count alone, such as `4 × split`, fails.
   - Every combined route provides an in-place preview listing each relationship's source,
     phrase, target and date on hover, keyboard focus and tap, without navigating away or
     changing the view. Activating a relationship in the preview selects it. Hover is not
     required. Provide actions to list all distinct endpoints and copy the original
     relationships as text. Both group and route previews use a bottom sheet on narrow
     phones, support keyboard row navigation, and return focus to the trigger on Escape.
   - Selecting or focusing an entry shows each incident relationship with both endpoint names,
     the phrase and the date.
6. **Endpoints stay identifiable.** When an endpoint is outside the visible domain or inside
   a group, keep the full route in world space and expose its named From/To reveal action
   in the fixed relationship list. For another scrolled lane use a labeled continuation stub
   (`from French Third Republic`). Keyboard activation reveals the endpoint. Crossings and true
   junctions are visually distinct. At every visible day- or year-precision split or merger, name each
   predecessor beside its junction or on a short leader. In dense views keep the name ahead of
   optional captions and tips without covering cards or other labels; wrap, use a host short name,
   or truncate only when necessary, keeping the full name accessible. If a phone cannot fit a
   tappable From button, show a plain predecessor name with a short leader and keep reveal
   actions in Key and lists. In dense phone calendar and ancestry views, keep overlapping
   year-precision split parents and merger inputs on visibly separate rails even when their
   cards group. At phone Fit, draw same-lane structural year junctions in the supplied
   graph even when they are not curated headlines; keep the headline badges curated.
   In short landscape plots, spend spare year-rail spacing before clipping curated
   exact-day routes that would otherwise fit.
   Verify portrait at 320 and 390 CSS px and landscape at 844 CSS px.
   Preserve year-precision uncertainty; never invent an exact day.
7. **A visible key.** Every encoding in use (line styles, bar styles/colors, arrowheads,
   group styling, uncertainty bands) appears in a compact key attached to the plot.
   Use no encoding that is not in the key; minimize the number of encodings.
8. **One continuous plot.** Show every lane on one shared time axis unless narrowed by
   a host or reader lane filter. Never stack separate lane or event panels or repeat
   the axis. Only overflowing lanes scroll, with pinned lane titles clear of cards
   and a pinned date axis. Apply P0-08's one-scrollbar and definite-height rules
   at every zoom level, including phones and the Key and lists panel.
9. **Upright text.** Entry names in vertical orientation remain horizontal by default; rotated
   labels are an explicit opt-in.
10. **Read through a zoom transition.** Keep true date anchors and selection fixed in the
    latest projection while era, card, container and relationship treatments change. Apply the
    [motion spec](../design/timeline-zoom-design.md#transitions-between-levels), including
    both directions of hysteresis, continuous wheel and pinch input, reduced-motion crossfades
    and focus transfer to the named group when a member folds.

**Accept when:** Scenarios L and M pass in Chromium at 1440x900 and 390x844 in both
orientations, and a reviewer can answer the Scenario L questions from screenshots alone, and
the implementation matches the checked-in zoom-level mocks in the
[timeline zoom design](../design/timeline-zoom-design.md), with deviations stated.

## Follow-on scope and open decisions

**P1-01:** Offer explicitly labeled nonproportional compact lineage if demand
justifies it; never substitute it silently for proportional time.
**P1-02:** Consider finer-than-day precision, BCE/year-zero conventions and
additional calendars only through explicit semantics and compatibility tests,
not inferred support. Axis display already labels years at or before astronomical
year 0 as BCE; accepted input dates remain 0001-9999.
**P1-03:** Add framework-specific adapters or advanced layouts after the core
contract stabilizes; none is necessary for MVP.

Use a framework-neutral typed core separating temporal normalization, topology,
clustering and state from browser rendering and host composition. Exact algorithms
and SVG versus Canvas remain open within the from-scratch constraint; the source
RFC's undecided D3 option is superseded by that explicit constraint.
Before implementing affected behavior, resolve and document calendar/range,
structural-cycle policy, temporal boundaries, serialization versioning and
rendering technology. Recommend one documented date interpretation and
deterministic ordering by default; do not silently guess when inputs need another.

## Acceptance scenario matrix

Run graph scenarios in both orientations unless inherently nonvisual.

| Scenario | Required outcome | Requirement IDs |
| --- | --- | --- |
| A: Split and merge | At Fit and detail, name the source beside each junction. Parent splits into two and continues; multi-predecessor merger shows separate named inputs and invents no ending. | P0-01, 03 |
| B: Thirty same-date entries | All remain inspectable; no fabricated offsets to temporal anchors. | P0-02, 04, 07 |
| C: Sparse centuries, dense recent period | Named clusters split only at true dates when footprints fit. Preserve member identity, search and selection through zoom. | P0-02, 04, 11 |
| D: Zoom, rotate, resize, toggle details | Actual visible domain and selection persist within documented limits; pointer zoom retains its anchor. | P0-05, 08 |
| E: Reverse/cancel pinch, change fingers; mouse drag | No jump/accidental selection; outside browser zoom remains available. Primary-button drag from the plot or its controls pans both orientations without release activation; cancellation ends cleanly. | P0-06 |
| F: Lifespan, uncertainty, unknown dates | Distinct meanings/announcements; undated items stay listed. Long and short actual durations retain proportional lengths; short items stay accessible without duration inflation. Ongoing and unknown endings remain distinct. | P0-01, 02, 07, 10 |
| G: Narrow keyboard-only exploration | Node/edge/group reveal and detail focus return work at 320px. | P0-07, 08 |
| H: Two independent instances | Updating/destroying one leaves the other functional and unchanged. | P0-09 |
| I: Filter out intermediates | No invented direct ancestry; collapsed context remains explicit. | P0-03, 04 |
| J: Dense multi-lane history | Eighteen titled lanes across about a millennium share one chart in compact density. Calendar ticks snap to centuries/decades, the axis stays visible while lanes scroll, labels do not overlap and coarse-pointer targets stay at least 44px. Sixteen titled lanes of about ninety linked lifespans use one 960x700 plot at 1440x900 with internal lane scrolling when needed, compact grouping of overlapping intervals and upright labels by default (rotation is opt-in per P0-12.9); members keep their own dates and endings, titles keep full accessible names, and zooming in expands the groups. | P0-07, 08, 10, 12 |
| K: Relationship-first exploration | In the opt-in presentation, find a named dated or undated entry and explore explicitly directed incident edges without interpreting geometric distance or crossings. Retain all original edge identities, endpoint names, date qualifiers, selection, and the calendar domain when switching presentations. | P0-04, 07, 08, 10 |
| L: Readable proportional calendar | Summarize group members and combined relationship routes, with in-place previews reachable without hover. At desktop and narrow widths, fit labels in either orientation, mark crossings and continuations beyond visible dates or lanes, and provide keyboard-accessible fallback for badges that cannot fit. Keep dated anchors, group membership and original directed edges. Meet the WWII succession criteria below. | P0-02, 03, 04, 07, 08, 10, 12 |
| M: Dense dated events | Distinguish concurrent campaigns and nearby point events at fit and in the final months of WWII. | P0-02, 04, 12 |
| N: Production-scale exploration | At 1440x900 on hosted Chromium, explore the scale fixture in both orientations: scroll its lanes under a pinned date axis, drag from cards and labels, zoom through all four levels with button, wheel and pinch coverage, select without dragging, and open an in-place preview. Meet P0-11. Content continuity: at overview, decades and years check all start edges within 2 px. Sample 600 and 1,200 px drags through hold, glide and settle; require rigid translation, no docking or overlap, no pop-in except at viewport crossings, live range, settle within 100 ms and drift at most 2 px. With classic scrollbars at 1280x720, 1440x900, 1920x1080 and 1227x870 (1.5 device scale), verify both orientations in a definite-height auto-overflow host: only lanes scroll, no time or host overflow, no title/card overlap before or after scrolling. Exercise the external dated list and compact fallback. | P0-02, 04, 06, 07, 08, 11, 12 |

For L and M use the [gallery fixtures](../../demo/ww2-fixtures.mjs) in compact
calendar mode. Verify the complete member set exactly once, including records whose
true positions are outside the camera. Apply unqualified rows at both viewport sizes.

### Scenario L: Real-history succession, zoomed out and in (WWII states)

Fixture: the WWII states/governments dataset (real public dates, sourced notes, alternative
dates recorded, no copied dataset or prose).

| View | Required outcome |
| --- | --- |
| Fit 1861-1990, 1440x900 | All 10 lanes reachable without nested scroll. No count-only `N entries`, `Link`, `↗` or bare-number marker. Combined relationship markers summarize their endpoints and types and preview every relationship. Each collision cluster names its era or members and previews all dated members. |
| Fit, 390x844 | The same proportional calendar, with scrolling across lanes only. Named eras retain their exact dated members on tap; parallel bodies are visually muted and identified by role. List controls follow reading order, coarse-pointer targets are at least 44×44 CSS pixels, and the page does not overflow horizontally. |
| 1936-1950 | Every separate footprint gets a card. Overlapping starts share an era card. Relationship markers show phrases or types. |
| 1943-1946 | Split clusters as soon as their members fit at their dates; no truncated label with sufficient free run. |
| Apr-Oct 1945 and maximum zoom (5 June 1945) | The four occupation zones share a start and stay clustered. Preview all four by name; `Nazi Germany occupied as American occupation zone` (or equivalent) is visible or one action away. |

A reviewer must answer from the canvas, without the details panel:

- What did Nazi Germany become in June 1945?
- Which two bodies merged into the French Committee of National Liberation in 1943?
- What did the German Democratic Republic accede to, and when?
- Which government did Polish exile politicians join in June 1945?

### Scenario M: Dense dated events (WWII campaigns)

Fixture: 23 day-precision events and campaigns in 5 theater lanes, 1939-1945.

| View | Required outcome |
| --- | --- |
| Fit, 1440x900 | All 23 events represented at their dates in five lanes. Each collision cluster summarizes its members; no truncated label with sufficient free run. |
| Apr 1944-Sep 1945 | Name each event that fits independently. Keep VE Day, Potsdam Conference and Japanese surrender selectable even when clustered. |

## MVP release bar

Release only after every P0 criterion and A-M fixture passes, including desktop,
320px portrait and short-landscape browser checks, keyboard/focus review,
reduced-motion checks and real touch/assistive-technology evaluation with
limitations recorded. Establish measured supported scale and public budgets;
publish benchmark results rather than unsupported performance claims.

Target an installable package, a [documented license](../../LICENSE),
typed/versioned API and compatibility policy, contributor guide, reproducible
tests/examples, and two examples: church lineage and a non-church dated chronology.
Document unsupported cases and migration boundaries. No new dataset, hosted
service or Main Branch renderer migration is a release prerequisite.

## Demonstrable product outcome

Deliver a reusable library plus an attractive locally runnable demo page/gallery,
starting alongside the first functioning browser component. Use curated synthetic
content to show long/short/ongoing intervals, splits/mergers, dense same-date
clusters, semantic zoom and background drag-pan; extend the gallery with pie
drill-down and partial totals. Timeline demos alone may also use self-authored
public historical facts (names, dates, transitions) with source notes and
recorded alternative dates. No personal, contact, message or photo data,
copied datasets, prose or images, or claims of causation.
Keep demo UI/content separate from reusable exports.
Prioritize visual hierarchy, typography, spacing, responsive themes, readable
explanations and accessible contrast. Document real installation, build, run and
interaction controls with implementation; do not invent commands now.
No stock assets, copyrighted datasets, external chart libraries or public hosting
are required. [ChurchTree adoption](../../README.md) is owned by the consumer,
not part of this library's release scope.
