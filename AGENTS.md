# Contributor and agent guide

Graphiti is a reusable graph/chart component for beautiful, informative charts.
Timeline is first, followed by hierarchical pie/donut and a relationship network.
Read the [documentation index](docs/README.md) for the independent requirements,
architecture boundaries and staged plan before changing behavior.

For optional interactive 3D work, follow the
[3D requirements](docs/spec/interactive-3d-requirements.md) and
[delivery plan](docs/interactive-3d-plan.md). Preserve 2D APIs and defaults;
use native browser rendering and maintain equivalent keyboard/list access.
The WebGL2 foundation (`spatial-*`) stays private: chart slices adopt it through
their own adapter and mount (`graphiti/timeline-3d`, `graphiti/pie-3d`
and `graphiti/network-3d`), keep the synthetic
spatial harness separate from the gallery, and add no export or gallery mode
ahead of the owning slice.

## Scope and delivery

- Track and execute Graphiti work through [Phalanx](https://github.com/caltseng/phalanx).
  Deliver small, focused, individually reviewable PRs. Keep each implementation
  stage in its own PR; do not bundle future stages or unrelated fixes. Plan before
  implementation. Delivery means merged into main through required checks/reviews
  and protections, not merely an open PR. Land prerequisites before starting the
  next stage in a fresh isolated owning session; do not bypass protections or
  substitute self-review for required independent exact-head review.
- Implement Graphiti's graph model, timeline and network layouts, relationship
  routing, clustering/semantic zoom, viewport interaction and renderer ourselves.
  Do not wrap, fork, copy or base these on an existing graph/timeline visualization
  library, including D3, Cytoscape, React Flow, vis-timeline, dagre or ELK.
  Native browser SVG/DOM/Canvas APIs and ordinary build, type-check and test tooling
  are acceptable. Keep dependencies minimal and justify any runtime dependency
  outside this core. ChurchTree timeline and Heartbeat network are requirements
  evidence, not code to transplant. The user separately authorizes extracting/adapting ChurchTree's
  original custom pie geometry and interaction code with pinned provenance and
  preserved applicable notices; this does not authorize external chart libraries,
  wholesale page/controller copying or third-party dataset reuse.
- Keep generic records, identities, typed relationships and component contracts
  independent of consumer vocabulary and layout-specific fields. Keep temporal,
  part-whole and network semantics separate. Do not invent future graph types,
  speculative plugin frameworks or unused engines.
- Separate a framework-neutral typed, pure graph core from layout,
  browser rendering and host composition. Hosts own routing, editorial content,
  sourcing and search; no backend, CMS, telemetry or hosted account is required.
- Deliver an attractive, locally runnable demo gallery alongside the
  first browser component, then extend it for pie/donut and network. Keep demo content/UI
  separate from reusable exports. Include actual install/build/run instructions,
  readable explanations, thoughtful typography/spacing, responsive themes and
  accessible contrast. ChurchTree and Heartbeat are future consumers; do not
  modify or migrate either. Use synthetic fixtures except for public historical
  facts in timeline demos: self-author names, dates and transitions with source
  notes and alternative dates. No personal, contact, message or photo data,
  copied datasets, prose or images, or claims of causation.

## Correctness and interaction

- Preserve type safety and metadata. Report actionable diagnostics with offending
  IDs/fields; document atomic updates, cycle policy and unsupported cases.
  Never silently discard records or render invalid input as success.
- Use deterministic ordering and instance-owned state. No shared mutable globals,
  colliding DOM IDs, leaked listeners or observers. Update and destroy must not
  affect another instance.
- Use DOM-safe text by default. Document escaping/trusted-content responsibilities
  for custom rendering. Do not inject untrusted HTML.
- Provide keyboard, button, pointer and touch access, including background mouse
  drag-to-pan, anchored zoom, one-finger pan and rebased pinch/cancel transitions.
  Keep activation separate from dragging; preserve outside browser navigation.
- Maintain accessible node/edge/group and unplaced list access, meaningful names,
  non-color cues, visible focus, focus restoration and reduced-motion behavior.

## Timeline invariants

- Both orientations use truthful proportional elapsed time. Long and short actual
  durations coexist; never enlarge a temporal span merely to make it clickable.
  Use separate hit targets, leaders or list access for short items.
- Distinguish point events, actual intervals, uncertain placement, precision,
  approximation, ongoing ends and unknown ends. Do not fabricate dates or move
  temporal anchors to fix collisions. Undated records remain unplaced and readable.
- A split does not end its parent; a merge retains every predecessor.
  Category membership is not ancestry, and influence cannot change structural
  layout. Filtering must not invent direct relationships.
- Zooming in expands semantic groups and zooming out collapses compatible groups
  based on measured screen-space bounds. Preserve exact membership, original
  relationship identities/types/counts, internal-edge access and actual date ranges.
- Preserve visible time domain and selection across orientation/resize within
  explicitly reported limits. Define stable serialized state and update rules.

## Validation and claims

- New files under `src/`, `test/`, `demo/`, `docs/`, `scripts/` and `.github/` need no CI edit; if a slice needs a path outside the foundation-docs `$allowedPaths` allowlist, update [the workflow](.github/workflows/foundation-docs.yml) or it fails with `Unexpected non-documentation file`.
- Tie focused tests and fixtures to changed behavior and the relevant spec's
  requirement and scenario IDs.
  Prefer the smallest relevant checks; do not run excessive unrelated suites.
  Real browser, touch and assistive-technology evidence cannot be replaced by
  pure-model tests or emulation.
- Use the [README commands](README.md#local-development) for the private ESM
  package. Keep production TypeScript under `src`, tests under `test`, and
  generated `dist/` output untracked. Keep the gallery under `demo/`, separate
  from reusable exports. Maintain the hosted core, docs and timeline Chromium
  checks; the browser suite runs separately from pure model fixtures.
  Keep the separate `Graphiti pie Chromium` check for pie browser behavior.
  Keep all hosted check names, including `Graphiti bars Chromium`, and their
  GitHub Actions provenance intact.
  `Graphiti typed core` checks the installed tarball after building; `Graphiti
  timeline Chromium` also runs the integrated gallery benchmark, the integrated
  3D gallery suite (`test/browser/gallery-3d.mjs`), the 3D benchmark
  (`npm run benchmark:3d`) and a full gallery capture, uploaded as
  `gallery-3d-evidence`. When a 3D exhibit or mount changes, keep the
  integrated suite covering every 3D exhibit and re-record the 3D measurements.
  The 3D benchmark fails only when an interaction has no effect; report missed
  targets as results. Record measured
  results and unfulfilled requirements in [validation](docs/validation.md).
- When a visible gallery demo changes, refresh the affected screenshots using
  the [Chromium capture instructions](docs/README.md#refresh-the-screenshots).
  Capture only rendered fixtures permitted above, never mocks or private data. Keep
  one shared set of PNGs in `docs/gallery/` and maintain descriptive alt text
  and relative links in both README files.
- For visible timeline (and other chart) design changes, first agree requirements
  and a set of mocks covering every zoom level and phone, checked in under
  `docs/design/` (see the [timeline zoom design](docs/design/timeline-zoom-design.md)).
  Fill data gaps in host/fixture data and the documented presentation contract,
  not with counts or icons. Implementation PRs attach screenshots of the mocked
  views beside the matching mocks and state deviations; a design change updates
  the mocks in the same PR. Design mocks are references only: keep them out of
  package exports, the gallery and its captures, and never import them from `src/`.
- With each behavioral slice, update the relevant requirements, plan,
  architecture, and README status or commands; update this guide as conventions
  change. Link to the canonical contract instead of duplicating it.
- Do not claim WCAG conformance, supported capacity, latency guarantees or release
  readiness without recorded evidence. Publish reproducible measurements and
  limitations, not assumed performance.
- Preserve the [MIT license and notices](THIRD_PARTY_NOTICES.md). Verify new
  third-party material's redistribution terms and preserve applicable notices
  before adding it. Do not change licensing terms, publish packages, configure
  paid hosting or add secrets without authorization.
- Do not generate or update Agent assessment blocks in PR descriptions.

## Pie/donut invariants

- Treat part-whole hierarchies separately from general graph lineage; do not infer
  additivity, completeness or a hierarchy from arbitrary edges.
- Preserve exact value display strings and missing/threshold/suppression reasons.
  Keep geometry total separate from published denominator/values; disclose rounded
  overflow. A hatched unitemized/rounding gap is not an estimated "Other" category.
- Support full circles, zero/all-missing states and tiny accessible slices without
  angle inflation. Drill only into known children; leaves open host-owned details.
  Pie drill navigation is semantic zoom, not required spatial pan/zoom.
- Keep keyboard/pointer/list equivalents, resize-safe callouts, reduced-motion and
  interruptible transitions, serializable paths and independent lifecycle cleanup.
  Use synthetic demos, not Pew survey data, report text/images or their reuse copy.
- Share drill state, exact-value rows and focus handling through private `pie-mount`;
  2D and 3D presentations must not fork the part-whole controller. Spatial sectors
  use normalized model angles and constant decorative thickness; every face shares
  its category identity and the striped coverage gap stays unpickable.

## Network invariants

- Center, peer and thread roles must stay distinct; direction, observed activity
  and membership are explicit. Never infer direct contact from membership or
  peer-to-peer relationships from shared threads or visual proximity.
- Keep unknown, lower-bound and covered inactivity distinct. Frequency bands are
  not emotional closeness or source-relative recency. Preserve selected-period
  provenance and make the full cohort and evidence reachable outside the canvas.
- Use the [network browser contract](docs/architecture/network.md#browser-component)
  and preserve the separate hosted Chromium check for network interactions.
- Both network presentations use the private `network-mount` picker and
  typed selection. Keep radial placement on the reference plane; 3D height
  is decorative and must not change bands, direction, provenance or evidence.

## Ordinal lineage invariants

- Follow the [lineage contract and LIN evidence map](docs/architecture/lineage.md).
  Ordering is ordinal, not elapsed time; keep branch-lane assignments explicit.
  Context edges must retain hidden relationship counts and must not imply direct
  splits. Hosts own aggregate membership and replacement scopes.
- Preserve card-clear routing, full wrapped labels, focus/selection identity and
  atomic updates. Lineage Chromium and gallery capture run in the existing network
  job without renaming any hosted check.
