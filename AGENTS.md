# Contributor and agent guide

Graphiti is a reusable graph and chart library.
Graphiti ships timeline, pie/donut, relationship network, fixed bars, geographic globe, and ordinal lineage charts.
Start with the [documentation index](docs/README.md) to find the relevant contract,
design, and evidence before changing behavior.

## Chart contracts

- Timeline: [requirements](docs/spec/timeline-library-requirements.md)
- Pie/donut: [requirements](docs/spec/pie-component-requirements.md)
- Relationship network: [requirements](docs/spec/network-component-requirements.md) and [browser contract](docs/architecture/network.md#browser-component)
- Fixed bars: [requirements](docs/spec/bars-component-requirements.md) and [integration](docs/architecture/bars.md)
- Geographic globe: [architecture](docs/architecture/globe.md)
- Ordinal lineage: [contract and evidence map](docs/architecture/lineage.md)
- Interactive 3D: [requirements](docs/spec/interactive-3d-requirements.md) and [mount architecture](docs/architecture/interactive-3d.md)

## Scope and delivery

- Track and execute work through [Phalanx](https://github.com/caltseng/phalanx).
  Plan first and ship one focused, independently reviewable PR per stage. Land
  prerequisites before starting the next stage in a fresh owning session.
  Delivery means merged into `main` through required checks, reviews and
  protections. Self-review does not substitute for required independent
  exact-head review.
- Follow the [shared architecture](docs/architecture/README.md) for dependency
  boundaries, host responsibilities, model separation and interaction
  requirements. Avoid speculative graph types and plugin frameworks. Review
  story changes against the [story adapter rule](docs/architecture/README.md#scroll-stories).
- Keep code in `src/`, tests in `test/`, the gallery in `demo/`, and `dist/`
  untracked. Reuse first-party ChurchTree code; keep site state and routing in
  the host. Do not modify or migrate ChurchTree or Heartbeat in Graphiti work.
  Use synthetic gallery fixtures except for sourced public historical
  timeline facts. Follow each chart's source restrictions; never use private
  data or copy third-party datasets, prose or images into demos or captures.
- Keep chart output DOM-safe by default; document which custom-rendering inputs
  require host escaping or trust. Never inject untrusted HTML.

## Validation and maintenance

- New files under `src/`, `test/`, `demo/`, `docs/`, `scripts/`, and `.github/`
  need no CI edit. For paths outside the allowlist, update the
  [foundation docs workflow](.github/workflows/foundation-docs.yml).
- Use the [local development commands](README.md#local-development) and the
  smallest checks that exercise the change. Tie fixtures to the relevant
  requirement and scenario IDs. Model tests and emulation do not replace
  measurements from real browsers, touch devices or assistive technology.
- Keep hosted check names and GitHub Actions provenance stable (see
  `.github/workflows/`). When a 3D exhibit or mount changes, keep the
  integrated suite covering all 3D exhibits and re-record 3D measurements.
  Hosted Ubuntu layout results are lower priority: a confirmed Ubuntu-only
  layout or font-metric difference must not block a PR whose primary-platform
  checks pass. Use the [tracked assertion advisory](docs/validation.md#ubuntu-only-layout-advisories);
  do not bypass required checks or change repository protections.
  Record measured results and unmet targets in [validation](docs/validation.md);
  don't claim accessibility conformance, capacity, latency guarantees or
  release readiness without evidence. For an unexpected hosted performance miss,
  follow the [trace-first process](docs/validation.md#hosted-checks).
- Follow the [UI guidance](docs/design/ui-guidance.md) for every UI change,
  including chart chrome, controls, gallery pages and docs captures. Answer its
  review checklist in the PR. It overrides conflicting older design or
  requirements text; mark such text superseded when you find it.
- Before visible chart design changes, use the task requirements and UI guidance
  to prepare mocks for every applicable zoom level and phone layout. For routine
  changes within those requirements, proceed without a separate owner sign-off.
  Evaluate the rendered result yourself against the UI checklist and fix what
  is harder to read or use; record the evidence in the PR. Ask only if an unresolved
  product decision or a departure from binding guidance requires the owner.
  Keep mocks in `docs/design/` (see the
  [timeline example](docs/design/timeline-zoom-design.md)), not in exports,
  source imports, or the gallery. Attach captures beside matching mocks in
  implementation PRs and call out deviations; update mocks in the same PR
  when the design changes.
- When a visible gallery demo changes, refresh the affected
  [Chromium captures](docs/README.md#refresh-the-screenshots). Keep one set of
  PNGs in `docs/gallery/` and embed each screenshot in only one README, with
  descriptive alt text and a relative link.
- Update the relevant requirements, architecture and README with each
  behavioral slice. Link to canonical contracts rather than restating them here.
- Preserve the [MIT license](LICENSE) and [third-party notices](THIRD_PARTY_NOTICES.md).
  Verify redistribution terms before adding third-party material. Do not change
  licensing terms, publish packages, configure paid hosting or add secrets
  without authorization. Do not generate or update Agent assessment blocks.
