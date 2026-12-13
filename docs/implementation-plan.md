# Staged implementation plan

Implementation is authorized as individual focused PRs. This is a sequence of
deliverables, not a claim that any acceptance requirement already passes. Each
later stage has an isolated owning session; this foundation does not implement
later stages. Prefer sequential PRs: merge each prerequisite into main, then start
the next stage in a fresh isolated session from updated main. The delivery target
is checked in (merged), not merely committed, pushed or open for review. Respect
real required checks/reviews/protections; never bypass them.

The [requirements baseline](spec/timeline-library-requirements.md) defines P0-01
through P0-11 and scenarios A-I. Build Graphiti's model, temporal normalization and
layout, relationship routing, clustering/semantic zoom, viewport interaction and
renderer from scratch. Do not wrap, fork, copy or derive them from existing
graph/timeline visualization libraries (D3, Cytoscape, React Flow, vis-timeline,
dagre/ELK). ChurchTree timeline is a case study, not an implementation source.
For the separately authorized [pie scope](spec/pie-component-requirements.md),
extract/adapt only the original custom geometry/interaction code with pinned
provenance and applicable notices, not its whole page/controller or third-party
data. Native browser APIs and ordinary development tooling are allowed. Keep
dependencies minimal and justify any runtime dependency outside this core.

The outcome is a working reusable library plus an attractive local demo gallery,
not scaffolding alone. Deliver the gallery with the first browser component and
extend it for pie/donut. Use curated synthetic examples, coherent visual hierarchy,
typography, spacing, responsive themes, readable explanations and accessible
contrast; no stock assets, copyrighted datasets or public hosting are required.
Keep reusable exports separate from demo-only UI/content. ChurchTree is an
eventual consumer, but replacing its charts is explicitly deferred.

## PR boundaries and evidence

| Stage | Deliverable | P0 coverage advanced | Acceptance evidence |
| --- | --- | --- | --- |
| 1: Contributor foundation (this PR) | AGENTS.md first; purpose/status README; standalone attributed timeline and pie requirements; this plan. No runtime, tooling scripts or license selection. | Traceability for P0-01 through P0-11 and PIE-01 through PIE-07, not implementation coverage. | Preserve A-I, PIE-A through PIE-J and explicit mouse drag, semantic zoom and variable-duration obligations. |
| 2: Typed core and package foundations | Minimal package/build/type-check/test foundations; generic framework-neutral graph identities/records/relationships and typed metadata; separate temporal model/normalization; actionable diagnostics and atomic input/update policy. | P0-01, 02, 09, 10; pure-fixture foundation for 11. | Pure fixtures for A/F, invalid and total states, metadata preservation, temporal equality and timezone independence; no browser acceptance claim. |
| 3: Pure deterministic timeline layout and state | Relationship-aware branch lanes versus ordered categories; split/merge routing geometry; truthful variable durations; measured-bounds input contract for clustering; semantic group expansion/collapse, edge aggregation/internal-edge access, filtering and serialized viewport state. | P0-02, 03, 04, 05, 10, 11. | Focused pure invariants for A/B/C/F/I, domain transforms for D; exact membership, stable IDs, deterministic output and no invented dates/ancestry. Actual font measurement and input behavior remain stage 4. |
| 4: Timeline browser component and runnable gallery | Native renderer in both orientations; measured font/wrapping bounds feeding layout; independent lifecycle; selection, list/table contract, DOM-safe labels, themes; background mouse drag pan, anchored zoom, touch transitions, keyboard/buttons, resize/focus. Deliver polished local gallery and real install/build/run/control instructions now. | P0-04, 05, 06, 07, 08, 09, 10; browser portion of 11. | Runnable synthetic long/short/ongoing intervals, splits/mergers, dense same-date clusters and zoom/drag-pan; focused browser B/C/D/E/F/G/H, short-item access without length inflation, drag cancellation/no activation, focus and independent instances. |
| 5: Custom pie model and geometry | Typed part-whole hierarchy separate from generic lineage; adapt authorized original custom model/geometry with provenance; explicit value/denominator/completeness policy, diagnostics, full-circle and solid/donut geometry, missing/zero states and serialized paths. | PIE-01, 02, 03; pure state portion of 04. | Pure geometry/value/diagnostic tests for PIE-A/B/E/F/G: finite closed full circle, true angles, overflow disclosure, no estimated missing values, exact strings, invalid hierarchy and stale path. |
| 6: Reusable pie renderer and gallery extension | Independent interactive pie/donut, drill/leaf callbacks, center/up/back/reset, host breadcrumbs, collision-aware callouts/list, keyboard/highlights/focus, interruptible reduced-motion-safe transitions and cleanup. Extend gallery with synthetic hierarchies, partial/rounded totals, clear disclosures and real controls. | PIE-04, 05, 06, 07; integration of 01, 02, 03. | Focused browser PIE-C/D/G/H/I/J plus rendered PIE-A/B/E/F: 320px long labels/tiny slices, >14 categories, path restore, pointer/list/keyboard equivalence, interrupted animation and two instances. No forced spatial pan/zoom. |
| 7: Release evidence and integration | Close remaining acceptance gaps; packaging/install smoke tests for both exports; reproducible timeline benchmarks; compatibility/limitations docs; synthetic church-lineage and non-church chronology examples plus pie gallery; minimal relevant CI. License stays pending unless authorized; no publication without authorization. | Complete evidence for P0-01 through P0-11 and PIE-01 through PIE-07. | Timeline A-I in both orientations where visual and PIE-A through PIE-J; desktop/320px/short landscape, reduced motion, real touch/assistive-technology review with limitations; measured timeline workload tiers and budgets. |

