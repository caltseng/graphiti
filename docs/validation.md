
# Integrated validation

Graphiti is a private preview. Desktop Chromium is not a browser or device
compatibility matrix, and automated keyboard tests are not assistive-technology
evaluation.

| Contract | Targeted evidence | Unfulfilled or unverified |
| --- | --- | --- |
| [Timeline](spec/timeline-library-requirements.md) | Model and Chromium fixtures cover truthful dates and spans, ancestry, compact lanes, grouping and route details, input, resize and teardown. See [production-scale evidence](#production-scale-timeline) and [stress measurements](#timeline-scale-benchmark). | No physical-touch or screen-reader evaluation or cross-engine capacity claim. Rotated vertical labels have no reader-comprehension evaluation. See also [P0-12](#calendar-readability-results). |
| [Pie/donut](spec/pie-component-requirements.md) | PIE-01 through PIE-07 / PIE-A through PIE-J cover geometry, missing values, drill and focus, [label fit and list access](#pie-label-fit), [drill motion](#pie-drill-motion), and mount isolation. | No physical-touch or assistive-technology evaluation, cross-engine results or supported scale. |
| [Network](spec/network-component-requirements.md) | NET-01 through NET-08 / NET-A through NET-I cover identity, typed edge evidence, bands and uncertainty, full cohort access, atomic replacement, input, and dated 2D observations. The package and Chromium checks also cover static SVG, strict CSP and the [group count pill](#network-group-count-pill). | Live sources, access/ingest and recency/frequency computation are out of scope. No physical-touch or assistive-technology evaluation, cross-engine results or supported scale. |
| [Globe (G1-G8)](architecture/globe.md#globe-contract-g1-g8) | G1-G4 and G6 cover projection, clipping, holes, hit testing and view bounds; the [globe Chromium fixture](library-guide.md#globe-browser-check) covers pointer, list and keyboard access, emulated pinch, labels and reduced motion. See [M6 journey motion](#m6-globe-journey-motion). | No physical-touch, assistive-technology, cross-engine, scale or real boundary-data evidence. Host token overrides are not measured. |
| [Ordinal lineage](architecture/lineage.md) | LIN-A through LIN-G cover ordinal lanes, card-clear routing, hidden hops, scoped drill and focus, atomic updates and narrow layout. | No physical-touch, screen-reader, cross-engine or supported-capacity claim. Side channels may cross other edges and grow with edge count. Hosts compute scope/context, not the library. |
| [Fixed bars](spec/bars-component-requirements.md) | BAR-A through BAR-H cover fixed scales, unplotted values, exact strings and reasons, both orientations at 360/768/1280px, table access and forced colors. | No screen-reader, physical-device, WCAG-conformance, cross-engine, supported category-count or latency claim. |
| [Interactive 3D](spec/interactive-3d-requirements.md) | Per-chart 3D-T/P/N suites and the [integrated gallery suite](#integrated-3d-gallery-acceptance) cover 3D-01 through 3D-06. Hosted SwiftShader Chromium met the [3D benchmark targets](#3d-benchmark). | Experimental. No physical-touch, screen-reader, cross-engine, hardware-GPU or real-display evidence. No capacity beyond the measured gallery fixtures. |

The Chromium keyboard-focus regressions cover the [globe feature list](../test/browser/globe.mjs),
[timeline Stop](../test/browser/timeline-playback.mjs), and [pie mode switches](../test/browser/pie-3d.mjs)
in light DOM and open and closed shadow roots. They check the surviving or
equivalent control, including focus in a nested closed-shadow pie detail, and
confirm that focus outside the mount stays put.

The quick Windows Chromium 145 / SwiftShader run after the focus changes met
the [3D benchmark targets](#3d-benchmark) for all six gallery exhibits:
worst orbit frame p95 16.8 ms, worst 3D selection p95 35.8 ms, and longest cold
switch 104.3 ms. Quick mode uses one cold switch and two selections per exhibit.

The [Scenario E Chromium regression](../test/browser/timeline-touch.mjs) batches
contact changes before a paint. A stationary sample after adding the second
finger changed the baseline span from 58,258 to about 53,943 days; the regression
requires the original span to hold, then checks that real pinch movement zooms
and lifting one finger preserves the new span.
The [round-unit settle regression](../test/browser/timeline-glide.mjs) uses
4× Chromium CPU throttling and advances the idle timer while one contact remains
down, covering both a pinch participant and an extra touch that did not steer.
Before the fix it moves the leading edge about 185 days; the regression requires
it to hold until the final lift, then settle normally unless the last steering
contact was canceled.

### Dense split and merger names (A)

The named-calendar connector/trunk regressions (P0-12/P0-05) use 36 synthetic
records with two dated splits at 1915 and 1961 plus four unrelated connections
and a duplicated landmark sentence. On Windows Chromium they retain
the complete supplied short destination names and relationship phrase
inside the visible scrollport with the destinations and wire midpoints offscreen,
then after cross-scroll (including both endpoints offscreen), zoom and resize.
The source name is retained offscreen and omitted only beside its complete
readable header. All caption rectangles must be nonoverlapping, including
unselected context. Both orientations pass at 1440x900, 1227x870 at 1.5 device scale, 390x844 and
844x390. Desktop cases also check dark and forced-color text/surface distinction
and full opacity for selected incident captions. Four body-activation cases
cover mouse and emulated touch in both orientations, focused-era drill,
equivalent keyboard activation and mouse drag suppression. Against the original
renderer, the vertical desktop caption case has no painted caption and the
mouse trunk click remains at overview; both regressions fail. These are local
fixture results, not downstream deployment, physical-touch or assistive-technology
evidence. The [mock](design/mocks/timeline/named-connector-labels.svg) records the
intended visible-segment placement; very short plots still require the existing
full relationship list.
The merger-note scenario also checks painted captions for confirmed mergers,
generic and already-qualified reference mergers, missing phrases, case variants
and custom reference phrases, so a dashed relationship cannot become a
confirmed assertion through its visible wording.

The optional [named-lineage calendar](design/timeline-named-lineage.md) has
its own [Chromium scenarios](../test/browser/timeline-named-lineage.mjs) in
the hosted timeline entry point. The 1,500-record fictional fixture covers both
orientations, the three reveal states, full header fit, era caption clearance,
a merger joining its successor within 2 CSS pixels, lineage highlighting,
camera-stable selection, drag panning and runtime options. In the local Windows
Chromium run at 1440 × 900, interaction-to-settled-paint measurements were
131/119/109 ms (horizontal) and 140/148/169 ms (vertical) for opening eras,
opening churches and dragging, respectively, against a 450 ms test ceiling.
These are fixture results; they do not establish reader comprehension,
capacity on other browsers, or physical-touch performance.

The dense vertical connector regression uses 38 synthetic relationships and a
fresh 1440 × 900 Windows Chromium page at each lane-scroll offset. It measures
from the scroll request through two animation frames, with captions enabled:

| Lane scroll (px) | Baseline (ms) | Bounded search (ms) | Baseline captions | Bounded captions |
| ---: | ---: | ---: | ---: | ---: |
| 100 | 229 | 53 | 37 | 37 |
| 250 | 223 | 59 | 37 | 33 |
| 400 | 263 | 42 | 36 | 33 |
| 550 | 176 | 55 | 36 | 31 |
| 700 | 159 | 51 | 35 | 34 |
| 850 | 191 | 46 | 35 | 34 |

An initial 8-by-10 candidate limit took 25–42 ms but retained only 23–32
captions. The chosen 12-by-14 limit retains 31–37 captions and reduces every
matched sample. At 550 px, some optional captions move closer to their wires
and five fewer are painted. The selected relationship stays visible, captions
do not overlap one another, and the date, wire hit target, tooltip and list
wording are unchanged. These are local fixture samples, not a frame-rate
guarantee or a benchmark across devices.

The named-lineage LN-01 header regression measures actual button and content
heights on Windows Chromium. At both 390 x 844 portrait and 844 x 390
landscape, the one-line and wrapped church buttons went from 110 / 110 CSS px
to 46 / 62.25 with notes off; the shared plot inset fell from 118 to 73 px.
With notes on, the same buttons went from 129 / 129 to 46 / 91.75 px;
the tallest note in the full track set still determines the shared inset.
The scenario also checks date and note accessibility, rail alignment and
host overflow at these sizes and at 1440 x 900 and 1227 x 870 (1.5x scale).
See the portrait [before](design/mocks/timeline/church-headers-portrait-before.png)
and [after](design/mocks/timeline/church-headers-portrait-after.png), and
landscape [before](design/mocks/timeline/church-headers-landscape-before.png)
and [after](design/mocks/timeline/church-headers-landscape-after.png).

Readability coverage checks overview, opened tradition, and opened era in both
orientations, including a lane scroll, the era-span margin, and caption clearance.
The [hosted Chromium workflow](../.github/workflows/timeline-browser.yml)
captures the gallery, the Observatory timeline, and a fixture with 33 public
Church History era titles and representative relationships. The historical
fixture checks full text by band ID, including repeated titles, and ensures
captions and their leaders stay clear of wires. A compact vertical fixture also
checks the visible date on a wrapped header and painted clearance where a
connector sits beside a band in the leading plot margin. A narrow horizontal
fixture checks that a wide caption fits after the trailing wire when there is
room to reserve a margin, before the wire when only that side fits, and remains
available in the band's tooltip when neither side can fit the full word. A
390×844 horizontal fixture verifies every full caption's identity, bounds and
connector clearance, and requires three adjacent captions to appear together
when their row is fully visible. The historical matrix covers both orientations at
1440×900, 1227×870 at 1.5× scale, 390×844, and 844×390. In Windows Chromium
all eight layouts show all 33 overview captions and all three opened Lutheran
era captions without ellipses or split words. Opening a tradition took
65–84 ms; opening an era took 52–98 ms (450 ms ceiling). The opened
1960–2001 era retains its own date window, shows `1988–now` for ELCA, and
names all three recorded predecessor bodies in one note.

ChurchTree remounts the chart when its orientation buttons are used and styles
its toolbar after `mountTimeline` returns, in the same task. On Linux at 844×390
horizontal, the named stage was laid out for a 211 CSS px cross size, then
resized for 223 px one ResizeObserver frame later. Its scroll extent grew from
2954 to 3122 px. ChurchTree's gate read the scroll limit before that frame, so
it stopped short of the last track (Schwarzenau Brethren, at 2899 px) and missed
its caption. A slow sweep showed that caption fully visible at every offset
from 2784 to 2899 px. The stage now repaints in a microtask when the viewport
size has changed since the paint. In local Windows Chromium, the 844 px
restyle test failed before the change, with an extent of 2464 px after the
microtask against 2948 px settled.
With the change, the unmodified ChurchTree gate passed all eight named Church
History layouts on [Ubuntu run 50937825370](https://github.com/caltseng/graphiti/actions/runs/50937825370).
That run used ChurchTree `8fbdf681` with a flattened pack of this change.

The [hosted Ubuntu phone case](https://github.com/caltseng/graphiti/actions/runs/50901986927/job/157124517003)
omitted eight horizontal captions before the wide-font fix. Verdana in local
Chromium reproduced seven omissions at the same width, including cases where
a wire covered the end of the band. With the measured trailing room for a word
and leaders that clear the wire at their start, the same proxy showed all 33
captions. The trailing room is not reserved on narrow plots where a whole word
already fits beside a centered connector. The wide-font landscape case also
checks that a leader may resume at the edge of a wire's clearance when the
gap is small, but that no painted segment crosses a wire. The hosted fixture
uses the platform font and checks header fit after the opened-era scroll paint.

The [ChurchTree gate on Graphiti #201](https://github.com/caltseng/churchtree/actions/runs/50892029856)
reported 17 omitted names at 1440×900 in horizontal time, including “Synod
mergers and realignment.” The same ChurchTree revision and Graphiti pin
omitted 16 in Windows Chromium at that size. With only the renderer and
stylesheet substituted, the unchanged named-layout assertions reported zero
omissions, ellipses, or split words. Lutheran, Baptist, and Methodist
passed the tradition and era drill at the same four sizes in both
orientations. This is a local substitution, not a downstream deployment.

The named-lineage P0-05 regression measures the date under the pointer or
moving pinch midpoint from eras to churches at 390 px viewport width.
The longer church header changes the plot inset; local Chromium measured
0 CSS px of date drift for Ctrl+wheel and emulated pinch against the 2 CSS px
allowance. A scrolled church-level wheel zoom also holds the date and position
within the same church column as it grows (0.15 CSS px cross-axis drift).

The [wire browser regression](../test/browser/timeline-wires.mjs) surrounds
two two-input mergers and a split with 49 dated cards and survey relationships
across seven lanes. It checks five exact-dated source dots at Fit and at
1954–1990 detail in desktop Chromium at 1440×900 and 1227×870 at 1.5× device
scale, and in vertical time at 320×640. On the phone it checks each centered
source and both Harbor dots at the same partially scrolled Fit position
(`scrollLeft = 224`). A passing name stays inside the visible plot, has a
leader from its own source dot, is within 64 CSS px, leaves the full name
available, and does not cover a card or visible caption.

With the same fixture, viewports, scrollbars, and browser on Windows,
`d9899b4` missed 30 of 32 leader-linked names, including both Harbor names
in the between-lane view. The first PR revision (`9cdb337`) met the 30
centered checks but failed at the between-lane position: one Harbor leader
ran 95.5 CSS px and the other dot was unnamed. The revised placement passes
all 32 checks; matched captures are attached to the implementation PR.
In phone detail, the two merger destinations are also tested with default,
taller, wider and alternate card typography. The test adjusts lane offsets 136, 432 and 440 only
as needed to clip the source dots and show the corresponding destination
stubs. For each edge it checks the visible name prefix, full accessible
name, tab stop, no overlap and a leader within 128 CSS px of its own stub
tip, then reveals Harbor with Enter. Packing compact buttons side by side
or stacking them with `From` above the name can fit both without shrinking
the text or covering a card. Before those changes, `d24814b` dropped Harbor
with alternate card typography and both inputs with wider cards at offset 440.

The original wider-card variant used Verdana. At scroll 432 in a 320×640
Chromium 145.0.7632.6 viewport, Windows rendered both names and put Harbor's
stub tip at (257.39, 502.56) CSS px. The [matched Ubuntu run](https://github.com/caltseng/graphiti/actions/runs/50668348512/job/156346479068)
lacked Verdana and put the tip at (226.39, 502.56), with no visible Harbor name.
Changing only the card font to Arial on Windows reproduced the Ubuntu tip
coordinates; Harbor had a caption but no keyboard-reveal button. The wider
variant now uses Arial or its metric-compatible Liberation Sans with explicit
letter spacing. On Windows this puts the tip at (259.39, 502.56), close to the
original Verdana geometry. Both platforms gate the same names and geometry
at the original lane offsets, followed by the same keyboard reveal.

At lane offset 432 with Arial 14px/1.4 card text, `f0f6a27` drops Harbor
because the two controls do not fit in a single rectangle. Trying the wrapped
control in a separate gap keeps both inputs named.

With coarse-pointer emulation at 320×640 and Arial/1.36 card text, both
full-name actions in Key and lists have a hit area of at least 44×44 CSS px
and bring their respective predecessor into the plot when tapped. At lane
offsets 428, 432 and 436 no 44×44 button fits within 128 CSS px of either
wire (the nearest card-clear target is 141 px away), so before the
owner-approved caption fallback neither predecessor was named beside its
wire. With the fallback, each wire shows a plain short or truncated name
whose leader starts at its own stub tip and which covers no card, caption or
rail; the same check now also accepts such a caption, at the same distance,
when a mouse layout has no room for a button.

The year-precision variant retains the same five predecessor relationships,
seven lanes and 49 surrounding cards at 1440×900, 1227×870 at 1.5× scale,
and vertical 320×844, at Fit and detail and the between-lane phone position.
Before year starts receive naming priority, all five new regression tests fail.
The revised renderer passes all 32 source-name checks and both coarse-pointer
incoming-name tests at Fit and detail. Names stay inside the plot, retain their
full titles and do not cover cards or other captions. Hollow source windows
remain year-precision windows, not exact-day dots. Where year cards consume
the nearby source gap, a plain caption uses the incoming-tip fallback's
128 CSS px leader bound after reserving names that already fit; exact-day
source names retain their 64 CSS px bound. Key and lists retains full names
and touch reveal for offscreen predecessors; a predecessor already visible
on the chart need not show a redundant reveal button.

Desktop Arial fixtures check both source-origin and incoming fallback captions
against the actual client area, excluding scrollbar and borders. Each caption
must keep its junction leader and full title. The bounds remain 128 CSS px for
year-precision sources and 64 CSS px for exact-day sources.

The dense same-lane year fixture adds four source lifespans, five junctions
and nine surrounding calendar cards. With a 24 CSS px gutter, all six layouts
at 320x844, 390x844 and 844x390 passed in Windows Chromium with classic
scrollbars and touch emulation. Across the full calendar and host-filtered
ancestry views, the 30 visible junctions had readable names, leaders at most
64 CSS px long, and no overlap with cards or captions. PCUSA and UPCNA are
distinguishable at the 1958 merger; PCUS stays visible through the 1973 split.
These are not physical-touch or downstream ChurchTree measurements.

The curated phone Fit fixture checks 30 more junctions across the calendar
and two ancestry graphs. Named source terminals stay clear of cards, start
continuous curves and keep their names within 64 CSS px, including PCUS in
the tight-heading layout. Unlisted day splits and ordinary successions stay
out of the plot.

At 844x390, the curated calendar checks cross-lane exact-day routes in a
312 CSS px plot: the route stays continuous, and all five year junctions
remain visible, named and on their own rails. Window and host-container
clips use the visible plot bounds. A 140 CSS px clip keeps the outgoing
continuation when only the source fits; a 100 CSS px clip keeps the incoming
continuation when only the target fits. Resizing the window from 844x485 to
844x390 with a fixed plot box refits the route and keeps the five names and
visible continuation without a host `resize()` call, including after a
32 CSS px lane scroll.

Matched Windows Chromium renders of the public ChurchTree PR #386 snapshot
(`db2a61c`) with classic scrollbars confirm the five Presbyterian junctions
with that lane in view at 320x844, 390x844 and horizontal 844x390. The
`?ancestry=pcusa` view contains both mergers; `?ancestry=pca` contains the
PCUS split. All 30 in-scope curves and named terminals are visible across
these nine layouts, with leaders at most 58 CSS px. Long names can truncate
at Fit. Matched desktop calendar and ancestry captures at 1440x900 and
1227x870 at 1.5x are pixel-identical to the pinned baseline.

A fixed-height landscape plot resized between 844x520 and 844x390 toggles
the gutter without remounting. In its mixed-precision fixture, two year
junctions less than 9 CSS px apart on the Fit time axis use distinct rails.
An exact-day split stays on its source's rail, away from an overlapping
active source. Grouped source rails retain the exact start dot, known-end
cap or ongoing arrow where their dates support those marks.

A scroll regression uses 1,125 relationships and twelve 1 CSS px lane scrolls
at 320x640 Fit. Local Chromium measured 4.7 to 9.3 ms in the synchronous scroll
handler with fixed-caption reuse. The regression asserts DOM reuse, not a
timing cutoff; it does not establish cross-engine or ChurchTree performance.

## Release blockers

Before a public release, establish an API and compatibility policy, complete
manual physical-touch and assistive-technology checks on supported targets,
and close the timeline acceptance and scale gaps. Green CI and downstream
adoption are not release approval. Public publication and hosting are out of
scope; consumer repositories own their integrations.

## Hosted checks

| Check | Scope |
| --- | --- |
| Graphiti foundation docs | Tracked footprint and links |
| Graphiti typed core | Build, model fixtures and installed tarball: ESM, CommonJS, declarations, CSS and static reports |
| Graphiti timeline Chromium | Timeline including production-scale latency gates and 109/1,000/10,000-record scale, spatial foundation, integrated 3D gallery, benchmarks and gallery capture |
| Graphiti globe Chromium | Required globe interaction and M6 journey motion gate |
| Graphiti pie Chromium | 2D and 3D pie |
| Graphiti network Chromium | 2D and 3D network, ordinal lineage and static reports |
| Graphiti bars Chromium | Fixed bars and captures |

**Diagnose the first unexpected performance miss.** Before another broad
cohort, trace a small, matched baseline/candidate sample on the implicated
runner classes. Use the same workload, sampler and browser settings. Record
both commit SHAs, runner image and CPU model, and links to the runs and
traces. Use the traces to decide what to change next, not to certify timing
budgets: instrumentation can change the timings.

**Declare release evidence separately.** Before dispatching, declare one
final cohort without trace instrumentation on the proposed merge head: its
size and required coverage of the implicated runner classes, the pass rule,
and how missing runs or unsampled classes affect the decision. Size it for
that coverage; 32 runs is not a general requirement. Report misses and missing
samples rather than retrying until green. Keep the existing samplers and
thresholds.

### Ubuntu-only layout advisories

Hosted Ubuntu browser results are lower priority than primary-platform
results (Windows Chromium for the timeline and network suites). A confirmed
Ubuntu-only layout or font-metric difference must not block a PR whose
primary-platform checks pass. Compare the same assertion, fixture and PR head
on both platforms before treating a failure as Ubuntu-only.

Wrap just the affected synchronous assertion in `assertUbuntuLayout(t, item,
() => assert...)` from [layout-advisory.mjs](../test/browser/layout-advisory.mjs).
Pass the full Phalanx ID of an open follow-up for that assertion, and link the
Ubuntu failure and primary-platform pass in the PR and follow-up. The hosted
Ubuntu timeline and network browser gates set `GRAPHITI_HOSTED_UBUNTU_LAYOUT=1`.
There, the helper reports assertion failures in the test log with the tracking
ID and continues the test. Everywhere else, including the normal local
commands, the same assertion still fails the test. Don't wrap a whole test,
browser operations, correctness regressions, setup failures, or performance
budgets. Leave neighboring assertions unchanged.

The follow-up must fix the difference, verify the original assertion unwrapped
on the primary platform and hosted Ubuntu, and remove the advisory. Keep
hosted check names stable. Do not bypass a red required check; describe any
required-check or ruleset change in the PR and obtain owner authorization
before making it.

### Dense vertical Decades and Months visibility

The 10,000-record Observatory checks use a 1440x900 viewport and unchanged
ceilings: Overview 450 ms, Decades 850 ms, Years 2,800 ms and Months 2,550 ms.
Decades and Months keep full lane and relationship geometry while mounting
nearby cards and rails. Chromium checks lane scrolling, keyboard focus and
focus return, relationship reveal, and retained selection paint.

The [Decades diagnostic](https://github.com/caltseng/graphiti/actions/runs/50552236537)
measured 294.6 to 360.3 ms for Decades on EPYC 7763 and Xeon Platinum 8573C.
The [Months diagnostic](https://github.com/caltseng/graphiti/actions/runs/50532265713/artifacts/17327871270)
measured 1,048.2 ms for Months on EPYC 9V74, with 303 rails and 15 cards
mounted after pan settled. These instrumented samples are not release timing
results. The required step uses uninstrumented timings for all four levels.

#### Batched emergency-wrap probes

A hosted run measured 2,553.6 ms for the 10,000-record vertical Months zoom
on EPYC 9V74, against the 2,550 ms ceiling. A local trace of that step
spent 1,903 ms of the 2,390 ms click task in style recalculation. Each card is
measured with whole words first; one whose word overflows is measured again
with wrapping. Those second probes ran after the measurement batch, one at a
time, and each read forced a style recalculation over about 93,000 surface
nodes. The batch now repeats until no read requests a new probe, so all
probes in a round share one recalculation. Later rounds rerun only the reads
that requested a probe, and after four rounds any remaining probe is measured
inline.

Measured sizes are unchanged. Settled label, lane-title and axis rectangles
match the base for 109, 1,000 and 10,000 records in both orientations at fit
and all four levels, at 1440x900 and (except 10,000 records) 390x844. Three
sequential untraced runs each on Windows, Chromium 145.0.7632.6, Ryzen 9
5900HS:

| Local 10,000-record vertical paint (ms) | Overview | Decades | Years | Months |
| --- | ---: | ---: | ---: | ---: |
| Base `8c5726e` | 306–332 | 312–389 | 847–1,604 | 1,022–1,063 |
| Batched probes | 313–357 | 307–403 | 848–986 | 644–669 |

The assertions and ceilings are unchanged. These local samples do not
establish hosted timing.

Twenty-one fresh first-attempt hosted runs of `68ad242` (one pull request run and
20 dispatches, [first](https://github.com/caltseng/graphiti/actions/runs/52318776315)
to [last](https://github.com/caltseng/graphiti/actions/runs/52319124286)) measured the
quarantined case in the non-blocking job on EPYC 9V74 (6 runs), EPYC 7763 (5),
Xeon 6975P-C (6), Platinum 8573C (2) and Platinum 8370C (2):

| Hosted 10,000-record vertical paint (ms) | Overview | Decades | Years | Months |
| --- | ---: | ---: | ---: | ---: |
| `68ad242`, 21 runs | 241–478 | 248–574 | 1,020–1,996 | 607–1,561 |
| Hosted ceiling | 450 | 850 | 2,800 | 2,550 |

Months stayed below 62% of its ceiling. One
[EPYC 7763 run](https://github.com/caltseng/graphiti/actions/runs/52318894568/job/161808243079)
missed Overview at 477.6 ms; the other 20 passed. The fix does not reach
Overview: three interleaved local runs measured 373–391 ms on the base and
351–389 ms on the candidate. Its trace spends the step in card layout and probe
measurement (about 190 ms traced) and in drawing and laying out the new surface
(about 250 ms traced). The probe stays quarantined until Overview has margin.

#### Windowed vertical Overview

The 10,000-record Overview step used to mount distant cards and lifespan
rails along with the visible ones. A matched local Overview click trace at
1440x900 (Windows, Chromium 145.0.7632.6) isolated the cost: the baseline
`695df7d` prepared the same layout in 137 ms but spent 194 ms in the render
task. Overview now uses the same visibility window as dense vertical Decades
and Months, retaining full geometry and mounting nearby or retained marks.
Preparation stayed at 135 ms; the render task dropped to 51 ms. Its largest
style recalculation shrank from 8,792 elements (55 ms) to 316 (4 ms), and
the subsequent layout dropped from 22 ms to 2 ms.

The unchanged, untraced Overview budget probe measured 339 ms before and
182 ms after, one local sample each. The Overview lane-scroll regression
checks that previously absent rails and named keyboard controls appear,
that focus returns to its trigger without scrolling, and that selection
retains its rail and card. Local timing does not establish a hosted pass
streak; see the separate [hosted qualification cohort](#hosted-p0-11-re-enable-cohort).

#### Hosted P0-11 re-enable cohort

Twenty fresh first-attempt jobs on GitHub-hosted Ubuntu 24.04 ran the
10,000-record vertical case without tracing on
`1e0da800d1cc372c038b8729cf440ff67c9c8f03`, the merge revision of
[#220](https://github.com/caltseng/graphiti/pull/220). All 20 passed all four
unchanged ceilings: Overview 450 ms, Decades 850 ms, Years 2,800 ms, and Months
2,550 ms. The cohort included four EPYC 7763 and eight EPYC 9V74 passes.
All 20 passed the P0-11 probe, not the full required job: run 52332353746
failed [horizontal M0](#horizontal-frame-pacing-on-epyc-7763-fixed) in the
required job, while P0-11 passed in the separate quarantine job.
The case is restored to the required **Graphiti timeline Chromium** job;
the separate M0 motion quarantine remains in place.

| First-attempt run / job | CPU | Overview (ms) | Decades (ms) | Years (ms) | Months (ms) |
| --- | --- | ---: | ---: | ---: | ---: |
| [52332201486 / 161853893788](https://github.com/caltseng/graphiti/actions/runs/52332201486/job/161853893788) | Intel Xeon 6975P-C | 173.0 | 253.1 | 1,009.4 | 729.2 |
| [52332224800 / 161853972080](https://github.com/caltseng/graphiti/actions/runs/52332224800/job/161853972080) | AMD EPYC 7763 | 172.9 | 457.7 | 1,186.5 | 707.9 |
| [52332234602 / 161854003931](https://github.com/caltseng/graphiti/actions/runs/52332234602/job/161854003931) | AMD EPYC 9V74 | 161.5 | 297.1 | 1,031.7 | 811.9 |
| [52332244285 / 161854033324](https://github.com/caltseng/graphiti/actions/runs/52332244285/job/161854033324) | Intel Xeon 6975P-C | 151.6 | 240.9 | 1,114.9 | 771.3 |
| [52332253849 / 161854068516](https://github.com/caltseng/graphiti/actions/runs/52332253849/job/161854068516) | AMD EPYC 9V45 | 183.7 | 306.3 | 1,789.0 | 650.8 |
| [52332263582 / 161854101312](https://github.com/caltseng/graphiti/actions/runs/52332263582/job/161854101312) | AMD EPYC 9V74 | 191.2 | 575.8 | 1,179.1 | 713.0 |
| [52332273431 / 161854134693](https://github.com/caltseng/graphiti/actions/runs/52332273431/job/161854134693) | AMD EPYC 9V74 | 200.3 | 372.6 | 1,543.6 | 741.4 |
| [52332283795 / 161854167479](https://github.com/caltseng/graphiti/actions/runs/52332283795/job/161854167479) | Intel Xeon 6975P-C | 157.2 | 374.6 | 911.3 | 687.5 |
| [52332293800 / 161854201956](https://github.com/caltseng/graphiti/actions/runs/52332293800/job/161854201956) | AMD EPYC 9V74 | 219.4 | 542.2 | 1,180.1 | 715.6 |
| [52332304080 / 161854236274](https://github.com/caltseng/graphiti/actions/runs/52332304080/job/161854236274) | Intel Xeon 6975P-C | 142.4 | 205.1 | 846.8 | 662.5 |
| [52332313560 / 161854269166](https://github.com/caltseng/graphiti/actions/runs/52332313560/job/161854269166) | AMD EPYC 9V74 | 170.2 | 298.2 | 1,659.2 | 693.4 |
| [52332322629 / 161854302305](https://github.com/caltseng/graphiti/actions/runs/52332322629/job/161854302305) | Intel Xeon 6975P-C | 138.2 | 246.5 | 1,095.8 | 1,145.4 |
| [52332333631 / 161854342051](https://github.com/caltseng/graphiti/actions/runs/52332333631/job/161854342051) | AMD EPYC 9V74 | 195.6 | 460.2 | 1,738.4 | 2,068.4 |
| [52332344491 / 161854374891](https://github.com/caltseng/graphiti/actions/runs/52332344491/job/161854374891) | AMD EPYC 7763 | 190.1 | 310.7 | 1,196.5 | 1,017.6 |
| [52332353746 / 161854415193](https://github.com/caltseng/graphiti/actions/runs/52332353746/job/161854415193) | Intel Xeon 6975P-C | 148.7 | 239.7 | 906.4 | 623.4 |
| [52332363571 / 161854439199](https://github.com/caltseng/graphiti/actions/runs/52332363571/job/161854439199) | AMD EPYC 7763 | 180.5 | 323.1 | 1,278.0 | 656.2 |
| [52332373143 / 161854474738](https://github.com/caltseng/graphiti/actions/runs/52332373143/job/161854474738) | AMD EPYC 9V74 | 176.6 | 257.2 | 1,881.0 | 989.5 |
| [52332383552 / 161854509940](https://github.com/caltseng/graphiti/actions/runs/52332383552/job/161854509940) | AMD EPYC 7763 | 190.4 | 306.9 | 1,182.4 | 729.7 |
| [52332393741 / 161854543327](https://github.com/caltseng/graphiti/actions/runs/52332393741/job/161854543327) | AMD EPYC 9V45 | 151.2 | 267.4 | 1,321.1 | 842.8 |
| [52332402991 / 161854572501](https://github.com/caltseng/graphiti/actions/runs/52332402991/job/161854572501) | AMD EPYC 9V74 | 189.7 | 313.3 | 1,061.0 | 740.6 |

## Phone calendar click zoom

The Observatory calendar regression clicks Zoom in once from the fitted
vertical overview at 390x844 with touch emulation, and at 1280x720 at 1.5x
device scale without touch, both with full transition motion. Each viewport
runs 10 trials on fresh pages. A third case runs 5 trials where a second click
lands after the first zoom's layout preparation and before it renders. The Long
Tasks API must report no task of at least 50 ms from input until the
replacement relationship layer is mounted and rendered, and for at least
500 ms. Each trial also verifies that the button changes the visible span and
relationships finish drawing. A fourth case pans at the same span and clicks
Zoom in after the pan's preparation message but before its frame; it must
still repaint, without a long task, rather than wait for a preparation that was
never queued.

On Windows (AMD Ryzen 9 5900HS, Playwright 1.58.2 Chromium), the 109-record
fixture passed all 10 trials at each viewport and all five trials for each
interrupted-input case. First axis paint took 31.7 to 49.8 ms and the
relationship layer rendered by 60.4 to 109.0 ms. A separate diagnostic trace
recorded a 26.3 ms longest renderer task. Physical-device timings and
ChurchTree's host check were not measured.
Use `GRAPHITI_PHONE_ZOOM_TRACE` with a writable JSON path to collect one
diagnostic trace instead of the untraced cohort.

A fifth case, at 1440x900 without touch and at 390x844 with touch, clicks
Zoom in and then sends one Ctrl+wheel notch (delta -40) over the plot
background, 5 trials each, with the same sampler and window per input. Base
`bc214263` limited bounded step paint to button input, so every notch painted
in one frame task: 3/3 trials at each viewport reported one 69-91 ms long task,
with no CPU throttling, while the clicks reported none. Treating a discrete
wheel notch as a step (pinch is unchanged) failed 0/5 at each viewport. Wheel
first axis paint took 58.1-79.8 ms and relationships rendered by 82.8-124.1 ms;
clicks took 34.9-48.1 ms and 74.2-112.9 ms. Same machine and fixture caveats
apply.

### Step zoom render latency

ChurchTree's calendar scale check measures from a vertical Zoom in click or
Ctrl+wheel notch to the frame after the axis changes, at a 1.5x Chromium CPU
slowdown, and allows 100 ms. Traces of that check on Windows (AMD Ryzen 9
5900HS, Chromium 145.0.7632.6, ChurchTree production Church History data)
showed two costs after the input:

- Chromium holds posted tasks until the next frame after discrete input. That
  includes the click and the Ctrl release that follows a Ctrl+wheel notch, and
  `scheduler.postTask` with user-blocking priority as well as `MessageChannel`.
  The step zoom's preparation task therefore started about 16 ms after the
  input, and its render was posted only from there. A diagnostic variant that
  released Ctrl after the zoomed frame ran the preparation at about 8 ms.
- The tail of the paint repeated style and layout: the motion overlay, the
  playback strip and the zoom anchor each read layout after writes from the
  previous one.

A vertical step zoom is now prepared while its input is handled. Preparation
only reads layout and plans the paint. Only the first input before a frame does
this; later input in the burst keeps the queued re-preparation. The render task
is posted from the input, so it is the first task Chromium runs after the hold.
The paint reads the zoom anchor's plot origin before the motion overlay
and playback strip write. Playback reads its frame and viewport boxes before
restyling its controls, unless the header toggle is about to show. The browser
regression `a vertical step zoom renders in the first task after its click or
Ctrl+wheel input` posts a message after the input and requires the new axis
before it runs. It failed 3/3 on base `500d019` and passed 3/3 with the change.

ChurchTree interleaved runs of its wheel step at 1.5x (6 trials per cohort,
host CPU load 40-75%) used a candidate that also had the tab-stop pass
described below. They gave wheel medians of 77.9 and 83.1 ms with the change and
95.4 and 81.7 ms on base. Base had 2 of 12 wheel trials over 100 ms; the change
had none. Critical-path renderer CPU (trace `tdur`) was 34.2 and 39.7 ms
against 45.2 and 31.5 ms. With the host saturated (100% load, 8 trials per
cohort, final change), every trial of both cohorts exceeded 100 ms. Critical-path CPU was
56.5 and 54.8 ms with the change and 59.7 and 61.3 ms on base. Wall-clock
latency on this shared host follows its load, so these runs do not show the
budget holding under contention.

An earlier candidate also set calendar tab stops during the render rather than
after the paint. It made `L: world routes retain grouped targets and offscreen
sources at their real dates` fail 5/5 (base 0/5). Selection finds its requested
control by tab stop, and the render-time pass used a pre-paint offset, so it
was dropped. The same saturated host failed P0-11 selection samples over 50 ms
in both cohorts (87/96 with the change, 89/96 on base), along with M0, M3, M8
and N. These are load failures, not attributed to this change.

## Pie label fit

The [PIE-D/H browser fixture](../test/browser/pie.mjs) shows all three broad
names inside their slices at 320 and 1280 CSS pixels without covering the hole
or making the tiny, long-named slice unreadable. It checks pointer selection
through a printed name, a halo in each slice's own color, and keyboard focus
moving from a disappearing callout to the equivalent catalogue button on
resize. When the host hides the catalogue, the focused callout stays until
it loses focus. A 390 CSS pixel fixture with four long-named 7% wedges on one
side requires each to show its matching number and callout, while a tiny
slice keeps a callout. Both new checks fail on the earlier allocation.

The 16-slice gallery root showed one in-slice name and five callouts in
Windows Chromium at 1440 × 900 and 1227 × 870 (1.5 device scale). At 320 and
390 CSS pixels the same root showed the in-slice name and two matching
numbers. At 390 CSS pixels the drilled two-slice level showed both complete
names on two lines. Crowded and subpixel slices still rely on the full
catalogue; these screenshots do not establish device or browser coverage.

## Pie drill motion

Headless Chromium 145.0.7632.6 on Windows (AMD Ryzen 9 5900HS) ran three
cycles per viewport: drill into Shallow shelf and Rocky shore, then go up twice
(12 transitions per viewport). The `transitions` key was on; entrance and
feedback were off to isolate navigation. Frame intervals were sampled with
`requestAnimationFrame` while the drill layer was active; the Long Tasks API
reported no task over 50 ms.

| Viewport and device scale | Frame intervals | p95 interval |
| --- | ---: | ---: |
| 1440 × 900, 1× | 264 | 16.8 ms |
| 1227 × 870, 1.5× | 263 | 16.7 ms |
| 390 × 844, 1× | 264 | 16.7 ms |

This is evidence for the synthetic gallery, not a latency guarantee on other
devices or hierarchies. The pie browser suite also exercises leaf dismissal,
interruptions and the instant reduced/off paths. Set `GRAPHITI_PIE_SNAPSHOTS`
to a writable directory when running `npm run test:browser:pie` to save the
desktop light, desktop dark and compact dark visual fixtures.

### Pie browser quarantine

The PIE-D/H broad-slice label test runs in the required **Graphiti pie
Chromium** job again. No pie tests are currently in the
[quarantine registry](../.github/quarantine.json). The local
`npm run test:browser:pie` still runs both complete pie suites.

The [first hosted attempt](https://github.com/caltseng/graphiti/actions/runs/51616000211/attempts/1)
failed when Playwright evaluated a Bay label detached by a chart redraw.
[PR #215](https://github.com/caltseng/graphiti/pull/215) fixed the race by
finding and measuring live labels in one browser callback without changing
the assertions. The test [passed 20 fresh first attempts](https://github.com/caltseng/graphiti/actions/workflows/pie-browser.yml?query=branch%3Amain+head%3A1fb3a0d2e6d5c09c875258eca066c320d846cbfc)
on `ubuntu-24.04` after the quarantine merged, across six CPU models.

For future qualification samples, dispatch
`gh workflow run pie-browser.yml --ref main` and check the first-attempt
job log for the exact test verdict, commit and runner. A successful job
conclusion alone does not count. The
[timeline re-enable criteria](#timeline-browser-quarantine) apply.

## Timeline browser quarantine

The [quarantine registry](../.github/quarantine.json) records exact test
identities, runner classes, and Phalanx investigation items. The required
Chromium job skips only the registered tests. The separate **Graphiti timeline
Chromium quarantine (non-blocking)** job runs them on pull requests and
pushes to `main` and records results and runner model in the Actions summary.
Assertions, fixtures, samplers and budgets are unchanged. Existing local test
commands still run the complete suites, including quarantined tests.

To re-enable a test, merge the root-cause fix and record at least 20
consecutive passing fresh hosted runs on the fix, including every listed
failing runner class. A rerun can confirm a flake but does not count toward
re-enabling it. Remove the marker and registry entry together and link the
evidence in the re-enabling PR.

For fresh hosted samples, dispatch `gh workflow run timeline-browser.yml --ref main -f quarantine_only=true`.
Count only first attempts whose checked-out SHA contains the fix and whose
quarantine log shows the exact probe passing; a green job alone is not evidence.

| Quarantined probe | Observed symptom | Hosted evidence |
| --- | --- | --- |
| Vertical production motion (M0) | 52-53 ms task against the 50 ms limit; frame p95 met budget | [Failure](https://github.com/caltseng/graphiti/actions/runs/49954820137), [failure](https://github.com/caltseng/graphiti/actions/runs/49954798497), [fresh pass](https://github.com/caltseng/graphiti/actions/runs/49974307089) |

**Vertical production calendar responsiveness (N)** is back in the required
Chromium gate. The unchanged probe passed 20 consecutive first attempts on
`main` after [the restyle fix](https://github.com/caltseng/graphiti/pull/254),
including three on AMD EPYC 7763
([84.6 ms](https://github.com/caltseng/graphiti/actions/runs/52906608072/attempts/1),
[77.5 ms](https://github.com/caltseng/graphiti/actions/runs/52906960693/attempts/1),
[72.2 ms](https://github.com/caltseng/graphiti/actions/runs/52906965058/attempts/1))
against the 100 ms wheel-paint budget. The original
[109.3 ms failure](https://github.com/caltseng/graphiti/actions/runs/52855887308/job/163624901783)
and its same-head rerun did not count toward qualification.

To trace the vertical wheel probe on hosted runners, push a branch and dispatch
`gh workflow run timeline-browser.yml --ref <branch> -f quarantine_only=true`.
The quarantine job runs probe N with `GRAPHITI_VERTICAL_WHEEL_TRACE` set and
uploads the Chromium trace as the `vertical-wheel-trace` artifact. These
branch traces don't count toward re-enabling. Locally, set
`GRAPHITI_VERTICAL_WHEEL_TRACE` to an output path when running the test.
Hosted EPYC 7763 traces showed the wheel frame restyling the whole plot twice.
Writing the anchored lane scroll mid-paint restyled 2250 elements, then the
continuation pass restyled 1875 elements again after trace decoration. The paint
now writes the scroll once, after decoration, so one restyle remains.

**Traced WWII curve clipping (L / M2)** is back in the required Chromium gate.
In the [original failures](https://github.com/caltseng/graphiti/actions/runs/52350056637/job/161915113359)
([second failure](https://github.com/caltseng/graphiti/actions/runs/52349831957/job/161914361090)),
the probe read geometry before the staged SVG route had attached.
[PR #223](https://github.com/caltseng/graphiti/pull/223) waits for the exact
curve without changing the pulse assertions.

The exact probe passed in 20 consecutive completed first attempts dispatched
quarantine-only on `main` (Ubuntu 24.04), including four on Xeon 6975P-C.
The first 19 passes checked out `3e04d4def2d2bdfa9e1338fbd155a37e984d55b4`.
The last checked out `aa0d8b6e0dac1b673c2588f26a9aefc9f77c0c62`, which
removed the pie quarantine without changing the timeline probe or workflow.
[One queued dispatch](https://github.com/caltseng/graphiti/actions/runs/52441549456)
had no assigned jobs or probe result and is excluded; the final sample was
a new dispatch, not a rerun.

| Runner CPU | Passing first-attempt job logs |
| --- | --- |
| Intel Xeon 6975P-C | [52441446749](https://github.com/caltseng/graphiti/actions/runs/52441446749/job/162225253280), [52441500975](https://github.com/caltseng/graphiti/actions/runs/52441500975/job/162225423473), [52441508969](https://github.com/caltseng/graphiti/actions/runs/52441508969/job/162225447834), [52441591063](https://github.com/caltseng/graphiti/actions/runs/52441591063/job/162225713041) |
| Intel Xeon 6973P-C | [52441540794](https://github.com/caltseng/graphiti/actions/runs/52441540794/job/162225551119) |
| Intel Xeon Platinum 8573C | [52441437389](https://github.com/caltseng/graphiti/actions/runs/52441437389/job/162225225517), [52441492606](https://github.com/caltseng/graphiti/actions/runs/52441492606/job/162225397233), [52441516595](https://github.com/caltseng/graphiti/actions/runs/52441516595/job/162225472495) |
| AMD EPYC 7763 | [52441475669](https://github.com/caltseng/graphiti/actions/runs/52441475669/job/162225365529), [52441484091](https://github.com/caltseng/graphiti/actions/runs/52441484091/job/162225370133), [52441524747](https://github.com/caltseng/graphiti/actions/runs/52441524747/job/162225499190), [52441532940](https://github.com/caltseng/graphiti/actions/runs/52441532940/job/162225612896), [52441575430](https://github.com/caltseng/graphiti/actions/runs/52441575430/job/162225670600), [52443198034](https://github.com/caltseng/graphiti/actions/runs/52443198034/job/162231069953) |
| AMD EPYC 9V45 | [52441455720](https://github.com/caltseng/graphiti/actions/runs/52441455720/job/162225281379), [52441583163](https://github.com/caltseng/graphiti/actions/runs/52441583163/job/162225685928) |
| AMD EPYC 9V74 | [52441464594](https://github.com/caltseng/graphiti/actions/runs/52441464594/job/162225307128), [52441558275](https://github.com/caltseng/graphiti/actions/runs/52441558275/job/162225611739), [52441566890](https://github.com/caltseng/graphiti/actions/runs/52441566890/job/162225633238), [52441599011](https://github.com/caltseng/graphiti/actions/runs/52441599011/job/162225736068) |

WWII calendar preview, M3 story scroll, M5, and plain vertical M4
are in the required gate. P0-11 vertical scale
returned to the required gate after its [hosted qualification cohort](#hosted-p0-11-re-enable-cohort).
It previously passed 20
consecutive fresh first attempts across six CPU classes at
`f8df4b7f7241a449c4027be569ed42936c0b83f4`, including
[EPYC 7763](https://github.com/caltseng/graphiti/actions/runs/50556511501/attempts/1)
and [Xeon Platinum 8573C](https://github.com/caltseng/graphiti/actions/runs/50556506420/attempts/1).
See the
[scale benchmark](#timeline-scale-benchmark), [WWII preview qualification](timeline-wwii-preview-evidence.md),
[motion budgets](#production-timeline-motion-budget-m0), and [entrance budget](#chart-entrance-and-feedback-m5m7).

For CI triage, compare test-level results by exact head and runner class,
including failed attempts before a green rerun and tests that passed on a
rerun of a still-red job. Check the diff and test/setup logs before classifying
an unrelated failure. A setup failure or a reproducible regression does not
qualify for quarantine.

## M6 globe journey motion

The required [Graphiti globe Chromium workflow](../.github/workflows/globe-browser.yml)
runs the [globe browser suite](../test/browser/globe.mjs) on every pull request
into `main` and on every push to `main`. Its M6 gate requires a p95 frame
interval under 20 ms and no main-thread task over 50 ms.

The gate samples the full
[Signal routes fixture](../demo/globe-gallery.mjs): two filled areas (one
with a hole), three pre-existing routes and four marker stops, at 1x journey
speed from Play through the final arrival and cleanup frame. On Windows,
headless Chromium 145.0.7632.6 at 1440x900 measured **16.7 ms p95 frame interval**
(436 samples; target <20 ms). The Long Tasks observer reported **no task at
or above 50 ms** in that window. This does not measure shorter tasks or
establish a capacity limit for other globe datasets. The timeline is
unaffected.

The browser also compares disabled mounts with and without journey data for
listener, timer, animation frame and DOM counts, checks pixel-identical final
canvases for disabled, reduced and full motion, and exercises retargeting,
pause/resume, keyboard and captured-drag interruption, focus recovery on
runtime disable in both regular DOM and a shadow root, re-entrant host
configuration changes, and the OS preference.

## Production-scale timeline

### Named lifespan rails

The production and synthetic regional-history fixtures check visible lifespan
names, true-date card attachment, text bounds, whole-word wrapping and
caption clearance in both orientations at fit and in 100- and 30-year
windows. Each zoomed window is checked before, during and after a 600 CSS px
pan. The regional fixture also exercises a real rail pointer target, touch
preview, keyboard selection, and a relationship-only repaint. A clipped-host
case checks that a short name fits where its start card would not and in a
time strip between repeating positions. Scrolling the focused continuation
out of view keeps focus in the plot. A second clipped case checks that
continuation names neither overlap neighboring names or start cards nor steal
their pointer hits. Continuation labels use their own measured text bounds,
not their start card's font and padding. The clipped strip also exercises
wrapping a token wider than the entire visible plot. The occupation-zone
fixtures distinguish a closed cohort with a known
start day from one whose earliest start is known only to the year. A horizontal
Fit packing case keeps two cards at their true dates without overlap when
the first card's measured width exceeds the nominal spacing.
In both orientations, paused playback accepts pointer hits only on the
revealed part of a rail. A continuation name appears whole when the cursor
passes it, and Stop restores the full hit region. The Windows production
playback sampler measured 16.7–16.8 ms frame p95 and no long tasks across
the four zoom levels in either orientation.

The 10,000-record vertical Observatory sampler measured axis-and-plot paint
in local Chromium 145.0.7632.6 at 1440x900 on Windows, using the existing
hosted ceilings unchanged. These are individual samples; the first
optimization was measured after the horizontal run, unlike the isolated final
vertical run. They are not hosted results.

| Local 10,000-record paint (ms) | Overview | Decades | Years | Months |
| --- | ---: | ---: | ---: | ---: |
| Base `b44c250` | 482.8 | 801.5 | 1195.0 | 2252.3 |
| Named rails before optimization | 970.0 | 1390.2 | 1560.9 | 3830.8 |
| Stable desktop card widths and lazy collision search | 557.9 | 1754.4 | 2340.3 | 3436.6 |
| Shared card measurements and clipped obstacle scans | 818.6 | 1715.4 | 2306.0 | 3332.4 |
| Hosted ceiling | 450 | 850 | 2800 | 2550 |

Separate traces showed the months repaint spending time in style and layout.
CPU samples also identified card probes and repeated overlap checks in
continuation placement. The final Windows sample still missed overview,
decades and months; the base missed overview only. No timing limit was
relaxed, and these numbers do not establish release readiness.

With the 109-record production fixture, a serial Windows base/candidate
comparison measured 16.8 ms pan p95 and no pan long tasks in either
orientation on either revision. Button / wheel / pinch paints were
101.9 / 136.5 / 107.6 ms on the base and 89.1 / 103.8 / 84.9 ms on the
candidate in horizontal mode, and 107.7 / 128.6 / 131.9 ms on the base and
159.6 / 146.9 / 160.1 ms on the candidate in vertical mode. Both revisions
missed the 100 ms paint limit. Earlier samples passed, so retain the
same thresholds for the hosted run instead of treating a single pass or
failure as representative of all environments.

The [hosted Chromium run for `0f8e2a4`](https://github.com/caltseng/graphiti/actions/runs/50506171653)
measured 914.5 ms for the 10,000-record vertical decades repaint, above
the 850 ms ceiling. Its browser, production calendar and pan continuity
gates also failed. The [next hosted run for `8070efb`](https://github.com/caltseng/graphiti/actions/runs/50507465974)
measured 1146.2 ms at that same level and failed the same gates. The Windows
geometry checks do not replace those gates.

The [hosted `d7cd464` run](https://github.com/caltseng/graphiti/actions/runs/50508141249)
measured 990.2 ms at vertical decades. The
[hosted `0a7e515` run](https://github.com/caltseng/graphiti/actions/runs/50508798751)
passed the scale gate: 257.6 / 816.7 / 1064.9 / 1518.9 ms at vertical
overview / decades / years / months. Its browser, production calendar and
pan continuity gates still failed.

The [hosted `18ba718` run](https://github.com/caltseng/graphiti/actions/runs/50510199650)
measured 289.3 / 946.1 / 1408.0 / 1511.7 ms at the same levels. Vertical
decades exceeded the unchanged 850 ms ceiling; the three functional gates
also remained red.

#### Vertical months

Dense vertical months mount each named rail and its card only while their
plot bounds are near the window. Name controls already followed the
window. Every rail's geometry still counts as an obstacle, so caption and
name placement doesn't change. A local 10,000-record vertical run mounted
130 rails and 46 cards (93,406 surface nodes), and months zoomed in
1,327 ms. Three changes to #168's months-window probe follow this layout:

- It looks for bare plot on a small grid, because dense rails cover the
  lane's centre line.
- It picks a group card whose centre is inside the viewport.
- It forces the hover on that card, because its tall preview can be
  clamped over the card once open.

The assertions are unchanged.

### Two-axis zoom

The hosted timeline suite includes a synthetic Church History-shaped case with
classic scrollbars. It checks both orientations, a 2 CSS px anchor tolerance
on both axes, return to fit, full card names, and separation of the two 1534
entries. The detail check requires at least 16 CSS px between lifespan stroke
edges at desktop widths. In the 390 CSS px explicit-years fixtures, the
compact rail and border-aware initial reveal kept a dated card in view in
every sampled frame of the 600 px pan, with or without lane titles. Using
the full desktop rail pitch on the same phone left the titled plot blank in
the last part of the pan, even with the border-aware reveal.

Local Chromium 145.0.7632.6 on Windows (Ryzen 9 5900HS, 1440x900) passed the
Church History-shaped test. On the production fixture, development samples
recorded 16.7 ms pan p95 and no pan long tasks in either orientation; one
horizontal wheel paint (107.7 ms) and one vertical button and wheel paint
(112.3 and 101 ms) missed the unchanged 100 ms budget. The unmodified base
passed horizontal zoom and also missed the vertical budget (140.7, 140.1,
and 127 ms for button, wheel, and pinch). The phone endpoint case failed with
the same missing continuation labels on both revisions. These samples are
not hosted results.

The final local candidate recorded 16.8 ms pan p95 and no pan long tasks
in both orientations. Zoom paint (button / wheel / pinch) was 147 / 131 /
157 ms horizontal and 179 / 152 / 175 ms vertical. Vertical button and pinch
also exceeded the 150 ms task limit. The earlier baseline was not repeated
alongside this final run, so these numbers establish local budget misses,
not a measured regression against main. The vertical springback animation
failed once in the combined suite and passed in a focused run on both the
candidate and main.

[Hosted run 50315080690](https://github.com/caltseng/graphiti/actions/runs/50315080690)
passed calendar interaction and pan continuity. The separate 10,000-record
Observatory gate missed the vertical overview budget (549.1 ms against
450 ms); its other levels passed. The combined browser gate also failed
wheel-focus, relationship clipping/trace, and crowded-milestone cases.
A focused Windows comparison passed all seven on the base, reproduced the
four motion and relationship failures on the rework, and did not reproduce
the three hosted milestone failures. The motion and wire tests pass locally
with fixtures that preserve the conditions they exercise: a group that
must fold, a trace that can begin from a standalone card, and a tip too
wide for the entire time domain.

A paired local 10,000-record sample (same Windows host, Chromium, and
Observatory sampler) recorded overview paints of 904 ms on `dc0a23eb`
and 1,400 ms on the rework. The months trace showed less time in script
on the rework but a new 577 ms layerization slice. The existing trace
defaults to years and months; `GRAPHITI_SCALE_ZOOM_TRACE_LEVELS=overview,months`
selects the failed overview and the months step. Capping the rail at the
lane's growth budget reduced the longest months layerization slice to
6 ms and the months paint from 6,612 to 4,001 ms. Overview still took
1,322 ms (about 354 ms of style updates and 226 ms of layout on the
renderer main thread). Giving the rail first claim on growth let the
densest lanes reuse their card measurements; the next sample took 853 ms
for overview and 4,300 ms for months. These single samples inform
diagnosis; they do not establish hosted timing or replace the unchanged
gate.

[Hosted run 50320569569](https://github.com/caltseng/graphiti/actions/runs/50320569569)
on `244099fe` (Ubuntu 24.04, AMD EPYC 7763) passed the 10,000-record
Observatory gate (vertical overview 304.3 ms) and the production zoom budgets
(vertical button / wheel / pinch 70.8 / 85.6 / 81 ms). This runner class
differs from the earlier Xeon 8573C miss, so it does not establish a matched
comparison. The three crowded-milestone cases failed again; the new
diagnostics showed the 1907 card ending 16 and 26 CSS px past the plot at
1440 and 390 px. Without the former two-line clamp, its generated cluster title
("first · last" member names) wrapped to six lines in Linux fonts. Forcing
Verdana in local Chromium reproduced the hosted bounds exactly.
The narrow selection case also failed: with the rail taking the growth, every
phone card in the 16-year window became a cluster. Generated titles now fall
back to the earliest full name when the pair exceeds two lines. Long milestone
titles widen relative to the lane width, and narrow cards keep their 16 CSS px
of growth. With those changes, all three cases pass locally under Verdana and
the default font, and the selection case passes.

Pan/zoom long tasks and phone co-dated cards (Graphiti `cdcc8e5e` against this
change, ChurchTree Church History production data with all traditions, local
Chromium 145.0.7632.6 on the same Windows Ryzen 9 5900HS host). The ChurchTree
gate's button, Ctrl+wheel, background drag and card drag samples were run as
interleaved batches with the same build, runner and workload. The base had no
task over 50 ms in 27 runs at 1440x900 DPR 1, 27 at 1227x870 DPR 1.5 and 12 at
390x844, so it already met the long-task budget and no pan/zoom code changed.
In the final interleaved rounds (12 runs per arm at 1440 and 1227, and 18 per arm
at 390), neither arm had a long task in any interaction except one 61 ms base
card drag at 390. Median / maximum button paint at 390 was 76 / 156 ms on the
base and 73 / 99 ms on the candidate. An earlier draft that re-packed every
lane showed isolated 68 ms (1227 button) and 50 ms (1440 wheel) tasks on the
unchanged desktop path. At 390 px the
1534 English Reformation and Church of England cards, previously one era
cluster, become two 71 px unclipped cards 8 px apart at the same date, with or
without Anglican focus. Six successive phone zoom clicks add about 15 ms of
paint to steps two through five, because more separate cards are drawn, with
no long tasks. The sixth step already had a 69–96 ms task on the base and
80–111 ms on the candidate; it is outside the ChurchTree gate. `timeline-phone-zoom.mjs` now samples button, wheel and a
background drag at 1440, 1227 at 1.5x and 390 px against the 50 ms budget, and
`timeline-milestones.mjs` checks the phone split. These are local samples, not
hosted results.

### True-date calendar (local development)

Chromium 145.0.7632.6, Windows 10.0.26300, Ryzen 9 5900HS, 16 logical CPUs,
1440x900, compact density, 18 lanes / 109 records / 90 relationships / 40 events.
The initial redraw on release produced 51 and 55 ms long tasks. Retaining the
translated scene removed those tasks on the measured pans. The frame checks
passed in both orientations for 600 and 1200 px gestures. The separate sparse
history vertical run measured 16.8 ms pan p95 and no observed long tasks.

| Production zoom paint (ms, button / wheel / pinch) | Horizontal | Vertical |
| --- | --- | --- |
| Retained scene | 68.5 / 82 / 64.3 | 82.6 / 115.2 / 81.9 |
| Cached probes and separate lane headings | 108.6 / 86.8 / 102 | 132.8 / 125.6 / 97.9 |
| After correcting heading width and exact-date bundling | 62.4 / 69.7 / 63.7 | 67.5 / 82.7 / 72.3 |

The first two rounds missed the 100 ms zoom limit on this shared machine.
The subsequent correctness build passed locally with 16.7 ms pan p95 in
both orientations. These are development samples,
not a comparison with unchanged main or evidence of a hosted performance pass.

One later vertical button sample took 114.7 ms. After correcting the focused
lane width and relationship marker the vertical paints were 75.8 / 69.4 / 65.7
ms. Horizontal / vertical glide p95 was 16.8 / 16.7 ms without long tasks.
Selection (55 / 61 ms), story (84 / 79 ms) and motion (82 / 73 ms) missed
the 50 ms task limit locally; motion also missed frame p95 (33.3 / 33.4 ms).
The unrelated network glide also measured 33.3 ms. No limits were changed.

Scale exercise, same machine, milliseconds. Sequences are overview, decades,
years and months. All interactions took effect; retaining the world scene is
expensive at high magnification on the stress tiers.

| Records / orientation | First render | Zoom paints | Pan frame p95 |
| --- | ---: | --- | --- |
| 109 horizontal | 37.5 | 53 / 68 / 117.4 / 111.4 | 16.7 / 16.7 / 16.7 / 16.7 |
| 109 vertical | 99.8 | 97.5 / 90.2 / 99.4 / 98.9 | 16.7 / 16.7 / 16.8 / 16.7 |
| 1,000 horizontal | 89.8 | 320.9 / 309.7 / 423.8 / 394.5 | 16.7 / 16.8 / 50.1 / 33.3 |
| 1,000 vertical | 136.1 | 311.2 / 318.1 / 364.1 / 365 | 16.8 / 16.7 / 16.7 / 16.7 |
| 10,000 horizontal | 461.6 | 330.9 / 324.7 / 796.9 / 3672.8 | 16.8 / 16.8 / 50 / 166.7 |
| 10,000 vertical | 712.9 | 395.5 / 614.3 / 2202.9 / 3686 | 33.3 / 16.7 / 66.8 / 149.9 |

The integrated 3D suite passed all six cases. The full benchmark initially
could not select a second isolated station label after clustering. The corrected
2D comparison alternates between a card and a preview member. In PR quick
mode all six exhibits met the sampled targets (one cold switch, one short
orbit, two picks; not a full distribution). Cold switch / orbit frame p95 /
3D selection p95 in ms: station log 136.6 / 16.7 / 46, long view 97 / 16.7 /
22.6, donut 64.1 / 16.7 / 23.6, solid pie 72.4 / 16.7 / 24, frequency map
63.1 / 16.7 / 26.7 and recency map 63.7 / 16.7 / 36.

### Milestones, lane fit and explicit windows (local development)

The synthetic 16-lane years probe opens 1964–1976 at 390×844 with classic
scrollbars and pans 600 px earlier by touch. Chromium on Windows measured
20/71 blank frames at the original 972 px cross offset and 0/71 at the new
1044 px offset; both runs settled on 1953-06-27. The new offset fully fits an
initial card and stays fixed along with card identities, positions and widths
through drag and settle. This fixture uses synthetic data and measures gestures
in the Graphiti gallery.

A second synthetic phone fixture exposes a gap if the search considers only
full-fit boundaries: 22/69 blank frames at offset 734. Including partial
visibility boundaries selected offset 617 and showed a drawn card in all 72
sampled frames while fully fitting the initial card and preserving the same
settled date, layout and cross-scroll.

[Focused Chromium checks](../test/browser/timeline-milestones.mjs) use a synthetic
two-lane denominational fixture (1814, 1845, 1880, 1895, 1897, 1907 and 1988 starts)
at 1440x900, 1227x870 at 1.5x and 390x844 at 3x in both orientations. With the
1907 record listed in `milestones`, its card
starts within 2 px of its drawn 1907 date in every case, and that date is
proportional to the 1814 and 1968 dates. Every earlier member appears exactly once
on a card starting at its own earliest member, with no label overlaps. A milestone
era (checked horizontally at 1440x900) likewise starts its own card at 1907, and the
older cluster is not named after it. Without
milestones the 1907 record still joins the cluster anchored earlier. During a
600 px vertical-orientation drag every frame keeps the milestone at its date, and
the settled membership matches the start. Both relationships stay actionable, and
the card activates from the keyboard.

A window fixture with twelve leading lanes whose only starts precede 1964 had no
visible card at rest in the 1964–1976 years view before this change. It now opens
on the later lanes with in-window starts. When those lanes also have starts before
the window, every frame of a 600 px drag shows a card, and the lane scroll is unchanged after settling.
In a separate local probe, a pan into an interval with no starts in any lane
(1944–1956) showed no card, as expected. Six-lane vertical
plots with the Cambodia-like and Thailand-like lane titles in a 1394 px host now fit
without horizontal overflow, with every title unclipped inside the plot and no label
overlaps. On that development build the cards narrowed to about 92–94 px with titles
wrapped between words (80–82 px with Verdana substituted, which approximates the
wider Linux CI fonts; an earlier 88 px floor failed in hosted CI). The matching country calendars had overflowed to 1725 and
1604 px at the previous release.

On Windows Chromium 145 with classic scrollbars, a synthetic 16-lane overview
matched the crowded milestone's lane index and start-date density. Compared with
[`f3231fc`](https://github.com/caltseng/graphiti/commit/f3231fc189b53b3b31e9b6426f76ea077909f843),
the 1907 card stays at its true date (within 2 CSS px of its glyph), with its date
inside the card and no overlapping labels. Desktop plots share the viewport
with a simulated sidebar; the 390 px run uses emulated touch.

| Viewport and device scale | Milestone x bounds before → after (CSS px) | Plot right | Default fit scrollLeft | Blank pan frames after |
| --- | ---: | ---: | ---: | ---: |
| 1440 × 900, 1× | 1230–1362 → 845–917 | 980 | 0 | 0 / 137 |
| 1227 × 870, 1.5× | 1230–1362 → 761–833 | 833 | 84 | 0 / 137 |
| 390 × 844, 1× | 1230–1362 → 304–376 | 376 | 541 | 0 / 139 |

Both milestone tracks narrowed to 72 px in this fixture; the 1.5× case also
kept a host-supplied cluster title in the accessible name. The 600 CSS px
overview gestures started at 1925–2015 and sampled the move and settle.
Card identities, positions, widths and cross-scroll were unchanged after
the pan. The baseline also drew cards in every sampled frame for this
synthetic dataset; this does not reproduce the downstream blank frames or
establish a downstream pan improvement.

In the 320 × 640 explicit-window fixtures, a visible in-window event (vertical)
and period label (horizontal) now stay visible at cross-scroll 0 instead of
scrolling 3462 and 1194 CSS px respectively to a later lane. The original
no-visible-label fixture still reveals a lane with in-window starts.

Two review fixtures compare this change with the first candidate (`986f4946`).
After the classic scrollbar appeared in a 480 px-tall, 390 px-wide mount,
the milestone used a second track and moved to x=384–456, beyond the right
edge at x=376. Revealing after the scrollbar changes the layout keeps it
at x=304–376. In a separate 462 px-wide plot, sharing the budget with the
additional track brings overflow from 52 px to 0; all four tracks fit at
72 px without overlaps.

A second 390 px-wide fixture reproduced a feedback loop on `8bac10e`: idle
paints alternated between a 478 px client height with no horizontal overflow
and 463 px with 74 px overflow. Holding the classic scrollbar gutter keeps
client height at 463 px, with zero overflow and unchanged card geometry
across the sampled idle frames. Remeasuring or widening from 390 to 391 px
keeps details open for the surviving group; widening to 900 px releases the
gutter.

The downstream embed also checked `8bac10e` and `58c05ec` against its own fixture: the
milestone was visible with 0 px date displacement at all three sizes, the
320 × 640 filtered event labels stayed visible, and the 600 px overview pans
had no blank frames. Its separate phone years-level pan still shows the same
blank interval as `f3231fc1`; the overview result does not cover that level.

Scenario N's [classic scrollbar check](../test/browser/timeline-production.mjs)
ran locally in Chromium 145 on Windows at 1.5 device scale (1280x720,
1440x900, 1920x1080 and 1227x870). In both orientations the definite-height
host had no overflow, the viewport scrolled only across lanes, and no title
intersected a card at rest or after 320 CSS pixels of lane scrolling.

The [hosted selection fixture](../test/browser/timeline-selection-host.mjs)
also exercises 1,000 records at 1440x900 with a mouse and at 390x844 with
emulated touch. Local Chromium kept the activated card, group and relationship
visible and focused without changing page or host scroll offsets. The fixture
checks the polite status, keyboard entry and focus return, inspector opt-out,
chronological groups in both list placements, and chart-only reveal.

### Free space for data

The [UG-6/7/8 free-space checks](../test/browser/timeline-production.mjs) mount
the [sparse long-span fixture](../demo/sparse-history.mjs) (76 year-precision
records in four lanes, 635–2024, eleven clusters of 3–17 members separated by
centuries of empty time) and the 109-record production fixture. Local Chromium
at the initial overview drew every sparse cluster as members horizontally at
1440x900 and at 1227x870 at 1.5 scale, and vertically at 1440x900 and 1227x870
(previously 15 and 16 `+ N more` cards from one narrow track per lane), with
the lanes fitting the plot width. With a wider fallback font (Verdana, close to
the hosted Linux metrics) the shared pool still drew every horizontal cluster
(previously 2 summaries at 1227x870) and kept 3 vertical summaries at 1440x900
instead of 16. Every record was drawn or counted exactly once, the mount
held one `635 – 2024` range label and no instructional sentences, and header
buttons were 32px in one row. Production still summarizes its eighteen lanes in
the 620px plot (18 groups), and filtering to nine lanes cuts that to 4 groups.
On the sparse fixture in both orientations at 1440x900, the UG-8 budget check
measured a 16.8ms pan p95 with no long tasks during wheel zoom, pan or settle,
within the 20ms p95, 50ms pan-task and 150ms settle and zoom-task budgets.

The vertical refit regression uses a 480px-high embed of the same fixture.
It drags a 420-year window from 1560 to about 1450 and back with real scrollbars,
at 1440x900, 1227x870 (1.5 scale) and 390x844. Local Chromium previously kept
four group cards (one `+ N more`) in the sparse window at both desktop sizes.
With refitting, the sparse window shows all members directly, and the dense
window again summarizes on the return pan. At phone width the minimum lane
tracks still use sideways overflow. The check compares exact record IDs,
anchors to within 1px of proportional dates, settled card overlap, and
overscan card widths during both drags. Controlled Chromium cases check
expansion when larger probes overflow, at an exact fit, and when groups at
the minimum overflow by one pixel. A dense neighbor case checks a 1325px
clip where the minimum would clip a card but one more track fits.
Set `GRAPHITI_TIMELINE_POOL_SCREENSHOTS`
to an output directory to capture the settled sparse views. On the same local
1440x900 vertical budget probe, pan p95 was 16.8ms before and 16.7ms after,
with no long tasks during pan, settle or wheel zoom in either run.

### No footer below the frame

The [P0-08 footer checks](../test/browser/timeline-production.mjs) mount the
109-record production fixture with playback enabled in a definite-height host
with real scrollbars at 1440x900, 1227x870 at 1.5 and a 390x844 phone. Local
Chromium found no element below the frame other than the lane scrollbar, no
host scroll, Play and Key and lists in the header row, a playback strip at most
40px tall inside the frame whose pause/stop left frame and header geometry
unchanged, and a Key and lists panel that opened and closed with Escape or the
button without moving the page, host or lanes. The merged list held all 109
entries and 90 relationships in date order, matching the previous catalogue and
relationship list, and **On screen now** filtered to its reported count. A
second check hides both header buttons and reaches Key and lists with
Shift+Tab from the plot.

The [named calendar P0-08 regression](../test/browser/timeline-named-lineage.mjs)
uses a synthetic Harbor drill at 1227x870 and 1.5 scale in both orientations.
The initial count was zero before the fix despite visible rails and wires;
afterward the list shows 11 rows in vertical view and 18 in horizontal view.
The open list follows cross-scroll, retaining a wire that still crosses the
plot while excluding one that has left it. A focused offscreen row remains
until focus leaves without contributing to the count. Native Tab can move
through a retained relationship row's endpoint controls; removing a focused
record and its relationships refreshes the list and returns focus to the checkbox.
The named-filter screenshot comparison covers this viewport, not 1440x900
or phone width.

In a host reserving 138px of page chrome (`height: calc(100vh - 138px)`), the
frame grew from 460 to 693px at 1440x900, 408 to 663px at 1227x870 at 1.5 and
307 to 597px on the phone once the footer (playback bar, key link and three
disclosures, about 150px) moved behind the header buttons. Opening Key and
lists at 10,000 records takes about 2s locally; rows use
`content-visibility: auto`, and the list is discarded while the panel is closed.

The public [Church History explorer](https://main-branch.com/church-history/)
rendered 18 lane columns. Its [published graph payload](https://main-branch.com/data/data.js)
contained 92 records, 78 relationships and 37 presentation events, with record
start years 1054–2009 (2026-12-16). The compact, entirely synthetic
[Observatory network](../demo/production-timeline.mjs) exercises 18 lanes, 109
records, 90 relationships and 40 events, spanning 1000-01-01 through
2025-12-31. This covers the full published payload before host filtering.

Scenario F checks the rendered date captions at Decades, Years, and Months
in the 109-record Observatory fixture. At 1280 × 900 in Chromium 145, the
visible ongoing and unknown-end captions each fit on one line; tooltips
retain the same full wording as accessible names, and the key explains both
symbols. This measures the synthetic fixture, not the live Church History page.

The Church History incident baseline at 1440x900 was on the live consumer,
not the hosted fixture: longest reported initial task 1510 ms, drag task
1174 ms, and wheel task 847 ms. Do not compare those numbers as a matched
benchmark. Scenario N reports the longest observed tasks, p95 pan frame
interval and input-to-updated-paint timings per orientation on Ubuntu 24.04
hosted Chromium at 1440x900. The hosted check writes results to its job summary.

Lane focus was exercised at 1440 px and 390 px in Overview, Decades and
Years, including named cross-lane endpoints, the saved-view round trip and
scroll restoration. The separate interval-only phone overview also passed
with data-change motion on and off. On Windows Chromium 145.0.7632.6
(Ryzen 9 5900HS), the 109-record responsiveness fixture had 16.8 ms pan p95
in both orientations. Horizontal button, wheel and pinch paint measured
34.0 / 80.9 / 72.0 ms; vertical measured 66.8 / 80.3 / 78.9 ms in an isolated
pass. The first combined run missed the vertical wheel and pinch budgets
(101.3 and 101.5 ms); the unchanged base also missed the isolated vertical
wheel budget (101.7 ms). These samples do not establish a speedup.
The 109-record scale stress workload exercised all four levels in both
orientations; worst zoom paint was 144.5 ms and worst pan frame p95 33.3 ms
in that separate workload.

Scenario N checks hover dismissal at the first drag sample, during capture,
after release and on leaving a newly hovered card. At Years and Months it
also drags from a context card in both orientations with full and reduced
motion. The pinned card must stay at the edge, the revealed strip must be
drawn, and the visible domain must move. Release to the next frame is
measured separately, with no task over 150 ms.

The required vertical responsiveness probe passed 20 consecutive fresh
first attempts at `a4f1e0bff98933b217d2df155b99d83c7a0f6994` on hosted Ubuntu
24.04 / Chromium 145.0.7632.6. Wheel paint was 63.4 to 91.4 ms against the
100 ms limit, including 66.2 to 89.6 ms on EPYC 7763 and 69.6 ms on EPYC 9V74.
See the [final dispatch](https://github.com/caltseng/graphiti/actions/runs/49986102088/attempts/1).
The table below records a separate [hosted run](https://github.com/caltseng/graphiti/actions/runs/49809734268)
on Xeon 6975P-C (4 vCPUs), with Chromium 145.0.7632.6 on Ubuntu 24.04.

| Orientation | Initial longest task | Pan p95 / longest task | Pan settle elapsed / longest task | Button / wheel / pinch paint | Longest zoom task | Overview / decades / years / months paint |
|---|---:|---:|---:|---:|---:|---:|
| Horizontal | — | 16.8 / — | 38.7 / — | 29.9 / 64.0 / 44.3 | — | 37.4 / 91.8 / 35.0 / 64.5 |
| Vertical | 50 | 16.7 / — | 43.3 / — | 55.1 / 95.5 / 52.9 | — | 53.9 / 79.5 / 47.7 / 55.3 |

Local reproduction, Chromium 145.0.7632.6 on Windows (Ryzen 9 5900HS, 16 logical
CPUs), 1440x900. All values are milliseconds; a dash means the Long Tasks
observer found no task of 50 ms or more in the sample.

| Orientation | Initial longest task | Pan p95 / longest task | Button / wheel / pinch paint | Longest zoom task | Overview / decades / years / months paint |
|---|---:|---:|---:|---:|---:|
| Horizontal | 55 | 16.8 / — | 31.1 / 62.7 / 46.1 | — | 47.0 / 146.4 / 41.0 / 80.5 |
| Vertical | 65 | 16.7 / — | 64.6 / 80.1 / 58.8 | 51 | 58.6 / 102.3 / 57.8 / 67.7 |

## Selected story traversal (S)

The long-chain regression in `test/timeline-level.test.mjs` counts reads of
structural edge sources across story selection. On the same synthetic chain
of 2,048 edges, selecting the middle node went from 4,204,544 source reads to
8,192 after indexing neighbors. This measures operations, not browser latency.

## Timeline scale benchmark

Run `npm run benchmark:timeline` after building and installing Chromium.
The gallery and benchmark share the deterministic [Observatory fixtures](../demo/production-timeline.mjs).
The 1,000- and 10,000-record variants keep the 18 lanes and 40 events and add
891 and 9,891 dated relationships, respectively. Added records extend deep
chains with side branches, overlap across centuries and cluster on the same
dates near 1970. The benchmark also exercises the actual gallery's selectors
and checks that changing fixtures keeps one chart.

The hosted `Graphiti timeline Chromium` check records the complete matrix in
its job summary and the `timeline-scale-evidence` JSON artifact (set
`GRAPHITI_TIMELINE_BENCHMARK_OUTPUT` for JSON locally). It mounts each size in
both orientations at 1440x900, compact density and normal motion. First
render is fixture construction through the second animation frame at fit.
For each level, a native zoom button moves to a measured window near 1970
(90, 38, 12 or 3 years). Zoom timing runs from the click to the animation
frame after the axis and plotted records repaint. Pan timing samples
animation-frame intervals while a pointer drag moves the plotted records;
pointer release and its layout are timed separately.
Timings are single samples, not input-to-display or supported-capacity claims.
The matrix checks for actual render, zoom and pan effects; Scenario N above
still enforces the production latency budgets separately.

For a diagnostic trace, set `GRAPHITI_SCALE_ZOOM_TRACE` to an output path
prefix and pass `--test-name-pattern="10000 records, vertical"` to the Node
test runner. Chromium records separate Years and Months traces between the
settled starting view and the first frame with the new axis and plot. Do not
use traced times to set budgets. `zoomPaintMs` is not relationship-layer
completion time; the click-zoom long-task check observes that layer separately.

For the retained-scene renderer, use `bc214263` as the comparison baseline.
The [older `b93f6640` run](https://github.com/caltseng/graphiti/actions/runs/50076032920)
used the tiled renderer; high 10,000-record Years and Months times were already
visible [before #146](https://github.com/caltseng/graphiti/actions/runs/50164913059).
On Windows Chromium 145.0.7632.6, the same isolated 10,000-record vertical
workload measured 5,568 / 5,917 ms for Years / Months on `bc214263` and
2,107 / 2,605 ms with deferred caption measurement for dense level changes.
These are single samples. Pan p95 was higher in Years (233 vs. 167 ms) and
lower in Months (200 vs. 300 ms); the zoom result does not establish a pan
improvement or 50 ms responsiveness for the stress fixture.

For the vertical production selection probe, the paired Windows traces
put the second node selection's render task at 105.6 ms on `bc214263`
and 141.2 ms before the selection fix. Creating clipped continuation
strokes only when visible or needed by a trace reduced the task to
92.8 ms in one local trace. This is diagnostic evidence, not a pass of
the unchanged 50 ms selection gate.

The hosted check sets `GRAPHITI_TIMELINE_ZOOM_BUDGET=1` to enforce the
10,000-record vertical budget. Before dispatch, calibration called for six
untraced first attempts on `bc214263` with both AMD EPYC and Intel Xeon
coverage. All six produced measurements (Chromium 145.0.7632.6, Ubuntu
24.04, 1440x900). Each ceiling is 10% above that level's slowest sample,
rounded up to the next 50 ms, to allow for runner variation. Every level
must meet its ceiling; failed measurements are still uploaded for diagnosis.

| First attempt | Runner CPU | Overview | Decades | Years | Months |
| --- | --- | ---: | ---: | ---: | ---: |
| [50180055300](https://github.com/caltseng/graphiti/actions/runs/50180055300) | EPYC 7763 | 329.6 | 730.3 | 2536.0 | 2291.0 |
| [50180077515](https://github.com/caltseng/graphiti/actions/runs/50180077515) | EPYC 9V74 | 281.0 | 615.2 | 2102.9 | 2076.1 |
| [50180088320](https://github.com/caltseng/graphiti/actions/runs/50180088320) | EPYC 9V74 | 285.8 | 569.7 | 2074.6 | 1954.9 |
| [50180103902](https://github.com/caltseng/graphiti/actions/runs/50180103902) | Xeon Platinum 8573C | 370.3 | 734.1 | 2338.8 | 2153.8 |
| [50180115995](https://github.com/caltseng/graphiti/actions/runs/50180115995) | EPYC 9V74 | 292.2 | 606.0 | 2233.5 | 2236.6 |
| [50180123331](https://github.com/caltseng/graphiti/actions/runs/50180123331) | Xeon 6975P-C | 255.6 | 559.2 | 1954.4 | 1952.2 |
| **Hosted ceiling (ms)** | | **450** | **850** | **2800** | **2550** |

Local baseline: Chromium 145.0.7632.6 on Windows 11 build 26300, AMD Ryzen 9
5900HS (16 logical CPUs), using the same viewport and workloads described
above. All times are in milliseconds. Per-level columns show **pan p95 /
zoom paint**.

| Records | Orientation | First render at fit | Overview | Decades | Years | Months |
| ---: | --- | ---: | ---: | ---: | ---: | ---: |
| 109 | Horizontal | 93.4 | 16.7 / 60.6 | 16.7 / 118.8 | 16.7 / 59.0 | 16.8 / 73.6 |
| 109 | Vertical | 83.8 | 16.7 / 52.0 | 16.7 / 164.8 | 16.7 / 72.8 | 16.7 / 63.2 |
| 1,000 | Horizontal | 352.6 | 16.7 / 149.5 | 33.4 / 774.2 | 33.4 / 345.5 | 33.3 / 216.3 |
| 1,000 | Vertical | 556.3 | 16.8 / 243.8 | 83.4 / 1,856.2 | 33.4 / 590.6 | 33.3 / 307.0 |
| 10,000 | Horizontal | 5,285.9 | 33.3 / 821.9 | 249.9 / 11,302.8 | 300.1 / 8,497.8 | 133.2 / 1,961.6 |
| 10,000 | Vertical | 5,550.1 | 16.7 / 735.7 | 483.2 / 45,918.6 | 183.4 / 7,294.7 | 83.4 / 2,328.2 |

All measured interactions changed the view, but the dense 10,000-record
vertical Decades window took about 46 seconds to redraw on zoom and 43
seconds to settle after drag. This is a stress fixture, not a responsive
10,000-record capacity claim.

During P0-08 host integration, the hosted horizontal 10,000-record zoom click
timed out at 120 seconds. With horizontal detail probes batched, the same
four-level case on Windows Chromium 145.0.7632.6 (1440x900) took 215.1 s
with a `:has(> .gt-calendar)` mount selector and 58.1 s with a direct mount
class. Months zoom paint fell from 67.7 s to 1.6 s. These are single local
runs, not a comparison against the hosted runner. The click limit is unchanged.

Pan continuity (Scenario N, overscan tiles and pinned cards), same Windows
machine, run back to back: main `1918291` first at about 53% background CPU
load, then the change at about 97%. The runs are therefore not matched and
the change ran under heavier load. Per-level columns show **pan p95 / zoom
paint**; the third value is release-to-settled-frame time.

| Records | Orientation | Build | First render | Overview | Decades | Years | Months |
| ---: | --- | --- | ---: | ---: | ---: | ---: | ---: |
| 1,000 | Horizontal | main | 395 | 17 / 104 / 115 | 50 / 325 / 262 | 83 / 346 / 439 | 67 / 344 / 234 |
| 1,000 | Horizontal | change | 520 | 33 / 121 / 234 | 33 / 410 / 379 | 17 / 413 / 356 | 33 / 350 / 265 |
| 1,000 | Vertical | main | 898 | 33 / 160 / 187 | 150 / 730 / 636 | 67 / 319 / 286 | 50 / 253 / 227 |
| 1,000 | Vertical | change | 748 | 17 / 108 / 240 | 83 / 454 / 490 | 33 / 228 / 212 | 50 / 204 / 315 |
| 10,000 | Horizontal | main | 6,110 | 17 / 656 / 532 | 200 / 2,303 / 2,148 | 1,350 / 6,705 / 3,436 | 667 / 2,221 / 1,707 |
| 10,000 | Horizontal | change | 4,111 | 17 / 449 / 359 | 67 / 1,632 / 1,798 | 983 / 6,059 / 4,199 | 600 / 2,650 / 2,162 |
| 10,000 | Vertical | main | 8,597 | 33 / 682 / 439 | 883 / 3,799 / 3,844 | 467 / 1,434 / 1,388 | 450 / 901 / 1,655 |
| 10,000 | Vertical | change | 10,648 | 33 / 823 / 671 | 500 / 5,915 / 5,475 | 383 / 2,278 / 2,437 | 200 / 1,152 / 1,307 |

All 1,000- and 10,000-record paints take 150 ms or more, so the renderer
skips overscan tiles for them and they pan as before: the change neither
helps nor gates these tiers, and differences above are within run-to-run
and load variation. At 109 records both builds kept every pan p95 at 16.7 to
16.8 ms except two Years/Months horizontal samples of the change at 33.3 ms
under the heavier load.

## Timeline pan continuity

On ChurchTree #315 (main-branch.com/church-history, Chromium 1440x900, zoomed
twice to 1412 to 1651) a held vertical drag of -600 px on Graphiti main
showed a blank plot while the range label still read 1412 - 1651; the new
range appeared about 1.6 s after release, once glide ended. Main translated
only the painted window and laid out on settle.

`test/browser/timeline-pan-continuity.mjs` (CI step *Gate content continuity
while panning*) mounts the Observatory fixture at 1440x900 in both
orientations, zooms to Overview, Decades and Years, and drags 600 px toward
later dates and 1,200 px toward earlier dates, then releases into glide. In
sampled frames it compares the records that a settled layout of the moving range
places inside the view (an off-screen probe chart) with drawn, visible marks, and checks that
the range label matches the moving view. After release it requires the
settled layout within 100 ms of the glide ending and settled marks within
2 px of the last moving frame. On main `1918291` it fails with stale range
labels and missing marks from the first drag; with the change it passes.

A separate drag at each of those levels and orientations crosses the later
tile hand-off. On each presented frame it checks that every initially visible
trail-pinned card still inside the view is drawn in the main drawing or
represented by the visible overscan tile, including when that tile omits the
record or its copy is outside the visible plot, including behind the pinned
time axis. The gate checks both viewport axes and repeats the hand-off at
1000x720 for vertical Overview and horizontal Decades, including a scrolled
Decades case in forced colors. The pan-budget gate remains p95 under 20 ms
and no task over 50 ms.
On Graphiti `2759ee67`, the new check reports missing Observatory cards in both
orientations. In a separate matched vertical production budget run on Windows
(Chromium 145.0.7632.6, Ryzen 9 5900HS, 1440x900), the prepared base and fix
both measured 16.7 ms pan p95 and neither reported a pan long task. Both
missed the local button-zoom budget (103 ms on the base, 111 ms with the fix);
the hosted thresholds are unchanged.

Three matched, interleaved runs of the Scenario N production fixture
(1440x900, Windows Ryzen 9 5900HS) used 85 to 100% background CPU load.
The final revision recorded no pan task of 50 ms or more
(p95 16.7 to 16.8 ms, one 33.2 ms sample), while the baseline recorded a
76 ms pan task once. Settle longest task was 98 to 123 ms for the change and
72 to 83 ms for main, within the 150 ms limit; the extra time is the tile
preparation that the settle FLIP waits behind. Zoom paint budgets failed on
**both** builds under that load (main vertical button 94 to 152 ms, pinch 190
to 213 ms), so they were not attributed to the change; the hosted run is the
authority for those budgets.

### Glide settle task split

The glide commits the range and captures the FLIP in its last frame while
keeping the moving drawing on screen. Layout and render run in separate tasks
before the settled frame. Input in between paints immediately.

On Windows / Ryzen 9 5900HS / Chromium 145, the production fixture measured
zero tasks over 50 ms in 27 vertical releases on a quiet host, and seven in
27 under full CPU load (69 ms maximum). The hosted
`test/browser/timeline-pan-continuity.mjs` gate requires no task over 50 ms
from release to the settled frame.

## Compact vertical phone layout

The public [ChurchTree #296](https://github.com/caltseng/churchtree/pull/296)
snapshot (`7ad8273f34e910278311dcbd2f78093a6c2199ec`) was built and served locally.
Only the flattened Graphiti JS and browser CSS were swapped between Graphiti
main (`12df2132e1e7eadb993ca05bf140ec0335cde197`) and the batching change. The
page mounted one compact, upright, **flowing** vertical overview (92 catalogue
records, no shared card columns) and used the host's first **Zoom in** button,
which stayed in Overview. Five runs per revision alternated execution order,
each in a fresh touch-enabled 390x844 Chromium 145.0.7632.6 context on Windows
with an AMD Ryzen 9 5900HS.

| Metric (median) | Mount before | Mount after | Button zoom before | Button zoom after |
|---|---:|---:|---:|---:|
| `.gt-measure` geometry reads | 291 | 291 | 8 | 8 |
| Time in those reads (ms) | 151.2 | 41.3 | 37.0 | 13.0 |
| Page layouts (CDP `LayoutCount` delta) | 314 | 53 | 17 | 11 |
| Forced layout time in a separate traced run (ms) | 111.9 | 58.6 | 43.0 | 24.9 |
| Longest task through mount / click to updated paint (ms) | 293 | 189 | 115.1 | 96.3 |

Geometry read time wraps `getBoundingClientRect` on measurement probes and
includes any synchronous style work. The separate paired CDP trace (three runs
per revision) sums `Layout` events with a synchronous JS stack, from entry to
exit of `mountTimeline` and from click capture to the first animation frame
after both plot and axis repaint. SVG geometry calls are not included in the
measurement-probe totals and were unchanged in this comparison. Both phases
matched rendered label text, positions and dimensions, SVG routes, overflow
buttons, viewport geometry and chart/axis counts. The candidate's button
paint ranged from 76.3 to 108.0 ms in the five matched samples. This is local
Graphiti evidence, not a pass against live ChurchTree's release thresholds or
a replacement for the production and scale guards above.

With the same archived data at 390x844, omitting `maxPlotHeight` produced
a non-flowing plot with a measured viewport height of 667px. Both pairs
matched geometry. Layout counts went from 175 to 44 at mount and 21 to 15
on button zoom in both pairs.

The first phone-only batching revision missed the unchanged 100 ms hosted
vertical wheel budget twice (102.5 and 100.2 ms). The 1440x900 Scenario N
wheel step stays in Years with shared card columns. In two alternating
local pairs on the same Chromium setup, batching those ticks kept four
measurement reads but reduced the layouts attributed to them from four to
one, and all traced layouts from ten to seven in both pairs. Time in the
tick reads fell from 10.3-19.6 ms to 3.6-6.3 ms. Axis text and geometry
matched and there was still one plot. The wheel-to-frame results varied
(63.4-96.9 ms before, 54.3-70.3 ms after); the hosted budget was not changed.

## Calendar readability results

### Named split and merger sources (P0-03, A)

Matched Windows Chromium 145 captures compare `bfa51f0` and the named-junction
renderer on the same synthetic graph (109 records, 95 relationships, 18 lanes).
At 1440x900 and 1227x870 (1.5 device scale), Fit and the 1906-1961 detail window
each show all four named sources and separate inputs to the merger, with no
source label overlapping a card or another caption. The drawable scrollport
heights stayed at 750 and 740 CSS px, respectively, with 15 px scrollbars.
At 320x844, the scrollport stayed 697 CSS px high. Fit at lane scroll zero
shows both split source names; detail at 340 CSS px of lane scroll shows both
named predecessor tips on the visible side of the sticky time axis. A
predecessor outside the scrollport cannot show its full rail; the named tip is
the continuation, not a relocated junction or a new event.

Scenario A checks both zooms at 1440 and 320 CSS px. As each source lane comes
into view, its name is within 56 CSS px of the junction, the emphasized segment
touches its actual rail, and the split parent continues. The test also checks
that a junction at the time boundary remains named and quiet story routes
keep their muted color. At 320 CSS px only the visible end draws a named
merger tip without overlap, including when the window starts one day before
the merger. Scrolling a focused tip away returns focus to the chart without
changing lanes, including when a short visible plot can no longer fit
the tip. The tip returns when it fits again. At
768 CSS px, a long predecessor name wraps and stays inside the plot near
the dated source. Same-date merger wires on a shared rail stay apart without
changing the group. The evidence is browser geometry and screenshots, not a
touch-device or reader comprehension study.

### WWII name density and relationships

**P0-12 remains open.** The [WWII readability requirements](spec/timeline-library-requirements.md)
target 25 individual names at desktop fit in Exhibit I and 80% in the
1936-1950 window, plus 20 individual names at fit in Exhibit J. The
[historical baseline](https://github.com/caltseng/graphiti/pull/39) (`3813720`)
showed 7, 18 of 53 and 5, respectively, in desktop horizontal mode.
Sufficient expansion and answers to the screenshot-only questions are not
established. Later desktop captures show [named stacks](gallery/ww2-decades.png),
all 53 intersecting records as cards in the [years reference](gallery/ww2-years.png),
and all four original edges in the [June 1945 route preview](gallery/ww2-preview-route.png).
These are targeted observations, not a pass for P0-12.1 naming and P0-12.5
endpoint, date and in-place preview requirements across the full matrix.
Use `npm run demo`, then **Focus period** and orientation in exhibits I/J;
`npm run test:browser` runs the automated L/M matrix.

The rotated-label fit observations at `3813720` and the
[relationship-first scenario K](https://github.com/caltseng/graphiti/pull/37)
at `11aa679` cover different presentations, not today's upright default. The synthetic
Guild Lifespans [Exhibit H](../demo/dense-gallery.mjs) deliberately opts into
rotation with `rotateLabels: true`. Its compact fit does not establish
reader comprehension or upright-calendar parity.

### Upright vertical detail

The comparison captures at `dbae3ad` show [desktop m7](gallery/vertical-m7.png)
and [phone m8](gallery/vertical-m8.png) / [dark m14](gallery/vertical-m14.png)
with upright cards, dated leader anchors and no measured label overlap or
clipping at those sizes. Dense annotations in fixed-height vertical hosts
remain unverified. Chromium asserts m14 geometry; m7/m8 are local
capture comparisons. These captures use full dates and sentence captions,
omit the mock's world-war shading and follow model lane order, not picker
order. This is limited fixture evidence, not physical-touch, screen-reader
or supported-scale evidence.

### Dark decades route preview

Compare [m13 design](design/mocks/timeline/m13-dark-decades-preview.png) with
the [gallery capture](gallery/ww2-dark-preview-route.png) at `0dd0b3b`.
Both disclose the four original occupation routes. The runtime uses the
gallery's narrower frame and toolbar, larger wrapping serif preview title
and ISO dates (`1945-06-05` rather than `5 Jun 1945`). Its routes are
French, Soviet, British, American; the mock puts American and British first.
The pairing is visual evidence, not a pass for input behavior.

The separate D4 [preview capture](gallery/ww2-preview-group.png) needed a
synthetic pointerover after focus in native Chrome. It did not establish
keyboard-only preview behavior or a passing Playwright capture command.
The [m4 months capture](gallery/ww2-months-m4.png) also differs from its
[mock](design/mocks/timeline/m4-months.png) in track and route presentation
and overall composition; the focused native probe was not a full parity check.

### Desktop overview

Matched design and Chromium references at 1440x900:
[light mock](design/mocks/timeline/m1-overview.png) and
[capture](gallery/overview-m1.png);
[dark mock](design/mocks/timeline/m12-dark-overview.png) and
[capture](gallery/overview-m12.png). These comparison mounts predate the
integrated calendar-context stage.

### Phone overview

At 390x844, the comparison shows proportional lane strips, named bodies, dated
landmarks and emulated 44px touch targets. See the
[mock](design/mocks/timeline/m6-phone-overview.png),
[comparison capture](gallery/overview-m6.png) and
[gallery capture](gallery/ww2-phone.png).

#### Explicit horizontal phone detail

Choose **Horizontal** in the phone detail view to pan dates and scroll only
lanes. See the [months](gallery/ww2-phone-horizontal-months.png),
[years](gallery/ww2-phone-horizontal-years.png) and
[decades](gallery/ww2-phone-horizontal-decades.png) captures.

## Inline citation evidence

On the 109-record, 90-relationship Observatory fixture with a synthetic
calendar event, Chromium 145 with visible scrollbars rendered the full
credit and `[8]` in one paragraph instead of a separate `Source:` paragraph.
At 1440x900 and 1227x870 (1.5 device scale), the inspector used about 124 CSS
pixels instead of 132; at 390x844 it used about 112 instead of 119. On the
phone viewport the credit wrapped, but `[8]` stayed with its last word and
the page did not overflow horizontally.

Browser scenarios cover the event inspector and its fallback, Timeline
detail/preview/list rendering and the shared 3D catalogue, Pie coverage and
list rows in both modes, both Bars tables, and Network in both modes. They
check adjacent marker text and destinations, source names, and placement on
the same line; the calendar also checks visible keyboard focus and
navigation. The Pie gallery fixture follows a linked marker to its synthetic
register. Narrow Pie rows keep the first citation with the end of the
cited value, even when the value wraps and later markers continue below.
Pie and Timeline catalogues, and the Timeline Key and lists merged list, keep focus on a retained citation when rebuilt.
Timeline's relationship preview keeps the focused source when markers are
reordered, returns focus to the row action when that source is removed, and
copies citation names and destinations.
This is Chromium evidence, not physical-device or screen-reader certification.

## Fixed bars evidence

Run `npm run build`, `node --test test/bars.test.mjs` and
`npm run test:browser:bars`. The [hosted bars job](https://github.com/caltseng/graphiti/actions/runs/49302696834)
retains both orientations at 360, 768 and 1280 pixels. See the contract table
for unverified claims.

BAR-I exercised pointer and keyboard input on desktop Chromium, emulated touch
at 360px, and layout at 1227px (device scale 1.5) and 1440px. It checks a
44px minimum phone target, preserved order, focus after record removal, and
the fixed-scale singleton and empty states. See the
[matched captures](design/bars-inspection.md).

BAR-G/I compares the same cited value in selectable and read-only tables
at those three viewport sizes. It checks inline marker placement for both
orientations and text-only rendering, plus independent keyboard and pointer
activation of the selection button and source links. Phone coverage uses
Chromium touch emulation, not a physical device.

## 3D timeline evidence

`npm run test:browser` and the pure timeline fixtures check true elapsed-time
placement, typed routes, grouping, camera controls, selection continuity and
fallback. Very short spans remain true-scale and can be read in details, the
list or 2D.

For 3D-02, Chromium 145 on Windows with touch emulated at 320x844 and 390x844
measured both gallery timelines. Camera buttons went from about 27-37 px wide
and 35 px tall to 44x44 CSS px; the mode buttons went from 51x32 to 51x44.
Centers and the four edge midpoints hit the intended buttons, targets did not
overlap, all 13 controls showed keyboard focus in tab order, and neither phone
layout overflowed horizontally. Fine-pointer captures at 1440x900 and 1227x870
(1.5x scale) were identical before and after. This is not physical-touch evidence.
The automated touch check also covers 740x390 to catch the Station Log's
compact mode switch above the narrow-layout breakpoint.

## 3D pie evidence

`npm run test:browser:pie` and the pure pie fixtures check exact sector
geometry and values, depth picking, shared drill/focus and fallback to 2D or
the list. The 4,096-segment limit is a geometry bound, not demonstrated
capacity. See [the hosted checks in PR #23](https://github.com/caltseng/graphiti/pull/23).

## Owner-scale person selection (NET-P)

The [Chromium fixture](../test/browser/network-person-selection.mjs) measures
six real mouse clicks between peers on an isolated 1280x900 map with 701
synthetic nodes, including 550 chats with group counts, readable captions and
focus fans. A host record search supports keyboard selection of both nodes
and relationships and updates its current-record status on map clicks.
The fixture lets each hover settle before clicking and checks the native
input tasks (including work after event dispatch), scene and caption
mutations, camera state, preview, focus and host notifications. The hosted
Network browser workflow runs it in a separate process with a 100 ms ceiling
for every measured click task.

| Local Windows Chromium | Click dispatch | Longest overlapping tasks | Transform/caption mutations per click |
| --- | ---: | ---: | ---: |
| `6d19df18`, native picker | 86.1–102.1 ms | 92–110 ms | 694–698 |
| Person fast path, native picker (diagnostic trace) | 0.4–0.7 ms | 84–96 ms | 0 |
| Person fast path, `showPicker: false` with host search | 0.2–0.4 ms | No tasks at or above 50 ms reported | 0 |

Separate native-picker trials exceeded 100 ms even with the fast path.
Chromium tracing and isolated layout flushes identified native select layout
as the remaining cost. The gated configuration therefore models a dashboard
with a host-owned accessible picker, not the default native-picker
configuration. The baseline used the native picker and did not include the
host search. These synthetic results do not measure host details rendering
or establish a general latency guarantee.

## Packed-rings pure geometry (NET-PR-A through C, model portion of G)

The 813-node six-band fixture spans 3,220.00 layout px in packed mode and
14,802.25 px in radar with the same 28 px node radius and 40 px gap. Packed
lane counts are 2/4/2/2/6/1. The pre-change radar model, dated snapshots,
diagnostics and static SVG matched both omitted and explicit radar byte for byte
on a synthetic fixture.

On Windows 10.0.26300 (AMD Ryzen 9 5900HS), headless Chromium 145.0.7632.6
with no CPU throttling timed `layoutNetwork` from the classic bundle in-page
using `performance.now()`, five warmups and 30 measured runs per mode and
viewport. The matched 1,000-node, 1,500-edge model-test fixture had p95 times
of 3.3 ms packed / 4.0 ms radar at 797x824 and 3.4 ms packed / 3.4 ms radar at
320x640 CSS px. These measurements cover pure layout only, not roster
interaction, mount-to-painted-Fit, selection-to-paint or accessibility.

### Packed rings browser exhibit (NET-PR-D through NET-PR-F)

The gallery renders 813 synthetic records (one center and 812 banded
records) in the native 2D mount when the midpoint of its reserved map area
enters the viewport. Its 12- and 40-member groups use the same fixture in the
matched [radar](gallery/network-packed-radar.png) view.
The Chromium 145.0.7632.6 captures use 1440x900 CSS px at DPR 1 for
[Fit](gallery/network-packed-fit.png) and [Detail](gallery/network-packed-detail.png),
1227x870 at DPR 1.5 for [scaled Fit](gallery/network-packed-midscale.png), and
320x844 at DPR 1 for [phone Fit](gallery/network-packed-mobile.png).
The capture script clips the whole exhibit in document coordinates without
changing the viewport or hiding the page scrollbar. The desktop Fit and
phone Fit clips measure 1165x924 and 305x1067 CSS px respectively, including
the heading, shading control, map controls and key.

Visual review: Fit contains all six bands; their labels fall back to the key
without crowding the map. Detail shows the selected group's fan and passive
center line. Phone Fit wraps the legend and key and shortens group captions
while retaining full names in the picker. Chromium interaction checks at
797 and 320 CSS px cover group activation, whole-label fallback, stable
framing and picker order. A dated 320 px case confirms that boundary styling
refreshes when a peer changes bands and that the standard label can return to
the key without moving the map. The installed classic bundle also mounts under
hash-only CSP with no external requests. Touch was emulated; physical-device,
manual screen-reader and end-to-end latency checks are not claimed here.

With **Shade bands** enabled (NET-S), the same fixture shows distinct green,
tan and grey bands with a clear center. The [shaded Fit](gallery/network-packed-shaded-fit.png),
[scaled Fit](gallery/network-packed-shaded-midscale.png) and
[phone Fit](gallery/network-packed-shaded-mobile.png) clips measure 1165x945,
1144x947 and 305x1088 CSS px, respectively. The update status accounts for
the extra row below the key. [Shaded Detail](gallery/network-packed-shaded-detail.png)
selects a relay to show its active outline and passive center line; unshaded
Detail selects a group to show its fan and roster instead. The NET-S browser
cases measure the effective tints against actual theme colors in both 2D
layouts and verify the 4.5:1 text and 3:1 outline and active line thresholds.
They switch the host palette without resizing, verify the tint is hidden
while group context is dimmed, and check tint recovery when a date fade
finishes naturally or is shortened by reduced motion.

The recency glide probe on Chromium 145.0.7632.6 (Windows, Ryzen 9 5900HS,
1440x900) found that scrolling to the radar map also mounted the packed
exhibit when only its top was visible. Instrumented frame p95 was 16.7 ms
on base `36d136a` and 33.3 ms on `4f2ddbd`; these samples are diagnostic,
not release evidence. After moving the trigger to the map midpoint, the
unchanged recency glide and network data-motion probes each measured
16.8 ms frame p95 and no long tasks in one uninstrumented local run.
The exhibit interaction checks at both widths also verify that scrolling
to the recency map does not mount the packed map.

## Offline 2D network host (NET-J)

The focused center-edge case (NET-N) exercises the packed, hash-pinned Chromium
mount at 1227x870: no center relationship targets at rest, one passive line on
hover, keyboard group focus or selection, and no change to the zoomed transform.
Separate Chromium captures with 333 synthetic nodes and visible scrollbars at
1440x900, 1227x870 (1.5x) and 320x824 compared the 480 default relationship
marks with 160 non-center marks in the opt-in view and one passive line on
selection. These are rendering checks, not a supported-scale or latency claim.

The [packed file fixture](../test/browser/network-offline.mjs) installs the
tarball offline with scripts disabled, then uses CommonJS to write the file.
Chromium 145 on Windows opened it with networking disabled and matched exact
script and style hashes at 1440x900, 1227x870 at 1.5x, and 320x700, with visible
scrollbars enabled. The 333-node/480-edge fixture produced no requests beyond
the document navigation or CSP violations. It covered keyboard and injected
touch selection, drag suppression, wheel/pinch anchoring, host details,
decoration, resized and filtered views, and last-good invalid-update behavior.
Three successive replacements of the full fixture took about 82–107 ms
total in that run; this is a diagnostic, not a supported-scale or latency
claim. No physical-device or cross-engine results are implied. Existing
responsive, interaction, and performance gates were not changed.

The opt-in compound replay uses the same packed, hash-pinned path and the
[fit and detail mock](design/mocks/network/compound.svg). In Chromium
145.0.7632.6 on Windows with visible scrollbars, it measured:

| Viewport | Synthetic records | Resting captions at fit |
| --- | ---: | ---: |
| 1440x900 at 1x | 41 | 32 |
| 1227x870 at 1.5x | 333 | 73 |
| 320x700 at 1x | 41 | 13 |

Center and group captions were visible at 12 CSS px in all three views. The
fan kept three 44 CSS px member targets and the wrapped canonical preview
inside the map. Screenshot pixels distinguish the decoded cover crops from
the clipped corners; a failed decode kept initials. The phone replay used
the circle override without changing node roles. Pointer, keyboard and
emulated touch selected members by ID, including two with identical names.
Hover left the camera, topology and host selection unchanged. Keyboard paging
kept focus across page boundaries, and explicit reveal replaced an uncommitted
preview. Buttons retained after replacement or destroy could not activate.
Oversized group and member names were reachable in the tab order. The group
name scrolled by keyboard, wheel and emulated touch without moving the map
or page. The pointer could also move from a member into its oversized name
and wheel-scroll it without moving the map or page. At a 176 CSS px map
height, short and oversized previews stayed clear of the member tap target. The
fixtures exercised separate mounts without external requests or CSP
violations. Dense fit intentionally
omits conflicting captions; the active preview and picker still expose
canonical names. These are synthetic Chromium results, not physical-device,
assistive-technology, cross-engine or capacity certification.

The [icon-badge fixture](../test/browser/network-badges.mjs) mounts nine
synthetic nodes through both the ESM entry and the packed classic bundle in
hash-pinned file HTML, with networking disabled, at 1280x900 in Playwright
1.58.2 Chromium on Windows. Both entries produced identical picker and member
names. Both also rendered the literal node fallback SVG text `MF`, `B+N`, and
`?`, retained derived `PP` when omitted, and removed the fallback when a cover
portrait loaded. Screenshot pixels at chip centers matched the decoded single-source
and two-source icons in host order at fit and after four zoom steps. They
also matched the two member icons and the member portrait. Chips stayed
14–20 CSS px on nodes and 16 CSS px on members. Their centers stayed
outside the node portrait radius, and they intercepted no hits. A
twelve-badge node painted one turn of chips in host order. No visible
caption overlapped a node chip. An invalid remote icon and an undecodable
member icon fell back to text glyphs. Scalar text badges painted unchanged
when no icon badges were supplied. There were no requests beyond navigation
and no CSP violations. These are synthetic Chromium results, not assistive
technology or physical-device certification.

The opt-in caption replay checks painted text and mark association, not just
DOM presence. At fit, 797x824 at 1.5x (333 records, motion off) and 320x700
(41 records, reduced motion) both show **four resting count qualifiers** before
activation, **three member captions** together on the first page and **two**
on the next. The fixture keeps same-initial members distinct, checks that
captions do not overlap node or member icon badges, and verifies unchanged
camera state during pointer and keyboard member activation. A scalar
mount with `readableLabels: false` verifies that the opt-in counts do not cover
existing node labels.

The host-banded thread replay (NET-K) used the same offline mount at 1440x900
(41 records), 1227x870 at 1.5x (333 records), and 320x700 (8 records). At Fit
every base mark was in view, and the projected centers of the Today group
and peer, older group, groups-only mark and unknown-date group were within
0.01 CSS px of their assigned rings. The Today group retained a clipped
circular portrait, a readable caption, and touch and keyboard member
activation. A failed band change after pan and zoom retained the camera,
selection and mark position. Shared-chat activity and membership remained
distinct from direct edges.

At 1280x900, a 30-record, three-band fixture with roughly 47 CSS px between
rings omitted a two-line inner-band thread title on the prior revision. The
same packed Chromium fixture now paints it in bounds without covering a mark
or caption, connects it to its mark with a leader, and retains the picker
name and the exact primary placement in the unobstructed view.

On Windows headless Chromium at 1227x870 and 1.5x, a 333-record synthetic
map (332 thread nodes, motion off) sampled 60 alternating arrow-key pans
after warm-up. Median frame intervals were 16.7 ms before the fallback,
33.4 ms with the first implementation, and 16.7 ms in both optimized runs.
Median input handling was 2.5 ms, 38.3 ms, and 8.1-10.1 ms respectively;
frames over 25 ms were 0, 59, and 0-5 out of 60. The optimized search kept
the same caption and leader placements at fit and after panning as the
first fallback. This replay still shows added input cost and does not
establish a frame-rate guarantee.

### Whole-roster rings (NET-L)

Chromium replayed 3, 12, 20 and 40 members at 797 and 320 CSS px (the latter
contained a 257 px map). Fit showed exactly the roster count, without a pager.
Each 44 CSS px member button had a hittable center; each simultaneous caption
was inside the map and did not overlap another caption. The 42-member case
showed 40 buttons and a status for the two additional members. The replay also
covered transient hover/focus, click/tap pin, arrow and Enter activation, band
and picker text, image success and missing/broken-image fallback, and default
paging. The installed classic package opened the 40-member roster from file
HTML using script and style hashes, without any other requests or CSP violations.
These are synthetic Chromium results, not physical-touch or screen-reader
conformance measurements.

The ArrowRight probe could try to focus the gateway before the first map
resize. An early focus attempt left the gateway unfocused, so waiting for the
label after pressing the key did not help ([main failure after #165](https://github.com/caltseng/graphiti/actions/runs/50545028140)).
The probe now waits for the initial map layout before focusing and sends
ArrowRight to the focused element. The `Reserve team` label assertion and the
remaining NET-L assertions are unchanged.

[Hosted qualification](https://github.com/caltseng/graphiti/actions/runs/50546133682)
recorded 20 passes in 20 fresh GitHub-hosted `ubuntu-24.04` Chromium jobs (PR head
`e4adf0451216e4fab043d5ff13cf8bda91895026`, workflow attempt 1, samples 1-20).
Each job ran the exact ESM NET-L case once; the pass count comes from the
individual test output. NET-L is back in the required Graphiti network
Chromium gate.

### Group focus view (NET-M)

Chromium replayed a synthetic 31-node dashboard with five bands, four groups
and a 12-member Greece trip group (four members also on the map) at 797 and
320 CSS px. At rest there were no leaders and no caption, count or band-label
collisions; every resting caption was within 10 px of its mark. Band names
were painted at 797 px; before the ring-key fallback, labels could be omitted
at 320 px when their rings had no free slot. With the group
open, all 12 portraits had connectors and none overlapped the owner, the group,
members' map marks or each other. Member names were within 6 px of their
portraits and overlapped no kept mark or portrait. The group stayed at opacity
1, the owner at 0.45, and other nodes, edges, captions and visible band names
at 0.15 or less. At 320 px no band name fitted beside the open roster, so all
were omitted. Hover-out, Escape and keyboard Escape left no focus class or
attribute and restored the display camera. A touch tap pinned the roster and a
member tap selected its node; Tab moved to the first member. The display
transform transitioned only at full motion; with the date slider on, the same
muting and fading applied over its inline mark opacity. The browser bundle grew from
65,082 to 68,509 bytes. These are synthetic Chromium results.

On Windows with Playwright 1.58.2 Chromium, the dense NET-M fixture (330
peers, 54 groups) produced a trailing-space text rectangle 0.03125 CSS px
past the key at 320 CSS px with `white-space: pre-wrap`. With `break-spaces`,
the full label still used three lines and fit within the same 258.8125 CSS px
key. The map and key bounds did not change.

### On-ring pills and anchored record labels (NET-Q)

The [Fit, detail and phone mock](design/mocks/network/anchored-labels.svg)
covers both in-map and keyed placements. The Chromium probe uses synthetic
five-band maps with 385 records at 1440 CSS px and 1227 CSS px at 1.5×, and
35 records at 797 CSS px at 1.5× and 320 CSS px, with real scrollbars.
At Fit, one zoom step and restored Fit, the two mounts share a page so the
comparison uses identical viewport and scrollbar geometry. Their map dimensions,
scene transforms and saved camera state match exactly.
It checks each visible caption block for clipping, overlap and ownership at
all four corners, and checks for one exact-ID key entry and visible connector
when no in-map placement fits. It measures both connector endpoints in
rendered coordinates at Fit and with the roster open, also in a fractionally
offset host scaled to 90%. A deliberately long band label exercises the
wrapping fallback. The probe waits for the new map's layout after remounts,
so it measures fitted marks rather than the initial provisional camera.
Separate probes cover standalone band pills clearing a newly selected SVG
name and relationship text, including in a scaled host with a keyed label
and no member fan. They also cover compact count and label visibility options
composing with anchored blocks, and hiding mark-bound labels and leaders
during a full-motion glide.

At desktop Fit, 5 names fit nearest their own marks and 380 moved intact to
the key; after one zoom step, 5 fit and 326 moved to the key. At 797 CSS px,
11 fit on the map, 24 moved to the key, and one band pill fit on its ring.
At 320 CSS px, 2 fit on the map, 33 moved to the key, and all band pills
moved to the key. The denser key costs vertical space, but does not steal
space from the map. Quieter leaders keep the graph's relationships distinct;
hovering the 12-member group in the side-panel capture makes one association
easy to trace. This is browser evidence, not physical phone or assistive-
technology validation.

### Straight person focus and priority group names (NET-R)

The [mock](design/mocks/network/person-focus.svg) and Chromium captures compare
the same 385 synthetic records with and without the two opt-ins, with real
scrollbars. Detail is one keyboard zoom step from Fit.

| Viewport | Fit | Detail | Named groups on the plot (Fit / Detail) |
|---|---|---|---|
| 1440 × 900 | [Before](design/mocks/network/person-focus-captures/before-fit-1440.png) / [After](design/mocks/network/person-focus-captures/after-fit-1440.png) | [Before](design/mocks/network/person-focus-captures/before-detail-1440.png) / [After](design/mocks/network/person-focus-captures/after-detail-1440.png) | 54/54 · 42/42 |
| 1227 × 870, 1.5× | [Before](design/mocks/network/person-focus-captures/before-fit-1227.png) / [After](design/mocks/network/person-focus-captures/after-fit-1227.png) | [Before](design/mocks/network/person-focus-captures/before-detail-1227.png) / [After](design/mocks/network/person-focus-captures/after-detail-1227.png) | 54/54 · 42/42 |
| 320 × 824 | [Before](design/mocks/network/person-focus-captures/before-fit-320.png) / [After](design/mocks/network/person-focus-captures/after-fit-320.png) | [Before](design/mocks/network/person-focus-captures/before-detail-320.png) / [After](design/mocks/network/person-focus-captures/after-detail-320.png) | 37/54 · 30/53 |

At 320 CSS px, the remaining 17 Fit and 23 Detail names stay attached to
the map in a wrapping continuation; none goes to the ordinary key. The
phone captures scroll to the plot to show that continuation. The plot size
and camera transform match the baseline exactly. Captions clear one
another and the plot edges; the narrow rendition uses ellipses and longer
leaders than the sparse mock. With the phone's 12-member roster open, 17
names fit on the plot and 37 continue below it without covering the roster.
The group count qualifier remains exact. In the integrated mount, switching
to 3D hides the continuation and returning to 2D restores it.

The selected synthetic peer has four passive straight connectors, to the
center and three groups related by a roster ID, a graph edge, and an
explicit related-node ID. The center is muted, no connector reaches the
key, and omitting the direct edge leaves the three group connectors. Hidden
incident routes are not hit targets. On the phone fixture, a peer hovered
inside an open roster still draws its links, including while a roster-only
member has keyboard focus. Priority names clear the navigator's focus outline.
This is browser geometry and interaction evidence, not physical phone or
assistive-technology validation.

### Stationary focus preview (NET-N)

The required network Chromium job checks near-edge stationary focus previews.
The unchanged probe passed 20 consecutive first attempts on five hosted CPU
classes at `26fcd6a8f3ea4fb699bd8ce98acf9d9e186d663e`, including
[the final qualification run](https://github.com/caltseng/graphiti/actions/runs/50634554950/job/156240779576).
Measure scene matrices and pointer targets only after the initial map layout.
For fresh hosted samples of any quarantined network probe, use
`gh workflow run network-browser.yml --ref main -f commit=<full-main-sha> -f quarantine_only=true`
and verify the exact test verdict, SHA and runner image in the job log. The
[same re-enable policy as timeline](#timeline-browser-quarantine) applies.

## 2D network date-slider motion (M10)

The Recency gallery fixture spans sixty relays and has 61
nodes, 48 dated relationships and ten selectable periods. On Windows,
headless Chromium 145.0.7632.6 at 1440 × 900 ran a forward/backward scrub,
including an in-flight reversal and the final settle. The browser test fails
at 20 ms p95 or above, or if a long task exceeds 50 ms.

| Implementation | p95 frame interval | Longest observed long task | Longest input handler |
| --- | ---: | ---: | ---: |
| Initial, independent SVG animations | 33.3 ms | None (0 ms recorded) | 7.5 ms |
| Shipped, one shared opacity loop (43 intervals) | 16.7 ms | None (0 ms recorded) | 3.2 ms |

This slice does not affect the timeline. The test also checks static
equivalence while disabled/off, runtime toggling, both sources of reduced
motion, retargeting from the current opacity, fixed mark geometry, and
keyboard focus continuity as periods, data, and 2D/3D modes change.

## Network demo glide cadence (M8)

The Chromium probe flicks the 2D Recency map at 1440 x 900, not the larger
packed network. It reports the fixture's 61 nodes and 48 edges. The frame and
long-task window includes the drag through rest; the motion assertion starts
from the camera position at pointer release. Its limits are frame p95 under
20 ms and longest task at most 50 ms.

The earlier press-to-rest probe did not verify post-release camera movement.
On hosted Ubuntu 24.04 / Chromium 145.0.7632.6,
20 consecutive fresh first attempts at `077d20a14983ee5f64420659acaf3e28a2366976`
measured 16.7 to 16.8 ms frame p95 with no long task. They included six AMD
EPYC 7763 and two Xeon Platinum 8573C passes; see the
[final sample](https://github.com/caltseng/graphiti/actions/runs/50202705445/attempts/1).

## 3D network evidence

`npm run test:browser:network` checks depth picking, evidence and selection
continuity, camera controls and context-loss recovery on 8-node/5-edge and
61-node/48-edge fixtures. The [hosted network run](https://github.com/caltseng/graphiti/actions/runs/49338692696)
establishes functional behavior, not matched device timings or a supported
capacity. See the integrated benchmark for gallery timings.

## Integrated 3D gallery acceptance

Matched Chromium captures with real scrollbars measured the top of the Station
Log plot in CSS pixels with all disclosures closed:

| Viewport | Before | Compact header |
| --- | ---: | ---: |
| 1440 × 900 | 1167 | 130 (14.4%) |
| 1227 × 870 at 1.5× device scale | 1155 | 130 (14.9%) |
| 390 × 844 | 1574 | 251 (29.8%) |

On desktop and phone, Tab reaches the theme, help, motion settings and existing
2D / 3D switch; Enter or Space opens a disclosure and Escape closes it without
shifting the plot. The Station Log keeps its camera controls in a compact toolbar
and puts interpretation guidance in **Explore in 3D** instead of above the canvas.
The integrated browser check measured the 3D canvas at 126 CSS pixels from the
top at both desktop sizes (14.0% and 14.5%), and 320 pixels at the emulated touch
width; it also uses Tab and End to reach the interpretation caveat on a phone.
These are browser checks, not assistive-technology testing.

The isolated quick 3D benchmark at 1280x900 (headless Chromium 145, SwiftShader)
passed the interaction checks for all six workloads across the five exhibits.
The Station Log's cold switch was 135.1 ms before and 141.4 ms after; orbit
frame interval p95 was 16.8 ms in both runs, and selection p95 was 46.0 ms before
and 48.1 ms after. Across workloads after the change, the maxima were 141.4 ms,
16.8 ms and 52.4 ms respectively (targets: 1000 ms, 33 ms and 100 ms).
The baseline's solid-pie orbit moved but missed the draw-count check; the first
changed run, concurrent with browser tests, missed five draw-count checks and
the recency selection target. These short software-rendered samples do not
establish a performance trend or physical-device latency.

After the compact camera toolbar change, an isolated full run in the same
headless setup passed all six workloads. The highest p95 results across
workloads were 95.0 ms for cold switches, 16.8 ms for orbit frame intervals,
and 48.6 ms for selection.

`npm run test:browser:gallery-3d` drives all five 3D exhibits in the
`Graphiti timeline Chromium` check. It covers independent camera controls,
selection across modes, responsive layout in both themes, emulated touch,
WebGL2-unavailable and context-loss fallback, explicit retry and teardown.
The Station Log retry probe forces context loss, a failed renderer retry, and
recovery. Chromium reports two live warning regions on the original gallery
and one stale region after recovery; with the fix, there is one warning during
fallback and none after recovery. The probe also uses the list and switches
to 2D, retaining selection through recovery. This checks the browser's live
region markup, not announcement timing in a screen reader.

The quick Windows Chromium 145 / SwiftShader run with the updated gallery
layout met the benchmark targets for all six 3D modes. The two timelines
measured 66.7-102.4 ms cold switch, 16.7-16.8 ms orbit frame interval p95,
and 27.2-28.0 ms 3D selection p95. This was one cold switch and two 3D
selections per mode, not a release benchmark.

The timeline Chromium suite also mounts 9,000 dated points (324,255
vertices against the 300,000 limit) into initial fallback. It checks distinct
catalogue selections and host callbacks, a theme change, Reveal without a
scene, and restoration with a supported replacement. The existing oversized
update check confirms the last valid plotted view is retained. A simulated
buffer allocation failure also checks that when the fallback callback supplies
a different model, the host is notified once that its selection was removed,
and Retry restores the replacement model's geometry and overlay labels.

After the fallback fix, the quick 3D gallery benchmark (headless Chromium
145.0.7632.6 with SwiftShader on Windows, 1280 x 900 at scale 1) measured
57.4-120.6 ms cold switch, 16.7-16.8 ms frame interval p95, and
22.8-38.9 ms selection p95 across the six workloads. None missed the
benchmark's observational targets; the quick sample does not establish
physical-device latency or capacity.

After the retry fix, the full benchmark in the same browser and viewport
measured 66.6-95.2 ms maximum cold switch, 16.7-16.8 ms orbit frame interval
p95, and 32.2-54.1 ms selection p95 across the six workloads. Each met the
observational targets with five cold switches, three 10-second orbits, and
20 selections per workload.

After the nested replacement notification fix, the quick benchmark in the same
browser and viewport met all six workloads' observational targets: 52.9-93.4 ms
cold switch, 16.7-16.8 ms orbit frame interval p95, and 22.1-52.6 ms selection p95.

`npm run test:browser:spatial` separately exercises the private WebGL2
foundation; it does not measure real-display
latency, continuous frame pacing or chart capacity. The private harness
does not establish 3D-06 gallery acceptance.

## Reproduce the benchmark

Use Node.js 24 and the repository's Playwright Chromium:

```sh
npm install --ignore-scripts --no-package-lock
npm exec -- playwright install chromium
npm run build
npm run benchmark
npm run benchmark:timeline
npm run benchmark:3d
```

The original 2D and 3D benchmarks use the built gallery at 1280x900, device scale 1 and
reduced motion. Compare only matched environments and workloads. The 2D
harness measures gallery navigation, button interactions and isolated timeline
mount/zoom (100, 1,000 and 10,000 daily points, plus 100 points with 99
structural edges). The sample ends after a double animation frame; it does
not measure physical input, compositor presentation or continuous pan.

### Hosted baseline

The historical [2D baseline](https://github.com/caltseng/graphiti/actions/runs/49191315233/job/151326933317)
reported 96.5 ms median navigation and 559.2 ms median cold mount for 10,000
daily points. The current gallery adds bars and lineage, so its navigation
workload is not comparable to that run. The isolated timeline workloads are
unchanged. These observations are not pass/fail thresholds or capacity claims.

### Selected-lineage trace budget (M2)

Run `node --test test/browser/lineage-trace.mjs` after building. The benchmark
uses Chromium 145.0.7632.6, a 1440 × 900 viewport, and four selections per
chart. The timeline uses the production fixture (18 lanes, 109 records,
90 relationships, 40 events, 1000–2025) in the 38-year Decades window with zoom
transitions off. The ordinal lineup uses the largest gallery scope (four cards,
three relationships).

Local Windows results (AMD Ryzen 9 5900HS), in milliseconds. The host was
shared with other work (about 64% CPU load), which inflates startup tasks:

| Chart | Trace frames | Trace frame p95 | Longest trace task | Selection-startup frame p95 | Longest startup task |
| --- | ---: | ---: | ---: | ---: | ---: |
| Timeline horizontal | 64 | 16.7 | None observed | 66.6–100 | 66–95 |
| Timeline vertical | 62–64 | 16.7–16.8 | None observed in 7 of 8 runs; 66 in 1 | 66.6–116.7 | 76–130 |
| Ordinal lineage | 164 | 16.7 | None observed | — | None observed |

Trace frames and overlapping Long Tasks are measured from the first observed
overlay through cleanup. Startup is reported separately from input until the
overlay is observed; it includes existing selection layout, paint, and the wait
for final route geometry. All active traces met the <20 ms frame p95 target.
The ≤50 ms task target was met in every run except one vertical run (66 ms);
four repeated vertical runs then observed no task in the trace window. The
input-to-first-pulse window does **not** meet the 50 ms target in either
orientation. This is not a pass for end-to-end selection latency or the
separate M0 zoom-transition gate.

**Matched startup control.** The same build, fixture, viewport, host and
sampler ran four vertical selections per mount over three alternated rounds,
recording Long Tasks from input through 12 frames with `motion.trace` on and
off. With the original per-element `opacity` dimming, 7 of 12 selections with the trace off had a task ≥50 ms (54–82,
median 62). With the trace on,
all 12 had one (51–92, median 71.5). The task occurs without the trace, so it
is the existing selection repaint (compare the 55–65 ms vertical repaints
above). The trace's own JavaScript costs about 4 ms per selection (3 ms
collecting 429 marks). Removing the dimming rule removed most of the excess, so
the added cost was rendering one compositing group per dimmed mark. SVG marks
now dim through inherited `fill-opacity` and `stroke-opacity`. HTML controls
keep `opacity`. After the change, the same control measured a worst task per
selection of 0–109 ms (median 75.5) with the trace on and 0–107 ms (median 74)
off. With old and new CSS alternated on the same build, the worst startup task
was 83 and 92 vs 66 and 82 ms horizontally and 110 and 107 vs 110 and 83 ms
vertically. The separate P0-11 selection repaint gate below isolates this cost
from the trace animation.

### Production timeline selection repaint (P0-11)

The hosted timeline Chromium motion-budget test samples from selection input
through 12 animation frames and rejects any overlapping main-thread task
over 50 ms. Trace and transitions are disabled to isolate selection repaint.
The unchanged Observatory fixture (109 records, 18 lanes, 90 relationships,
40 events) uses the 38-year Decades window at 1440 × 900. Each orientation
alternates six node and six relationship selections by clicking the rendered
controls, including relationship overflow controls when needed. The default fixture has
no selectable Decades stacks; a separate sample uses the same records with
one editorial group and activates its real group control.

Matched on Windows / Ryzen 9 5900HS / headless Chromium 145.0.7632.6, using
the same fixture, inputs and sampler on baseline `8cd4469` and the final change:

| Orientation | Baseline longest task (over 50 ms) | Final longest task (over 50 ms) | Group baseline → final |
| --- | ---: | ---: | ---: |
| Horizontal | 55 ms (1/12) | None observed (0/12) | None observed → none observed |
| Vertical | 65 ms (7/12) | None observed (0/12) | None observed → none observed |

The vertical-only geometry cache still left one 53 ms horizontal selection
task in the rendered-control sampler. The final change caches exact route
geometry in both orientations and skips redundant DOM writes and positioning.
“None observed” means the Long Tasks API reported no task in the sampled
windows, not zero render time or a latency guarantee.

### Production timeline motion budget (M0)

The hosted timeline Chromium workflow runs `test/browser/timeline-motion-budget.mjs`
through the quarantine runner after building the site. M0 measures six level changes in each orientation,
from the request through transition completion, including the initial render work.
It fails if a main-thread task exceeds 50 ms or if the p95 frame interval is
20 ms or higher. Horizontal M0 runs in the required job; vertical M0 runs in the
[quarantine job](#timeline-browser-quarantine). The check waits for the mount
entrance to settle before the first level change. The entrance itself is gated
by `test/browser/chart-appearance.mjs`.

The production fixture uses 18 lanes, 109 records, 90 relationships, and
40 events. In the horizontal hosted qualification cohort, 116 first attempts
on six CPU classes passed the unchanged gate with no reported long task on
any of the six transitions. Coverage included 26 AMD EPYC 7763 and 14 Intel
Xeon Platinum 8573C samples; see a [representative hosted run](https://github.com/caltseng/graphiti/actions/runs/49946549843/attempts/1).

#### Horizontal frame pacing on EPYC 7763 (fixed)

Two fresh hosted runs at `1e0da800` used Chromium 145.0.7632.6 at
1440x900 on AMD EPYC 7763. The [failure](https://github.com/caltseng/graphiti/actions/runs/52332353746/attempts/1)
had 33.3 ms frame p95 across 97 frames, with roughly 33 ms maxima in five
of six transitions. The [pass](https://github.com/caltseng/graphiti/actions/runs/52332402991/attempts/1)
had 16.8 ms p95 across 101 frames, with a roughly 33 ms maximum only in
Months. Neither reported a long task.

Matched Chromium traces from a [hosted diagnostic run](https://github.com/caltseng/graphiti/actions/runs/52341087697)
captured eight horizontal M0 attempts on two EPYC 7763 jobs: one failure
(33.3 ms p95) and seven passes (16.7-16.8 ms). Every level change ran two
back-to-back main-thread tasks. The first was the paint frame, 18-33 ms,
which rebuilds the plot and recalculates style for about 950 new elements.
The second was a single 18-26 ms task that drew every relationship route,
starting with no gap after the paint. Together they held the main thread for
40-60 ms, so each transition missed one or two refresh intervals depending
on vsync phase. The failing run's slightly longer paints pushed six frames
past 20 ms.

An animated level change now draws its deferred routes in chunks, starting
one frame after the paint and using a 5 ms slice per frame. This matches the
data-change transition. The paint frame is unchanged. On a local Ryzen 9
5900HS with Chromium CPU throttling, ten unchanged probe runs per setting
gave the following results.

| CPU throttling | Before the fix | After the fix |
| --- | --- | --- |
| 1.2x | 10 of 10 failed | 0 of 10 failed |
| 1.3x | 10 of 10 failed | 1 of 10 failed |

Horizontal M0 is back in the required gate. The unchanged probe passed on
all 23 fresh first attempts at `e83bc8d0af6365eda61ea569ed7d4cc6a5fbdcd8`,
including six each on AMD EPYC 7763 and 9V74. No sample reported a long task.
Nine full workflows succeeded; seven failed the traced-curve test and seven
failed gallery capture. Both consumers assumed a route would be ready after a
fixed number of frames. The follow-up waits for the specific route element;
it changes neither the timeline implementation nor the M0 probe.

| Hosted run (attempt 1) | CPU | M0 p95 (ms) | M0 result | Full workflow |
| --- | --- | ---: | --- | --- |
| [52349765761](https://github.com/caltseng/graphiti/actions/runs/52349765761/attempts/1) | Xeon Platinum 8573C | 16.7 | Pass | Gallery failure |
| [52349791944](https://github.com/caltseng/graphiti/actions/runs/52349791944/attempts/1) | EPYC 9V74 | 16.7 | Pass | Traced-curve failure |
| [52349797442](https://github.com/caltseng/graphiti/actions/runs/52349797442/attempts/1) | EPYC 9V74 | 16.7 | Pass | Success |
| [52349803907](https://github.com/caltseng/graphiti/actions/runs/52349803907/attempts/1) | EPYC 9V45 | 16.8 | Pass | Success |
| [52349808179](https://github.com/caltseng/graphiti/actions/runs/52349808179/attempts/1) | EPYC 7763 | 16.8 | Pass | Gallery failure |
| [52349813347](https://github.com/caltseng/graphiti/actions/runs/52349813347/attempts/1) | EPYC 9V74 | 16.8 | Pass | Success |
| [52349818492](https://github.com/caltseng/graphiti/actions/runs/52349818492/attempts/1) | EPYC 9V45 | 16.7 | Pass | Traced-curve failure |
| [52349823342](https://github.com/caltseng/graphiti/actions/runs/52349823342/attempts/1) | EPYC 7763 | 16.8 | Pass | Gallery failure |
| [52349827544](https://github.com/caltseng/graphiti/actions/runs/52349827544/attempts/1) | EPYC 9V74 | 16.7 | Pass | Success |
| [52349831957](https://github.com/caltseng/graphiti/actions/runs/52349831957/attempts/1) | Xeon 6975P-C | 16.8 | Pass | Traced-curve failure |
| [52349837214](https://github.com/caltseng/graphiti/actions/runs/52349837214/attempts/1) | EPYC 7763 | 16.7 | Pass | Gallery failure |
| [52349909632](https://github.com/caltseng/graphiti/actions/runs/52349909632/attempts/1) | EPYC 9V45 | 16.7 | Pass | Success |
| [52349922989](https://github.com/caltseng/graphiti/actions/runs/52349922989/attempts/1) | Xeon 6975P-C | 16.7 | Pass | Success |
| [52349935635](https://github.com/caltseng/graphiti/actions/runs/52349935635/attempts/1) | Xeon 6975P-C | 16.7 | Pass | Traced-curve failure |
| [52349948671](https://github.com/caltseng/graphiti/actions/runs/52349948671/attempts/1) | EPYC 9V74 | 16.7 | Pass | Gallery failure |
| [52349963166](https://github.com/caltseng/graphiti/actions/runs/52349963166/attempts/1) | EPYC 7763 | 16.8 | Pass | Gallery failure |
| [52349976110](https://github.com/caltseng/graphiti/actions/runs/52349976110/attempts/1) | EPYC 7763 | 16.8 | Pass | Gallery failure |
| [52349989892](https://github.com/caltseng/graphiti/actions/runs/52349989892/attempts/1) | Xeon 6975P-C | 16.7 | Pass | Traced-curve failure |
| [52350002968](https://github.com/caltseng/graphiti/actions/runs/52350002968/attempts/1) | EPYC 9V74 | 16.7 | Pass | Success |
| [52350016364](https://github.com/caltseng/graphiti/actions/runs/52350016364/attempts/1) | Xeon Platinum 8573C | 16.7 | Pass | Success |
| [52350029519](https://github.com/caltseng/graphiti/actions/runs/52350029519/attempts/1) | Xeon 6975P-C | 16.7 | Pass | Success |
| [52350043369](https://github.com/caltseng/graphiti/actions/runs/52350043369/attempts/1) | EPYC 7763 | 16.8 | Pass | Traced-curve failure |
| [52350056637](https://github.com/caltseng/graphiti/actions/runs/52350056637/attempts/1) | Xeon 6975P-C | 16.8 | Pass | Traced-curve failure |

#### First vertical Decades on other runners (open)

This M0 long task reproduces on `main` and does not come from M4 data-change
motion, which does no work on level changes while `transitions` is on. The
first vertical move from Overview to Decades exceeded 50 ms on most hosted
runner classes after `8d5061a`. Across about 40 hosted Timeline browser runs:
EPYC 7763 57–75 ms, including 59 ms on `main` at `400f959` and 57 ms on
`d0c0209`; EPYC 9V74 50–61 ms; EPYC 9V45 53 ms; Xeon Platinum 52–78 ms;
Xeon 6975P 51–53 ms or no long task. Later transitions stay near 0, with an
occasional 52 ms. The `8d5061a` pass was on the fastest class.

Locally, on a quiet host, the task is 64–76 ms. A trace splits it into
about 20 ms of style recalculation and 14 ms of layout (forced reads in
`preparePaint`, label measurement and `paintLaneContinuations`, plus the
closing frame), about 7 ms of paint, prepaint and layerization, and about
35 ms of script. Much of the script is first-run cost. The overview never runs
the route and column code, so on the first Decades paint V8 runs it cold.
Before the measured step, a Years and Overview round trip brings the task to
46–49 ms; an earlier Decades visit, which also fills the label measurement
cache, brings it to 40–48 ms. Marking every bundle for eager compilation
(`//# allFunctionsCalledOnLoad`) saved only about 4 ms in interleaved runs.
None of these warm-ups is a product fix. The limit is unchanged.

### Data-change motion budget (M4)

Run `node --test test/browser/data-motion.mjs` after the production build.
The gate requires frame p95 below 20 ms and no main-thread task over 50 ms.
The timeline probe filters and restores the 109-record, 18-lane,
90-relationship, 40-event production fixture near 1970 at the Years level,
in each orientation. The other probes run data or scope changes in the gallery.

The [hosted sample at `adedca7`](https://github.com/caltseng/graphiti/actions/runs/49941970206)
measured filters from rest on Xeon 6975P: 16.8 ms frame p95 horizontally
and 16.7 ms vertically, with no reported long task. Gallery local samples
used Chromium 145 on Windows / Ryzen 9 5900HS at 1440x900.

| Gallery probe | Local frame p95 | Hosted CI at `3e02452` | Long task observed |
|---|---:|---:|---|
| Pie | 16.7 ms | 16.8 ms | None |
| Bars | 16.7 ms | 16.8 ms | None |
| Network | 16.7 ms | 16.8 ms | None |
| Lineage | 16.8 ms | 16.7 ms | None |
| Globe | 16.7 ms | 16.7 ms | None |

#### Lineage drill update frame

In the [matched Ubuntu 24.04 cohort](https://github.com/caltseng/graphiti/actions/runs/50119045403),
the unchanged Lineage drill probe passed all 36 untraced samples at `fa55543`
across five CPU classes, including three on EPYC 7763. The baseline
`7a13c62` also passed all 36. The drill's first update frame took about 33 ms
in 10 candidate samples and 13 baseline samples, with no slow second frame
or reported long task. A single slow frame stays within the p95 limit.
The cohort did not cover Xeon Platinum 8573C.

#### Filtering during a timeline level change

The horizontal and vertical interrupted-filter probes in
`test/browser/data-motion.mjs` wait for a moving card or lane FLIP and verify
it is still running when the filter starts. The frame p95 limit is under
20 ms and the longest-task limit is 50 ms. Both probes passed all 13 samples
in the [hosted cohort](https://github.com/caltseng/graphiti/pull/108#issuecomment-7791784847).

The separate plain vertical filter probe starts from rest and is required.
The [matched hosted cohort](https://github.com/caltseng/graphiti/actions/runs/50539749043)
passed 48 consecutive unchanged probes across six CPU classes at `720d681`,
including AMD EPYC 7763 and Intel Xeon Platinum 8573C.

### Chart entrance and feedback (M5/M7)

Run `node --test test/browser/chart-appearance.mjs` after building the site.
The benchmark uses the production timeline in both orientations and the gallery
fixtures for the other charts, at 1440 × 900. Unrelated exhibits are not run.
It measures native entrance animations and keyboard-focus feedback against
p95 <20 ms and no main-thread task over 50 ms during those effects. The
entrance elapsed time includes the initial render; the long-task column for
initial rendering is reported separately so starting the animation later does
not hide that cost.

Local Chromium 145.0.7632.6, Windows / Ryzen 9 5900HS:

| Exhibit | Entrance p95 (ms) | Feedback p95 (ms) | Mount to settled (ms) | Longest reported whole-mount task (ms) |
| --- | ---: | ---: | ---: | ---: |
| Timeline, horizontal | 16.8 | 16.8 | 1,000.1 | 189 |
| Timeline, vertical | 16.8 | 16.7 | 966.7 | 162 |
| Pie | 16.8 | 16.7 | 600.0 | None reported |
| Fixed bars | 16.7 | 16.7 | 483.4 | None reported |
| Lineage | 16.8 | 16.7 | 633.3 | None reported |
| Network | 16.8 | 16.7 | 650.0 | None reported |
| Globe | 16.8 | 16.7 | 549.9 | None reported |

No long task was reported during any sampled effect in this run. The prior
isolated run, before shortening the timeline sequence, missed the timeline
elapsed limits (1,216.6 / 1,250.0 ms) and recorded 33.3 ms p95 on vertical
timeline and pie. These runs do not establish that the frames are consistently
under budget across machines. The synchronous timeline mount still exceeded
50 ms in both orientations. The separate M0 zoom check also failed locally
on the untouched `65d1a6f` base (horizontal 49.9 ms / 108 ms; vertical
66.7 ms / 137 ms) and on the earlier M5/M7 candidate (49.9 ms / 105 ms
and 50.1 ms / 142 ms, respectively).

The horizontal timeline entrance probe is required. It passed 48 consecutive
fresh hosted jobs on seven CPU classes with no reported long task, including
six AMD EPYC 7763 jobs ([batch 1](https://github.com/caltseng/graphiti/actions/runs/49987181272),
[batch 2](https://github.com/caltseng/graphiti/actions/runs/49990841565)).

### Production timeline playback budget (M1)

The same [Chromium budget suite](../test/browser/timeline-motion-budget.mjs) measures
opt-in playback on the production Observatory fixture (18 lanes, 109 records,
90 relationships, 40 events). It mounts only that exhibit and samples from
Play at 4x through the completion paint. Each level and orientation must stay
under 20 ms frame p95 with no main-thread task over 50 ms; M0 zoom thresholds
are unchanged. Earlier whole-gallery setup recorded a 188 ms horizontal
overview task in one run and no long tasks in another. The isolated playback
workload excludes unrelated gallery startup, so those results are not directly
comparable and the originating task was not attributed.

Local Chromium 145.0.7632.6, Windows / Ryzen 9 5900HS, 1440 x 900.
Each cell is frame p95 / longest observed task (ms); `none` means the Long Tasks
API reported no task. This run sampled 550 horizontal and 546 vertical frames.

| Visible span | Horizontal | Vertical |
| --- | ---: | ---: |
| Overview, 90 years | 16.8 / none | 16.7 / none |
| Decades, 38 years | 16.7 / none | 16.7 / none |
| Years, 12 years | 16.7 / none | 16.7 / none |
| Months, 2 years | 16.7 / none | 16.7 / none |

The [playback behavior tests](../test/browser/timeline-playback.mjs) cover disabled
mount resources, in-place teardown, date scrubbing, structural routes, input
interruption, keyboard controls, and both sources of reduced motion. They also
check year, month, day and mixed-precision position labels, the `aria-pressed`
and `data-gt-state` toggle in default and compact modes, and, in emulated
Chromium at 390 x 844 and 1024 x 480, that every compact control is at least
44 x 44 px on one row, the panel is at most 100 px tall without horizontal
overflow, and its accessibility snapshot matches the default controls. This is
emulation, not a measurement on touch hardware or with assistive technology.

### Scroll story budget (M3)

The [budget suite](../test/browser/timeline-motion-budget.mjs) also measures
opt-in scroll stories. On the production Observatory fixture it mounts a
six-step story: a decades domain, a two-district focus with highlights, a
years domain, a second focus with highlights, the overview and a final
decades step with one highlight. It enters every step in
order and then back again through the story handle's `go()` (the same path
a scroll trigger takes once the IntersectionObserver fires), and samples each
story flight from step entry through settle. Real scrolling through trigger
sections is covered by the behavior tests below. Pie and globe stories
run on their gallery fixtures: the sample-inventory pie
drills and selects leaves, and the gallery globe flies to and selects features.
Every workload must stay under 20 ms frame p95 with no main-thread task over
50 ms.

Local Chromium 145.0.7632.6, Windows / Ryzen 9 5900HS, 1440 x 900, run
serially (`--test-concurrency=1`). Frame p95 / longest task in ms; `none`
means the Long Tasks API reported no task.

| Workload | Frames | Local | Frames | Hosted CI |
| --- | ---: | ---: | ---: | ---: |
| Production timeline, horizontal, 11 step flights | 442 | 16.8 / none | 445 | 16.8 / none |
| Production timeline, vertical, 11 step flights | 443 | 16.8 / none | 445 | 16.7 / none |
| Sample-inventory pie story | 71 | 16.8 / none | 71 | 16.8 / none |
| Gallery globe story | 294 | 16.8 / none | 294 | 16.8 / none |

Hosted CI ran Chromium 145.0.7632.6 on Linux / AMD EPYC 7763 at 1440 x 900.

The slowest single frame in any timeline flight was 33.4 ms, which is one
dropped vsync. On this shared machine, earlier runs alongside other browser
suites recorded isolated tasks of up to 81 ms, and the unchanged M0 zoom test
failed in those same runs. The serial run above is the recorded result, and
hosted CI re-checks the budget on every push.

The [story behavior tests](../test/browser/timeline-story.mjs) cover several
cases:

- Off by default: no listeners, observers, timers or nodes, and the same end
  state as when stories are off.
- `setMotion` toggles stories without remounting.
- Reduced motion, from both sources, jumps between steps.
- Scrolling back reverses the story.
- Keyboard and list navigation.
- Polite caption announcements.
- Focus is never moved.
- Input interrupts a running story.

The pie and globe suites cover their own adapters.

### Glide and still-going budget (M8, M9)

`test/browser/timeline-motion-budget.mjs` flicks the production timeline in
both orientations, the 2D Recency map and the gallery globe. It captures each
camera position at pointer release before the chart handles the event, then
requires position changes on at least two subsequent frames and 10 consecutive
unchanged frames within five seconds. The network drag-only control and globe
drag-plus-redraw control must fail the same glide assertion. The performance
window still includes the drag through rest, with the timeline's resting commit
reported separately using a `MutationObserver` on `is-gliding`.

A local Windows Chromium run at 1440 x 900 observed 61 and 70 position changes
after release for the horizontal and vertical production timeline, and 60 for
the gallery globe (9 features). The isolated Recency probe observed 11. All
four cameras reached rest. These are individual observations, not timing
guarantees or measurements of the packed network.

The historical results below predate the release-position assertion. Their
elapsed and cadence samples do not independently verify post-release glide.
They are from Windows on an
AMD Ryzen 9 5900HS, Chromium 145.0.7632.6, 1440×900. This was a shared and
loaded machine.

| Fixture | Legacy elapsed sample | Frames | Frame p95 | Longest task outside commit | Commit task at rest |
| --- | ---: | ---: | ---: | ---: | ---: |
| Production timeline, horizontal | 1421–1441 ms | 100–101 | 16.7–16.8 ms | none | 55 / 0 / 0 ms |
| Production timeline, vertical | 1285–1351 ms | 97–99 | 16.7–16.8 ms | none | 58 / 58 / 0 ms |
| Network `#recency-map` (61 nodes, 48 edges) | 342–346 ms | 36–37 | 16.7–16.8 ms | none | — |
| Globe `/globe` | 1179–1180 ms | 86 | 16.7–16.8 ms | none | — |

These are three runs each at PR head after integrating `main` at `687a7cf`
(including the #100 selection repaint work).

The legacy samples outside the timeline commit reported no main-thread task
over 50 ms and p95 frames under 20 ms. The network and globe have no separate
commit.

The timeline commit at rest is not motion. It is the same deferred range
repaint that a plain drag release, toolbar step or zoom already performs, run
once when the glide stops. After #96 it shares the restored 50 ms task limit.
Before #100, a matched comparison on this machine (three releases each,
same fixture and pan distance) measured glide commits of 73 / 89 / 76 ms
vertically vs 76 / 88 / 82 ms for a plain release, and 50 / 64 / 51 ms
horizontally vs 55 / 0 / 0 ms. Glide did not make the repaint slower; it moves
farther, so more new content is painted. After #100 the commit measures 0–58 ms
(previously 65–157 ms) on this loaded machine.

Hosted CI on PR #101 (Linux, Intel Xeon 6975P-C, same Chromium and
viewport) measured the production timeline glide at p95 16.8 ms horizontally
and 16.7 ms vertically, with no long task during the glide and no commit task
over 50 ms at rest (0 ms in both orientations). Network p95 was 16.8 ms with no
long task.

Local M0 zoom-transition runs on this shared machine are noisy; the hosted
run is authoritative.

The required vertical glide commit probe passed 20 consecutive fresh hosted
first attempts at `e0a6bbf90207f996d41fd198af97447aeaec221f`, including four
AMD EPYC 7763 samples. Frame p95 was 16.7 to 16.8 ms, with no reported long task
during glide or commit. See [the final hosted sample](https://github.com/caltseng/graphiti/actions/runs/49985164725/attempts/1).

In both orientations, the production extent probe checks that a drag past
the leading edge springs back to the extent with full motion, and clamps
without animation with reduced motion or glide or level motion disabled.
A programmatic scroll on the time axis resets to zero; cross-axis lane
scrolling is preserved.

### 3D benchmark

The harness measures six workloads: two timelines, donut and solid pie,
and two networks. It reports click-to-first-draw cold switches, continuous
orbit frame intervals (with matched 2D pan where applicable), canvas picks
and matched 2D selection, and anchor occlusion at two poses. It fails only
when a measured interaction has no effect; missed targets are reported.
Pull requests run it with `GRAPHITI_BENCHMARK=quick` (one 1 s sample per
interaction, same effect checks); the full 3 x 10 s measurement runs on the
weekly schedule or `workflow_dispatch` and uploads the same JSON artifact.

| Metric | Target | Worst across workloads in the hosted run |
| --- | --- | --- |
| Cold 2D-to-3D switch | Under 1 s | 88.6 ms max |
| Continuous orbit frame interval | p95 at most 33 ms | 16.8 ms p95 |
| Selection | p95 at most 100 ms | 30.3 ms p95 |

The M0 local quick run (Windows / Ryzen 9 5900HS, Chromium 145.0.7632.6,
SwiftShader, 1280 × 900) met the 3D targets on all six workloads: worst
cold switch 138 ms, worst orbit p95 16.8 ms, and worst selection p95 50 ms.
This is separate from the production timeline motion gate above.

The inline-citation update's first local quick run on the same reported setup
met the timing targets: 97.6 ms worst cold switch, 16.8 ms worst orbit p95,
and 38.3 ms worst selection p95. After review fixes, one run met the timing
targets but fell below the draw-count check on three workloads despite
visible orbit movement. An isolated repeat passed, as did the run
after the alignment and focus fixes: 155.9 ms worst cold switch, 16.8 ms
worst orbit p95, and 61.8 ms worst selection p95 across six workloads.
After preserving focus across default marker renumbering, all six workloads
passed: 160.6 ms worst cold switch, 16.8 ms worst orbit p95, and 46 ms worst
selection p95.
After the 2D pie label change, the local quick run on the same setup measured
118.7 ms worst cold switch, 16.8 ms worst orbit p95, and 57.2 ms worst
selection p95 across six workloads, with no missed targets.
These short samples do not establish a performance improvement.

The [hosted SwiftShader run for shared camera controls](https://github.com/caltseng/graphiti/actions/runs/49696695814)
met all three targets and retains raw JSON and captures in `gallery-3d-evidence`. Occlusion can hide
anchors (up to 7 of 109 on the recency map in the reading pose) or miss a
mark; equivalent list and picker access remains necessary. Headless 60 Hz
frame intervals are not compositor presentation, high-refresh smoothness or
input-to-visible-pixel latency. No physical-device visual review or larger
workload was measured; the largest fixtures were a 61-node/48-edge network,
a 14-entry timeline and a 16-category root pie.

## Network group count pill

Chromium checked synthetic networks at 1440x900, 1227x870 at 1.5 device
scale, and 390x844. At Fit, unobstructed two-digit pills rendered on marks
under 30 CSS px wide where the former width gate hid them. The 701-record
fixture still hid pills on tiny marks at Fit and showed them at Detail.
Geometry checks covered rim placement and clearance from captions and
platform badges. Keyboard checks covered the full description even when
the pill was visually hidden.
See the [before/after Fit captures](design/mocks/network/count-pill-small-fit.png).
See the [mock](design/mocks/network/count-pill.svg) and desktop comparisons:
[Fit before](design/mocks/network/count-pill-before-fit.png) /
[after](design/mocks/network/count-pill-fit.png);
[Detail before](design/mocks/network/count-pill-before-detail.png) /
[after](design/mocks/network/count-pill-detail.png).
These are emulated viewports and DOM accessibility checks, not physical
device or screen-reader measurements.
