# Staged implementation plan

## Fixed quantitative bars follow-on

Issue 19 is one independent behavioral slice, with no ChurchTree migration:
implement the [fixed-domain model and browser contract](architecture/bars.md),
extend the synthetic gallery, then validate BAR-A through BAR-H from the
[bar requirements](spec/bars-component-requirements.md). Preserve existing
hosted checks and add a focused bar Chromium check; deliver through exact-head
review and normal merge protections. No stacking or future chart engine is planned.

The [interactive 3D delivery plan](interactive-3d-plan.md) is a separate
follow-on to this 2D baseline; it does not change the existing stage contracts.
The [ordinal lineage slice](architecture/lineage.md) adds a separate 2D model,
SVG mount and synthetic gallery exhibit for issue #18. It preserves proportional
timeline and radial-network contracts; LIN-01 through LIN-05 and scenarios
LIN-A through LIN-G own its evidence. This focused follow-on includes package
exports/declarations/styles/notices, host-owned aggregate scope changes, explicit
collapsed ancestry and collision invariants in one independently reviewable PR.

Implementation is tracked and executed through Phalanx as individual focused
PRs. This is a sequence of
deliverables, not a claim that any acceptance requirement already passes. Each
stage has an isolated owning session. Prefer sequential PRs: merge each
prerequisite into main, then start the next stage from updated main. The delivery target
is checked in (merged), not merely committed, pushed or open for review. Respect
real required checks/reviews/protections and the repository's independent
exact-head review requirement; never bypass them.

The [requirements baseline](spec/timeline-library-requirements.md) defines P0-01
through P0-11 and scenarios A-I. The [network contract](spec/network-component-requirements.md)
tracks NET-01 through NET-07 and NET-A through NET-G separately. Build Graphiti's
model, timeline and network layouts, routing, clustering, camera and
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
extend it for pie/donut and network. Use curated synthetic examples, coherent visual hierarchy,
typography, spacing, responsive themes, readable explanations and accessible
contrast; no stock assets, copyrighted datasets or public hosting are required.
Keep reusable exports separate from demo-only UI/content. ChurchTree and
Heartbeat are eventual consumers; both migrations are explicitly deferred.
The [architecture](architecture/README.md) defines the shared boundaries.

## PR boundaries and evidence

