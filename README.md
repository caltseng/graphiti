# Graphiti

<img src="docs/brand/graphiti-wordmark.svg" alt="" width="256">

A reusable, domain-neutral graph/chart component for beautiful, informative
charts: a time-aware relationship timeline first, plus hierarchical pie/donut
and an evidence-backed relationship network. Shared contracts do not require
timeline-only fields or consumer-specific data.

**Status:** the private package includes the typed core, pure timeline
layout and viewport, pure pie/donut model, and pure radial network model.
There is no browser renderer or demo yet.
Requirements are targets, not claims of shipped support or certification.

The [pure radial network model](docs/architecture/network.md) lays out
host-assigned bands and preserves the full cohort and its evidence.

Graphiti will implement its own model, timeline and network layouts, relationship routing,
semantic zoom, viewport interaction and browser renderer rather than wrapping or
deriving from an existing graph/timeline visualization library. Original custom
ChurchTree pie code may be extracted/adapted with provenance; external chart
libraries and third-party datasets are not included in that authorization. Native
browser APIs and ordinary development tooling are acceptable.

- [Contributor and agent guide](AGENTS.md)
- [Documentation index](docs/README.md)
- [Standalone timeline requirements and acceptance A-I](docs/spec/timeline-library-requirements.md)
- [Standalone hierarchical pie/donut requirements](docs/spec/pie-component-requirements.md)
- [Standalone network requirements](docs/spec/network-component-requirements.md)
- [Staged implementation plan](docs/implementation-plan.md)
- [Architecture and component boundaries](docs/architecture/README.md)
- [Brand assets and usage](docs/brand/README.md)

The timeline must preserve proportional elapsed time, variable actual durations,
ongoing/unknown end distinctions and accessible short items without fake dates.
Zoom expands/collapses semantic groups; background mouse dragging pans the view.
Hosts retain control over content, sourcing, routing and details. No hosted
service or CMS is in scope. ChurchTree and Heartbeat are future consumers;
neither is migrated or modified here.

The implementation plan delivers a polished local demo gallery with synthetic
content alongside the first functioning browser component, then adds pie/donut
and network views.
Reusable exports remain independent of demo UI.
Work lands incrementally through [Phalanx](https://github.com/caltseng/phalanx)
as individual PRs merged into main. No public deployment is in scope.

## Local development

Use Node.js 24 and npm. From the repository root:

```sh
npm install --ignore-scripts --no-package-lock
npm run build       # ESM and TypeScript declarations in dist/
npm run typecheck   # static checks without writing build output
npm test            # build and run the pure model fixtures
```

The private package has no runtime dependencies. The ESM entry points `graphiti`
and `graphiti/temporal` expose the [core contracts](docs/architecture/README.md#typed-core).
`graphiti/timeline` exposes the [pure layout and viewport](docs/architecture/README.md#pure-timeline).
`graphiti/network` exposes the pure network model.
`graphiti/pie` exposes the [pure pie/donut model](docs/architecture/README.md#pie-model)
for hierarchy validation, truthful slice geometry and host-owned drill state.
There is no browser app to start at this stage.

## License

License selection is pending. No open-source license or package publication is
asserted by this repository.
