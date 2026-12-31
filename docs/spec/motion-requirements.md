# Graphiti motion requirements

Owner requests (2026-12-16): "consider more ways to make the graphs and charts in graphiti 'come to
life', perhaps via motion." The owner chose all ten proposed ideas, asked for short recorded clips
before implementation, and added: "all of these should be configurable by the integrator / host.
so should be able to be enable/disabled". After reviewing the 13 clips the owner approved every
one: "i like all of the animations. approve for all of them". The [design references](../design/motion/README.md) are the
approved reference for each capability. The urgent one-chart/performance fix this work waited
for has merged (Graphiti #83, #84).

## M0: Rules for all motion

1. **Host-configurable, per capability.** Every capability below (M1–M10) is individually enabled
   or disabled by the integrator through a typed, documented option on each chart mount, for
   example `motion: { level: "full" | "reduced" | "off", entrance: true, feedback: true,
   dataChanges: true, trace: true, glide: true, stillGoing: false, playback: false,
   journeys: false, networkTime: false, stories: false }`. Options update at runtime through the
   handle (`setMotion`) without remounting. `level: "off"` disables all motion; `"reduced"` applies
   rule 6; the user's `prefers-reduced-motion` always wins over a host's `"full"`.
   Defaults: feedback, data changes, entrance, trace and glide on; still-going cue, playback,
   journeys, network over time and stories off until the host enables them (they also need host
   data or controls). Disabled capabilities add no listeners, timers or DOM.
   Motion that already ships comes under the same contract with its own key, on by default and
   unchanged when on: `transitions` for the timeline zoom-level transitions
   (`src/timeline-motion.ts`) and the 2D pie drill/up transition, and
   `autoRotate` for the globe's auto-rotate control (`false` hides the control and never
   rotates). Both are subject to `prefers-reduced-motion`; the lineage `reducedMotion` option
   maps onto `level: "reduced"` and stays accepted.

   Pie drill expands the activated wedge into the next ring and reverses on the
   way out (360 ms ease-in-out). New navigation cancels the old effect and
   starts from the committed level. Reduced motion and an off `transitions`
   key snap immediately. Leaf selection is not navigation and never animates
   the ring out of view.
2. **Motion carries meaning.** Every animation shows order, change, connection or orientation.
   No decorative loops.
3. **Performance first.** Animate only `transform` and `opacity` (SVG `stroke-dashoffset` is
   allowed for drawing lines). Never re-layout, measure text or rebuild DOM per frame. On the
   production-scale fixture, the P0-11 target is no main-thread task over 50 ms and p95
   frame under 20 ms during animation. The M0 timeline check enforces both limits.
4. **Timing.** Feedback (hover, press, focus) ≤ 120 ms; state changes 180–300 ms; orientation and
   entrances 400–800 ms total with at most 40 ms stagger per item and a 600 ms cap on the whole
   stagger; easing `cubic-bezier(.2,.7,.2,1)` for entrances, standard ease-in-out for moves.
   Sequences (trace hops, journey legs) are a series of steps each within these limits; an
   unprompted sequence totals ≤ 2 s, longer ones run only under host-enabled playback or story
   controls. Attention pulses (selected marker, arrival) run at most twice and then rest.
   Changing numbers may count between values but text otherwise changes once per state, not per
   frame.
5. **Interruptible.** Any new input cancels or retargets the running animation from its current
   value; no queued animations; motion never blocks input.
6. **Reduced motion.** With `prefers-reduced-motion: reduce` or host `level: "reduced"`: no
   movement; changes are instant or a 100 ms crossfade; playback steps discretely. If the
   effective level changes while playback runs, it pauses before the next tick paints, even when
   the browser misses the media-query change event.
7. **Autoplay limits.** Anything moving longer than 5 s has visible pause, stop and speed controls
   (WCAG 2.2.2); nothing autoplays unless the host opts in; the still-going cue stops after 3 s.
8. **Truthful end states.** Temporal anchors, values and membership are exact at rest. Growth
   animations move toward the true position and never pass through a misleading final state.
   Network motion never implies closeness or strength.
9. **Accessible narration.** Playback and stories announce steps through a polite live region and
   expose the same steps as a list; motion never moves focus.

## Ideas (one capability each; see [clips](../design/motion/README.md))

