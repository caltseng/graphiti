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
   months, a selected story, vertical orientation, previews and phone. Mocks are reviewed by
   the owner and checked in here before implementation.
3. **Fill data gaps in data, not in the renderer.** When a mock needs information the records lack
   (short names, group titles, relationship phrases), add it to the host/fixture data and to the
   documented presentation contract below. Never paper over a gap with counts or icons.
4. **Implement against the mocks.** Each implementation PR attaches screenshots of the same views
   beside the mocks and states any deliberate difference.
5. **Keep mocks current.** A change to the design updates the mocks in the same PR.

## Principles

- **Every mark says what it is.** No bare counts (`3 entries`, `4 × split`), no `Link`, no `↗`.
  Groups and combined relationships carry a summary of what they contain.
- **Calm at a distance, complete up close.** Zooming out removes detail by *summarizing* it
  (named eras, named groups, landmark events); zooming in restores every body and relationship.
- **Truthful time.** Positions and lengths are proportional; cards mark a start date and the line
  after a card is the body's real lifespan. Labels may move; anchors never do.
- **Space over squeeze.** Prefer more rows and page scrolling to collisions, truncation and
  nested scroll areas. Nothing overlaps.
- **Context is named.** Bodies that began long before the visible period are a thin named
  context line ("Kingdom of Italy since 1861 · until 1946"), not a stack of cards at the edge.
- **Relationships read as sentences.** "Nazi Germany *occupied as* US, British, French and Soviet
  zones · 1945". Connections between distant lanes are named stubs at both ends instead of lines
  drawn through every lane between them.
- **Look inside without leaving.** Every group and combined relationship opens an in-place
  preview on hover, focus or tap that lists its members or relationships with dates.
- **One visible key per level**, listing only the encodings drawn at that level.

## The zoom ladder

Levels switch on visible span (thresholds are starting points, to be tuned with hysteresis).

| Level | Visible span (1440 px) | Bodies | Groups | Relationships | Mock |
| --- | --- | --- | --- | --- | --- |
| 1 · Overview | > ~60 years | One band per lane for the governing line; two-line label inside (name, years) or below with a leader; exiled/rival/occupying bodies on a thin secondary track. | Curated groups become striped **named eras** ("Allied occupation of Germany 1945–49"). | Only **landmark** events by name ("Anschluss · 1938"); adjacent lanes get a short arrow, distant lanes a stub ("Munich Agreement · 1938 → Nazi Germany"). | [m1](mocks/timeline/m1-overview.png) |
| 2 · Decades | ~20–60 years | **Card** at start date (name + dates) with the true lifespan line beneath; secondary bodies dashed; long-running earlier bodies as context lines. | **Summary cards**: title + member list ("US, British, French and Soviet zones, Bizone and Trizone"), dates. | Curves from the source lifespan at the relationship date to the target card, labeled phrase · year; bundled by source, phrase and date; plain "became" successions are arrows without labels; distant lanes as named stubs. | [m2](mocks/timeline/m2-decades.png) |
| 3 · Years | ~4–20 years | Every body is a card. | Groups **open into titled containers** holding their member cards. | Every non-trivial relationship labeled; bundles keep one sentence for a fan-out. | [m3](mocks/timeline/m3-years.png) |
| 4 · Months | < ~4 years | Month-precision cards; context lines for earlier bodies. | Containers. | All relationships labeled, including "became"; month dates. A wartime-events lane (points and spans) sits on top. | [m4](mocks/timeline/m4-months.png) |
| Selected story | any | The selected lineage is fully labeled across lanes; everything else fades to grey lines. | Members shown individually. | A story panel lists each relationship in order as a sentence, bundled ("1945 Nazi Germany occupied as American, British, French and Soviet occupation zones"). | [m5](mocks/timeline/m5-focus.png) |
| Phone overview | 390 px | Compact strip per lane, then a dated list of every era and body (secondary bodies muted). | Named eras in the list. | Landmark events listed as dated sentences. | [m6](mocks/timeline/m6-phone-overview.png) |
| Vertical · decades | ~20–60 years, time runs down | Each lane is a column with upright labels. Overlapping bodies get thin 12 px lifespan tracks; cards share one upright column and, when a period is crowded, move down joined by a leader to their start date. A country picker chooses the columns. | Summary cards, as at decades. | Labeled curves and named stubs, as at decades. | [m7](mocks/timeline/m7-vertical.png) |
| Phone vertical | 390 px, one lane | A single selected country's column with the same cards, tracks and leaders. | Summary cards. | Labeled curves. | [m8](mocks/timeline/m8-phone-vertical.png) |
| Group preview | any level with a group | Unchanged. | Hover, focus or tap opens an in-place popover listing every member with dates, with **Show** per member, **Open group in place** and **Zoom to** the group's dates. | Unchanged. | [m9](mocks/timeline/m9-preview-group.png) |
| Route preview | any level with a combined route | Unchanged. | Unchanged. | The combined route opens a popover listing each relationship as source → target with its phrase and exact date, a **Select** action per relationship, **Show all endpoints** and **Copy as text**. | [m10](mocks/timeline/m10-preview-route.png) |
| Phone preview | 390 px | Unchanged. | The same group or route preview opens as a bottom sheet on tap. | As route preview. | [m11](mocks/timeline/m11-phone-preview.png) |

