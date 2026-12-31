# Chart lifecycle plan

On `main` at `32f97093`, a reader can go Back from East Port after a rejected
globe data update and see the West Port caption while East Port remains
selected and centered. The [browser repro in #233](https://github.com/caltseng/graphiti/pull/233)
mutates West Port's input latitude to 100 before calling `update()`. The update
rejects, but `globe-browser.ts` later re-reads the same caller array during
story navigation. `story.ts` publishes the index and caption before the
adapter finishes, so retry can report success without doing anything.
An independent Chromium baseline probe saw `RangeError` on both update and
Back, then `true` on retry with the west caption, the east button still
pressed, and the camera still at east's longitude (45 degrees).
Globe's ordinary rejected update already preserves the drawn snapshot
(`test/browser/globe.mjs`); the story path bypasses that protection.

Pie has the same false-success symptom through a different path. The audit's
isolated probe registered a step for hierarchy A, replaced it with hierarchy B
reusing a leaf ID, and got A's caption and B's pressed leaf. `pie-browser.ts`
delegates to `pie-mount.ts`, whose story `show` ignores a failed `apply` and
still assigns selection. The comparison is not a second globe snapshot bug:
`pie.ts` already rejects a foreign hierarchy, and pie's ordinary `apply`
validates the panel before replacing it. A separate audit probe found that Back
from a drill loses the starting panel for a first step with only a selection.
Confirm both pie cases in the mounted browser before changing them.

## Observable contract

- **Prepare, then commit.** On creation or replacement, the mount validates
  inputs and resolves model, selection, and dependent state (pie panel and
  radii; globe projection, camera and itinerary) before mutating the live
  mount or stopping motion. On navigation, resolve against the current
  accepted data, including any inherited view, before setting the index,
  caption, or controls. A rejected command leaves the prior model, geometry,
  selection, focus, render and motion intact, with no success notification.
  Retain each public API's existing return/diagnostic or throw convention;
  an unapplied `story.go` must not return `true`. A retry must not skip work
  based on an index that never committed.
- **Publish one coherent result.** Commit the accepted chart state and
  synchronize rendered and accessible state before notifying the host.
  Preserve existing notification policy (no new callbacks for silent
  commands); where a callback already fires, deliver it once with the original
  caller record, not a layout copy. A full-motion command may commit its
  destination before the animation settles; reduced/off still jumps. Treat
  caller identity and owned geometry snapshots as separate concerns.
- **Keep ownership local.** `story.ts` owns navigation, panel/trigger
  lifetime and story publication, not chart geometry or model imports. Pie
  mount owns arcs, panels and drill motion; globe mount owns projection,
  hit tests and camera, and `globe-journey.ts` owns journey playback.
  Browser mounts use pure models and small DOM/motion helpers, never the
  reverse. Resize redraws accepted state without re-ingesting caller data.
  Preserve component-specific focus and pointer policy. Dispose only the
  instance's observers, listeners, frames and UI; repeat disposal is harmless
  and a fresh mount receives no callbacks from the old one.

This is a behavioral contract, not a base class. No host migrations, chart
hierarchy, cross-chart geometry, new public API, gallery restyling or release.
Keep existing signatures, serialized views, package subpaths and types,
CSS imports, ESM mounts and supported static/network CJS and classic entries
in `package.json`; gallery composition in `demo/` stays outside runtime.

## Ordered work and stop conditions

Land all seven architecture plans before starting GR1. Each retained slice
gets a focused, independently reviewed PR on current main. Use the
[M3 contract](../spec/motion-requirements.md#ideas-one-capability-each-see-clips)
and normal required checks and review. No consumer migration is planned.

**GR1 compatibility guard:** Timeline uses the same `story.ts` controller.
Its `timeline-browser.ts` adapter calls `onViewChange` synchronously from
`show`. Don't simply move publication after `show` returns: that would
expose the previous step to an observer of the accepted new view. For any
shared controller change, extend the existing `test/browser/timeline-story.mjs`
M3 case to read `story.current()` and the live caption inside `onViewChange`
and assert that both match the newly accepted view. This is a regression
guard, not a timeline lifecycle migration.

| Stage | Decision and smallest change | Evidence and stopping rule |
| --- | --- | --- |
| **GR1 — story commit** | **Keep, narrowed to pie/globe.** No change leaves the failure above. Reuse #233 for accepted globe snapshots and exception recovery, not a second fix. After it settles, check remaining camera validation (out-of-range latitude passes the story check), stale/removed IDs and itinerary resolution before motion changes; move validation ahead of interruption only where a failing case proves it matters. In `pie-mount.ts`, resolve a step's panel and leaf together, including the accepted starting panel for Back, and don't select after a failed drill. `story.ts` should publish only an accepted step and before notifying observers; retain its existing public shape. | Extend existing `test/browser/pie.mjs` and `test/browser/globe.mjs` M3 cases. Freshly query caption, step, pressed/focused row, `getState()`/`getView()` and globe hit test; log the existing callbacks with state read inside the observer. Reject invalid camera and snapshot, go Back, retry, replace with removed/reused IDs and accept a valid replacement. Verify existing full and reduced motion (including an in-flight rejection) and reject a fresh bad story without displacing a good one. Stop when these observations agree; remove only stale navigation paths replaced by the fix. Revert the local stage, not #233 or other landed fixes. |
| **GR2 — globe list focus** (after GR1) | **Narrow to one interaction gap.** In `globe-browser.ts`, snapshot replacement detaches list rows and checks `document.activeElement`, which sees the shadow host, not the focused button. A Chromium probe focused West, reordered the same markers, and read West still focused in light DOM but no focused element in the shadow root. Use the existing `activeIn` in `dom.ts` for marker-list capture/restore only; retain the existing canvas fallback, and drop the document-only checks in that path. Pie already owns its row/heading behavior; do not consolidate it, gestures, or otherwise working disposal. | Add a `test/browser/globe.mjs` case using a real shadow root and a light-DOM control: focus a marker, reorder and then remove it, inspect fresh active elements, verify no synthetic selection. As a guard, destroy/remount in the same host and check that only the new instance responds. Stop if the mount already passes, or after this gap closes. Revert the helper use and its case together. |
| **GR3 — transient cost** (after GR2) | **Defer pending measurement.** `timeline-browser.ts` already bypasses layout for a plotted node in a settled vertical column; dense Overview already windows distant marks (#220). No change is the default. Compare hover and selection against `preparePaint`/`layoutPaint`; only if one repeats work for unchanged geometry inputs, reuse existing layout or indexes for that path and remove just that redundant call. Do not infer a win from the audit's isolated timeline story edge-scan or network slot-scan counts: those are different operations. | Use the measured workload below; if there is no duplicate, stop with no code. For a retained change, require fewer operations, matching settled rectangles/routes, hit tests and original selected-record identity, including after valid zoom/resize invalidation. Run `test/package-smoke.mjs` for supported consumers and the touched browser mount's cleanup case; no packaging change. Revert only the local reuse path if invalidation or geometry differs. |

### GR1 status

When GR1 started, main at `6115cb9` already had
[#233](https://github.com/caltseng/graphiti/pull/233) (globe stories select from
the accepted snapshot, and a failed `show` rolls back) and
[#237](https://github.com/caltseng/graphiti/pull/237) (pie resolves panel and
leaf together, Back restores the accepted starting panel, a failed drill does
not select, and reused IDs from another hierarchy are refused; pie uses the
controller's `tryShow`). Open [#240](https://github.com/caltseng/graphiti/pull/240)
owns out-of-range cameras in `story.set` and itinerary resolution before journey
motion stops; GR1 does not duplicate either.

The remaining globe gap: a step whose feature had left the data skipped the
selection but still flew there, captioned the step and returned `true`. Globe
now uses `tryShow`. It resolves the selection against the accepted features and
the camera through `adjustGlobeView` before it selects, stops motion or
publishes. If the feature is missing, the step returns `false` and changes
nothing. A story jump's `onViewChange` is held and delivered once, after the
step is current and captioned. Asking for the current step again is accepted
without stopping motion when the camera and selection already match. The new
`test/browser/globe.mjs` case fails on `6115cb9` (`go` returned `true` and the
camera and caption moved to East while West stayed pressed) and passes with the
change. The full globe browser suite (13 tests, including the Signal routes
motion-budget fixture) passes locally in Chromium 145.

Limitations: when a step stops auto-rotation, `onAutoRotateChange` still runs
while the step applies, before publication; the existing rollback test relies on
a throwing callback there. An invalid camera reaching `go` still throws, as
before, but now before the step changes selection. Globe `update` does not reset story
progress the way pie model replacement does. Timeline keeps the `show` path and
`story.ts` changed only in documentation, so the timeline compatibility guard
was not triggered. GR3 is unchanged.

### GR2 status

[#239](https://github.com/caltseng/graphiti/pull/239) landed the planned
change: globe captures the focused marker row with `activeIn(list)`, so
reordering keeps focus on the same feature and removing it moves focus to the
canvas in light DOM and open and closed shadow roots. The restore step still
reads `document.activeElement`, but only to avoid stealing focus that moved
outside the globe during the update; #239's handoff case covers that. GR2 adds
no runtime change. It extends that `test/browser/globe.mjs` G5 case with the
plan's remaining guards. The reorder and removal sequence must not call
`onSelect` or press any row. After `destroy()`, a fresh mount in the same host
must report only its own selection, and a row from the old mount must not
reach any callback. Temporarily reverting the capture to
`document.activeElement` fails the open shadow-root mode (focus is neither
retained nor moved to the canvas) while light DOM still passes.

Limitation: the auto-rotate control's teardown still compares
`document.activeElement`, so in a shadow root, turning motion off while that
button has focus does not move focus to the canvas. The plan limits GR2 to the
marker list, so that path is unchanged and needs a separately planned slice.

### GR3 status

The measurement on main `f22d6f0` (10,000-record Overview, 1440x900, both
orientations) found no paint work on hover, leave, group click or edge hover.
Each selection change ran exactly one preparation and one layout. Only
selecting or clearing an edge laid out identical settled geometry again. A
node selection changes the drawn connectors, so it keeps its layout.

`timeline-browser.ts` now keeps the last settled card layout with the inputs
it was laid out from. When the only change is to or from an edge selection,
the next paint reuses that layout and skips `layoutPaint`. The inputs are the
level, orientation, size, domain, lane state, inset and measurement epoch.
Node selections, early or trial-gutter preparations, story plots and phone
detail routes always lay out again. The `test/browser/timeline-scale.mjs` GR3
case counts calls with precise coverage. Selecting and clearing an edge make
no layout calls. Rectangles, drawn paths and pointer hits match, and the edge
stays the selected record. After a resize or zoom, the reused layout matches
a freshly laid-out one. An edge selection that arrives together with a zoom
must lay out again; dropping the domain from the reuse inputs fails that case.
On interleaved fresh base and candidate pages (4 each,
Windows Chromium 145), selecting an edge went from 153-197 ms to 73-88 ms of
input-to-idle time and clearing it from 110-192 ms to 60-73 ms. Packaging is
unchanged.

## Performance baseline and overlap

[Timeline evidence](../validation.md#timeline-scale-benchmark) records the
10,000-record vertical Observatory workload (1440x900). The documented
Windows Chromium 145 batch measured Overview paint at 313-357 ms and Months
at 644-669 ms after batched probes; those are zoom paint samples, not GR3
selection/hover numbers. For GR3, interleave at least three fresh base and
candidate Chromium pages at matched viewport, orientation, data, browser and
motion settings. On a settled Overview, hover then select the same visible
mark separately, count preparation/layout calls per action, and sample elapsed
paint time without tracing overhead for comparisons. Record counts and timing
ranges with the commits and environment; use traces for attribution, not
comparative timing. Require a strictly lower count on the demonstrated path
without loosening existing scale budgets or regressing matched timings.
No transient baseline for this path is claimed here.

The audit's story and shadow-focus findings motivate GR1/GR2. Its calendar,
timeline story grouping, network peer identity, benchmark and orphan-renderer
findings are not prerequisites; don't fold them into this plan or duplicate
their work. Original record identity is a guard, not a network refactor.
The five supplied audit refs (`922d0ca7`, `3683481e`, `80e10078`, `7fc3ca24`,
`43464021`) do not resolve in Graphiti; the relevant findings were checked
against current source rather than treating those refs as landed changes.
[#233](https://github.com/caltseng/graphiti/pull/233) owns the globe snapshot
fix, so that GR1 portion waits on its disposition. Landed #224 already
qualifies visible named-lineage captions; [#232](https://github.com/caltseng/graphiti/pull/232)
extends that wording and [#234](https://github.com/caltseng/graphiti/pull/234)
owns named-calendar list filtering and related focus. Neither is GR2.
[#230](https://github.com/caltseng/graphiti/pull/230) owns timeline 3D fallback
selection; don't revisit it in GR1 or use it as the GR3 baseline.

## Prevention

The likeliest drift is adding a story step that advances the caption before
the adapter accepts it. `story.ts` may call an adapter to resolve a step; the
adapter may call its model, but the model must not know about stories or
publish browser state. In **GR1 review**, reject a `show` implementation that
ignores a failed pie panel lookup and selects the same ID in the replacement
hierarchy. The smallest guard is the existing `test/browser/pie.mjs` M3
story case extended with the reused-ID replacement and a fresh caption and
pressed-state read. Use the [chart motion review reference](README.md#chart-motion)
and the M3 row when reviewing that change.

For focus, **GR2 review** rejects a mount that captures its own focused control
with `document.activeElement`, which reports the shadow host. The
[architecture rule](README.md#architecture-and-component-boundaries)
requires the shadow-root-aware DOM helpers. The G5 case in
`test/browser/globe.mjs` is the guard: it runs in light DOM and open and closed
shadow roots and fails if the globe marker list reverts to the document lookup.