**Prerequisites:** 2 requires merged 1; 3 requires merged 2; 4 requires merged 3;
5 requires shared contracts from merged 2 and is scheduled after merged 4 to keep
timeline first; 6 requires merged 5 and the gallery from 4; 7 requires merged 4
and 6. This is a sequential execution order, not a requirement to couple pie
geometry to temporal layout.

**Completion for each slice:** scoped working deliverable and documentation
persist in its own PR; smallest relevant checks pass; required reviews/checks are
satisfied; merge normally and verify the resulting main commit contains it.
State incomplete acceptance honestly. A PR can land its incremental scope without
claiming the entire release bar; stage 7 must not claim release readiness while
required manual evidence or licensing is unresolved. If blocked, name the exact
blocker and next action rather than waiving it. Do not start implementation in the
bootstrap/docs session.

A stage may add a small directly related prerequisite rather than leave broken
call sites, but must not silently absorb the next stage. Resolve cross-stage
contract changes explicitly and keep downstream ownership informed.

## Decisions at the relevant boundary

- Stage 2: choose/document supported calendar/range, timezone-independent date
  interpretation and inclusive/exclusive boundaries; distinguish precision,
  approximation, uncertain placement, actual interval, ongoing and unknown ends.
  Define structural-cycle policy separately from permitted nonstructural cycles,
  diagnostic shape and atomic update behavior.
- Stage 3: define deterministic ordering, stable serialized-state schema/version,
  domain clamp/reset limits and selection invalidation. Define measured-bounds and
  hysteresis behavior without assuming browser fonts in the pure core.
- Stage 4: choose SVG/DOM/Canvas on concrete rendering/accessibility needs, not an
  imported graph engine. Document custom rendering trust, gesture ownership,
  focus replacement and host integration. No shared mutable globals.
- Stage 5: decide explicit hierarchy/additivity/completeness and numeric display
  contracts, normalization policy and path versioning; review extracted pie code
  provenance/notices and fix full-circle approximation rather than copying its gap.
- Stage 6: define transition cancellation/finalization, palette-independent
  identities, resize-safe callout layout and focus restoration; eliminate source
  site globals and shared SVG IDs. Missing values must not become fabricated slices.
- Stage 7: derive supported scale and latency budgets from measured results, not
  the proposed 100/1,000/10,000-record workload sizes. Record unresolved manual
  evaluation or licensing as release blockers, not passing results.

Primary risks are ambiguous time boundaries, label density, gesture cancellation,
focus continuity, rounded/missing pie values and source coupling. The focused
fixtures above address these; if measured constraints require a contract change,
record it before implementing affected behavior. Do not silently relax truthfulness
or accessibility to achieve visual polish or benchmark targets.

## Validation discipline

Add the smallest meaningful tests with the behavior they protect, starting in
stage 2; validation is not postponed wholesale until stage 7. Tie fixtures and
results to P0/PIE IDs and their acceptance matrices. Do not run excessive unrelated suites or invent commands
before tooling exists. Stage 1 needs documentation review, local-link/ID
traceability and diff checks only.

Never fix label collisions by fabricating dates, shifting anchors or inflating
short temporal spans. Verify long and short durations together, and test background
mouse drag-to-pan explicitly rather than treating generic mouse support as proof.
Zoom in/out must expand/collapse semantic groups without data loss. Preserve
accessible reading for clustered, culled and undated records.

No hosted service, CMS, ChurchTree migration, graph types beyond the specified two,
speculative plugin framework, paid hosting or npm publication belongs to these
PRs. The generic graph core must remain reusable beyond the first timeline.