Not yet mocked (next design round): dark theme, the animated transition between levels, and
phone decades, years and months in horizontal orientation. Do not implement these by
improvisation; mock them first.

The mocks show design intent, not pixel specifications. Where a mock itself shows a collision
(for example the period label and the exile pill in `m7`), the principles above win.

## Visual key

| Encoding | Meaning | Levels |
| --- | --- | --- |
| Solid colored band | Governing line of a lane | 1 |
| Striped band | Named era containing several bodies | 1 |
| Thin pale bar | Exiled, rival or occupying body | 1 |
| White card, colored top edge, line beneath | Body: card at start date, line is true lifespan; arrowhead = continues today | 2–4, vertical |
| Tinted card with member list | Named group (collapsed) | 2, vertical |
| Dashed titled container | Group opened into members | 3–4 |
| Dashed card / dashed lifespan | Exiled, rival or occupying body | 2–4, vertical |
| Thin lifespan track with leader to a card | Overlapping body whose card moved down (vertical) | vertical |
| Solid curve with arrow, dot at source date | Succession, split, merger, annexation | 2–4, vertical |
| Dashed curve | Claimed continuity (non-structural) | 2–4, vertical |
| Pill | Relationship sentence or landmark name with date | all |
| Shaded column or band | Context period (world wars) | all |
| Diamond / ochre span | Event point / event duration | 4 |
| Popover or bottom sheet | In-place preview of a group's members or a combined route's relationships | previews |

## Presentation data (the data gaps)

The mocks needed information that plain records did not have. Hosts supply it; the library uses
it when present and falls back to member-derived summaries, never to counts alone. The WWII values
are in [`mocks/timeline/ww2-presentation.mjs`](mocks/timeline/ww2-presentation.mjs); the
relationship phrases are in the fixture itself.

| Field | Purpose | Fallback when missing |
| --- | --- | --- |
| `label` | Full name | required |
| `shortLabel` | Everyday short name when the full name does not fit ("West Germany", "Vichy France"). Never an unexplained acronym. | Truncate the full name with the full name accessible |
| Relationship `phrase` | Reads as "source *phrase* target" ("Sudetenland ceded to", "occupied as") | Relationship type name ("split", "merger") |
| Relationship date | Positions the connection and its label | Target start date, marked approximate |
| `role: secondary` | Exiled, rival, puppet or occupying bodies that run beside the governing line | Treat as governing; overlaps go to extra rows |
| Curated groups `{ title, members }` | Names crowded periods at coarse zoom ("Allied occupation of Germany") | Derived summary from member names (shared stems collapse: "US, British, French and Soviet zones") |
| Headline relationships `{ name }` | The few landmark events shown at overview ("Anschluss") | None drawn at overview; all appear from decades down |
| Context periods `{ label, start, end }` | Shaded background periods ("Second World War") | None |

For ChurchTree this means, for example: everyday short names instead of `MEC`/`MECS`, the existing
curated cluster names as group titles, sourced relationship names ("Split over slavery") as
phrases, and a small set of landmark events per tradition for the overview.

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
`collapse=0|1` overrides grouping.

Everything under `docs/design/` is a design reference: it is not part of the package, the
gallery or its captures, and library code in `src/` is implemented under the normal architecture
and must not import it.
