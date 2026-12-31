# Evidence-backed relationship network requirements

**Status:** pure radial layout and native browser component implemented; not certified.
The experimental [3D presentation](../architecture/network.md#3d-browser-component)
uses the same observation contract; see [3D-N](interactive-3d-requirements.md#chart-specific-acceptance).
`NET` requirements describe the baseline and separately identified opt-ins.
Packed rings are available in the pure model and the native and offline 2D mounts
below. Graph analytics and live collection are out of scope.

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
| NET-10 | Allow threads to opt into a host-supplied band without changing their semantic role, allowed edges, evidence, visuals or interactions. In radar, place peers and threads in the same band at the same radius, including mixed and threads-only bands. The host supplies exact assignments, including any unknown-date band; reject invalid assignments without losing the last valid view. Omitted thread assignments keep the default outer-thread ring. |
| NET-11 | Let 2D hosts hide center-incident relationships at rest and show at most one passive line for an active non-center node with an existing route. Suppress those relationship picker entries, arrows and hit targets in the opt-in mode only. Keep layout, camera, group fans and non-center relationships unchanged. |
| NET-12 | Let `presentRing` opt a logical 2D band into a decorative annulus under all guides, marks and focus lines in radar and packed rings. Cover every lane of the band, keep the center clear, and change neither geometry, picking, labels nor accessibility semantics. Omission keeps the current output. Attenuate or omit a tint that would put visible text below 4.5:1 or meaningful node outlines, active focus lines or selection indicators below 3:1. |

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
| NET-I: Network over time | NET-05, NET-06, NET-08 | Scrub forward and back; visible relationships and bands match each period without moving mark geometry. Dated overrides change placement, not the identity or fields of peer records delivered to host callbacks. Undated edges remain visible; a second input retargets the current fade and disabling restores the unsliced view. |
| NET-J: Offline host mount | NET-06, NET-07, NET-09 | Open packed file HTML under hash-only script and style CSP. At 41 records and at dense/zoomed desktop and phone sizes, check painted captions, exact Unicode/markup-like previews, clipped distinct decoded portraits, honest fallback, and hover, focus, picker, reveal and touch fan-out with stable member IDs. At 797×824 at 1.5× and at 320 CSS px, verify opt-in resting count qualifiers and simultaneous painted, individually associated member captions before activation and across fan pages. Keep exact active labels, qualifiers and independent circular targets. On a short map, check that previews use free space without obscuring member targets. Check that keyboard paging retains focus, reveal supersedes a transient preview, a pointer can enter and scroll a long member name without moving the camera or page, and detached buttons cannot activate. Check roster replacement, removal, multiple mounts, cancellation, unchanged topology on preview, and last-good invalid updates. With ESM parity, check decoded icon-badge pixels in host order on nodes and members, text fallback for invalid or undecodable icons, picker and member names, and unchanged scalar badges; no requests beyond navigation. |
| NET-K: Host-banded threads | NET-01, NET-02, NET-04, NET-06, NET-10 | A synthetic Today peer and Today group share a rendered radius. Older, groups-only and unknown-date bands contain their assigned groups; Fit contains every mark. Group selection and member activation retain their identities; shared activity and membership do not create direct evidence. A failed band change retains the last valid layout, camera and selection. Unbanded threads still use the separate outer ring. |
| NET-N: Focused center edges | NET-06, NET-09, NET-11 | In packed file HTML, center relationships are absent at rest. Hover, keyboard group focus, and selection each show one passive line. Leave, blur, and deselect clear their hints. Selection wins over transient focus. The group fan, non-center route and zoomed camera transform remain intact. |
| NET-S: Opt-in band shading | NET-06, NET-09, NET-12 | At desktop and phone widths in radar and packed rings, verify annulus coverage for multi-lane, empty and unbanded thread rings, a clear center, passive decoration and unchanged guides on opt-out. Check colors and effective opacity against the contrast targets when a host switches theme without resizing. Invalid colors and opacities do not paint. Hide the fill during group dimming and date fades; after a fade, use only the remaining marks to check contrast. A dated update can remove a fill without moving the map. Exercise the packed variant in the synthetic gallery and the installed offline mount. |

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

## Packed-rings requirements

Packed rings are a 2D placement option for a host-classified network. A lane
is a circle of slots within one logical band, not a new data category. The
option does not change observation, roles, edge evidence or host ownership.
See the [geometry and mount contract](../architecture/network.md#packed-rings-contract)
and [Fit, Detail and phone mock](../design/mocks/network/packed-rings.svg).
These targets are acceptance criteria, not measured release guarantees.

| Requirement | Contract | Scenario |
| --- | --- | --- |
| NET-PR-01 | Add optional `mode: "radar" \| "packed-rings"` to `NetworkOptions`, also used as `mountNetwork`'s `layout.mode`. The choice is fixed for the mount; no built-in toggle or persistence change. Omission and explicit `"radar"` keep the existing path and output. Unknown modes are diagnostics, not silent fallback. Static SVG and 3D remain radar-only in this rollout. | NET-PR-A |
| NET-PR-02 | Fill concentric lanes inside-out using chord capacity and deterministic clockwise slots. Peers and assigned threads share a band's code-unit ID ordering. Honor its rotation offset; use a half-slot phase on alternating lanes. Period layouts use the sorted union of eligible IDs per band and leave reserved slots empty when their owners are elsewhere. | NET-PR-B |
| NET-PR-03 | Separate bands by more than the within-band lane pitch, preserve host order and empty-band boundaries, and use one separate logical outer ring for unbanded threads (also wraps when dense). Extent is a finite centered square from the outer lane, disk radius and padding; Fit includes all base marks. Keep every original node and edge. Recompute coordinates and routes from packed positions without changing edge direction, evidence or control-point policy; do not promise edge-obstacle routing. | NET-PR-C |
| NET-PR-04 | Render lane guides as decorative, distinguish each band's boundary without relying on color, and place at most one label per logical band, including Threads. Reuse label hooks and whole-label/key fallback; any numbering refers to logical bands, never lane count. | NET-PR-D |
| NET-PR-05 | Preserve selection, focus-only center lines, group captions/counts and configured member fans. Route focus lines from actual packed placements without adding evidence. Preview never changes saved camera state; stationary preview leaves the rendered base transform unchanged. `stableCamera`, resize and explicit Fit keep their existing meanings. | NET-PR-E |
| NET-PR-06 | Preserve the browser's keyboard controls, named picker, announcements and focus restoration. Packed node order is center, host bands inside-out, then unbanded threads; within each band traverse lane and clockwise slot order. Keep original directed edges in ID order after nodes, subject to existing visibility rules. Fans retain roster order; decorative guides and duplicate labels add no tab stops. | NET-PR-F |
| NET-PR-07 | Support the target workload without dropping records or eager per-node focus controls. Measure pure geometry, mount-to-painted-Fit and select-to-paint separately on matched fixtures. Keep the synthetic six-band footprint at or below 3,300 layout px across, before viewport scaling or screen-space decoration. | NET-PR-C, NET-PR-G |

### Packed-rings acceptance scenarios

| Scenario | Requirements | Observable outcome |
| --- | --- | --- |
| NET-PR-A: Explicit opt-in | NET-PR-01 | Compare against pre-change baselines: omitted and explicit radar have identical layout fields, coordinates, bounds, ordered IDs, route/control points, diagnostics, dated snapshots, static SVG and default browser geometry and interaction output. Radar has no packed-only fields or guides. A bad mode yields `invalid-layout-mode` at `mode`; packed input is not silently projected as radar by a radar-only renderer. |
| NET-PR-B: Wrap, reorder and reserve | NET-PR-02 | Use exact-capacity and capacity-plus-one cohorts, a mixed-role band, empty slots, finite signed rotation offsets and peer band changes over two dates. Assert each reference radius, slot index, angle and chord clearance within `1e-6` layout units for the fixture; shuffled node/edge arrays do not change output order or coordinates. An ID in the same band across dates has identical coordinates; other members do not slide into a vacated slot. Lane radii and bounds remain unchanged over those dates. |
| NET-PR-C: Bands, threads and size | NET-PR-03, NET-PR-07 | With one center, six named bands of 14/97/80/110/470/41 records, no unbanded threads, `nodeRadius: 28` and `gap: 40`, require lane counts `2/4/2/2/6/1`, matching square width and height at most 3,300 (reference geometry: about 3,220), and all 813 nodes present. Check radial pitches and pairwise base-disk clearances, then separately add an empty band and enough unbanded threads to wrap: the empty band keeps one lane, assigned threads stay in their bands, and the dashed outer thread band starts beyond every named band. Check bounds and Fit containment, including center-only and empty input, and `invalid-bounds` on unsupported numeric geometry. |
| NET-PR-D: Guides and labels | NET-PR-04 | At Fit and Detail at 797 and 320 CSS px, assert one boundary per logical band, including empty bands, with no lane spoken or numbered separately. At decoration time, assert one `presentRing` call per logical band with the correct `kind`, aggregate members and outer radius for both named bands and unbanded threads. Exercise a long host label and one short label: full text appears exactly once, in a clear in-map slot or in the wrapping key, with the correct band ID and no clipping or overlap with painted content. The key does not move or resize the map. |
| NET-PR-E: Focus and camera | NET-PR-05 | At both widths, exercise pointer, keyboard, touch and clear on a 12-member group and a 40-member roster. With focus-only lines, assert zero center routes at rest and at most one passive line to the active node when a source route exists; selection wins over transient focus, and no new route is added. Check independent member targets and canonical labels, group name/count ownership, and restored emphasis and display transform on close. Compare saved camera and rendered transforms before preview, after shrinking/growing updates with `stableCamera`, and after explicit Fit; Fit must match a fresh mount for the same bounds and viewport. Repeat stationary preview with reduced motion. |
| NET-PR-F: Reachability and order | NET-PR-06 | Enumerate the picker and verify exact node/edge IDs and order on shuffled input; check equal names remain distinct, directed names retain endpoint order, and no lane guides or visual label duplicates are focusable. In Chromium and a manual screen-reader pass, verify the named map and chooser, selection announcement, group-to-first-member Tab, next/previous roster order, and Escape/clear focus restoration. Repeat with the gallery's accessible host picker if the native picker is hidden. |
| NET-PR-G: Capacity and interaction budget | NET-PR-07 | Use a synthetic snapshot of exactly 1,000 nodes (one center, 649 peers, 350 threads) across six bands plus unbanded threads, with 1,500 valid original edges and the rosters from NET-PR-E. At 797×824 and 320×640 CSS px in Windows Chromium with no CPU throttling, target p95 at most 50 ms for pure layout, 500 ms for mount to painted Fit, and 100 ms for ordinary person select to painted update. After five warmups, sample at least 30 runs per operation and viewport, using a fresh mount per mount sample and alternating distinct person IDs for select. Record browser, hardware, sample method, and equivalent radar measurements in [validation](../validation.md); verify complete picker/incident evidence and report any misses before making scale claims. |

### Incremental delivery

1. **Pure geometry PR:** implement option validation, packed lane metadata,
   placement, reserved slots and bounds. Add model tests for NET-PR-A through
   NET-PR-C and the model portion of NET-PR-G. Preserve the radar path.
2. **Browser mount and gallery PR:** render packed guides and labels in the
   native and offline classic mounts. Add a synthetic exhibit alongside
   radar, with Fit, Detail and phone design mocks and corresponding captures.
   Wire interaction and accessibility coverage for NET-PR-D through NET-PR-F.
3. **Polish and measurements PR:** refine collision and focus behavior against
   the gallery fixtures; record the Chromium and screen-reader results,
   compare matched radar measurements, and report any unmet targets. Land each
   prerequisite before starting the next PR. Host adoption is separate; no
   Heartbeat changes belong in Graphiti.
