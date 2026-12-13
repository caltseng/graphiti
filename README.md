# Graphiti

A reusable, domain-neutral graph/chart component for beautiful, informative
charts: a time-aware relationship timeline first, plus hierarchical pie/donut.
Future graph types can build on the general graph model without inheriting
timeline-only fields or church data.

**Status:** contributor and requirements foundation only. There is no library,
package, demo, build or validation tooling yet. Implementation is authorized in
stages; requirements are targets, not claims of shipped support or certification.

Graphiti will implement its own model, temporal layout, relationship routing,
semantic zoom, viewport interaction and browser renderer rather than wrapping or
deriving from an existing graph/timeline visualization library. Original custom
ChurchTree pie code may be extracted/adapted with provenance; external chart
libraries and third-party datasets are not included in that authorization. Native
browser APIs and ordinary development tooling are acceptable.

- [Contributor and agent guide](AGENTS.md)
- [Standalone timeline requirements and acceptance A-I](docs/spec/timeline-library-requirements.md)
- [Standalone hierarchical pie/donut requirements](docs/spec/pie-component-requirements.md)
- [Staged implementation plan](docs/implementation-plan.md)

The timeline must preserve proportional elapsed time, variable actual durations,
ongoing/unknown end distinctions and accessible short items without fake dates.
Zoom expands/collapses semantic groups; background mouse dragging pans the view.
Hosts retain control over content, sourcing and routing. No hosted service, CMS
or ChurchTree migration is part of this foundation. ChurchTree is a future
consumer; replacing its charts is deferred.

The implementation plan delivers a polished local demo gallery with synthetic
content alongside the first functioning browser component, then adds pie/donut.
Reusable exports remain independent of demo UI. Install/build/run instructions
will arrive with real tooling; no setup commands are available at this stage.
Work lands incrementally through individual PRs merged into main, not scaffolding
alone. No public hosting deployment has been requested.

## License

License selection is pending. No open-source license or package publication is
asserted by this repository.
