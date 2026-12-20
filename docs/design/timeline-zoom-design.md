# Timeline design: meaningful at every zoom

**Status:** design target for the calendar timeline, agreed with the owner on 2026-12-15.
Requirements stay in [P0-12](../spec/timeline-library-requirements.md#p0-12-readable-at-every-zoom)
and Scenarios L and M; this document and its mocks in `docs/design/mocks/timeline/` show what meeting them
looks like. It is a design reference, not an implementation status.

## Why this exists

The owner found the calendar timeline "very very dense", "hard to understand", with
unexplained icons and `3 entries` groups that are "meaningless" zoomed out. Owner direction:

> "the approach I'd like you to come with is -- understanding the requirements and having a set
> of mocks for a beautiful, readable, informative timeline graph that is meaningful at every level
> of zoom. and then address it. if there are data gaps, we can fill those in."

## How visual changes are made

1. **Requirements first.** State what a reader must understand at each level (P0-12, Scenarios
   L and M) before drawing anything.
2. **Mocks for every zoom level.** Render realistic mocks from a real fixture (the WWII states
   in [`demo/ww2-fixtures.mjs`](../../demo/ww2-fixtures.mjs)) at overview, decades, years,
   months, a selected story, vertical orientation, previews, phone and dark theme. Mocks are reviewed by
   the owner and checked in here before implementation.
3. **Fill data gaps in data, not in the renderer.** When a mock needs information the records lack
   (short names, group titles, relationship phrases), add it to the host/fixture data and to the
   documented presentation contract below. Never paper over a gap with counts or icons.
4. **Implement against the mocks.** Each implementation PR attaches screenshots of the same views
   beside the mocks and states any deliberate difference.
5. **Keep mocks current.** A change to the design updates the mocks in the same PR.

## Owner-approved true-date layout

The [mock matrix](mocks/timeline/true-date-cases.json) covers overview, decades,
years and months in both orientations, plus phone overview, phone detail,
and the phone cluster preview. [Regional church history](mocks/timeline/true-history-overview.png)
shows the same rules against synthetic church-history-shaped data. These are
design captures, not runtime or performance evidence.

The [named split and merger mock](mocks/timeline/branch-junctions.svg) shows
the continuing parent rail, separately named merger inputs and offscreen
continuations at Fit and detail on desktop and 320px phone layouts.
The same name priority and phone fallback apply to year-precision starts;
their uncertainty windows and hollow source markers remain visible.
The junction mock also shows the dedicated source gutter for dense year-precision
phones: the same named rails survive grouping and curated headline selection at
Fit and in an ancestry window, in both portrait and landscape. If a lane
heading reserves more space than a junction name has beside its rail, a
short leader may use the empty part of that heading strip without covering
the heading. On short mixed-precision landscape plots, year rails can move
closer together, without touching, to keep curated exact-day curves in view
at Fit.

| View | Horizontal | Vertical |
| --- | --- | --- |
| Overview | [Desktop](mocks/timeline/true-overview.png) | [Desktop](mocks/timeline/true-vertical-overview.png) · [Phone](mocks/timeline/true-phone-overview.png) |
| Decades | [Desktop](mocks/timeline/true-decades.png) | [Desktop](mocks/timeline/true-vertical-decades.png) · [Phone](mocks/timeline/true-phone-decades.png) |
| Years | [Desktop](mocks/timeline/true-years.png) | [Desktop](mocks/timeline/true-vertical-years.png) · [Phone](mocks/timeline/true-phone-years.png) |
| Months | [Desktop](mocks/timeline/true-months.png) | [Desktop](mocks/timeline/true-vertical-months.png) · [Phone](mocks/timeline/true-phone-detail.png) · [Preview](mocks/timeline/true-group-preview.png) |

The named-lifespan design adds approved boards for [fit](mocks/timeline/named-lifespans-fit.png),
[zoom](mocks/timeline/named-lifespans-zoom.png), [vertical pan](mocks/timeline/named-lifespans-vertical.png),
[horizontal zoom](mocks/timeline/named-lifespans-horizontal.png), [phone](mocks/timeline/named-lifespans-phone.png),
and [previews and the Key](mocks/timeline/named-lifespans-interaction.png).

- Use the earlier of the real member starts as the cluster card's start edge.
  At any zoom where cards fit at their own starts, show them separately.
  A cluster names the era using curated titles or member names, shows the member count and span, and
  lists all members in its preview. The preview does not change the layout.
- A closed cluster draws a single era-named band. When it separates, each member
  has a named line starting at its own card. Dates retain data precision: `1054`,
  `1814–1846`, `1935–now`, `1517–?`; accessible names spell out the range and
  ending. At phone widths use the same proportional calendar, not a row
  of cards laid out independently of date.
- Place cards, markers, and routes in timeline coordinates before clipping to
  the viewport. A pan changes only the visible slice, including during glide
  and settle. An earlier body's line enters with a name attached to the track.
  The continuation name moves with the chart; it is neither fixed chrome nor a
  duplicate start card. If there is no room beside the rail, a short leader
  connects its name in nearby free space without covering neighboring rails.
  The line and card highlight together on hover, focus or tap.
  A preview names the record, explains its dates and provides access to details.
  The Key explains the start dot, end cap, ongoing arrow, uncertainty and band.
  Relationship captions are short and single-line; keep the full sentence in the
  preview and details.

The approved 2026-12-15 visuals below remain useful for relationship labels
and other unaffected details, but are not the reference for card
packing, spans, or panning. In the reported overview, a `1907–1924` entry
appears beside the 1600 tick. In the regional-history view the body
starting in 1907 sits between 1800 and 2000, and a dense group near 1606 starts
at 1606 rather than occupying that space with displaced cards.

## Principles

- **Every mark says what it is.** No bare counts (`3 entries`, `4 × split`), no `Link`, no `↗`.
  Groups and combined relationships carry a summary of what they contain.
- **Calm at a distance, complete up close.** Zooming out removes detail by *summarizing* it
  (named eras, named groups, landmark events); zooming in restores every body and relationship.
- **Truthful time.** Positions and lengths are proportional; cards mark a start date and the line
  after a card is the body's real lifespan. Labels may move; anchors never do.
- **Space over squeeze.** Keep one chart. When lanes do not fit, scroll them
  inside that chart rather than colliding, truncating, or repeating the axis.
- **Context is named.** Bodies that began long before the visible period are a thin named
  context line ("Kingdom of Italy since 1861 · until 1946"), not a stack of cards at the edge.
  At detail levels (including phone columns), use `1850 →` or `1831 – ?` for
  open ends, including on context cards; explain them in the timeline key.
- **Relationships read as sentences.** "Nazi Germany *occupied as* US, British, French and Soviet
  zones · 1945". Connections between distant lanes are named stubs at both ends instead of lines
  drawn through every lane between them.
- **Look inside without leaving.** Every group and combined relationship opens an in-place
  preview on hover, focus or tap that lists its members or relationships with dates.
- **One color, one meaning.** Hue encodes kind (governments, relationships, time context,
  selection), never country; country identity comes from position and the lane title.
- **One visible key per level**, listing only the encodings drawn at that level.
  The key opens from a compact **Key** button in the chart header row, not as a
  panel below the chart ([UI guidance](ui-guidance.md) rules 3 and 16).

> **Superseded in part by the [UI guidance](ui-guidance.md):** where this page
> or its mocks show a lane or country picker, a key, list or playback row below
> the chart, a phone dated list stacked under the strips, or a separate story
> panel, follow rules 3, 4, 12 and 14 instead: secondary content opens behind
> compact header buttons or in a host element, lanes filter by clicking their
> titles, and details stay beside the selection or in the host sidebar. The
> mocks are not redrawn in this change.

## The zoom ladder

The approved two-axis design adds 25% of the fit lane dimension per doubling
of time zoom (fit 1×, +2 1.5×, +4 2×, capped at 2×). The dimension is width
in vertical calendars and height in horizontal calendars. Text does not scale.
Depth goes to more card tracks and room for lifespan lines and relationship
curves. Unfocused desktop lanes keep their card widths stable during zoom.
A narrow vertical plot offsets overlapping
lifespans within a shared column when their date cards do not collide.
Continuation names use open space in that column instead of covering another
card or name. When a zoomed narrow lane would otherwise cluster cards, it may widen toward the
uncapped growth, but never beyond the plot's visible lane width, to open
another track. If two tracks of its zoomed card width still do not fit, that
lane's cards narrow to as little as 64 CSS px so co-dated members sit side by
side, as in the phone +4 comparison. The lane keeps the narrower cards only
when doing so dissolves a whole cluster, so one member is never peeled off a
larger, titled cluster. At the
desktop vertical cap,
card growth leaves room for two cards and a split rail even when lane titles
are hidden. At detail zoom,
co-dated members can occupy different tracks at their shared date instead of
requiring more time-axis separation. A new track opens when its own deepest
card, plus gaps, still fits the lane; a taller card elsewhere in the lane does
not count against it. Cards are placed on the tracks packing chose, so a later
card that fits an existing deep track does not deepen a shallow one and grow
the lane.

Names wrap rather than truncate. A cluster without a curated, era or host
title uses its members' names when they fit two lines at the card width, and
otherwise the earliest member's full name; the card still shows the member
count and span. A milestone cluster title longer than two lines at its lane's
width widens the card instead.

Zoom holds the date and proportional position in the lane beneath the
pointer or pinch midpoint. Buttons and keys use the plot center. Domain and
lane-scroll limits clamp this behavior at the edges; neither axis snaps on
zoom settle.

| Approved before/after comparison | Fit | +2 | +4 |
| --- | --- | --- | --- |
| Desktop vertical | [Fit](mocks/timeline/lane-zoom-desktop-vertical-fit.png) | [+2](mocks/timeline/lane-zoom-desktop-vertical-plus2.png) | [+4](mocks/timeline/lane-zoom-desktop-vertical-plus4.png) |
| Desktop horizontal | [Fit](mocks/timeline/lane-zoom-desktop-horizontal-fit.png) | [+2](mocks/timeline/lane-zoom-desktop-horizontal-plus2.png) | [+4](mocks/timeline/lane-zoom-desktop-horizontal-plus4.png) |
| Phone vertical | [Fit](mocks/timeline/lane-zoom-phone-vertical-fit.png) | [+2](mocks/timeline/lane-zoom-phone-vertical-plus2.png) | [+4](mocks/timeline/lane-zoom-phone-vertical-plus4.png) |
| Phone horizontal | [Fit](mocks/timeline/lane-zoom-phone-horizontal-fit.png) | [+2](mocks/timeline/lane-zoom-phone-horizontal-plus2.png) | [+4](mocks/timeline/lane-zoom-phone-horizontal-plus4.png) |

These are synthetic design comparisons. Actual split points depend on measured
card and lane footprints, not on the number of zoom steps.

Levels switch on visible span (thresholds are starting points, to be tuned with hysteresis).

The historical m1–m14 matrix is superseded by the true-date matrix above. At every zoom in both orientations, each card starts within 2 px of its date;
clusters start at the earliest member. Measure wrapped cards across the complete lane.
Only collisions at the current scale and lane width create clusters; only split when
members fit at their own dates. Follow the named-line and band design above.
Drag and glide translate cards, tracks, routes, labels and markers together.
Only the axis and lane headings stay fixed.

**One chart at every level.** Desktop and phone use one date axis and one plot,
even when event tracks and lane columns do not fit side by side. At desktop
sizes the visible plot is a window onto all lanes: overflow scrolls down in
horizontal charts and sideways in vertical charts. The axis stays in the
frame and lane titles stay pinned clear of cards as their lanes scroll into view.
At every level the frame fits time after borders and scrollbar space. Only
overflowing lanes get a scrollbar; time moves by pan and zoom. Never nest
vertical scrollers around the chart. In a definite-height host the frame takes
all height below the header row; nothing renders beneath the frame except the
lane scrollbar. The key, playback steps and one merged list of entries and
relationships live behind the header **Key and lists** button (or in
`relationshipListHost`), not a grid or footer beneath the chart.
At every zoom, the list starts with **Entries and relationships · [date span]**,
then dated entries and sentences in one column and a separate **Undated or
unverified** group. Each sentence starts with the date, then subject, phrase and object.
Both names use the same emphasis, and offscreen endpoints have labeled
**Show … on chart** actions. Rows wrap naturally on phones. Totals refer to
the full timeline; only the **On screen now** count changes with zoom and lane position.

**Selection and details.** Activation keeps the mark highlighted and focused
without scrolling the page or host. Open details in the existing card beside
the mark on desktop or in the bottom sheet on phones, without reflowing the
plot. A long story scrolls within the card. `F2` explicitly moves focus into
details; `Escape` or **Close details** returns it to the mark. Host-owned
details can replace the built-in card.
The vertical mocks illustrate a visible slice, not a limit on lane count.
Their picker chrome (including m7, m8 and dark phone m14) is superseded by
direct lane focus ([UI guidance](ui-guidance.md) rule 4).
While a card or label is dragged, the drawing and date labels move together;
release without crossing the drag threshold still activates.
Lane allocations never depend on pan position.

**Lane focus (all levels).** Titles are buttons, including phone overview
section titles. There is no separate filter row. The focused lane uses the
available plot width; the header chip stays beside the other chart controls.
The pinned axis, date window and in-lane selection do not change. Cross-lane
routes end in named stubs, shown as named relationship rows in the phone overview.
Close the chip, press Escape, or activate the same title to return to the
prior lane scroll. M4 animates the data change unless motion is off or reduced.

```text
Desktop, all lanes              Desktop, focused
[Chart controls]    Date range  [Chart controls] [Showing Germany only ×] Date range
Axis | Germany | France | ...  Axis | Germany                             |
     | records | records |      | records     ... To [named endpoint]  |

Phone overview                  Phone years/decades (time down)
[Controls] [Showing Germany ×]  [Controls] [Showing Germany ×]
Germany                         Date | Germany          |
  Date  Record                       | Record           |
        To [named endpoint]         | To [named endpoint] |
```

**One moving drawing.** At every zoom in both orientations, each card starts within 2 px of its date;
clusters start at the earliest member. Measure wrapped cards across the complete lane.
Only collisions at the current scale and lane width create clusters; only split when
members fit at their own dates. The named-line and band design above supersedes
individual member rails for closed groups and fixed continuation text.

Phones default to vertical at every level unless explicitly oriented.

### Transitions between levels

Levels change by morphing, never by redrawing from scratch, so readers keep their place:

- **Anchors never move.** Every start date, end date and relationship date stays at its time
  position throughout; only presentation (band, card, container) changes around it.
- **Era band ↔ stacked card ↔ container.** Zooming in, a named era band becomes its stacked card,
  then opens into a titled container whose member cards slide out from the stack to their own
  start dates. Zooming out reverses this. Member identity and focus persist.
- **Landmark pill ↔ relationship sentences.** At the decades threshold the landmark name fades
  out as the full sentence and its curve fade in at the same date.
- **Context lines** grow from or collapse into the left edge as a body's start leaves or enters
  the visible range.
- **Timing:** 220 ms ease-out for zoom steps, 160 ms for previews; pinch and wheel zoom morph
  continuously with the gesture. Level thresholds use hysteresis (switch at the threshold, switch
  back only 15% beyond it) so small zooms never flicker.
- **Reduced motion:** a 100 ms crossfade with no movement.
- **Focus and selection** survive every transition; if the focused item is folded into a group,
  focus moves to the group and its preview names the item.

Every level, orientation, preview and theme above is mocked. Anything new is mocked before it
is implemented, never improvised.

The mocks show design intent, not pixel specifications. Where a mock itself shows a collision,
the principles and design system below win.

## Visual design system

Audited on 2026-12-15 at the owner's request ("make sure that you're using color, typography,
shapes, and other UX design principles well"). The first mocks failed that audit: ten per-country
hues with 19 confusable pairs (three nearly identical under deuteranopia), white text on lightened
bands at 3.7:1, muted text at 4.47:1, leaders at 2.35:1, parallel-body bars at about 2.2:1, six
type sizes down to 10.5 px, dashes carrying four meanings, and a group glyph that read as a pause
icon. The system below replaces them; every pair was measured.

**Color means one thing each.** Country identity comes from position and the lane title, not hue.

| Token | Value | Meaning | Measured contrast |
| --- | --- | --- | --- |
| `--body` | #24584d (alternate #2f6b5f) | States and governments | white text 8.15:1 (6.20:1 on the alternate) |
| `--tint` | #e2eeea + 1.5 px `--body` outline | Named era or group region | ink text 12.4:1 |
| `--rel` | #2c5a84 | Relationships: lines, arrows and their sentences | 6.93:1 on paper |
| `--time` | #76561f; band rgba(176,132,62,.10) | Time context: wars, events, period labels | 5.83:1 on the band |
| `--ink` | #1d2a2e | Text and selection/focus ring | 15:1+ |
| `--muted` | #55656a | Dates and secondary text | 5.82:1 on paper, 5.11:1 on tint |
| `--leader` | #7f8d90 | Leaders joining labels to anchors | 3.29:1 (non-text) |
| `--hair` | #c8d2d2 | Card borders and containers (decorative) | n/a |

**Dark theme** keeps every meaning and re-measures every pair: paper #12191b, card #1a2427, ink
#e7eeee (15.1:1), muted #9db0b4 (7.9:1 paper, 7.0:1 card), body #2f7d6b (white text 4.9:1; line
3.6:1), alternate band #2a6e5f (white 6.0:1), tint #1d3530 (ink 11.1:1), group and role text
#7cc2b0 (7.7:1 on card), relationships #8ab8e3 (8.5:1), time #d6ae68 (7.2:1 on its band), leader
#6f8589 (4.6:1). Role text uses the group token in both themes (6.0:1 light, 7.7:1 dark).

