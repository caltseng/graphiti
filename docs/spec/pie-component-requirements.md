# Hierarchical pie/donut component requirements

**Status:** the [pure model and geometry](../architecture/README.md#pie-model) cover
the model portions of PIE-01 through PIE-04. The [browser component and synthetic
gallery](../architecture/README.md#browser-pie) add browser scenarios PIE-A through
PIE-J. Physical touch, assistive-technology and cross-browser evaluation remain open.
Timeline remains first; this is a second initial reusable component, not a request
to infer pie hierarchies from arbitrary graph relationships.

## Provenance and extraction boundary

Grounded in ChurchTree revision `5befa67adf1a3b43a6ffad97dea3eed372a644d2`:
[view.js](https://github.com/caltseng/churchtree/blob/5befa67adf1a3b43a6ffad97dea3eed372a644d2/app/us-denominations/view.js)
(`arcPath`, `pieModel`, `renderPie`, `pieNotes`) and
[controller.js](https://github.com/caltseng/churchtree/blob/5befa67adf1a3b43a6ffad97dea3eed372a644d2/app/us-denominations/controller.js)
(`tween`, `sweep`, `collapse`, callout resize, keyboard/highlight handlers).
The inspected functions compute angles/SVG paths themselves and use native
animation/resize APIs, rather than a chart-library implementation. This is a
bounded source observation, not a blanket certification of third-party provenance.

Current main evidence at `f08690e4528d294c433d93a48ef11771dfd806aa` confirms these
entry points in [the SVG view](https://github.com/caltseng/churchtree/blob/f08690e4528d294c433d93a48ef11771dfd806aa/app/us-denominations/view.js)
and [controller](https://github.com/caltseng/churchtree/blob/f08690e4528d294c433d93a48ef11771dfd806aa/app/us-denominations/controller.js),
along with [focus and connector styles](https://github.com/caltseng/churchtree/blob/f08690e4528d294c433d93a48ef11771dfd806aa/app/us-denominations/affiliation.css),
[keyboard and focus checks](https://github.com/caltseng/churchtree/blob/f08690e4528d294c433d93a48ef11771dfd806aa/app/us-denominations/test-browser-access.cjs)
and [viewport/callout checks](https://github.com/caltseng/churchtree/blob/f08690e4528d294c433d93a48ef11771dfd806aa/app/us-denominations/test-browser-viewport.cjs).
These tests inform Graphiti scenarios; their existence is not Graphiti validation.

The user authorizes extracting/adapting original custom pie geometry and
interaction code. Preserve pinned provenance and applicable notices for extracted
code; inspect that code's provenance before bringing it over. Do not copy the whole
page controller, global styles, `window` data, site header, URL routing or survey
content. Do not transplant Pew survey data, report text/images or source/reuse copy
as Graphiti content. Synthetic domain-neutral fixtures only; host metadata/source
disclosures remain supported. See [license scope and notices](../../THIRD_PARTY_NOTICES.md).

Do not introduce D3 or any external graph/chart engine. The original-code
extraction exception is specific to this custom control and does not permit
transplanting ChurchTree's timeline renderer/algorithms.

Graphiti's model adapts the angle allocation and explicit
`max(denominator, knownSum)` option from the pinned `f08690e4528d294c433d93a48ef11771dfd806aa`
`view.js` entry points above. Its typed hierarchy, gap/disclosure policy, solid
geometry and two-arc closed circles replace the site-specific inputs and seam
approximation. No applicable notice was found in the pinned source file or at
the source repository or component root. No controller, survey content or dataset
was imported.

## Requirements

### PIE-01: Typed hierarchy, values and diagnostics

Accept domain-neutral stable category IDs, numeric values and exact display
strings, nested and alternate host-owned hierarchies, selected path and arbitrary
typed metadata. A part-whole hierarchy is not a generic lineage graph. Require an
explicit additivity/completeness policy rather than inferring it from edges.

**Accept when:** duplicate IDs, cycles, dangling parents/children, negative or
nonfinite values and invalid denominators have actionable ID/field diagnostics.
Document atomic updates and invalid/stale path handling; never silently drop
records. Host metadata and exact display strings survive selection and updates.

### PIE-02: Truthful geometry and totals

Support solid pie and donut with configurable outer/inner radius and validated
geometry options. Distinguish geometric normalization total from displayed
denominator and published values/units. The observed `pieModel` normalizes with
`max(parent value, sum(children))`; generalize this as an explicit documented
policy and disclose when rounded children exceed the parent. Never silently
change published values or assume a percent-of-U.S.-adults denominator.

**Accept when:** drawable slice angles are proportional to known numeric values;
overflow scaling is explained. Partial detail shows a hatched unitemized/rounding
gap with its meaning, not an invented "Other" estimate. Completeness and rounding
remain distinguishable. Numeric zero, all-zero and no-drawable states are explicit.
A single numeric slice renders a correct full circle for both variants; do not
retain the source `TURN - 1e-4` approximation as a seam/vanishing-slice workaround.
Tiny slices retain truthful angles and accessible external/list targets.

### PIE-03: Missing information remains readable

Preserve unavailable, threshold and suppressed values with reasons and exact
display strings. They are accessible rows, not estimated slices.

**Accept when:** a partially known parent remains explorable; undrawn children and
source metadata are reachable without hover or color. Zero is distinguishable
from missing. The component never derives a value from a threshold or allocates
an unobserved residual to a named category.

### PIE-04: Drill navigation and host-owned state

Selecting a slice or its external label drills into known children. Selecting a
leaf keeps the current pie visible at the same path, highlights the leaf and
shows its detail alongside the chart. Activating the same leaf again by
pointer or keyboard leaves its selection and detail unchanged, without
restarting motion or firing the detail callback again. Activating a different
leaf switches selection. Click the chart background or press Escape to clear
the selection without leaving the level.
Provide parent/reset and host breadcrumb composition for ancestor navigation,
selection callbacks and a versioned serializable path/state contract.
Hosts own router/history/search and alternate hierarchy choice.

**Accept when:** three levels, leaf detail, back/reset and restored paths behave
consistently by keyboard and pointer; invalidated paths are explicitly reported.
Below the root, the icon button is named **Up one level** to assistive technology
and has no visible text label. In 2D it covers the full circular hole without
intercepting sectors. Below a 44 CSS pixel hole diameter (including a solid pie)
or in 3D, use the toolbar icon instead. Enter or Space activates the focused
button. Escape goes up when there is no active leaf selection.
Drill navigation is semantic zoom. Spatial pan/zoom is not required for pie;
timeline's drag-pan requirement must not be imposed on this component.

### PIE-05: Safe transitions

In 2D, open the activated wedge into the child ring and collapse it back under
`transitions` (360 ms, ease-in-out). With reduced motion or the key disabled,
show the committed level immediately. Interrupted navigation, a new update or destruction must settle/cancel
safely to the correct final geometry without stale classes/listeners/animation.
Selected slice color/context may carry through; exact timings are recommendations,
not compatibility requirements.

**Accept when:** rapid repeated navigation/update/destroy and reduced-motion cases
produce the final selected path and geometry without orphaned frames or DOM.

### PIE-06: Labels, access and responsive presentation

Use readable collision-aware labels/callouts/connectors recomputed on resize.
Use one title, summary and plot surface, thin separators in its surface color,
and short aligned leaders; hatching remains readable in light and dark themes.
Synchronize hover/focus highlighting between slices, labels and list. Preserve full
accessible text/values, source metadata, visible focus and non-color equivalents.
Linked sources end the cited coverage or category line as
[named inline markers](../architecture/README.md#inline-citations) in both modes.
Provide roving keyboard focus with arrows/Home/End, Enter/Space activation and
sensible focus restoration on back; a list is an equivalent way to use the chart.

**Accept when:** tiny slices/long labels remain usable at 320px and desktop;
more than 14 categories are identifiable without relying solely on repeated
palette colors. Controls, themes and explanations retain accessible contrast and
logical focus. Target WCAG 2.2 AA with real evaluation and limitations recorded,
not unsupported certification.

### PIE-07: Reusable lifecycle and demo

Expose typed model/render entry points consistent with shared Graphiti package
contracts, not an unused graph-engine abstraction. Support independent
mount/update/resize/destroy, instance-scoped SVG IDs, DOM-safe default text and
cleanup of animations, listeners, observers and owned DOM. No global site state,
backend, CDN, telemetry or chart runtime dependency.

**Accept when:** two instances remain independent through updates/destruction;
custom rendering trust is documented. Extend the attractive offline-capable local
demo gallery with synthetic hierarchy, pie/donut variants, drill-down, partial
totals and disclosures. Keep demo-only controls/content out of reusable exports.
Ship actual install/build/run instructions and keyboard/pointer controls.
[ChurchTree's pie adoption](https://github.com/caltseng/churchtree/pull/234) is
separate from Graphiti's release scope; Graphiti owns no consumer migration or hosting.

## Acceptance fixtures

| ID | Fixture and required evidence | Requirements |
| --- | --- | --- |
| PIE-A | One full-circle numeric slice, solid and donut; finite closed geometry without a visible artificial seam. | PIE-02 |
| PIE-B | Zero, all-zero, all missing/threshold/suppressed; explicit state, exact strings/reasons and no estimated slices. | PIE-01, 02, 03 |
| PIE-C | More than 14 categories; identity/meaning not dependent on palette color. | PIE-06 |
| PIE-D | Tiny slice and long labels at 320px, resized and desktop; readable collision-aware callouts/list without angle inflation. | PIE-02, 06 |
| PIE-E | Partial parent with unknown/threshold children; hatched unitemized/rounding gap, no fabricated residual category. | PIE-02, 03 |
| PIE-F | Rounded child sum above parent; explicit normalization disclosure with unchanged published strings/denominator. | PIE-02 |
| PIE-G | Three-level drill, persistent leaf highlight and adjacent detail, all three dismissal paths, parent/reset/path restore and alternate host hierarchy; invalid path diagnostics. | PIE-01, 04 |
| PIE-H | Pointer/slice, external label, keyboard and list equivalents, source access and focus return; icon-only radius-matched parent hit testing, small-hole fallback and responsive light/dark captures. | PIE-03, 04, 06 |
| PIE-I | Rapid interrupted transition, update/destroy and reduced motion; correct final geometry and no stale work. | PIE-05, 07 |
| PIE-J | Two instances, resize/update/destroy, scoped IDs, DOM-safe labels and independent state. | PIE-07 |

Use focused pure geometry/value/diagnostic tests plus minimal real-browser checks
for interaction, labels, focus, lifecycle and animation. Do not copy ChurchTree's
dataset/tests wholesale or treat pure tests as browser evidence. Known source gaps
(full-circle approximation, fixed palette and site-coupled state/IDs) are adaptation
work, not behavior to preserve. No release readiness is asserted by this spec.
Graphiti's browser implementation uses native SVG, DOM and Web Animations from
scratch; it does not copy the ChurchTree controller or its styling.
See [integrated validation](../validation.md) for targeted coverage and limits.
