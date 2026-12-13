# Architecture and component boundaries

This is design direction for the [staged plan](../implementation-plan.md), not a
module tree or API already shipped.

| Layer | Owns | Does not own |
| --- | --- | --- |
| Shared pure core | Stable domain-neutral node/edge IDs, typed relationships and metadata, deterministic ordering, reference diagnostics, atomic updates | Temporal fields, part-whole arithmetic, band policy or browser state |
| Timeline | Time normalization, proportional placement, branch lanes, typed routing, measured-bounds semantic grouping and temporal viewport mapping | Fabricated dates, inferred ancestry or additive totals |
| Pie/donut | Explicit hierarchy and display/geometry values, arc geometry, drill paths and transition targets | General graph traversal or a spatial camera |
| Network | Explicit center/peer/thread roles and edges, supplied evidence and band policy, deterministic placement and routing with accessible overflow | Collection, identity matching, message aggregation or inferred closeness |
| Shared browser primitives | Spatial camera where applicable, stable selection identity, safe text, focus/list equivalents, resize and lifecycle cleanup | Routing, host details content or fixed product vocabulary |
| Synthetic gallery | Curated fixtures, responsive themes, component examples and host composition | Runtime exports, real data, telemetry or accounts |

The host supplies validated data and composes selection/details, optional
controls and persistence. Pure layouts accept explicit options and measurable
bounds and return deterministic positions, routes or arcs; the browser owns
measurement and events. IDs and meaning survive filtering, resize and
clustering. Each mount owns listeners, observers, gestures and focus. Updates
validate before replacing active state; destroy cleans up only that instance.
Serialized state is versioned per view rather than exposing mutable DOM state.

Extract shared primitives from concrete needs, not speculative future graph
types or a plug-in framework. Implement the core and layouts from scratch. The
only extraction exception is the provenance-scoped original ChurchTree pie
code described in the [pie spec](../spec/pie-component-requirements.md).