**Typography.** Serif (Georgia) only for titles and the story heading; the UI sans for everything
else. Sizes: 21 title, 15 popover/story heading, 13 names (600), 12–12.5 dates, labels and axis
(minimum 12 px). Uppercase only for lane titles (12 px, 700, +0.05em). Tabular numerals for all
dates so years align. Names wrap or switch to the everyday short name before truncating.

**Shapes carry meaning, never decoration.**

| Shape | Meaning |
| --- | --- |
| Solid band (overview) / white card with a 3 px teal top edge and a solid lifespan line (detail) | A governing body; the card marks the start date, the line is the real lifespan, an arrowhead means it continues today |
| Hollow bar or hollow lifespan line, with the role written on the card | A body in exile, rival or occupying |
| Tinted outlined band with start ticks (overview) / stacked card listing members (detail) | A named era or group of several bodies |
| Tinted region with a solid hairline and a title | A group opened into its members |
| Solid blue curve with a dot at the relationship date and an arrowhead at the target | Succession, split, merger, annexation |
| Dashed blue curve | Claimed or uncertain (the only meaning of dashes, matching Graphiti's uncertainty bands) |
| Blue text on a paper halo | The relationship sentence; never a bordered chip competing with cards |
| Ochre diamond / span | Wartime event point / duration |

Radii: 5 px bands, 8 px cards, 12 px popovers. Spacing on a 4 px grid: 8 px card gaps, 16 px row
pitch, 24 px between lanes. Grid lines and period shading render behind every body and
relationship. The axis band is reserved: no label may sit on the dates.

## Visual key

Each level shows only the entries it draws. The full set:

| Encoding | Meaning | Levels |
| --- | --- | --- |
| Solid teal band (two alternating shades) | Governing body | 1 |
| Tinted outlined band with start ticks | Named era containing several bodies | 1 |
| Hollow bar beneath the band | Exiled, rival or occupying body | 1 |
| White card, teal top edge, solid line beneath | Body: card at start date, line is its lifespan; arrowhead continues today | 2–4, vertical |
| Hollow lifespan line + role text on the card | Exiled, rival or occupying body | 2–4, vertical |
| Stacked card with member list | Named group (collapsed) | 2, vertical |
| Tinted region, hairline border, title | Group opened into its members | 3–4 |
| Solid blue curve, dot at date, arrowhead | Succession, split, merger, annexation | 2–4, vertical |
| Dashed blue curve | Claimed or uncertain | 2–4, vertical |
| Blue sentence on paper halo | What happened and when | all |
| Shaded ochre band, ochre label | World war | all |
| Ochre diamond / ochre span | Event point / event duration | 4 |
| Thin lifespan track with leader to a card | Overlapping body whose card moved down | vertical |
| Popover or bottom sheet | In-place preview of a group's members or a combined route's relationships | previews |
| Dark ring | Selected or focused item | previews, story |

## Presentation data (the data gaps)

The mocks needed information that plain records did not have. Hosts supply it; the library uses
it when present and falls back to member-derived summaries, never to counts alone. The WWII values
are in [`mocks/timeline/ww2-presentation.mjs`](mocks/timeline/ww2-presentation.mjs); the
relationship phrases are in the fixture itself. That design file uses mock-local shapes; the
shipped typed contract and a checked example are in the
[host data section](../architecture/timeline-levels.md#host-data).

| Field | Purpose | Fallback when missing |
| --- | --- | --- |
| `label` | Full name | required |
| `shortLabel` | Everyday short name when the full name does not fit ("West Germany", "Vichy France"). Never an unexplained acronym. | Truncate the full name with the full name accessible |
| Relationship `phrase` | Reads as "source *phrase* target" ("Sudetenland ceded to", "occupied as") | Relationship type name ("split", "merger") |
| Relationship date | Positions the connection and its label | Runtime exception: the mock's target-start fallback is not implemented. An undated relationship gets no date; it is drawn between plotted endpoints from the source's position, without a date, and listed. If an endpoint is unplaced it has no plotted route |
| `role` text ("in exile", "Axis puppet state", "four-power occupation") | Bodies that run beside the governing line; shown as words on the card and as a hollow line | Treat as governing; overlaps go to extra rows |
| Curated groups `{ title, members }` | Names crowded periods at coarse zoom ("Allied occupation of Germany") | Derived summary from member names (shared stems collapse: "US, British, French and Soviet zones") |
| Headline relationships `{ edgeId, name }` | Names an existing dated edge as one of the few landmarks shown at overview ("Anschluss") | None drawn at overview; all appear from decades down |
| Context periods `{ label, start, end, source?, lane? }` | Shaded background periods ("Second World War"); `source` is plain text; `lane` hides it while another lane is focused | None |
| Events `{ id, label, placement, source?, lane?, citations?, sourceLink? }` and `eventHeading` | Independent month-level event lane (points and bounded spans), not graph records; `lane` scopes them like periods; details retain plain `source` credit and end the same line with [linked markers](../architecture/README.md#inline-citations) | No event lane; heading defaults to "Events" |

ChurchTree examples: use everyday names instead of `MEC`/`MECS`, curated cluster
titles, sourced relationship phrases ("Split over slavery"), and a few landmark
events per tradition in the overview.

## Acceptance against the mocks

- Scenario L and M thresholds in P0-12 pass in the timeline Chromium check.
- Each implementation PR includes screenshots at the mocked views it affects (same fixture,
  same ranges, 1440x900 and 390x844, both orientations where mocked) next to the
  corresponding mock, and lists any deliberate deviation.
- A reviewer can answer from the canvas, at the matching level: what Nazi Germany became in June
  1945 (years/months), which two bodies merged into the French Committee of National Liberation
  (years), what the German Democratic Republic acceded to and when (decades), and which landmark
  joined Austria to Germany (overview).

## Regenerating the mocks

The mocks are rendered by a standalone design page,
[`mocks/timeline/mocks.html`](mocks/timeline/mocks.html), and captured by
[`mocks/timeline/mock-shoot.mjs`](mocks/timeline/mock-shoot.mjs) using a locally installed
Chrome over the DevTools protocol. Neither needs `npm install` or a build. From the repository
root (Node 22+ can omit the flag; set `GRAPHITI_CHROME` if Chrome is not in a standard location):

```sh
node --experimental-websocket docs/design/mocks/timeline/mock-shoot.mjs
```

The script reads [`cases.json`](mocks/timeline/cases.json) (`[name, query, width, fullPage,
height]`; width defaults to 1440, height to 900, full page to true) and writes each PNG next to
it. Pass case names after an optional cases path to refresh only those. The checked-in PNGs were
captured on Windows with Chrome 158 at device scale 1; other platforms substitute fonts for
Segoe UI, so compare layout rather than pixels.

`mocks.html` reads [`demo/ww2-fixtures.mjs`](../../demo/ww2-fixtures.mjs) and
`ww2-presentation.mjs`. Query parameters: `level=overview|decades|years|months|focus|vertical`,
`range=start,end` overrides the span, `lanes=id,…` picks countries, `preview=group:<id>` or
`preview=route:<source>|<phrase>` opens a preview, `sheet=1` shows it as a phone bottom sheet and
`collapse=0|1` overrides grouping and `theme=dark` renders the dark theme.

Everything under `docs/design/` is a design reference: it is not part of the package, the
gallery or its captures, and library code in `src/` is implemented under the normal architecture
and must not import it.
