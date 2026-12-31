# UI guidance

**Status:** binding guidance for every Graphiti UI change, from owner feedback on 2026-12-16
while using the live Main Branch site (Church History, Church in China and Prayer Globe pages).
Quotes are the owner's words, verbatim. Graphiti renders the chart chrome hosts see (headers,
footers, keys, lists, pickers and controls), so chart rules live here and hosts inherit them by
default. Where older design or requirements text conflicts, this page wins; conflicting passages
are marked superseded with a link here. Shipped behavior changes in later, focused PRs.

> "This screen also has way too much filler. And not enough information desnity and poor use of
> the screen real estate. I want you to update the ui guidance in this repo for the things I'm
> telling you."

## Host pages

Graphiti does not render site headers, but chart chrome counts against the same page budget.
Hosts embedding Graphiti should follow these rules; gallery pages follow them too.

1. **One header.** The page name sits in the site header next to the site name
   (for example Main Branch › Prayer globe). No second page-title band; one `h1` per page. No
   tagline under the site name.
   "Instead of havin ganother "Prayer Globe" header, add "Prayer Globe" next to Main Branch in th
   eheader. Let's merge headers." / "Remove the "Histories Ideas Sources" annotation"
   - **1a. One consistent, compact second-level row.** At most one row under the header, with
     the same height, spacing, control style and order on every page: view switcher first, then
     search and filters, then actions (info, share) at the end. No titles or descriptions in it.
     "Make all the L2 headers consistent also. And more compact."

## Screen real estate and density

