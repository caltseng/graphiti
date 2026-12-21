# Evidence-backed relationship network requirements

**Status:** pure radial layout and native browser component implemented; not certified.
The experimental [3D presentation](../architecture/network.md#3d-browser-component)
uses the same observation contract; see [3D-N](interactive-3d-requirements.md#chart-specific-acceptance).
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
These are requirements references, not code or dataset sources. Graphiti's
network follows the [shared boundaries](../architecture/README.md).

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
| NET-08 / M10 | Optionally scrub host-supplied dated periods in 2D via a keyboard-operable slider or exact-date host setter. Crossfade dated relationships and activity-band membership in fixed slots; undated relationships stay visible and labeled. No pulses or implied strength. Reduced motion is instant; off restores the static snapshot without capability controls, listeners or animations. |
| NET-09 | Allow an external details panel to consume typed selection and camera notifications and invoke selection, reveal and fit without replacing chart controls. Enable opt-in safe 2D decoration, collision-aware readable captions and full canonical previews, role-clipped cover portraits with optional literal node fallback initials that preserve accessible names, ordered host-supplied icon badges with accessible names and text fallback on nodes and members, and local group-member fan-out from a typed host roster. Hover and focus must not commit a selection or change camera, topology or identity; members are independently activatable with pointer, keyboard and touch. Ship the same mount contract and self-contained styles in the offline classic bundle for hash-pinned file HTML without network or runtime code generation. Data, business actions and persistence remain host-owned. |
| NET-10 | Allow threads to opt into a host-supplied band without changing their semantic role, allowed edges, evidence, visuals or interactions. Place peers and threads in the same band at the same radius, including mixed and threads-only bands. The host supplies exact assignments, including any unknown-date band; reject invalid assignments without losing the last valid view. Omitted thread assignments keep the default outer-thread ring. |
| NET-11 | Let 2D hosts hide center-incident relationships at rest and show at most one passive line for an active non-center node with an existing route. Suppress those relationship picker entries, arrows and hit targets in the opt-in mode only. Keep layout, camera, group fans and non-center relationships unchanged. |

Linked sources for the current observation end the inspector heading as
[named inline markers](../architecture/README.md#inline-citations) in both modes.
Existing evidence keys remain available.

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
| NET-H: Interactive static report | NET-01, NET-02, NET-06, NET-07 | Default inline SVG is an image with no tab stops. An opted-in SVG is a named group whose node and directed edge links expose their names, receive visible focus in drawing order, and navigate to host destinations without script. |
| NET-I: Network over time | NET-05, NET-06, NET-08 | Scrub forward and back; visible relationships and bands match each period without moving mark geometry. Undated edges remain visible; a second input retargets the current fade and disabling restores the unsliced view. |
| NET-J: Offline host mount | NET-06, NET-07, NET-09 | Open packed file HTML under hash-only script and style CSP. At 41 records and at dense/zoomed desktop and phone sizes, check painted captions, exact Unicode/markup-like previews, clipped distinct decoded portraits, honest fallback, and hover, focus, picker, reveal and touch fan-out with stable member IDs. At 797×824 at 1.5× and at 320 CSS px, verify opt-in resting count qualifiers and simultaneous painted, individually associated member captions before activation and across fan pages. Keep exact active labels, qualifiers and independent circular targets. On a short map, check that previews use free space without obscuring member targets. Check that keyboard paging retains focus, reveal supersedes a transient preview, a pointer can enter and scroll a long member name without moving the camera or page, and detached buttons cannot activate. Check roster replacement, removal, multiple mounts, cancellation, unchanged topology on preview, and last-good invalid updates. With ESM parity, check decoded icon-badge pixels in host order on nodes and members, text fallback for invalid or undecodable icons, picker and member names, and unchanged scalar badges; no requests beyond navigation. |
| NET-K: Host-banded threads | NET-01, NET-02, NET-04, NET-06, NET-10 | A synthetic Today peer and Today group share a rendered radius. Older, groups-only and unknown-date bands contain their assigned groups; Fit contains every mark. Group selection and member activation retain their identities; shared activity and membership do not create direct evidence. A failed band change retains the last valid layout, camera and selection. Unbanded threads still use the separate outer ring. |
| NET-N: Focused center edges | NET-06, NET-09, NET-11 | In packed file HTML, center relationships are absent at rest. Hover, keyboard group focus, and selection each show one passive line. Leave, blur, and deselect clear their hints. Selection wins over transient focus. The group fan, non-center route and zoomed camera transform remain intact. |

**NET-09 group count pill.** Opt-in hosts can suppress each node's resting
and focus name captions without removing its name or changing retention,
selection, previews or the camera. A group can display its short count and
people icon on its bottom rim, at fixed screen size where it fits without
wrapping, clipping, or colliding with other pills, platform badges or captions.
At Fit and Detail, including on phones, allow clear pills wider than their
marks; hide them on marks with a screen-space rim radius below 12 CSS px.
The keyboard navigator still exposes the full count description independently
of the resting count caption.

**NET-L (NET-09, NET-10): whole-roster rings.** Opt-in 2D hover/focus shows a
3-, 12-, 20- or 40-member roster without paging; click/tap pins it. Keep
individual circular portraits, 44 CSS px targets, simultaneous collision-aware
names and stable member activation at 797 and 320 CSS px. Fit keeps the
expanded fan in the map without changing saved camera state on preview.
Report overflow only above the 40-member cap. Verify circular group cover
images and initials on failed/missing images, host band and selection labels,
unchanged default paging, and packed offline hash-CSP/ESM behavior.

**NET-M (NET-09, NET-10): group focus view.** With `memberFan: "focus"`, at
797 and 320 CSS px a resting map keeps captions and counts beside their marks
without leaders or collisions. At rest and with a group open, keep band labels
in their collision-free gutter slots where they fit in full; paint only the
remaining labels in a dedicated, ring-numbered key outside the marks and
captions. Wrap the full labels, including preserved whitespace, within the
key. The key uses no space when empty and does not shrink or reposition
the map. Exercise both widths with at least 300 peers and 50 groups. Opening a
12-member group shows the whole roster with one connector per member;
portraits clear the owner, group, members' map marks and each other; member
names clear those marks and attach to their portrait. The group stays at full
opacity, the owner is muted, and other marks, edges, captions and in-map bands fade.
Hover-out, Escape and keyboard Escape restore full emphasis and the display
camera with no focus residue. Touch pins the roster and member activation
selects the member's node; Tab moves from the group to its first member. The
display glides only at full motion.

**NET-P (NET-09): ordinary person selection.** With stable 2D geometry, a
pointer click on a non-group person from no selection or another person keeps
the camera and placed captions intact. The mark, preview, picker, focus and
host notifications still update. Keyboard and group selection keep their
existing behavior. Hosts with an accessible replacement can omit the native
picker; clearing a selection then returns focus to the map. In Chromium,
each measured select task on the synthetic 701-node map (550 chats) with a
host-owned picker must complete within 100 ms.

**NET-N (NET-06, NET-09): stable camera and stationary preview.** With
`stableCamera: true`, updates that shrink and grow the layout bounds keep the
base scene's rendered transform (measured with every ancestor, relative to the
map) and the saved center and zoom; Fit map and `Home` then match a default
mount fitted to the current bounds, and a default mount still refits. With
`focusPreview: "stationary"`, rapid pointer traversal across groups opens no
roster; a settled hover opens a 12- or 40-member roster inside the map with
the group and its relationship emphasized, fading only at full motion; leaving
closes it at once; keyboard focus and click open it at once. None of these
moves the base scene.

**NET-Q (NET-09, NET-10): on-ring band pills and anchored record labels.**
Two independent 2D options preserve the default map. Caller-supplied band
text appears verbatim in unnumbered pills at a shared angle or in a wrapping
map key. A visible node's name and count or caption share one block, unless
the host explicitly hides its label. Put the whole block nearest its mark
without covering another mark or label; if it does not fit, move it intact to
the key with a visible connector and a stable owner node ID. At 797 and 320
CSS px, verify ownership, no overlap or clipping, and identical camera
geometry with and without the options on a dense synthetic map.

**NET-R (NET-06, NET-09, NET-10): straight person focus and priority group names.**
With the two independent 2D opt-ins, hovering or focusing a person shows
only solid, straight focus segments to visible related groups and to the
visible center if the snapshot supplies a direct relationship to it. Do not
draw a focus line to the label key. Every named, visible group keeps its name
and exact count or caption in the map: prefer normal placement, then
repositioning and shortening, with a wrapping extension of the map only at
saturation. The extension adds no nested scrollbar.
Verify pointer and keyboard paths, omitting only the direct edge, and stable
camera and roster behavior in dense synthetic Chromium desktop and phone
views. Default and ordinary anchored mounts retain their existing behavior.

## Model coverage

The [radial layout contract](../architecture/network.md) and
[`network.test.mjs`](../../test/network.test.mjs) cover the following pure portions:

| Scenario | Model evidence and remaining work |
| --- | --- |
| NET-A | Equal labels keep distinct IDs and placements; empty and invalid inputs return distinct results. |
| NET-B | Direct, activity and membership records retain separate evidence and direction in cyclic and bipartite input. |
| NET-C | A host-assigned fixture supplies 5, 2 and 1 of 10 dates and all six bands; lower bounds, unknown and covered zero remain unchanged. Graphiti does not compute or validate those thresholds. |
| NET-D | An 80-peer fixture exercises ring growth, clearance, order independence and full record/edge access. A four-peer-per-band fixture targets half-step staggering and inner-node clearance for center spokes. These are not supported-scale or visual tests. |
| NET-E | The model atomically returns a new layout or rejects a stale tagged record. |
| NET-F/G/H | Model fixtures use synthetic evidence only; interaction and lifecycle are browser concerns. |
| NET-K | Mixed and threads-only rings retain deterministic placement, clearance, record identity and evidence. A missing or malformed reference fails. Static SVG uses the same radii, and period views keep the explicit thread slots fixed. |

## Browser coverage

See [integrated validation](../validation.md) for gallery workloads and release limits.

[`test/browser/network.mjs`](../../test/browser/network.mjs) exercises the real
Chromium gallery and a standalone mount: original evidence and typed IDs (A–D),
snapshot replacement/rejection and state restoration (E), pointer, wheel,
keyboard, injected touch, focus and narrow/short layouts (F), and independent
resize/cleanup and inert markup (G). The [browser contract](../architecture/network.md#browser-component)
defines camera state and the complete picker as an alternative to dense marks.
Physical touch hardware, assistive-technology use and WCAG conformance are not
validated by that suite.

[`test/browser/static-report.mjs`](../../test/browser/static-report.mjs) targets
NET-H in Chromium under strict CSP, including keyboard order, painted focus and
native link activation. See the [interactive links contract](../architecture/network.md#interactive-links).

[`test/browser/network-offline.mjs`](../../test/browser/network-offline.mjs)
verifies NET-K on the packed classic mount under hash-only CSP, comparing
projected mark centers to actual ring radii and checking containment at Fit.
It also verifies that a dense inner-band thread title with blocked primary
slots wraps and paints in nearby space with a leader, while a clear primary slot
keeps its original position and the picker keeps the canonical name.

The 3D network fixtures target world-space radial placements and real mesh
depth, forward/reverse and cyclic edges, obscured mark selection, and complete
picker access for both frequency and dense recency. Switching mode retains the
typed ID and exact source qualifications; nonmetric height and orbit change
neither the band's definition nor the edge set.
