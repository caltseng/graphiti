# Integrated validation

Graphiti is a private preview. The pure model fixtures and the three separate
Chromium suites target the contracts below. Desktop Chromium is not a browser or
device compatibility matrix, and an automated keyboard assertion is not an
assistive-technology finding.

| Contract | Targeted evidence | Unfulfilled or unverified |
| --- | --- | --- |
| [Timeline](spec/timeline-library-requirements.md) | Typed core and pure timeline fixtures cover P0-01/02/03/04/05/09/10 and A/B/C/D/F/I: original ancestry, true spans/dates, deterministic lanes, grouping, filtered edges, state and invalid input. Timeline Chromium exercises B/C/D/E/F/G/H: measured labels, member and relationship details, focus, wheel/drag and emulated touch, rotation/resize and independent teardown. The gallery shows both sparse and dense periods. | Full A-I visual/input parity in both orientations is not established (including vertical drag); no physical-touch or screen-reader evaluation. P0-11 is partial: no large dense/branching case, continuous frame timing, or supported budget. No church-lineage release example. |
| [Pie/donut](spec/pie-component-requirements.md) | Pure and browser fixtures target PIE-01 through PIE-07 / PIE-A through PIE-J: full-circle and tiny geometry, missing/zero/threshold disclosure, overflow and gap, drill/leaf/path and focus, label/list access, animation interruption and reduced motion, safe text and isolated mounts. The synthetic register supplies drill and both variants. | No physical-touch or assistive-technology evaluation, cross-engine results or supported scale. |
| [Network](spec/network-component-requirements.md) | Pure and browser fixtures target NET-01 through NET-07 / NET-A through NET-G: distinct identity and edge evidence, host-assigned bands and uncertainty, density and full cohort access, atomic replacement, camera/input and two-instance lifecycle. The gallery exercises 320px, short landscape and desktop in both themes. | Live sources, access/ingest and recency/frequency computation are out of scope. No physical-touch or assistive-technology evaluation, cross-engine results or supported scale. |

The package smoke test packs the private checkout, installs the tarball
offline into an empty temporary project, and resolves all eight ESM/declaration
entry points plus the three CSS exports. See the
[private package trial](../README.md#private-package-trial) for consumer setup.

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
all five instances render, that each timed control changes component state,
that branded assets load at desktop and 320px, and that the gallery requests
only local assets. It discards one warm-up and reports min, median and max
from seven runs in one browser context, with OS, CPU, memory and runtime
versions. Compare only matched environments and workloads.

- Gallery navigation measures navigation start through a double animation frame
  after document load, module setup and confirmed chart DOM. Workload: timeline
  14 nodes / 8 edges plus 5 / 0; pie 24 hierarchical records (17 immediate
  categories); network 8 nodes / 5 edges plus 61 / 48.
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