2. **Content over chrome.** The primary view (chart, globe, reader) fills the viewport. On
   desktop, all chrome above it (site header, page toolbar, chart header) stays within about
   15 percent of the viewport height. "way too much filler. And not enough information desnity
   and poor use of the screen real estate."
   The [timeline gallery](../README.md#local-gallery) keeps gesture help and motion
   settings in closed header disclosures so they do not push the plot down.
3. **No footers under charts.** Secondary controls (playback, key or legend, lists, help, notes)
   sit behind compact buttons in the chart header row. "Get rid of this footer. Put it somewhere
   else or hide it behind a button. I hate it. It takes too much vertical space"
4. **No picker or chip rows that cost vertical space.** Prefer direct manipulation: clicking a
   lane title shows only that lane, with a visible way out. "Remove this picker." / "Make these
   top level labels clickable. When clicked, it shows only that denomination. With an option to
   exit out of that filter."
   A focused timeline adds one exit chip to its existing header, not a separate filter bar.
5. **No filler text on the surface.** No instructional sentences, captions that restate
   controls, or methodology notes inline. Put them in a help or info popover or the Key panel.
   Keep a description only if it states facts the view does not show.
   - **5a. One short freshness note.** Show a single "Updated 10 Dec 2026" style note per
     briefing or record (the latest review date), not per-section check stamps or
     researched/reviewed pairs; keep detailed review history in source data, not on the surface.
     "Remove all of these "Church context checked 15 Dec 2026. " ... Just keep the "Last updated"
     note. --> Even "Researched 10 Dec 2026 · Last reviewed 10 Dec 2026" is too verbose."
   - **5b. Inline citation markers.** Cite with a linked marker at the end of the sentence or
     line it supports, for example `... no stated reference period. [8]`: no "Source:" label and
     no separate line or block for the marker. The marker's accessible name names the source
     (for example Source 8: Thai Bible Society), and the numbered source list keeps full credit
     and provenance. Applies everywhere: pages, briefings, chart details, previews and lists.
     Use the [typed host citation options](../architecture/README.md#inline-citations)
     for Graphiti-rendered citations. Consecutive markers read `[3][8]`.
     "For this, just put [8] at the end of the line. Don't add the word "source" or add an
     unnnecessary newline here. Apply this principal across all areas."
6. **No duplicates.** One view switcher per surface; never two controls with the same label (for
   example two Text view buttons); one range label in one format (not `635 – 2024` beside
   `635-2025 CE`).
7. **Compact controls.** About 32 px tall on desktop, grouped in one toolbar row; phones keep
   44 px touch targets through hit area, not visual bulk.
8. **Name the era, not the lane.** In 2D, 3D and previews use exact curated
   membership first, then the first lane era containing every start. If none
   covers the cluster, use host `groupTitle` for
   the members; otherwise use names that fit, a shared stem, or significant member names.
   Count and span are secondary. Reject bare counts, lane names and lane-plus-count labels.
   Owner: “Even "Germany - 9 bodies" isn't meaningful because it's in the germany swimlane so it's obvoius. It should actulaly be a meaningful representation of the era if possible.”
   Cluster only when cards collide at their true dates; zoom opens only those that fit.

## Charts

For [fixed-bar inspection](bars-inspection.md), make the displayed value and
bar one control. Keep the label in the table and show details in the host
without moving focus or adding a picker.

For the named-lineage calendar, keep each member's full name, compact dates and
optional note in a fixed row or column header, never along the time axis.
Size stacked vertical church buttons to their visible content, with a 44 px
minimum hit area and one common date axis below the tallest header.
Show only traditions at fit and reveal smaller units progressively. Put
relationship wording in notes and details **and beside the visible part of each
connector**; tooltip-only connector wording is superseded by the
[named connector mock](mocks/timeline/named-connector-labels.svg).
Keep relationship and destination/context readable when an endpoint or midpoint
is offscreen. Wrap supplied short names without shrinking the type, recompute
placement after scroll/zoom/resize, and retain selected contrast in each theme.
Do not repeat a source whose complete header is visible or prefix a duplicate
landmark sentence. Never overlap caption boxes or let later wires cut through
letters; selected incident captions take priority and optional captions yield
when no clear slot remains.
Draw starts, splits and mergers at their dates without crossing text. Make the
whole visible tradition trunk activate its header's drill action, not only the
caption; focused era segments retain their era drill. Preserve drag-versus-click
behavior and an equivalent keyboard header. Name all recorded predecessors
in a merger successor's note. Put full era names in their bands when they fit
or wrap them beside the bands with short, clear leaders. Reserve the other scroll axis
for the host page; selecting a record must not reposition the plot.

9. **One continuous chart.** Never split into stacked panels or repeated axes. "it got split
   into 2 different charts instead of 1 big one, which is what I want"
10. **One scrollbar.** Never nest scrollers on the same axis; the time axis moves by pan and zoom,
    never by a native scrollbar. "Why are there 2 scrollbars. This seems wrong. Should only have
    1 scroll bar"
11. **Direct, continuous pan and zoom.** Drag from any card; a click still selects. At every zoom in both orientations, each card starts within 2 px of its date;
clusters start at the earliest member. Measure wrapped cards across the complete lane.
Only collisions at the current scale and lane width create clusters; only split when
members fit at their own dates. A closed cluster draws one era-named band, not a rail per
member. Put a readable name beside each visible lifespan, attached to its card or repeated
at a position on the timeline. Hover, focus and tap show the name, dates and a details
action; highlight the matching card and rail, and keep the highlight on selection.
Drag and glide translate cards, tracks, routes, labels and markers together. Only the
axis and lane headings stay fixed. Earlier lifespans enter from the edge without docked
cards. Settling never reallocates rows or moves surviving marks more than 2 px.
At narrow widths, wrap lane titles and narrow vertical cards, including milestone
tracks, before scrolling. Opening a filtered window must not scroll away labels
the reader can already see. If a narrow years window needs an initial cross-scroll,
fully fit an in-window card and favor columns that stay useful during nearby time pans.
Calendar zoom changes both time and lane size without enlarging text. Keep the date
and lane position under the input anchor, and use the extra lane space for branches and
non-overlapping cards at their true dates.
12. **Selection never moves the reader.** No scroll jumps or focus moves away from the chart;
    details appear in the host sidebar or next to the selection, never in a duplicate panel. "I
    clicked into something and this is super hard to understand what is going on here"
12a. **Charts stay visible on selection.** Highlight a final-level item in the current chart
     and put its details beside it. Re-activating that item keeps its details open without
     restarting motion. Animate drill in and out under the host's motion setting.
     Use named icons or breadcrumbs for parent navigation, not visible "Up" text.
12b. **One calm surface.** Put the chart, title and summary on the same background. Use thin
     surface-colored separators, crisp edges and short aligned leaders, without obscuring
     hatching. On a 2D pie, put the full names inside slices when they fit at a readable
     size, including on phones. Use short leaders or matching numbers for fallback callouts;
     don't shrink the text or cover another slice. See the [pie layout mock](pie-drill-layout.svg).
     In an opt-in [pie story](../architecture/README.md#scroll-stories), announce
     a caption only after its panel and leaf selection are shown. A rejected
     step does not advance the caption or current-step indicator.
13. **Transient UI never sticks.** Hover previews close when a pan starts and when the pointer
    leaves.
14. **Readable text alternatives.** One titled list, one column, date order, one sentence per
    entry, no meaning carried only by styling (such as outlines). Lists open behind a button
    (rule 3) or in a host element, not stacked below the chart.
15. **Compact dates.** Wrap names to a second line before shortening. Never truncate dates. Show `1814–1846`,
   `1935–now`, `1517–?` or `1054`; at months use at most abbreviated month and year.
   Speak ranges and endings in accessible names, e.g. “1935 to present”.
16. **Understandable marks and icons.** Every icon or mark has an obvious meaning or a visible
    label and is in the key. "I also don't understand the icons."
17. **Do not trade away clarity.** Compare against the previous version; the calendar timeline
    stays the default view. "The previous graph was easier to understand."
18. **Motion brings charts to life without getting in the way.** Every motion is
    host-configurable on or off and respects reduced motion; motion never delays or hides
    content. "all of these should be configurable by the integrator / host. so should be able to
    be enable/disabled"

For timeline [splits and mergers](mocks/timeline/branch-junctions.svg), put the
originating record's name by the junction at Fit and detail. Keep the parent rail
intact through a split, label each merger input, and use named wire tips for
offscreen endpoints. Wrap or lead the name around cards instead of covering them.
At day- and year-precision junctions let optional captions yield first; keep
year uncertainty visible rather than inventing an exact date. If the full wrapped
name does not fit, use a host short name or an ellipsis without losing access to
the full name. Where no `From` button fits within reach of an incoming wire,
show a plain short or truncated name with a short leader instead, and keep
the full-name reveal action in Key and lists.
On dense phone calendars and ancestry views, separate overlapping year source
rails from the grouped cards and favor distinct short names close to the
junctions. Allow the lane to scroll rather than compressing the rails together.
At phone Fit, curating headline badges must not remove same-lane year junctions
or their source names from the current graph.

For an embedded 2D network, use one details panel. A host-owned panel can
replace the default inspector without removing the network's accessible
full-cohort picker. Use optional mark labels and badges sparingly; keep
essential information in the accessible record labels or details, and keep
Graphiti's role shapes and line patterns when customizing colors.
When a host assigns a group and a peer to the same band, both sit at the
same radius at Fit; the group retains its thread identity even if all marks
are circular. The key must not describe those groups as outer-ring threads.
In [focused center-edge mode](../architecture/network.md#focused-center-edges),
keep the map free of center lines at rest. At Fit and Detail, including on
phones, use [one muted line without an arrow](mocks/network/center-edges.svg)
for the active connection. Keep
the same framing and leave the group controls and other lines in place.

For opt-in compound networks, follow the [fit, detail, and phone mock](mocks/network/compound.svg):
paint readable captions where they fit and wrap the exact active name near its
mark. If a thread or group title lacks a primary slot, use a short leader to
tie a nearby horizontal caption to its mark without moving captions that fit.
Opt-in member names appear together on the open page, not only on hover.
When hosts opt into [whole-roster rings](mocks/network/member-rings.svg),
hover or focus shows the complete visible roster on one or more rings;
click or tap pins it. Use a compact portrait and short caption on dense
rings rather than adding a pager. Paint optional band names beside their
rings, not on top of records. If a focus-mode label cannot fit in the gutter,
wrap the full label within the ring-numbered key directly below the map,
without adding a toolbar, overlay, or an empty strip when all labels fit.
A [focus view](mocks/network/focus.svg) fades
the rest of the map, joins each portrait to the group and keeps names on the
outer side of the ring; closing it restores the map exactly.
An opt-in resting group count is secondary to its group and keeps its exact
qualifier, including unknown. A [rim pill](mocks/network/count-pill.svg) can
show the short count with a people icon; it stays one line at a readable
size, and can be wider than the mark when unclipped and clear of other labels
and badges. Hide it on tiny marks and keep the full qualifier available through
keyboard group navigation. Keep captions visually tied to their marks without
enlarging hit targets. Keep member portraits local, individually actionable at 44 px, and
separate from graph relationships and committed selection. Do not add a
second details panel or chart toolbar row to host them.
For [opt-in band pills and anchored record labels](mocks/network/anchored-labels.svg),
keep band text unnumbered and name and count in the same block. A conditional
key inside the map column may hold either type when it cannot fit. Connect each
displaced record block to its mark without changing the map's size or camera.
Make connectors quieter as the key fills, and emphasize the matching connector
on hover or selection so readers can trace one record at a time.

For [straight person focus and priority group names](mocks/network/person-focus.svg),
use solid straight segments to visible related group marks and a muted
segment to You only when a direct relationship is present. Hide map-to-key
leaders during person focus; leave the roster, camera and hit targets in place.
Give visible groups the first label slots after controls and roster portraits,
move their labels beside the marks with leaders, and shorten names before
using a wrapping continuation of the map surface at saturation. That
continuation must not cover the plot or add a nested scrollbar. Do not send
those names only to the external key, shorten counts, or take away access to
full names.

For [packed rings](mocks/network/packed-rings.svg), make internal lanes quieter
than the band boundaries, and keep the unbanded thread boundary dashed. Show
one whole name per logical band; use the wrapping map key when the boundary
has no collision-free label slot. A stationary roster leaves the map in place.
For [opt-in band shading](mocks/network/band-shading.svg), tint the full band
behind its guides, labels, marks and active lines at Fit, Detail and phone
width. Keep the center clear and the label key and focus cues readable
without color. Leave the tint off for forced colors, group views that dim
the context, and date transitions while marks are fading.

## Delivery

Use this guidance and the task requirements to resolve routine visual details.
Prepare Fit, detail, and phone mocks as applicable, then proceed without a separate
owner sign-off. Evaluate the actual render as a reader at each size and compare it
with the previous version. Fix readability or interaction regressions before
requesting review; record the tradeoffs with mocks and captures in the PR.
Pause for the owner only when a product decision remains unresolved or the design
would depart from binding guidance. Required checks and independent review still apply.

19. **Verify like a reader.** Check UI changes at production data scale in real browsers with
    real (not hidden) scrollbars at 1440x900, 1227x870 at 1.5 device scale and phone width.
    Measure what the reader sees (content drawn in every frame, scroll position, vertical space
    used), not only long tasks, and include before/after screenshots. "the demo content in
    graphiti repo needs to be able to handle this and have data at this aout of scale so that
    it's tested properly."
20. **Fix charts in Graphiti, then propagate; keep requirements current.** Chart fixes land
    here first and reach hosts through releases; update the affected requirements, design and
    this page in the same PR. "I want the fix to be made in graphiti and then propagated
    through. Keep requirements up to date."

## Review checklist

Use a single status for a chart fallback. The host should not repeat the
mount's warning, and no fallback warning should remain after recovery.

Answer each for every UI change and note the answers, with screenshots, in the PR.

- [ ] The chart fills the viewport; chrome above it stays within about 15% of desktop height (2).
- [ ] No footer, secondary legend, playback row, list or notes below the chart (3, 14).
      Conditional network label keys belong inside the map column.
- [ ] No picker or chip row; filtering is direct with a visible way out (4).
- [ ] No instructional, caption or methodology text on the surface; at most one freshness note;
      citations are inline `[n]` markers (5, 5a, 5b).
- [ ] No duplicate controls, switchers or range labels (6).
- [ ] Controls are about 32 px on desktop in one toolbar row; phone hit areas are 44 px (7).
      Check that adjacent 3D camera and mode controls own their centers and edges independently.
- [ ] Free space shows data, not "+N more" or empty regions (8).
- [ ] One continuous chart, one axis and one scrollbar per axis; time moves only by pan and
      zoom (9, 10).
- [ ] Drag from anywhere stays fully drawn; a click without movement selects (11).
      Earlier lifespans enter at the edge without pinned cards or a jump at settle.
- [ ] Selecting never scrolls the page or host or moves focus away; no duplicate details
      panel (12).
- [ ] Hover previews close on pan and pointer leave (13).
- [ ] Dates show data precision; every mark and icon is labeled or in the key (15, 16).
- [ ] Compared with the previous version, nothing is harder to understand (17).
- [ ] Every new motion is host-configurable and respects reduced motion (18).
- [ ] Verified at production scale with real scrollbars at 1440x900, 1227x870 at 1.5 scale and
      phone width, with before/after screenshots (19).
- [ ] Requirements, design and this page are updated in the same PR (20).