Use the [calendar level framework](architecture/timeline-levels.md#ownership-in-later-prs)
to land overview, previews and detail cards in parallel. Detail groups,
relationships and month/event rendering then build on the detail-card seam;
phone overview builds on overview independently. D2 adds horizontal detail stacks
and opened group regions, not new relationships or month/event marks.
D3 supplies the detail relationship layer: dated curves, exact fan-out
membership and named wire tips. It does not choose which body cards collapse.
The months/event slice and its remaining boundaries are described in
[calendar levels](architecture/timeline-levels.md).

Desktop bands and the phone strip-and-list overview are implemented for authored
interval histories. See the [desktop](validation.md#desktop-overview) and
[phone](validation.md#phone-overview) evidence separately from preview and
detail-level work.

| Stage | Deliverable | P0 coverage advanced | Acceptance evidence |
| --- | --- | --- | --- |
| 1: Contributor foundation | AGENTS.md, purpose/status README, three standalone attributed specs, architecture and this plan. Only a docs validation workflow, no library, package or license selection. | Traceability, not implementation coverage. | Check source/document links, docs footprint and A-I, PIE-A through PIE-J, NET-A through NET-G; retain explicit mouse drag, semantic zoom and variable-duration obligations. |
| 2: Typed core and package foundations | Minimal package/build/type-check/test foundations and behavior CI; generic framework-neutral graph identities/records/relationships and typed metadata; separate temporal model/normalization; actionable diagnostics and atomic input/update policy. | P0-01, 02, 09, 10; pure-fixture foundation for 11 and NET-01. | Pure fixtures for A/F, invalid and total states, metadata preservation, temporal equality and timezone independence; no browser acceptance claim. Coordinate a trusted CI-policy transition before landing the first non-docs slice. |
| 3: Pure deterministic timeline layout and state | Relationship-aware branch lanes versus ordered categories; split/merge routing geometry; truthful variable durations; measured-bounds input contract for clustering; semantic group expansion/collapse, edge aggregation/internal-edge access, filtering and serialized viewport state. | P0-02, 03, 04, 05, 10, 11. | Focused pure invariants for A/B/C/F/I, domain transforms for D; exact membership, stable IDs, deterministic output and no invented dates/ancestry. Actual font measurement and input behavior remain stage 4. |
| 4: Timeline browser component and runnable gallery | Native renderer in both orientations; measured font/wrapping bounds feeding layout; independent lifecycle; selection, list/table contract, DOM-safe labels, themes; background mouse drag pan, anchored zoom, touch transitions, keyboard/buttons, resize/focus. Deliver polished local gallery and real install/build/run/control instructions now. | P0-04, 05, 06, 07, 08, 09, 10; browser portion of 11. | Runnable synthetic long/short/ongoing intervals, splits/mergers, dense same-date clusters and zoom/drag-pan; focused browser B/C/D/E/F/G/H, short-item access without length inflation, drag cancellation/no activation, focus and independent instances. |
| 4 follow-up: Relationship-first timeline | Give hosts an opt-in dated neighborhood of named entries and directed links, alongside the existing proportional calendar. Keep both presentations on one graph and selection contract. | P0-04, 07, 08, 10. | Browser K: dense fixture, named endpoints, undated entries, action/focus, zoom and switching; capture desktop and narrow relationship views and zoomed calendar. |
| 4 follow-up: Readable proportional calendar | Keep the calendar as the default. Pack measured dated cards before grouping, summarize members and routes, preview originals and identify hidden endpoints. | P0-02, 03, 04, 07, 08, 10, 12. | Browser L/M: both orientations at narrow and desktop sizes, collisions, continued routes, previews and exact WWII membership. Preview coverage includes desktop hover, keyboard row navigation and focus restoration, phone taps, exact endpoint disclosure and clipboard output. See [measurements and remaining visual work](validation.md#calendar-readability-results). |
| 5: Custom pie model and geometry | Typed part-whole hierarchy separate from generic lineage; adapt authorized original custom model/geometry with provenance; explicit value/denominator/completeness policy, diagnostics, full-circle and solid/donut geometry, missing/zero states and serialized paths. | PIE-01, 02, 03; pure state portion of 04. | Pure geometry/value/diagnostic tests for PIE-A/B/E/F/G: finite closed full circle, true angles, overflow disclosure, no estimated missing values, exact strings, invalid hierarchy and stale path. |
| 6: Reusable pie renderer and gallery extension | Independent interactive pie/donut, drill/leaf callbacks, center/up/back/reset, host breadcrumbs, collision-aware callouts/list, keyboard/highlights/focus, interruptible reduced-motion-safe transitions and cleanup. Extend gallery with synthetic hierarchies, partial/rounded totals, clear disclosures and real controls. | PIE-04, 05, 06, 07; integration of 01, 02, 03. | Focused browser PIE-C/D/G/H/I/J plus rendered PIE-A/B/E/F: 320px long labels/tiny slices, >14 categories, path restore, pointer/list/keyboard equivalence, full 2D donut-hole Up target, interrupted animation and two instances. No forced spatial pan/zoom. |
| 7: [Network model and layout](architecture/network.md) | Typed roles, direction and evidence; host-assigned bands and explicit observation contract; deterministic expanding rings, routing and full-cohort access, with no private data or ingest. | NET-01 through NET-05, pure portions of NET-07. | NET-A through NET-E pure cases: edge roles, host-supplied threshold assignments and uncertainty, dense placement, update atomicity and unchanged provenance. |
| 8: [Network renderer and gallery extension](architecture/network.md#browser-component) | Two-axis native SVG camera and gesture handling, host details, complete cohort picker and synthetic frequency/coverage and recency examples. | NET-04 through NET-07 and integration of NET-01 through NET-03. | [Network Chromium coverage and limits](spec/network-component-requirements.md#browser-coverage), in a separate hosted `Graphiti network Chromium` check. |
| 9: Release evidence and integration | Close acceptance gaps, smoke-test installation and all three exports, measure synthetic workloads, document compatibility, accessibility and known limitations. Preserve the [license and notices](../THIRD_PARTY_NOTICES.md); no publication without authorization. | Evidence for all three specs. | Timeline A-I in both orientations where visual, PIE-A through PIE-J and NET-A through NET-G; desktop/320px/short landscape, reduced motion, real touch and assistive-technology review with limitations; measured workload tiers and budgets. |

**Prerequisites:** 2 requires merged 1; 3 requires merged 2; 4 requires merged 3;
5 requires shared contracts from merged 2 and waits for merged 4 to keep
timeline first; 6 requires merged 5 and the gallery from 4; 7 requires the
shared core from 2 and is scheduled after 6; 8 requires merged 7 and the browser
primitives and gallery from 4/6; 9 requires merged 4, 6 and 8. Execution order
does not couple pie geometry or network band semantics to temporal layout.

**Completion for each slice:** scoped working deliverable and documentation
persist in its own PR; smallest relevant checks pass; required reviews/checks are
satisfied; merge normally and verify the resulting main commit contains it.
State incomplete acceptance honestly. A PR can land its incremental scope without
claiming the entire release bar; stage 9 must not claim release readiness while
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
- Stage 5: see the [pie model contract](architecture/README.md#pie-model) for
  hierarchy, normalization and path decisions, and the
  [pie spec](spec/pie-component-requirements.md#provenance-and-extraction-boundary)
  for the source boundary. The synthetic PIE-A/B/E/F/G model fixtures do not
  establish browser rendering or accessibility.
- Stage 6: see the [pie browser contract](architecture/README.md#browser-pie)
  for transition cancellation, palette-independent identities, resize-safe
  callouts and focus restoration. Missing values never become fabricated slices.
- Stage 7: define snapshot and band policy inputs, placement bounds, evidence
  references and overflow guarantees; keep recency separate from frequency.
- Stage 8: define camera persistence and selection invalidation across snapshot
  replacement, along with narrow-layout inspector and keyboard behavior.
- Stage 9: derive supported scale and latency budgets from measured results, not
  the proposed 100/1,000/10,000-record workload sizes. Record unresolved manual
  evaluation or licensing as release blockers, not passing results.

Primary risks are ambiguous time boundaries, label density, gesture cancellation,
focus continuity, rounded/missing pie values, conflated frequency/evidence and
source coupling. The focused
fixtures above address these; if measured constraints require a contract change,
record it before implementing affected behavior. Do not silently relax truthfulness
or accessibility to achieve visual polish or benchmark targets.

## Validation discipline

Add the smallest meaningful tests with the behavior they protect, starting in
stage 2; validation is not postponed wholesale until stage 9. Tie fixtures and
results to P0/PIE/NET IDs and their acceptance matrices. Stage 1 checks docs
footprint, relative links, pinned source references, ID traceability and diff
whitespace; the read-only `Graphiti foundation docs` PR check validates required
documents, the directory-based footprint, relative links in tracked Markdown
and diff whitespace without a package install.
Stage 2 adds the `Graphiti typed core` hosted check for type checking, build and
focused tests selected by P0 requirement/scenario IDs. It retains `Graphiti
foundation docs` unchanged when adding files under `src/` and `test/`.
Stage 3 adds pure timeline fixtures to that same typed check;
see the [timeline architecture](architecture/README.md#pure-timeline) for coverage
and limits. Stage 4 adds `Graphiti timeline Chromium` for the separate hosted
browser suite; see the [browser evidence and limits](architecture/README.md#browser-timeline).
Stage 6 adds `Graphiti pie Chromium` for its focused renderer and gallery scenarios
without removing or replacing the other checks.
Stage 8 adds `Graphiti network Chromium`. Stage 9 retains those five checks and
adds an offline installed-package smoke test and a gallery/scale benchmark to
existing checks. See the [integrated validation record](validation.md) for
coverage and open release blockers.
Static report adoption adds the synthetic report, CommonJS network/static
entry points and classic-script asset to the installed-package smoke test on
Node 20.11. The existing network Chromium job covers exact-hash enhancement
and browser redraws. Host rollout remains a separate delivery; see the
[static report contract](../README.md#static-reports).
The static network follow-on covers NET-A/B/D/G: configurable stagger,
escaped mark hooks, optional node and ring text, role-specific strokes and
arrow suppression, and clipped embedded images with badges. It uses the
[static SVG contract](architecture/network.md#static-svg) and the same package
and Chromium checks without changing gallery fixtures or hosted check names.
The interactive static network follow-on keeps the default image and adds
opt-in, host-destined links; its NET-H keyboard case runs in the same Chromium job.
Coordinate check-policy changes; do not mark an absent or
untrusted check as passed.

Never fix label collisions by fabricating dates, shifting anchors or inflating
short temporal spans. Verify long and short durations together, and test background
mouse drag-to-pan explicitly rather than treating generic mouse support as proof.
Zoom in/out must expand/collapse semantic groups without data loss. Preserve
accessible reading for clustered, culled and undated records.

The independent [geographic globe](architecture/globe.md) is a follow-on slice:
orthographic projection and limb clipping, typed caller geometry and selection,
a canvas mount and focused interaction checks, and a standalone synthetic exhibit.
The browser parity slice adds filled areas, labeled markers, typed picks and
motion controls without changing the pure point/line feature type.
It neither extends the graph model nor imports a consumer renderer.

No hosted service, CMS, consumer migration, additional graph types,
speculative plugin framework, paid hosting or npm publication belongs to these
PRs. The generic graph core must remain reusable beyond the first timeline.
