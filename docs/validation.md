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
| [Globe](architecture/globe.md) | G1–G4 model fixtures cover projection, clipping across the limb and antimeridian, visible hit testing and view bounds; G6 fixtures cover filled-area interiors, holes, winding independence, horizon-disconnected pieces, a hole merged across the limb, antimeridian seams, a pole spike and fully hidden polygons. Local desktop Chromium 158 verified canvas selection, rotation without selection, keyboard zoom, list selection and focus, and emulated pinch. The hosted Chromium fixture targets the same G3–G5 interactions. | No physical-touch, assistive-technology, cross-engine or scale evidence. Filled areas have no browser rendering or real-world boundary-data evidence. |
| [Ordinal lineage](architecture/lineage.md) | LIN-A through LIN-G target order-only spacing and stable ties, lanes, nonoverlapping cards, segment/card-interior clearance, cycles/IDs/endpoints, explicit hidden hops and member counts; Chromium keyboard/activation/drill/scope, focus, atomic updates, safe full labels, 360px, emulated touch and screenshots. | No physical-touch, screen-reader, cross-engine or supported-capacity claim. Side channels may cross other edges and grow with edge count. Hosts compute scope/context, not the library. |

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
