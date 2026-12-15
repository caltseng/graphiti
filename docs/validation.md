# Integrated validation

Graphiti is a private preview. The pure model fixtures and the separate
Chromium suites target the contracts below. Desktop Chromium is not a browser or
device compatibility matrix, and an automated keyboard assertion is not an
assistive-technology finding.

| Contract | Targeted evidence | Unfulfilled or unverified |
| --- | --- | --- |
| [Timeline](spec/timeline-library-requirements.md) | Typed core and pure timeline fixtures cover P0-01/02/03/04/05/09/10 and A/B/C/D/F/I: original ancestry, true spans/dates, deterministic lanes, grouping, filtered edges, state and invalid input. Timeline Chromium exercises B/C/D/E/F/G/H: measured labels, member and relationship details, focus, wheel/drag and emulated touch, rotation/resize and independent teardown. The gallery shows both sparse and dense periods. Scenario J: pure fixtures cover calendar ticks, BCE labels, lane titles and compact non-overlap; Chromium checks an 18-lane, 94-record exhibit (compact content 696px at 1440x900 versus 4,410px comfortable in local Chromium 1255), heading names, the pinned axis in both orientations and 44px coarse-pointer targets. Compact span grouping: pure fixtures cover interval, ongoing, unknown-end and uncertain members grouping with spanning bounds, routes to the group, internal edges and deterministic expansion on zoom; Chromium checks the 16-lane, 91-lifespan, 83-relationship Exhibit H fits all titles in a 960x700 plot at 1440x900 horizontally, lists member endings in the inspector, expands groups when zoomed to 1800–1900 and regroups at full view. Vertical compact: Chromium checks the same exhibit switched to vertical keeps the 960x700 plot without horizontal scrolling, all 16 rotated titles inside the plot, untruncated and named as headings, whole group labels, at least 20px label boxes, no label overlap, and unchanged horizontal writing mode and grouping after switching back; at 375x812 and at 320x568 with an 18rem plot, all 16 rotated titles stay whole and within the time axis without overlap or page overflow. | Full A-I visual/input parity in both orientations is not established (including vertical drag); no physical-touch or screen-reader evaluation. P0-11 is partial: no large dense/branching case, continuous frame timing, or supported budget. No church-lineage release example. Rotated vertical labels have no reader-comprehension evaluation. |
| [Pie/donut](spec/pie-component-requirements.md) | Pure and browser fixtures target PIE-01 through PIE-07 / PIE-A through PIE-J: full-circle and tiny geometry, missing/zero/threshold disclosure, overflow and gap, drill/leaf/path and focus, label/list access, animation interruption and reduced motion, safe text and isolated mounts. The synthetic register supplies drill and both variants. | No physical-touch or assistive-technology evaluation, cross-engine results or supported scale. |
| [Network](spec/network-component-requirements.md) | Pure and browser fixtures target NET-01 through NET-07 / NET-A through NET-G: distinct identity and edge evidence, host-assigned bands and uncertainty, density and full cohort access, atomic replacement, camera/input and two-instance lifecycle. The gallery exercises 320px, short landscape and desktop in both themes. | Live sources, access/ingest and recency/frequency computation are out of scope. No physical-touch or assistive-technology evaluation, cross-engine results or supported scale. |
| [Globe](architecture/globe.md) | G1–G4 model fixtures cover projection, limb and antimeridian clipping, visible hit testing and view bounds; G6 fixtures cover filled-area interiors, holes, winding, disconnected pieces and hidden polygons. The hosted Chromium fixtures exercise pointer and list activation, drag, emulated pinch, keyboard and wheel zoom, polygon paint and picking, label collisions, device pixel ratio, reduced-motion fly-to and pausing rotation. Default label-text/background contrast is 12.50:1 (light) and 15.34:1 (dark); the minimum area-outline contrast over default fills is 3.83:1 (light) and 4.24:1 (dark), calculated from sRGB token values. | No physical-touch, assistive-technology, cross-engine, scale or real boundary-data evidence. Host token overrides are not measured. |
| [Ordinal lineage](architecture/lineage.md) | LIN-A through LIN-G target order-only spacing and stable ties, lanes, nonoverlapping cards, segment/card-interior clearance, cycles/IDs/endpoints, explicit hidden hops and member counts; Chromium keyboard/activation/drill/scope, focus, atomic updates, safe full labels, 360px, emulated touch and screenshots. | No physical-touch, screen-reader, cross-engine or supported-capacity claim. Side channels may cross other edges and grow with edge count. Hosts compute scope/context, not the library. |
| [Interactive 3D](spec/interactive-3d-requirements.md) | Per-chart suites target 3D-T/P/N. The [integrated gallery suite](#integrated-3d-gallery-acceptance) covers 3D-01 through 3D-06 across all five 3D exhibits. The 3D benchmark records matched 2D/3D cold-switch, frame-interval, selection and occlusion measurements; every gallery workload met the release targets in hosted SwiftShader Chromium. | Experimental. No physical-touch, screen-reader, cross-engine, hardware-GPU or real-display evidence. No capacity beyond the measured gallery fixtures. |

The Node 20.11 typed core check packs the private checkout, installs the tarball
offline into an empty temporary project, and resolves all ESM/declaration
entry points plus their CSS exports. See the
[private package trial](../README.md#private-package-trial) for consumer setup.
The same smoke test runs the synthetic static report from the installed
tarball without a DOM and checks SVG text escaping, deterministic output and
the exact script hash. It also checks the CommonJS network/static declarations
and compares SVG output from ESM, CommonJS and the packaged classic script.
The existing network Chromium check serves the example with a strict CSP to
check the script-free fallback, hashed script execution and independence
between charts. A separate page verifies a host script can lay out and draw a
network with the inline classic bundle while only the two exact script hashes
are allowed.

The static network fixture targets NET-A/B/D/G: optional visible text and mark
hooks, band and thread caption clearance and viewBox fit, clipped raster
images and badge slots under image CSP, and distinct activity/membership
strokes with an arrowless membership tie. Model fixtures target deterministic
band stagger and safe host overrides without a DOM.
NET-H targets accessible link names, script-free activation, deterministic tab
order and painted keyboard focus in the opted-in network. The package check
targets URL escaping and rejection of unsupported protocols. These fixtures do
not establish screen-reader or cross-engine behavior.

## Relationship-first timeline evidence

Timeline scenario K uses the synthetic dense lifespan fixture with extra
parallel links and an undated entry. The hosted Chromium case exercises named
endpoints, curves meeting card borders, the narrow fallback, link identity and
direction, date labels, focus return, and stable
calendar zoom/selection across the presentation switch. The job includes
desktop and narrow relationship views and a zoomed calendar under
`gallery-3d-evidence`; these are browser fixtures, not a reading study or
assistive-technology evaluation.

## Proportional calendar readability (L)

The local scenario L model fixture checks that a fitted boundary card reserves
its final track without moving either dated anchor. Native Chromium 158 on
Windows exercised the scenario L browser fixture at 375px vertical and 1100px
horizontal: no intersecting or internally clipped labels, Enter/Escape on the
named cluster, exact member date and focus return, aggregate-to-edge selection,
and continuations when dates or lanes were outside the viewport. The detour
fixture keeps both dated endpoints visible and verifies continuation
markers at both cuts where the wire leaves and re-enters the date window.
The synthetic guild-house plot fit its 16 lanes without cross-axis scrolling in both
orientations; 8 horizontal and 9 vertical route badges used the overflow list.

A separate loopback preview served ChurchTree's current adapter, public records
and styles with the new Graphiti modules. It used the curated cluster names
and calendar-first lane order, not a relationship-card default. At 1744x991 and
375x812, neither orientation had overlapping label boxes or internally clipped
label text. Cross-lane continuations appeared when the vertical plot scrolled
at both widths. In the Methodist 1835–1855 date filter, the 1845 split kept its
own plot button and both endpoint names, including the offscreen origin;
Enter opened its original title and date without changing the view.
Screenshots of the pre-adoption D3 view
(`150c3016e124869e57c7af69d639e6fb90a32b64`) informed the curved routes and named
groups with year spans; the old Graphiti pin had 7 desktop / 10 narrow overlaps
in the consumer's rebuilt preview. This comparison includes host wiring and is
not an isolated renderer benchmark. No ChurchTree screenshots are committed.

ChurchTree's separate integration exercised the same runtime against its
local Go content API: the clipped split opened sourced evidence by Enter
and touch emulation with the date filter unchanged. That check was not a
deployment or an upstream approval.

The prepared local TypeScript build and direct Chromium probes do not replace
the hosted Playwright, integrated gallery and installed-tarball checks. Local
registry TLS prevented provisioning the full check environment. This is not
deployed ChurchTree validation or physical-touch, screen-reader, cross-engine
or performance evidence.

## WWII readability baseline (L and M)

**P0-12 remains unfulfilled.** On `main` at `3813720`, Chromium 159.0.8154.6
on Windows rendered the [historical fixtures](../demo/ww2-fixtures.mjs) in
the compact gallery with host group names, short edge types and full phrases.
Each cell is **individual names / remaining groups**, including rendered labels
below the internal scroll boundary, not group members, list or inspector rows.
These counts are upper bounds on what a reader sees at once.

| Focus period | 1440x900 horizontal | 1440x900 vertical | 390x844 horizontal | 390x844 vertical |
| --- | --- | --- | --- | --- |
| L: fit (58 states, 10 lanes, 57 links) | 7 / 10 | 4 / 10 | 2 / 10 | 4 / 10 |
| 1936 to 1950 (53 intersecting) | 18 / 10 | 13 / 9 | 11 / 10 | 13 / 9 |
| 1943 to 1946 | 16 / 8 | 12 / 9 | 12 / 9 | 12 / 9 |
| April to October 1945 | 19 / 4 | 17 / 5 | 17 / 5 | 17 / 5 |
| 5 June 1945 (one day) | 11 / 1 | 11 / 1 | 11 / 1 | 11 / 1 |
| M: fit (23 events, 5 lanes) | 5 / 6 | 0 / 6 | 0 / 5 | 0 / 6 |
| April 1944 to September 1945 (11 events) | 3 / 3 | 1 / 3 | 1 / 3 | 1 / 3 |

L misses 25 individual names at desktop fit and 80% in 1936–1950.
Horizontal fit requires 220px of internal scrolling on desktop and 271px on
the phone. The screenshot-only questions cannot all be answered. Vertical
compact still rotates text.
M has no edges. It misses 20 names at desktop fit and still groups VE Day,
Potsdam and the Japanese surrender in the final window. Across all 28 views,
**zero** rendered node or group boxes overflowed internally by more than
1px on either axis. That does not establish readable text or sufficient expansion.

**P0-12.1 and P0-12.5 remain unmet on `main` at `2b5d732`.** The renderer is
unchanged since [PR #39](https://github.com/caltseng/graphiti/pull/39)
(`3813720`); the observed labels below come from that browser run. At the
one-day zoom, the four occupation zones
share the title `French occupation zone` with `4 entries · 1945 – 1949`;
the other three names cannot be read from the card. The WWII host uses
the first member's name; without a host title the renderer uses only
`N entries` (for example `4 entries` for four members). The combined badge
`4 × split` shows a type and count without the endpoints or dates. Single
badges included `annexation`, `succession`, `claim`, `merge` and `split`
rather than full phrases such as `occupied as`. Activating a group or
combined route opens the separate inspector, not the required in-place
preview on hover, keyboard focus and tap. A combined route's inspector
lists the relationships but does not show each date without selecting it.

To reproduce, run `npm run demo` and open the [local gallery](README.md#local-gallery)
at each CSS viewport above (light mode, scale 1, reduced motion). In exhibits I
and J choose each **Focus period** in order, switch orientation and repeat.
After layout settles, run in the browser console:

```js
for (const id of ["states", "war"]) {
  const plot = document.querySelector(`#${id} .gt-labels`);
  const labels = kind => [...plot.querySelectorAll(`.gt-${kind}-label`)];
  const nodes = labels("node"), groups = labels("group");
  console.log(id, nodes.length, groups.length, labels("edge").map(b => b.textContent),
    [...nodes, ...groups].filter(b => b.scrollWidth > b.clientWidth + 1 ||
      b.scrollHeight > b.clientHeight + 1).map(b => b.textContent));
}
```

The [states](gallery/ww2-states.png) and [events](gallery/ww2-events.png)
captures are separate 1280x900 fit examples from native Chromium, not the
measurement viewports. The earlier `2a3dacb` standalone review reported
9 desktop and 2 phone state names at fit, six desktop groups in 1943–1946,
`4 entries` at one day, `↗` or counts (`Link` / `N links` when switchable),
and clipped French Committee and Operation Barbarossa names. Its supplied
module actually contained 57 states and 56 links, not the reported 58/57.
The gallery adds the French Fifth Republic and its constitutional transition,
uses different available space and supplies titles. This is not a matched
before/after comparison.

## Calendar readability results

**Detail relationships (D3).** At a 1440-by-900 CSS-pixel viewport, native
Chromium rendered the [decades](gallery/ww2-decades.png), [years](gallery/ww2-years.png)
and [months](gallery/ww2-months.png) mock ranges with no overlapping or clipped
card/route labels in the measured plot. Thirty-six, five and one relationship
controls, respectively, were in overflow at the measured scroll positions. The
decades list includes the dated sentences for simple “became” arrows. The June 5, 1945 occupation sentence
stayed on the plot and its preview contained all four original edges. The
years capture names both Free France and the French Civil and Military Command
as predecessors of the French Committee of National Liberation on June 3, 1943.
The [later decades window](gallery/ww2-reunification.png) includes the October 3,
1990 accession, which is outside m2's date range. At 390-by-844, plotted labels
were at least 12px and did not clip in either orientation. Distant endpoints
use named buttons; the chronology remains a separate reading order. These
are native browser observations, not screen-reader or physical touch results.

**D2, horizontal WWII gallery (1440x900, native Chromium).** At the m2 range,
six stacks and the remaining cards represented 57 distinct IDs. At m3 the
six regions held their own members; all 53 intersecting records had cards.
The occupation region contained exactly the four occupation zones, Bizone and
Trizone. At the m4 range only the four zones intersected the view. Group text
was at least 12px and no group heading, stack or individual card clipped text.

| Design target | Runtime at the same range and viewport |
| --- | --- |
| ![Decades design](design/mocks/timeline/m2-decades.png) | ![Named stacks with member lists](gallery/ww2-decades.png) |
| ![Years design](design/mocks/timeline/m3-years.png) | ![Individual cards inside named group regions](gallery/ww2-years.png) |

The runtime captures show the gallery exhibit, including its controls and
transition list; they do not have the prototype's full-width canvas. Groups
use extra measured rows rather than moving dates. Relationship paths and the
phone vertical layout are separate stages.

### Desktop overview

Actual Chromium captures of the WWII fixture, 1440 × 900, 1860-01-01 to
1993-01-01. The comparison mount pads the camera extent, not the record dates.
All ten lane headings fit; 37 individual labels, six exact-member eras and three
landmark controls are shown. The mock uses a separate title gutter and more
space between lanes; the integrated plot keeps its normal toolbar and axis.
These overview comparison mounts predate the calendar-context stage.

| Design reference | Rendered component |
| --- | --- |
| ![Light overview mock](design/mocks/timeline/m1-overview.png) | ![Actual light history bands and named landmarks](gallery/overview-m1.png) |
| ![Dark overview mock](design/mocks/timeline/m12-dark-overview.png) | ![Actual dark history bands and named landmarks](gallery/overview-m12.png) |

### Phone overview

Chromium at 390×844, 1910-01-01 to 1992-01-01 (exclusive), at device scale 1.
The comparison mount pads only the camera extent. The runtime renders ten
lane strips, 58 named bodies, six exact-member eras and three dated landmarks.
The Germany era boundaries and each member tick match the projected source dates.
The component has no nested plot or horizontal page overflow. Emulated touch
targets measure at least 44×44 CSS pixels, and tapping an era reveals its exact
dated members. Keyboard selection, reveal and focus return retain the date window.
Grouped occupation administrations show authored role text; successive
provisional governments are not muted merely because they share an era.

| Design reference | Rendered component |
| --- | --- |
| ![m6 phone overview mock](design/mocks/timeline/m6-phone-overview.png) | ![Actual phone overview with proportional strips, era member rows and dated landmarks](gallery/overview-m6.png) |

The comparison is taller because every member has its own row, body names wrap
instead of being cut off, and controls use the regular toolbar and tap sizing.
It shows the runtime fixture's authored roles and full landmark dates; this
comparison predates D4's calendar-context stage. The integrated gallery now
shades the authored periods behind each phone overview strip and identifies
their names and full dates in the key. The touch
and keyboard evidence is browser-based, not a physical device or screen reader
conformance result. See the [same view in the gallery](gallery/ww2-phone.png).

### Detail cards and earlier calendar measurements

The D1 horizontal card-layer probe (Edge 159 on Windows, 1440x900) found
57/57 names in m2, 53/53 in m3, and 53/53 in Scenario L's 1936–1950
window. The 1943–1946 month view still named 36/36 with no groups.
No measured card rectangles overlapped or clipped their text in those windows.
Counts include cards below the fold. These D1 measurements predate the D2
group containers and D4 axis context, and do not validate them or D3 routes.

The D4 focused native Chrome 158.0.8127.108 probe on Windows 11 Pro
(Ryzen 9 5900HS, 1440x900 viewport, scale 1) found 23 individually named
Scenario M entries at fit and all 11 in April 1944–September 1945.
At the m4 range it found 11 host-supplied event labels, with no measured
event-label intersections or own-span collisions in either orientation.
An approximate year retained its qualifier and dashed window with no exact
point. Enter opened original event details; Escape restored focus and retained
the graph selection. These are focused native desktop checks, not the
unavailable local Playwright suite, physical-touch or assistive-technology
evidence. Compare the [m4 mock](design/mocks/timeline/m4-months.png) with
the [runtime capture](gallery/ww2-months-m4.png): both use a 1440x900
viewport and the May 1944–January 1946 range; the runtime capture expands
the gallery section to 1424px and hides the surrounding exhibits for comparison.
The ordinary [gallery capture](gallery/ww2-months.png) retains its 1136px
section. D2's named containers and D3's relationship layer are integrated;
event tracks remain separately measured. The host now supplies the event heading,
and month-level relationship captions use month precision while retaining exact
source dates in accessible names and details. A measured gutter now aligns event
and graph lane headings on wide horizontal month views. The runtime still differs
from m4 in track and relationship presentation and overall composition; full
mock parity is not established. The horizontal event rows were compacted after D2/P integration;
the same native probe still found no label, own-point or own-span collisions.
Event controls are transparent over at most one visible period, whose default
light and dark tokens meet 4.5:1 for both the emphasized event name and muted
date; multiple periods retain the paper backing. The event control measurement
uses the same name/date typography as the rendered control.
With the same event-heavy fixture in flowing vertical mode, which now uses the
V lane columns, a native Chrome probe measured 1044/1044, 362/362 and 292/292
scroll/client widths for the plot at 1440px, 390px and 320px windows. At 1440px the event label column sits before the lane columns; at 390px and 320px the
events take their own block above the single picked lane column. No event ID
was dropped, the view did not change, and no event label overlapped another
label, its own point or span, a card or a relationship caption. Lanes outside
the picked columns are V's documented lane-picker behaviour.
In that two-block layout, a native Chrome probe placed the pointer on the lane block's
rendered period end (1945-09-02). It zoomed with Ctrl-wheel in a 390px host inside a 1440px
window and in a 390px window. It also used emulated two-finger pinches in a 390px window,
with three moves per gesture and a repaint between moves. After every repaint, in both
directions, the rendered edge stayed within 1.1px of the pointer. Before the fix, zooming over
the lane block anchored to the domain end, 1946-01-08. A continued pinch also lost the
anchor's block when the events block resized. A Ctrl-wheel from years (one shared block) into
months (separate events block) and back kept the lane edge within 2.6px of the pointer.
When the block was tracked by index rather than as events or lanes, it was 2,937px off.
Multi-move pinches from years into months and back stayed within 2.9px after every repaint.
When the block was reclassified during the gesture instead of when the gesture started, it was 1,949px off.
Mouse drags of 3x40px in both directions, at years and at months, moved the domain and kept
the edge within 0.4px of the pointer. One uninterrupted pinch from years into months and back to its
starting separation (scale factor 1 on its last sample) stayed within 3.9px after every repaint,
ending 0.4px from the pointer.
Panel height is reduced as needed to respect the host's plot-height limit.
The previously failing 1943–1946 vertical gallery window also fit both axes
at 1440x900 and emulated-touch 390x844 with no measured card clipping or
overlaps; its Second Republic column card reads `Apr 1945 to ongoing` and keeps
`1945-04-27` in its accessible name.
Fixed-height vertical hosts have not been verified for dense annotations.
After the phone-overview integration, the native Chrome probe found 20 shaded
strip bands and both sourced period names in the phone key. In a separate
flowing vertical fixture, five panels were reduced from 770px to 600px each;
a focused relationship-preview row and view state survived the height-cap retry.

| m4 design | Runtime at the same range and viewport |
| --- | --- |
| ![Month design with wartime events and group regions](design/mocks/timeline/m4-months.png) | ![Month calendar with sourced events, shaded period and group regions](gallery/ww2-months-m4.png) |

After the baseline above, native Chromium 159 on Windows at scale 1 measured
the checked-in gallery, not a copy of the draft. Counts are individual cards
/ intersecting records, with groups in parentheses. L has 58 records and 57
relationships; M has 23 records. The phone run emulates touch, not physical
hardware; it is not a matched pointer comparison with a desktop-pointer baseline.

| Exhibit and period | 1440x900 horizontal | 1440x900 vertical | 390x844 horizontal | 390x844 vertical |
| --- | --- | --- | --- | --- |
| L fit | 31/58 (7) | 55/58 (1) | 58/58 (0) | 55/58 (1) |
| L 1936–1950 | 53/53 | 53/53 | 53/53 | 53/53 |
| L 1943–1946 | 36/36 | 36/36 | 36/36 | 36/36 |
| L April–October 1945 | 28/28 | 28/28 | 28/28 | 28/28 |
| L June 5, 1945 | 15/15 | 15/15 | 15/15 | 15/15 |
| M fit | 23/23 | 23/23 | 23/23 | 23/23 |
| M April 1944–September 1945 | 11/11 | 11/11 | 11/11 | 11/11 |

No nested plot overflow, intersecting label rectangles or internally clipped
cards in these 28 views. The four occupation zones have separate names at both
1945 zooms. Run `npm run test:browser` for the automated L/M matrix. For
manual counts across repeated axes use `#states .gt-viewport` or
`#war .gt-viewport` instead of the baseline's first `.gt-labels`.

Read the [overview](gallery/ww2-overview.png) without opening details:
the June 5, 1945 rows name American, British, French and Soviet occupation
zones; June 3, 1943 shows Free France and French Civil and Military Command
merging into the French Committee of National Liberation. The German Democratic
Republic acceded to the Federal Republic of Germany on October 3, 1990.
Polish exile politicians joined the Provisional Government of National Unity
on June 28, 1945.

**Visual limits.** These are calendar comparisons, not a completed semantic
zoom ladder. Decades and years now include the D2 groups above;
[months](gallery/ww2-months.png) overlays host-supplied events on the states exhibit.
[Selection](gallery/ww2-focus.png) shows the selected story described below.
The [phone overview](#phone-overview) replaces the earlier phone fit layout.
Named endpoint controls are in the transition list rather than at every wire
end. Dense crossings and the long list remain visual limitations. Use
`node demo/capture-gallery.mjs ww2-overview ww2-decades ww2-years ww2-months ww2-focus ww2-phone`
to reproduce the comparisons (requested ranges clamp to the fixture extent).

The [vertical desktop](gallery/ww2-vertical.png) and
[vertical phone](gallery/ww2-phone-vertical.png) show vertical at fit, which is
the overview level and keeps all lanes in repeated panels; detail levels use
the stage V columns below.
The [group](gallery/ww2-preview-group.png) and
[combined split](gallery/ww2-preview-route.png) gallery previews use fit. At
1938–1952 the [phone sheet](gallery/ww2-phone-preview.png) shows the American
zone's incident links because it renders as an individual card. Reproduce with
`node demo/capture-gallery.mjs ww2-vertical ww2-phone-vertical ww2-preview-group ww2-preview-route ww2-phone-preview`.
The D4-integrated preview images were captured with native Chrome and a
synthetic pointerover after focus; programmatic focus alone did not open them
in that capture probe. The local hosted Playwright capture was unavailable, so
this does not establish keyboard preview behavior or a passing capture command.

#### Stage V vertical columns (m7, m8, m14)

Local headless Chrome captures of the WWII states fixture through
`mountTimeline` at the mock ranges and viewports: [m7](gallery/vertical-m7.png)
(1905–1962, 1440×900, Germany, Austria, Czechoslovakia, Poland and France
chosen as columns), [m8](gallery/vertical-m8.png) and dark
[m14](gallery/vertical-m14.png) (1930–1960, 390×844, Germany). Each image shows
the checked-in mock on the left and the runtime capture, cropped to the
controls and plot, on the right.

| Check | m7 | m8 / m14 |
|---|---|---|
| Level, orientation | decades, vertical | decades, vertical (automatic below 600px) |
| Time axis | 1,938px for 57 years | 1,938px for 30 years |
| Label overlaps / clipped labels | 0 / 0 (31 labels) | 0 / 0 (8 labels) |
| Smallest rendered text | 12px | 12px |
| Page or plot horizontal overflow | none | none |

Anchors and leader starts equal the projected true start dates (Nazi Germany,
West and East Germany measure the same pixels per day), and every card in a
lane shares one left edge. Additional local runs at 1440×900 years
(1938–1947), 390×844 months and 1280×800 default columns also had no label
overlap or overflow. At 390×844, selecting a node in a hidden lane added that
lane, and switching orientation kept the same domain and selection. The overview
stays horizontal on phones.

Differences from the mocks: cards use the D1 card text (full source dates,
not year ranges), D3 relationship captions are full sentences rather than the
mock's short phrases, world-war period bands do not appear in these
captures, and lane order follows the model rather than the picker order.
The Chromium suite asserts m14 geometry; m7/m8 were checked
with the local captures above.

#### Explicit horizontal phone detail

On main at `fea60af0c555cc14d3272278b39e821b195740c9`, the States and governments gallery at 390×844 used a
331px-wide plot with no horizontal scroll at any of these three ranges. The
matched native Chrome 158.0.8127.108 run kept the same data, ranges and
explicit horizontal setting. It scrolled the plot 150px at each level; the
axis moved exactly 150px with the marks. The page stayed at 390px, and the
same plot widths and date spacing fit inside a 320px page via plot-local scroll.
For the matched comparison, build and serve each revision separately, use a
390×844 touch viewport at device scale 1, set the States gallery domain to each
window below, and switch from automatic vertical to horizontal. The committed
candidate captures show the scrolled slice around June 1945.

| Gallery window | Baseline time axis | Scrollable time axis (excluding insets) | 390×844 capture |
| --- | ---: | ---: | --- |
| May 1944–January 1946 | 299px | 2,433px | [Months, with June 1945 occupation members](gallery/ww2-phone-horizontal-months.png) |
| July 1936–August 1950 | 299px | 2,031px | [Years, with titled occupation group and dated member cards](gallery/ww2-phone-horizontal-years.png) |
| January 1905–January 1962 | 299px | 2,508px | [Decades, with the stacked occupation era](gallery/ww2-phone-horizontal-decades.png) |

Local label and tick measurements at both widths found no overlaps or
content clipping on the full canvas and a 12px minimum. A forced 14px classic
scrollbar did not introduce vertical plot overflow. The viewport shows
only the scrolled slice. Mouse drag and one-finger horizontal swipe moved
that slice without changing its domain. Wheel zoom kept the date under the
pointer within one pixel before and across a level change. A two-finger pinch
kept its start date under the midpoint after repainting from decades to phone
overview and continuing to zoom. Keyboard zoom returned to decades with the
same date centered in the visible plot. The selected June
1945 member and its keyboard focus survived both host-size and orientation
changes.

The P-stage comparisons used the 1905–1962 window at 1440 × 900 (light group,
light route, dark route) and 390 × 844 (group sheet), with the foundation's
measured membership. The occupation preview lists four desktop and three phone
members, not the mock's six-member curated group. The route preview lists all
four original directed relationships and their exact dates, but the measured
route opens from overflow rather than an on-plot badge. Comparison evidence is
for the preview surface only; plot styling and curated groups are separate
stages. Native Chromium input exercised hover, keyboard and emulated touch;
physical touch and assistive-technology testing were not performed.

### Zoom transitions (T)

The `T:` cases in `test/browser/timeline.mjs` cross all three thresholds in
both directions, including reversals inside the 15% return margin. They
check selection and keyboard focus, including return to the exact member
after a fold, and distinguish bidirectional gesture scrubbing from a wheel
notch that skips the scrub range. They also verify that a context line
starts revealing during a same-level pinch. The step, preview, and
reduced-motion durations are 220 ms, 160 ms, and 100 ms respectively. The focused native Chrome run
(158.0.8127.108) covered the threshold sequence, touch emulation, dates,
and timing; it was not physical touch or assistive-technology testing.

The PR's paired captures use the framework test's matched cases (m1–m4,
m6, m12, and m14), at 1440 × 900 or 390 × 844 before capture of the
scrollable page. These are settled frames, not evidence of motion by
themselves. The runtime still uses generic camera controls rather than the
mock's level buttons, full relationship sentences and dates rather than
editorial captions in the detail views, and a taller page. The matching
overview fixture does not show the mock's world-war shading on desktop;
the phone overview and months cases include it.

### Selected story (S, m5)

Native Chrome on Windows at 1440 × 900, scale 1, the gallery's states exhibit
at 1866-01-01 to 1993-01-01 with German Empire selected. The component finds
the mock's 16 entries across 3 lanes and 19 relationships: German Empire's
structural line plus Federal State of Austria and the First Czechoslovak
Republic as contributors, not ancestors (First Austrian Republic stays out).
The panel lists 16 dated sentences in date order; the 1945 occupation sentence
bundles four original edges whose targets are separate, pressed-state edge
controls. Selecting one keeps the story; Escape clears it and restores the
overview. Members are full cards (41 member plot controls in all); 90 other
plot controls remain focusable grey lines with their full accessible names,
and seven quiet lane headings stay readable. Member curves cross lanes,
including the 1938 cession from Czechoslovakia.

| Design reference | Rendered component |
| --- | --- |
| ![Selected story mock](design/mocks/timeline/m5-focus.png) | ![Actual German Empire story](gallery/ww2-focus.png) |

Remaining differences: the gallery exhibit is about 1,136 px wide, so the plot
beside the 22rem panel is 740 px rather than the mock's full-width plot; quiet
rows keep the 24 px pointer target instead of hairline spacing, so the plot is
taller; quiet bodies use the 3:1 leader grey and muted lane titles rather than
the mock's lighter fades; the heading is the generic "Selected story" with
"entries" and "lanes" instead of the mock's editorial title and
"bodies / countries"; the decades-level transition list and overflow (45
non-story captions) remain below the plot. Vertical orientation retains its
normal plot emphasis, and a mounted timeline under 1100 px of inner width
stacks the inspector even in a wide window. Reproduce the wide view with
`node demo/capture-gallery.mjs ww2-focus`.

## Ordinal lineage evidence

Revision `b45ea5c27630655c95f0bbb65fc7a601a5ce1474` passed the
[typed core, model fixtures and installed-tarball check](https://github.com/caltseng/graphiti/actions/runs/49303097820)
and [network plus lineage Chromium job](https://github.com/caltseng/graphiti/actions/runs/49303098001)
on hosted Ubuntu 24.04 with Node 24.22.3 and Chromium 145.0.7632.6. The four
new pure cases cover LIN-A through LIN-D; all three lineage browser cases
(LIN-E through LIN-G) passed, including 360px and injected touch/cancel.
After integration with the bars exhibit, [network plus lineage Chromium run 49313476420](https://github.com/caltseng/graphiti/actions/runs/49313476420)
passed the lineage suite, including scoped focus restoration and fitting an oversized
focused card after resize at high zoom. It rendered the current Exhibit F PNG at
1280 by 900, light theme, device scale 1, reduced motion; the downloaded artifact
was visually inspected. The existing exhibit screenshots were not rewritten.

The prepared local writer environment had Node 20.11.0 and no TypeScript or
Playwright installation. No dependencies were installed there; focused script
syntax, whitespace and explicit gallery asset HTTP checks ran locally, with the
repository's hosted environment providing compiled and Chromium evidence.
This is evidence for the lineage slice, not a new whole-library release claim.

## Fixed bars evidence

The [fixed bars contract](spec/bars-component-requirements.md) has focused pure
fixtures in `test/bars.test.mjs` (BAR-A through BAR-D) and Playwright coverage in
`test/browser/bars.mjs` (BAR-E through BAR-H). The latter targets horizontal and
vertical geometry at 360/768/1280px, table accessibility snapshots, published
strings and reasons, source notes, unplotted-versus-zero, reduced motion,
forced colors, safe text, lifecycle and the gallery's no-JS fallback.
`Graphiti bars Chromium` retains screenshots for both orientations at all three
widths and the synthetic gallery exhibit.

Run `npm run build && node --test test/bars.test.mjs`, then
`npm run test:browser:bars` and `npm run test:package` in the documented Node 24
environment. Initial implementation environment: Node 20.11.0, no installed
TypeScript/Playwright dependencies; only script syntax and whitespace checks
were available locally. [Hosted bars run 49302696834](https://github.com/caltseng/graphiti/actions/runs/49302696834)
passes all five browser tests on revision `223aeee253e43b802e330f50209118631641339e`.
The 360/768/1280px horizontal and vertical screenshots were inspected; the
1280px horizontal gallery capture is committed in `docs/gallery/bars.png`.
The typed-core hosted check on that revision covers the four new pure-model
tests and installed-tarball declarations/exports.
These fixtures are not a screen-reader, physical-device, WCAG-conformance or
cross-engine evaluation. No supported category-count or latency budget is claimed.

## Timeline focus-return evidence

`Graphiti timeline Chromium` intermittently failed the B/C/F/G Close-details
focus check on unchanged timeline code (for example
[run 49307471967](https://github.com/caltseng/graphiti/actions/runs/49307471967)).
Instrumented hosted runs showed that focus moved to the original group label
synchronously and stayed on the replacement label after the repaint queued by
clearing the selection. The assertion resolved the label through a locator and
evaluated it in a later step, so a repaint in between compared a detached
button. Under CPU contention with `timeline-3d.mjs` running in parallel, 22/60
and 16/60 instrumented repetitions failed; 11/15 unfixed loops of the hosted
`node --test test/browser/timeline.mjs test/browser/timeline-3d.mjs` command failed.
The check now reads the focused mark key in one evaluation, requires the original
group mark both immediately after closing and after the next repaint. It passed
15/15 loops of that command, 15/15 with every core saturated and 40/40 focused
B/C/F/G repetitions under contention
([run 49320237956](https://github.com/caltseng/graphiti/actions/runs/49320237956)).
That run used temporary diagnostic workflows that are not part of the hosted checks.

## 3D network evidence

`test/network.test.mjs` targets 3D-N's world-space radial identity, direction,
cyclic relationships and explicit unsupported-geometry diagnostic.
`npm run test:browser:network` exercises both network modes and fixture sizes
(frequency 8 nodes / 5 edges; dense recency 61 nodes / 48 edges) with native
WebGL2 and Playwright Chromium. It checks foreground depth picking, keyboard
orbit/pan/zoom, fit/reset, reusing the same selection and evidence across mode
and observation changes, 320px layout, explicit recovery from context loss, and
teardown during the first WebGL2 startup fallback.
The [hosted network run](https://github.com/caltseng/graphiti/actions/runs/49338692696)
passed on revision `10e431fece0b9b67bc099e862a755271c7c634a8` (Ubuntu 24.04,
Node 24, Chromium 145.0.7632.6 using SwiftShader). It captured the default 2D,
resting frequency 3D and rotated recency 3D views at 1280 by 900, light mode,
DPR 1 and reduced motion; the three images were inspected. Local Chromium
was not available in the prepared writer environment.
This is functional evidence, not continuous-frame or selection latency data.
Matched device timings, physical touch, assistive-technology and cross-engine
evaluation remain outstanding. Neither the mesh budget nor these fixture sizes
establish a supported interactive capacity.

## Reproduce the benchmark

Use Node.js 24 and the Playwright Chromium version selected by the repository:

```sh
npm install --ignore-scripts --no-package-lock
npm exec -- playwright install chromium
npm run build
npm run benchmark
```

The harness uses the actual gallery on a loopback HTTP server, headless Chromium,
1280 x 900 CSS pixels at device scale 1 and reduced motion. It checks that
all seven 2D instances render, that each timed control changes component state,
that branded assets load at desktop and 320px, and that the gallery requests
only local assets. It discards one warm-up and reports min, median and max
from seven runs in one browser context, with OS, CPU, memory and runtime
versions. Compare only matched environments and workloads.

- Gallery navigation measures navigation start through a double animation frame
  after document load, module setup and confirmed chart DOM. Workload: timeline
  14 nodes / 8 edges plus 5 / 0; pie 24 hierarchical records (17 immediate
  categories); network 8 nodes / 5 edges plus 61 / 48.
  The current gallery also mounts bars with six records and lineage with
  4 cards / 3 edges / 3 lanes; integrated navigation measurements are not workload-matched
  to the older hosted baseline below. Isolated timeline workload definitions
  remain unchanged.
- Button timings measure an in-page DOM click through the same frame boundary,
  including the state change: station timeline zoom, inventory donut-to-pie
  toggle and recency network zoom. This includes frame scheduling but not device
  input dispatch, compositor presentation, screen-reader latency or continuous
  pan frame rate.
- Isolated timeline mount includes model creation, DOM setup and the frame
  boundary for 100, 1,000 and 10,000 consecutive daily points, one lane and zero
  edges. A separate topology probe has 100 points (four per day), 99 edges, a
  50-node trunk and one leaf per trunk node. Zoom uses the same in-page button
  timing. None of these workloads represents large, dense or branching graphs
  across an arbitrary range of dates and label sizes.

The required `Graphiti timeline Chromium` check logs the structured measurements.
The timings are observations, not pass/fail thresholds.

### Hosted baseline

[Chromium job 151326933317](https://github.com/caltseng/graphiti/actions/runs/49191315233/job/151326933317)
measured revision `e37a43c9a02a2769e7cb27dcdae1fdf3bbd6b966` on the GitHub-hosted
Ubuntu 24.04 x64 runner (kernel `7.0.0-1020-azure`, AMD EPYC 7763, 4 logical
CPUs, 16,760,320,000 bytes RAM, Node 24.22.3, Chromium 145.0.7632.6).

| Workload | Measurement | Min (ms) | Median (ms) | Max (ms) |
| --- | --- | ---: | ---: | ---: |
| Integrated gallery | Navigation | 81.0 | 96.5 | 113.8 |
| Station timeline | Zoom button | 33.3 | 33.3 | 33.4 |
| Sample inventory | Donut-to-pie button | 33.2 | 33.3 | 33.3 |
| Recency network | Zoom button | 33.2 | 33.3 | 33.4 |
| 100 daily timeline entries | Mount | 32.0 | 32.1 | 32.2 |
| 100 daily timeline entries | Zoom button | 33.3 | 33.3 | 33.4 |
| 1,000 daily timeline entries | Mount | 65.1 | 65.3 | 69.0 |
| 1,000 daily timeline entries | Zoom button | 29.1 | 33.2 | 33.3 |
| 10,000 daily timeline entries | Mount | 502.7 | 559.2 | 608.2 |
| 10,000 daily timeline entries | Zoom button | 25.9 | 36.8 | 40.8 |
| 100 entries, 99 structural edges | Mount | 24.0 | 31.6 | 34.1 |
| 100 entries, 99 structural edges | Zoom button | 29.1 | 33.1 | 33.3 |

Button medians near 33 ms largely reflect the two-frame sampling boundary;
they do not resolve small differences in handler cost. The 10,000-entry cold
mount within an already loaded browser page was substantially slower than the
smaller probes, so this result does not establish an interactive capacity limit.

## Release blockers

Do not treat a green check as a release decision. Before a public release,
establish an API and compatibility policy, complete the manual
physical-touch and assistive-technology checks on supported targets, and close
the timeline acceptance/scale gaps above. No public package publication, hosted
deployment or ChurchTree/Heartbeat migration is part of this work.
## Spatial foundation evidence

`npm run test:browser:spatial` exercises a private five-triangle scene, not a
chart. The focused pure fixtures cover 3D-01/03/05 (projection and inverse,
clipping, camera limits and mesh validation). The Chromium harness covers
3D-01–05 with DPR 2, overlapping and coplanar marks, DOM controls, emulated
multi-touch cancellation, context loss/retry and two mounts. Its diagnostic
reports 20 driver-wall-clock click-plus-selection samples separately from
gallery timings. These samples include automation overhead and do not measure
input-to-visible pixels, continuous frame pacing or chart capacity.

Physical touch, screen readers, cross-engine checks, representative chart
timings and 3D-06 remain for later slices. No supported 3D capacity is claimed.

## 3D timeline evidence

`npm run test:browser` also runs `test/browser/timeline-3d.mjs` in the hosted
`Graphiti timeline Chromium` check, and `npm test` adds two pure 3D-T fixtures
in `test/timeline.test.mjs`. Together they cover:

- **3D-T placement:** world X is linear elapsed time; a one-day interval, a
  century-long interval, uncertain windows and ongoing/unknown caps keep their
  true extents; same-date entries share X and gain depth rows only; lanes recede
  in order; every typed edge keeps one route or is listed as omitted; scenes
  over 300,000 vertices throw before changing the view.
- **3D-01/03/06 gallery walkthrough:** select in 2D, switch to 3D with the same
  selection and unchanged time domain, select the one-day buoy and the
  century-long Shoal span from their own canvas marks, drag to orbit without
  selecting, use named controls with focus kept, select from the list, return
  to 2D with that selection revealed, and re-enter 3D after a theme change.
- **3D-02/04/05 probes:** three same-date labels collapse into one group whose
  details list every member and the internal relationship, and expand on
  reveal; keyboard orbit/pan on the focused stage; two mounts where destroying
  one leaves the other drawing; a rejected oversize update; context loss moving
  focus to the selected list entry and an explicit **Retry 3D** after restore;
  and a WebGL2-unavailable mount whose list and details still work.

Its diagnostics report the cold 2D-to-3D switch and 20 driver-wall-clock
selection samples for 3D canvas clicks and matched 2D label clicks. One local
development run (Windows, Node 20.11, Playwright 1.65.2 driving Edge
159.0.4402.55 with SwiftShader, not the hosted environment) measured a
316–620 ms cold switch, 3D click medians of 71 ms (p95 90 ms) and 2D label
medians of 149 ms (p95 199 ms). These include automation overhead and are not
input-to-pixel latency; read the hosted check's diagnostics for comparable
numbers. Physical touch, screen readers, non-Chromium engines and supported
3D timeline capacity remain unverified; very short spans stay true-scale and
are read from details, the list or 2D.

## 3D pie evidence

The experimental `graphiti/pie-3d` slice adds `test/pie-3d.test.mjs` and
`test/browser/pie-3d.mjs`; the existing `Graphiti typed core` and
`Graphiti pie Chromium` checks own them. The 2D pie suite is retained after
extracting the shared controller. Targeted coverage:

- **3D-P geometry:** exact model start/end angles, constant decorative
  thickness, normalized large radii, full-circle closure and open donut hole,
  tiny and missing categories, neutral non-category gap, zero/all-missing,
  rounded overflow and explicit resource cap.
- **3D-01/03:** actual WebGL2 top, outer wall, underside, empty-hole, solid
  center and gap picks, plus a side-on foreground sector occluding an
  alphabetically earlier rear sector. Canvas activation drills the original ID.
- **3D-02/05/06:** keyboard camera movement/reset, shared drill/leaf/Up/Back/reset
  and focus, same-instance mode/variant continuity, rejected invalid update,
  interrupted drag, narrow long-label list and dark theme, independent mounts,
  context loss to working 2D/list, explicit retry and teardown.
- **Review regressions:** a first canvas click or drag that moves focus off a
  non-selected list row survives the highlight-only redraw, and context loss
  while the 3D Up control is focused moves focus to the equivalent list.

These suites passed on the hosted `Graphiti typed core` and
`Graphiti pie Chromium` checks (Node 24, headless Chromium with SwiftShader
WebGL2) in [PR #23](https://github.com/caltseng/graphiti/pull/23); no local run
was available. `docs/gallery/pie-3d.png` and `pie-3d-rotated.png` were captured
by the gallery capture script in that hosted job. No physical-touch, screen-reader, cross-engine,
continuous-frame pacing, input-to-pixel latency or supported scale is claimed.
The 4,096-segment cap is only a memory/geometry bound, not demonstrated capacity.

## Integrated 3D gallery acceptance

`test/browser/gallery-3d.mjs` (`npm run test:browser:gallery-3d`) drives all
five 3D exhibits on one gallery page: both timelines, the sample register,
and the frequency and recency networks. The hosted `Graphiti timeline Chromium`
check runs it and covers:

- **3D-01/02/03/05/06:** each exhibit enters 3D with its help text and named
  controls; keyboard, button, mouse-drag and wheel orbit/pan/zoom move only
  that exhibit's camera; Home or Fit/Reset restores the reading pose. A drag
  never selects and leaves no inertia. A wheel over the plot zooms without
  scrolling the page. With all five 3D stages mounted, a wheel outside every
  plot still scrolls the page. A canvas click
  selects the same record the list names, camera moves keep that selection,
  and returning to 2D carries it.
- **3D-05/06 layout:** at DPR 2 in 320x640, 740x360 and 1280x900, in both
  themes, there is no page overflow. Canvas backing stores match their CSS
  size, buttons neither cover the plot nor overlap, button text is not
  clipped, and selection survives each resize.
- **3D-02/03 touch:** CDP touch input at 412x860 covers one-finger orbit,
  two-finger pinch and tap selection on every exhibit, without page scroll.
- **3D-04:** all five contexts are lost at once. Each exhibit shows one
  explanation, focus moves to a visible equivalent control, and the list
  works. After restore, explicit retry returns 3D. With WebGL2 unavailable,
  every 3D request explains once, even when repeated, and the 2D charts,
  lists and pickers keep working.
- **3D-05 lifecycle:** instrumented WebGL, window/document/font/media-query
  listeners and ResizeObservers return to baseline after two of each 3D mount
  are destroyed. A surviving pie keeps drawing while a network is destroyed,
  and no destroyed canvas draws again.

`test/package-smoke.mjs` also type-checks the three 3D mount signatures from
the installed tarball and finds the 3D stage rules in each shipped stylesheet.

### 3D benchmark

`npm run benchmark:3d` runs `test/browser/gallery-3d-benchmark.mjs` against the
built gallery. It prints JSON with its environment, method notes and a
`problems` list. It fails only when a measured interaction does not take
effect, not when a target is missed. It measures six workloads at 1280x900,
DPR 1, with reduced motion:

- **Cold switch:** five samples, each on a fresh page, timed from the 3D
  button click to the animation frame after the first WebGL2 draw.
- **Continuous orbit:** three 10-second Playwright mouse drags, recording
  every `requestAnimationFrame` interval, long tasks and draws on that canvas.
- **2D pan:** a matched drag on the 2D timelines and networks, asserting that
  the view actually panned. The 2D pie has no camera, so this does not apply.
- **Selection:** 20 canvas picks at positions from each mount's `locate`, and
  20 matched 2D selections: label clicks, list activations or mark clicks.
  Each is timed from the `pointerdown` event timestamp to the animation frame
  after the selection state changes.
- **Occlusion:** a pick-buffer probe at the gallery canvas size. At the
  reading pose and after orbiting 0.6 rad yaw and −0.25 rad pitch, it checks
  each record and edge anchor. The result is frontmost, covered by another
  record, no hit, or offscreen.

The [hosted run](https://github.com/caltseng/graphiti/actions/runs/49385454519)
measured revision `76d7d174e3d6c187862cfac0d62361f67bb3553b`. Its environment
was Ubuntu 24.04 on 4 vCPUs (Intel Xeon 6973P-C), Node 24.22.3 and headless
Chromium 145.0.7632.6. The renderer was ANGLE on SwiftShader Vulkan 1.3. The
run reported no problems. Times are in milliseconds, as median / p95 / max.

| Workload | Cold switch | 3D frame interval | 2D frame interval | 3D pick | 2D selection |
| --- | --- | --- | --- | --- | --- |
| Station log timeline | 55.9 / 66.7 / 66.7 | 16.7 / 16.7 / 16.8 | 16.7 / 16.7 / 16.8 | 10.3 / 26.9 / 42.7 | 16.1 / 16.3 / 16.3 (label) |
| Long view timeline | 52.1 / 55.4 / 55.4 | 16.7 / 16.8 / 16.8 | 16.7 / 16.8 / 16.8 | 10.5 / 10.9 / 10.9 | 15.7 / 16.2 / 16.3 (label) |
| Sample register donut | 51.4 / 55.5 / 55.5 | 16.7 / 16.7 / 16.8 | Not applicable | 10.8 / 25.5 / 27.0 | 14.4 / 14.8 / 14.9 (list) |
| Sample register solid | 50.4 / 50.9 / 50.9 | 16.7 / 16.7 / 16.8 | Not applicable | 10.6 / 11.5 / 27.9 | 14.5 / 14.7 / 15.1 (list) |
| Frequency network | 46.7 / 47.3 / 47.3 | 16.7 / 16.7 / 16.8 | 16.7 / 16.7 / 16.8 | 11.1 / 11.5 / 11.5 | 14.6 / 15.0 / 15.0 (mark) |
| Recency network (61 nodes / 48 edges) | 48.3 / 49.3 / 49.3 | 16.7 / 16.7 / 16.8 | 16.7 / 16.8 / 16.8 | 27.7 / 29.3 / 32.9 | 14.8 / 15.2 / 15.2 (mark) |

Each 3D orbit run drew on nearly every frame, 1,816–1,825 draws over about
1,800 intervals. No interval exceeded 33.4 ms, and no long tasks were
observed. Every workload met all three
[release targets](spec/interactive-3d-requirements.md#release-evidence-and-limits)
in this environment. Cold switches stayed under 1 s in every sample. The p95
frame interval was at most 33 ms, and the p95 selection was at most 100 ms.

| Workload (canvas CSS px) | Anchors | Reading pose: frontmost / covered / no hit / offscreen | Rotated: frontmost / covered / no hit / offscreen |
| --- | --- | --- | --- |
| Station log (1118x468) | 20 | 19 / 1 / 0 / 0 | 18 / 2 / 0 / 0 |
| Long view (1118x468) | 5 | 5 / 0 / 0 / 0 | 4 / 0 / 0 / 1 |
| Donut (1086x432) | 16 | 16 / 0 / 0 / 0 | 16 / 0 / 0 / 0 |
| Solid pie (1086x432) | 16 | 15 / 0 / 1 / 0 | 16 / 0 / 0 / 0 |
| Frequency network (655x432) | 13 | 12 / 1 / 0 / 0 | 9 / 4 / 0 / 0 |
| Recency network (655x432) | 109 | 102 / 7 / 0 / 0 | 104 / 5 / 0 / 0 |

Limits and caveats:

- **Occlusion is expected, so canvas picking is never the only route.** At
  the reading pose, 1 of 20 station-log anchors, 1 of 13 frequency-network
  anchors and 7 of 109 recency anchors are covered by another record. The
  rotated pose hides up to 4 of 13 frequency anchors. One solid-pie anchor
  missed every mark. Every covered or missed record stays reachable from its
  list, picker or network **Reveal selection**. Anchors are probe points
  inside each mark, not its whole visible area.
- **Headless frame pacing is capped at 60 Hz.** The intervals show that
  drawing keeps up with headless Chromium's 16.7 ms `requestAnimationFrame`
  cadence. They are not compositor presentation, input-to-pixel latency or
  real-display smoothness. Picks include renderer readback and the next frame.
  Automation input, not hand-driven input, generated every sample.
- **Gallery workloads only.** The largest measured passing workloads are
  these fixtures: the 61-node, 48-edge recency map; the 14-entry station log;
  and the 16-category root pie. No larger or denser workload is measured, so no
  supported capacity beyond them is claimed.
- **Not performed:** physical touch on real devices, screen-reader
  walkthroughs, Firefox/Safari or other engines, hardware GPUs, high-refresh
  displays and manual visual review on devices. Hosted SwiftShader Chromium is
  regression evidence only. 3D remains experimental, and nothing here is a
  WCAG certification.

The same job retains the benchmark JSON and a full gallery capture in its
`gallery-3d-evidence` artifact. `docs/gallery/explore-3d.png` and
`timeline-3d-mobile.png` come from that capture and were inspected. The mobile
view shows that the 3D station log remains legible but compact at 390px; read
exact dates from the list there.
