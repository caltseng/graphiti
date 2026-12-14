# Evidence-backed relationship network requirements

**Status:** pure model and layout implemented; browser behavior not implemented or certified.
`NET` requirements are MVP priorities; alternate layouts, graph analytics and
live collection are out of scope.

## Provenance and boundaries

Heartbeat's [local graph specification](https://github.com/caltseng/heartbeat/blob/f74438fee17e7e103da3be5699d93d33b9c1c7ea/docs/spec/contacts-local-graph.md)
is the case study. At the same revision,
[`graph.ts`](https://github.com/caltseng/heartbeat/blob/f74438fee17e7e103da3be5699d93d33b9c1c7ea/src/contacts/reports/graph.ts)
(`graphModel`, `mapSVG`, `threadSVG`, `render`) builds sheets and evidence views;
[`graph-interaction.ts`](https://github.com/caltseng/heartbeat/blob/f74438fee17e7e103da3be5699d93d33b9c1c7ea/src/contacts/reports/graph-interaction.ts)
(`GRAPH_SCRIPT`) enhances camera and selection; and
[`graph.test.ts`](https://github.com/caltseng/heartbeat/blob/f74438fee17e7e103da3be5699d93d33b9c1c7ea/src/contacts/reports/graph.test.ts)
checks thresholds, coverage, membership, full cohort and safe rendering.
The separate [connection model](https://github.com/caltseng/heartbeat/blob/f74438fee17e7e103da3be5699d93d33b9c1c7ea/src/contacts/model/connection-graph.ts)
uses `GraphNode`, `GraphChat`, `correspondenceHistory` and `RINGS` for
source-snapshot-relative recency, **not** the selected-period frequency metric.
These are requirements references, not code or dataset sources. Build Graphiti's
network from scratch with the [shared boundaries](../architecture/README.md).

## Requirements

| ID | Requirement |
| --- | --- |
| NET-01 | Accept domain-neutral typed nodes and edges with stable IDs, explicit center, peer and thread roles, and host-owned labels, evidence keys and details. Same display names never merge identities. Support empty input, reject dangling or conflicting references with actionable diagnostics and preserve the last valid graph on failed updates. |
| NET-02 | Distinguish observed direct communication, observed thread activity and membership by role, visual treatment and accessible name. Show a direct spoke only for observed direct communication; membership-only ties are not participation and shared threads do not imply peer-to-peer edges. Preserve direction and originating edge IDs/evidence rather than inferring relationships from placement. |
| NET-03 | Accept an explicit, labeled band policy and consistent observation context. The synthetic case study uses observed direct active local dates divided by all local dates intersecting the selected period, including partial dates: frequent at least 50%, regular 20% to under 50%, occasional positive to under 20%. Nonquantitative categories are observed group-only, unknown, and inactive within declared coverage. Show positive counts under partial coverage as lower bounds; never treat unknown as zero or rank these bands as importance, affection or relationship quality. |
| NET-04 | Place the center, peer bands and thread evidence deterministically; use distinct shapes and non-color cues. Preserve IDs and reachability through density handling: a sheet or other documented overflow strategy must allow finding every member and original edge. Camera and physical distance do not change the facts represented. |
| NET-05 | Bind the map, list and inspector to the same observation context: period, zone, as-of, selected sources and provenance revision when supplied. Show certainty, coverage gaps, and precise last-observed dates or unknown; recency is descriptive, not a substitute for frequency. A different period or source set replaces the snapshot atomically; UI filtering never silently recomputes or mixes evidence. |
| NET-06 | Offer one selection path across visual, keyboard and full-cohort list controls, with host-composable details, visible/announced selection and focus restoration. Provide background drag and one-finger pan, anchored zoom, buttons and keyboard pan/zoom/fit; preserve outside navigation, handle cancellation without activation, respect reduced motion, and keep labels, legend and list readable on narrow screens. |
| NET-07 | Keep multiple mounts independent across selection, camera, resize, update and cleanup. Use DOM-safe text and synthetic fixtures only. Provide explicit empty/partial states; no real contacts, messages, photos, source access, requests to collect data, persistence of private evidence or telemetry. |

## Acceptance scenarios

| Scenario | Requirements | Observable outcome |
| --- | --- | --- |
| NET-A: Identity and validation | NET-01, NET-07 | Two equal labels remain independently selectable. Missing edge target is diagnosed by ID; prior view remains usable. Empty cohort gives a readable empty state. |
| NET-B: Edge evidence | NET-01, NET-02, NET-05 | In a graph with direct, group activity and membership-only records, the direct spoke and two thread ties retain distinct labels and source keys; no invented direct or peer edge. |
| NET-C: Thresholds and uncertainty | NET-03, NET-05 | An explicit 10-date synthetic period separates 5, 2 and 1 direct dates into their intended bands. Group-only is distinguished from an uncertain no-observation peer and a declared-covered inactive peer. A partial positive is a lower bound. |
| NET-D: Dense and deterministic | NET-02, NET-04, NET-06 | Reordering input preserves placement and identities; a dense fixture exceeds visible capacity, but overflow navigation and the full-cohort list reach every peer and their edges. |
| NET-E: Snapshot change | NET-03, NET-05, NET-06 | Replace a period/source snapshot and confirm the map, list and selected evidence switch together, or selection clears accessibly if its ID disappeared. A stale snapshot reference is diagnosed. |
| NET-F: Small screen and input | NET-04, NET-06, NET-07 | At 320px the legend and evidence remain reachable without whole-page horizontal scrolling. Mouse, touch, keyboard and list open the same evidence; canceled drag does not activate; clear restores focus. |
| NET-G: Independent lifecycle | NET-01, NET-06, NET-07 | Mount two synthetic networks; update, resize and destroy one while the other's selection and camera remain unchanged. Markup-like source text stays inert. |

## Model coverage

The [radial layout contract](../architecture/network.md) and
[`network.test.mjs`](../../test/network.test.mjs) cover the following pure portions:

| Scenario | Model evidence and remaining work |
| --- | --- |
| NET-A | Equal labels keep distinct IDs and placements; empty and invalid inputs return distinct results. Selection and empty-state rendering remain browser work. |
| NET-B | Direct, activity and membership records retain separate evidence and direction in cyclic and bipartite input. Visual and accessible treatments remain browser work. |
| NET-C | A host-assigned fixture supplies 5, 2 and 1 of 10 dates and all six bands; lower bounds, unknown and covered zero remain unchanged. Graphiti does not compute or validate those thresholds. |
| NET-D | An 80-peer fixture exercises ring growth, clearance, order independence and full record/edge access. This is not a supported scale or a visual test. |
| NET-E | The model atomically returns a new layout or rejects a stale tagged record; replacement selection and focus remain browser work. |
| NET-F/G | Browser interaction, accessibility and lifecycle are pending. Model fixtures use synthetic evidence only. |

Verify browser behavior in the network gallery and record real touch and
assistive-technology limits before release. Define the camera persistence
version in the browser slice. See the [plan](../implementation-plan.md).