| ID | Option key | Idea | Charts | Behavior |
| --- | --- | --- | --- | --- |
| M1 | `playback` | Play history | timeline | A scrubbable time cursor sweeps the visible span; bodies appear at their start dates and lifespans grow to the cursor; splits branch and mergers converge as their dates pass; each relationship sentence appears briefly. Play/pause, speed 0.5–4x, scrub, keyboard. |
| M2 | `trace` | Trace a lineage | timeline, lineage | Selecting a body sends a pulse along its structural relationships in chronological order through predecessors to successors; unrelated items dim to 35%; claimed relationships use a marching dash. |
| M3 | `stories` | Scroll-driven stories | all | Host-defined steps (view, selection, highlights, caption); as the reader scrolls, the chart animates between steps; works backwards; each step reachable by keyboard and list. As delivered: `story.set(steps, { triggers, scrollRoot, label })` on the timeline, pie and globe handles; a step enters when its trigger element crosses the middle tenth of the scroll root, and the last such step in order wins, so scrolling back re-enters earlier steps. The chart adds Previous/Next buttons, a "Story steps" list (`aria-current="step"`) and a polite caption; it never moves focus. Timeline steps take `{ domain }` or `{ focus: ids }` (framed from the records' calendar bounds) and dim non-highlighted marks to the trace's .35; the move is the M4 keyed FLIP for 650 ms. Pie steps take a pie state and a leaf selection and use the drill transition; globe steps take a view and a feature and fly for 650 ms. Globe steps select within the last accepted feature snapshot, so a rejected `update` or later mutation of the host's array does not change what a step shows; a step a chart fails to show does not become the current step. A globe step whose feature has left the accepted data returns `false` and leaves the caption, selection, camera and any running flight unchanged; a story-driven globe `onViewChange` runs after the step is published. Pie and globe reject `highlights`. Lineage, network and bars expose no host-settable view, so they accept the key and ignore it. Reduced motion jumps (highlight changes are instant); pointer, wheel or key input on the chart stops a running step move where it is. |
| M4 | `dataChanges` | Animated data changes | all | Enter/update/exit on data, filter, sort or level change: bars reorder (FLIP), slices sweep to new angles, nodes glide, timeline cards slide when neighbors are filtered. |
| M5 | `entrance` | First appearance | all | Axis draws, lanes fade in, cards enter in date order and lifespans grow from start dates before relationships; slices sweep from 12 o'clock; bars rise from zero; lineage branches grow; globe areas fill in sequence. Maximum 1,200 ms for timeline and 800 ms elsewhere, with at most 40 ms per-item stagger. Runs on 2D mount and data replacement, not on camera changes. |
| M6 | `journeys` | Globe journeys | globe | [Host-ordered marker stops](../architecture/globe.md#journeys-m6): great-circle legs draw as the camera turns (800 ms at 1x), arrivals pulse twice and rest with a ring. The keyboard itinerary announces arrivals and offers pause, stop and speed; reduced/off requests settle instantly. |
| M7 | `feedback` | Hover and press feedback | all | Connected edges brighten and others dim; slices lift outward 4 px; cards lift 1 px with shadow; ≤ 120 ms. |
| M8 | `glide` | Glide and settle | timeline, network, globe | Pan continues with inertia after release and softly bounces at the extent; zoom settles to round calendar units (decade, century) or round scale. As delivered: a timeline pan, or a wheel/pinch zoom after 260 ms idle, eases its leading edge onto the axis tick unit in view (as the approved clip settles on a decade); network and globe zoom settle to 1, 1.5, 2, 3, 4, 5, 6 or 8 × 10ⁿ. A press that stops a glide does not activate. Owner requirement (2026-12-16): a pan or glide that leaves the content past any extent, including the top, always pulls back to rest exactly on the extent in one continuous motion (rubber band while dragging, then a spring); a new gesture retargets from the current value; with glide off or reduced motion the view is clamped instantly and is never left past the extent. |
| M9 | `stillGoing` | Still-going cue | timeline | Ongoing bodies' end arrows shimmer once on arrival (3 s, then stop); never loops. As delivered: three 1 s glint passes per arrow, the first time each comes into view in a mount. |
| M10 | `networkTime` | Network over time | network (2D) | A native date slider and exact-date host setter show supplied observation periods. Observed relationships and activity-band placements crossfade at fixed positions; undated relationships stay visible and labeled. See the [host contract](../architecture/network.md#network-over-time). |

## M2 trace behavior

The M2 trace follows structural predecessors and successors, ordered by edge
date on the timeline (falling back to target start) and target rank in ordinal
lineage. `claim`, `claimed` and `disputed` links touching that lineage march as
dashes; they do not extend structural ancestry. Direct structural sources of an
edge into the lineage (merge contributors, as in the selected story) also pulse
and stay undimmed, but their own predecessors do not. As in the story, every
structural edge between two traced bodies is part of the trace. Unrelated SVG marks dim
through paint opacity (`fill-opacity`, `stroke-opacity`) and HTML controls
through `opacity`. Visible routes take 220 ms per
hop; long traces group consecutive hops into at most nine beats. A route
without drawn geometry (for example one listed in overflow) does not acquire
an invented path. The current selection stays highlighted, and reduced motion
applies that emphasis instantly. The trace never changes chart selection,
camera or focus. `trace: false` or `level: "off"` leaves the chart's ordinary
selection styling and behavior alone.

On the timeline, off-view lifespan segments revealed during drag or glide keep
the same M2 trace and M3 story-step emphasis as their in-view segments.

## Delivery

M1 ships in the 2D calendar, not the relationship presentation or 3D mount.
The [playback contract](../architecture/README.md#timeline-playback) defines
the host methods and compact phone list behavior, precision-aware position
labels, the header **Play** toggle (`aria-pressed`), the strip of at most 40px
that overlays the frame only while playing or paused, the Playback steps in the
Key and lists panel and the opt-in `compactPlayback` icon controls for narrow
or short layouts. Playback never adds layout below the chart frame. The calendar reuses its
actual structural routes and precision encodings rather than adding sample-only
shapes. The M1 playback-specific gate enforces the same 50 ms task and
sub-20 ms p95 frame budgets as the M0 zoom check.
Stop must return keyboard focus from the dismissed playback strip to the
header toggle without moving focus from outside the strip, including in
open and closed shadow roots.

M0 first: this document, the option contract on every chart mount, shared motion utilities,
gallery toggles and budget checks. Then, in parallel: M5 + M7, M4, M2, M1, M8 + M9, M6, M10;
M3 last (builds on M1 and M4). Each is a focused PR with a recording beside the approved clip, a
test that its option disables it (no listeners, timers or DOM), reduced-motion coverage and the
motion budget check on the production-scale fixture.

[M4](../architecture/README.md#chart-motion) uses keyed, interruptible 220 ms updates.
Production timeline filters at rest and during a level-change FLIP in either
orientation have the same p95 and long-task limits. Globe data crossfades projected
frames; experimental 3D stays instant. Pie counts only unadorned published integers;
other labels and accessible values update immediately. On data replacement with
existing marks, `dataChanges` on uses M4 without replaying M5; off replays M5.
Run ChurchTree's production-scale regression check when repinning Graphiti there.
