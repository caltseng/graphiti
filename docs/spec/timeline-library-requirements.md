# Time-aware relationship timeline requirements

**Status:** requirements baseline for staged Graphiti implementation. The
[pure timeline](../architecture/README.md#pure-timeline) supplies geometry,
semantic groups and viewport transforms; this is not browser acceptance.
P0 denotes MVP scope;
P1 denotes follow-on scope. Open choices remain recommendations until resolved
and documented with the relevant implementation.

**Provenance:** adapted from the ChurchTree
[timeline library RFC](https://github.com/caltseng/churchtree/blob/5befa67adf1a3b43a6ffad97dea3eed372a644d2/docs/spec/timeline-library-requirements.md),
source document revision `5befa67adf1a3b43a6ffad97dea3eed372a644d2`,
source blob `51701716f678189364f105023983cf7eb269e26b`.
The original RFC was a proposal, not implementation authorization or certification.
Its case-study evidence is pinned separately to ChurchTree revision
`63801cfa1944071b280a14553accefe76ab230ca`. Requirements and acceptance IDs are
preserved below. Graphiti-specific clarifications explicitly extend that baseline.
This standalone contract does not require the reader to inspect ChurchTree code.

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

Build the graph model, temporal normalization/layout, relationship routing,
clustering/semantic zoom, viewport interaction and renderer from scratch. Do not
wrap, fork, copy or base them on existing graph/timeline visualization libraries
(including D3, Cytoscape, React Flow, vis-timeline, dagre/ELK). Native browser
SVG/DOM/Canvas APIs and ordinary build/type-check/test tooling are acceptable.
Keep dependencies minimal; justify any runtime dependency outside this core.
ChurchTree grounding is not authorization to transplant its renderer or algorithms.

Non-goals are Gantt scheduling, task/dependency editing, resource allocation,
historical ingestion or scraping, a CMS, hosted accounts, and automated claims of
historical truth or causation. No ChurchTree migration is required. Do not introduce
speculative plugin frameworks or unused engines.

## Case-study observations and evidence

These are ChurchTree observations, not Graphiti implementation, runtime rules or
claims that every browser scenario was independently exercised. All evidence links
are external and pinned to the original case-study revision. The requirements
below intentionally exceed this observed behavior.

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

**Accept when:** a continuing parent can split, several predecessors can merge,
and foundation, relationship, ending and origin-context dates remain distinct
through updates and selection. Unknown endings never imply ongoing existence.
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
labels may move with leaders but temporal anchors never move to resolve collisions.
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
influence is distinguishable from continuation without color alone. Hiding an
intermediate ancestor either omits its path explicitly or shows labeled collapsed
context retaining original relationships, never a falsely direct relationship.
Evidence: `branchLanes`, `timelineLanes` and GRAPH-02; routing/filtering guarantees
are generalization requirements.

### P0-04: Semantic zoom without data loss

Base collision decisions on screen-space rendered bounds, including actual fonts
and wrapping, rather than fixed year buckets. Group only compatible
lanes/partitions. Allow host-provided meaningful titles; expose counts and actual
date ranges. A cluster is a presentation object, never a domain entity.
Zooming in expands semantic groups; zooming out collapses compatible groups.

**Accept when:** every in-scope member appears exactly once, every member remains
inspectable even at maximum zoom, and aggregate connections retain types, counts
and original IDs. Internal edges remain accessible through details even when not
drawn. Expansion preserves dates and membership; repeated small threshold
crossings do not cause distracting flicker. Geometry, hysteresis and the exact
deterministic algorithm remain implementation decisions.
Evidence: `cluster`, `connections` and model tests; internal-edge access is a gap.

### P0-05: Context-preserving viewport and state

Vertical/horizontal views share data, filters, selection and semantics. Preserve
the visible time domain, not raw zoom factor, across orientation, resize and
host detail-panel changes, subject to reported limits. Provide pan, zoom, fit,
reset and reveal-by-ID; reject invalid ranges explicitly.

**Accept when:** pointer/pinch zoom preserves its temporal anchor; callbacks
report the actual resulting domain. State serialization has a documented stable
schema for host history/deep links. Dataset updates follow documented clamp/reset
rules and report selection invalidation instead of inheriting stale globals.
The host, not the library, owns routing.
Evidence: explorer `changeOrientation`, renderer controls and horizontal state.

### P0-06: Predictable input

Support mouse/trackpad, relevant native scrolling, background mouse click-and-drag
pan, one-finger pan, two-finger pinch and finger-transition/cancellation rebasing.
Expose keyboard and button-operable earlier/later, zoom and fit actions.
Distinguish activation from gestures.

**Accept when:** a primary-button drag beginning on the graph background pans in
both orientations and does not activate a node, edge or group on release.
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
desktop split resizing. Retain date/lane context and prevent unintended page-wide
overflow. Wrap/truncate labels without losing reachable full accessible text.
Use semantic theme tokens and non-color relationship cues.

**Accept when:** host-composed compact controls and details remain keyboard/touch
usable in both orientations at narrow and desktop sizes. The library imposes no
site header or router. Default text rendering is DOM-safe; custom renderers have
explicit escaping/trusted-content responsibilities. Evidence: MOBILE-04,
DESKTOP-01 and renderer label/presentation hooks. Scenario J adds a pinned
calendar axis, host-supplied accessible lane titles and an opt-in compact density.

### P0-09: Integration and lifecycle contract

Publish a typed public contract for data adapters, node/group/edge selection and
view-change callbacks, plus fit/reveal/state/update/destroy operations. Support
static applications without a backend, login, required CDN or telemetry.

**Accept when:** two instances mount, resize, update and destroy independently;
listeners, observers and owned DOM are cleaned up, IDs do not collide, and no
shared mutable globals leak state. Hosts own editorial content, search, sourcing
and routing; metadata survives round-trips and supports accessible evidence/detail
affordances. Evidence: renderer contracts and their global-state limits.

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

Provide deterministic fixtures and invariant tests for chronology, membership,
relationship identity and state, plus real browser interaction coverage.
Use viewport culling and efficient hit testing without removing list/keyboard
access; implementation strategy remains open.

**Accept when:** reproducible benchmarks publish hardware, browser, viewport,
record/edge counts and density for proposed 100/1,000/10,000-record tiers,
including dense, deep and branching graphs. Record first usable render and
frame/input latency. These are proposed workload targets, not observed capacity
or speed promises; guaranteed limits and numeric latency budgets remain open
until measured. Evidence: small model tests motivate stronger coverage.
See [integrated validation](../validation.md) for measured cases and remaining gaps.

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
| A: Split and merge | Parent splits into two and continues; multi-predecessor merger loses no parent or invents an ending. | P0-01, 03 |
| B: Thirty same-date entries | All remain inspectable; no fabricated offsets to temporal anchors. | P0-02, 04, 07 |
| C: Sparse centuries, dense recent period | Zoom in expands and zoom out collapses semantic groups without changing dates or membership. | P0-02, 04, 11 |
| D: Zoom, rotate, resize, toggle details | Actual visible domain and selection persist within documented limits; pointer zoom retains its anchor. | P0-05, 08 |
| E: Reverse/cancel pinch, change fingers; mouse drag | No jump/accidental selection; outside browser zoom remains available. Background primary-button mouse drag pans both orientations without release activation; cancellation ends cleanly. | P0-06 |
| F: Lifespan, uncertainty, unknown dates | Distinct meanings/announcements; undated items stay listed. Long and short actual durations retain proportional lengths; short items stay accessible without duration inflation. Ongoing and unknown endings remain distinct. | P0-01, 02, 07, 10 |
| G: Narrow keyboard-only exploration | Node/edge/group reveal and detail focus return work at 320px. | P0-07, 08 |
| H: Two independent instances | Updating/destroying one leaves the other functional and unchanged. | P0-09 |
| I: Filter out intermediates | No invented direct ancestry; collapsed context remains explicit. | P0-03, 04 |
| J: Dense multi-lane history | Eighteen titled lanes across about a millennium fit one 1440px viewport in compact density. Calendar ticks snap to centuries/decades, the axis stays visible while lanes scroll, labels do not overlap and coarse-pointer targets stay at least 44px. Sixteen titled lanes of about ninety linked lifespans, mostly in the last two centuries of a millennium, fit a 960x700 plot at 1440x900 in both orientations because compact density groups overlapping intervals and, in vertical orientation, runs labels and lane titles along the time axis; members keep their own dates and endings, titles keep full accessible names, and zooming in expands the groups. | P0-07, 08, 10 |
| K: Relationship-first exploration | In the opt-in presentation, find a named dated or undated entry and explore explicitly directed incident edges without interpreting geometric distance or crossings. Retain all original edge identities, endpoint names, date qualifiers, selection, and the calendar domain when switching presentations. | P0-04, 07, 08, 10 |
| L: Readable proportional calendar | Show host-named clusters with counts and dates and distinguish short relationship types from full titles and endpoints. At desktop and narrow widths, fit labels in either orientation, mark crossings and continuations beyond visible dates or lanes, and provide keyboard-accessible fallback for badges that cannot fit. Keep dated anchors, group membership and original directed edges. | P0-02, 03, 04, 07, 08, 10 |

## MVP release bar

Release only after every P0 criterion and A-J fixture passes, including desktop,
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
drill-down and partial totals. Keep demo UI/content separate from reusable exports.
Prioritize visual hierarchy, typography, spacing, responsive themes, readable
explanations and accessible contrast. Document real installation, build, run and
interaction controls with implementation; do not invent commands now.
No stock assets, copyrighted datasets, external chart libraries or public hosting
are required. Replacing ChurchTree charts is a later consumer goal, not current
migration scope.
