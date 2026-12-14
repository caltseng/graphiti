# Architecture and component boundaries

The [typed core](#typed-core) and [pure pie model](#pie-model) are implemented.
The other layers describe design
direction for the [staged plan](../implementation-plan.md).

| Layer | Owns | Does not own |
| --- | --- | --- |
| Shared pure core | Stable domain-neutral node/edge IDs, typed relationships and metadata, deterministic ordering, reference diagnostics, atomic updates | Temporal fields, part-whole arithmetic, band policy or browser state |
| Timeline | Time normalization, proportional placement, branch lanes, typed routing, measured-bounds semantic grouping and temporal viewport mapping | Fabricated dates, inferred ancestry or additive totals |
| Pie/donut | Explicit hierarchy and display/geometry values, arc geometry, drill paths and transition targets | General graph traversal or a spatial camera |
| [Network](network.md) | Explicit center/peer/thread roles and edges, supplied evidence and band policy, deterministic placement and complete cohort/edge indexes | Collection, identity matching, message aggregation or inferred closeness |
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

## Pie model

`graphiti/pie` exports `createPieModel({ id, records })`. Each hierarchy has one
root (`parentId: null`); all other records name one parent, and each parent declares
a breakdown. Children retain input order. Supply a separate hierarchy ID for each
alternate view. The result retains the original record, display, denominator and
metadata references; treat passed records and nested values as immutable for the
life of the model. Construction is atomic: a duplicate, dangling parent, cycle,
invalid numeric value or other semantic error returns diagnostics, not a partial
model. Decode external data before using these typed contracts.

- `known-sum` normalizes to known child values alone, even when a published
  denominator is provided for reference. `denominator-or-sum` requires a
  denominator and uses the larger of it and the known sum. A finite zero
  denominator is valid and disclosed as overflow if the known sum is positive.
  Hosts supply comparable numeric values; the model does not convert units,
  interpret display text or use a parent record's value as a denominator.
  A child sum outside the finite numeric range is rejected.
- A `partial` breakdown may have nonnumeric rows or omit observations. A
  `complete` breakdown declares numeric itemization and any denominator
  shortfall as rounding; nonnumeric children require `partial`. If geometry
  leaves uncovered extent, `gap` describes a hatch (`unitemized` or `rounding`),
  not a record, value estimate or invented `Other` category. `overflow` discloses
  when the known sum exceeds the published denominator without changing either.
- `model.panel(state, radii?)` defaults to a unit solid circle. Geometry uses
  clockwise radians from twelve o'clock. Positive numeric values alone produce
  slices. All rows remain accessible to a renderer; `all-zero` means at least one
  numeric observation and none positive (possibly alongside missing rows).
  `no-numeric-values` covers empty and all-nonnumeric rows. Very small arcs
  keep their proportional sweep to floating-point precision; `path: null`
  means coincident SVG endpoints, not a cue to inflate the angle.
- `initialState` is also the reset state. `activate` on a child with known
  children returns the deeper path; a leaf returns the original record for
  host-owned detail. `back` returns the parent path and stays at the root if
  already there. For breadcrumbs a host can use a prefix of the current path.
  Save `{ version: 1, hierarchyId, path }` to restore navigation. Validate the
  path on the candidate model before an atomic update; a foreign, moved or
  removed branch is reported as invalid, not silently redirected. A host may
  then explicitly reset or choose a valid ancestor.

See [the pie spec](../spec/pie-component-requirements.md) for pinned provenance
and acceptance evidence. The model does not own labels, focus, animation or DOM.

## Typed core

- `graphiti` exports `createGraph({ nodes, edges })`. Node and edge IDs are
  nonblank, case-sensitive strings with separate uniqueness namespaces. Node
  and edge `kind` are nonblank host-defined strings. Edges explicitly name
  directed `source` and `target` node IDs. Snapshot arrays retain input order;
  `node(id)` and `edge(id)` retain the supplied types and record/metadata
  references. Arrays are copied, not record objects: treat records, including
  identity fields, as immutable for the life of a snapshot.
- Generic graphs permit cycles, self-loops and multiple parents. A timeline may
  call `validateLineage(snapshot, isStructural)` before accepting a candidate.
  The selected directed subset must be acyclic; multiple predecessors and
  successors remain valid. Nonstructural links, including influence and
  membership, do not participate. Diagnostics identify cycle-closing edges, not
  every member of every possible cycle.
- `graphiti/temporal` exports `normalizeTemporal(records, placementOf)`. It
  returns entries in input order with the original record and placement
  references. Normalize graph nodes and edges independently; an edge date does
  not overwrite a node date. An absent placement and explicit `unplaced` both
  normalize without bounds, while their original inputs remain distinguishable.
- These are typed-data contracts, not arbitrary JSON decoders. Hosts decode
  external data before calling the core. Semantic failures return diagnostics
  with an ID, index, field, code and message (and collection for graph errors).
  A missing array record uses its index and a null ID.
  There is no partial snapshot or temporal batch on failure. For atomic
  updates, validate the entire replacement, including any view-specific
  checks, before swapping it in. Keep the prior snapshot on failure; empty
  graphs and empty or all-unplaced temporal batches are successful.

### Calendar and boundary semantics

Dates use the proleptic Gregorian calendar, years `0001` through `9999`,
and exactly `YYYY`, `YYYY-MM` or `YYYY-MM-DD`. Year zero, signed/extended
years, timestamps and nonexistent calendar dates are unsupported.
Coordinates are integer days since `1970-01-01`, using UTC Gregorian
arithmetic, never the viewer's time zone. Every date supplies nominal
half-open precision bounds `[firstDay, afterLastDay)` (the last possible
calendar day is included). The final exclusive boundary can represent
`10000-01-01`, which is not an accepted input.

Only a nonapproximate day has an `anchorDay` (the start of that UTC day).
Partial dates describe precision, not an actual duration. `approximate`
preserves a qualification without assigning a numerical tolerance or a
definite anchor. An `uncertain` placement gives explicit earliest and latest
values; the normalized window includes every day from the earliest value's
first day through the latest value's last day. That window is not a lifespan.

An `interval` describes actual duration, with independently normalized
endpoints. For two exact day anchors, elapsed days are end minus start:
the end day is a boundary, so equal endpoints yield zero elapsed days.
For partial or approximate endpoints, retain the bounds/qualification
instead of substituting an exact span. An interval or window is rejected if
its nominal ending bounds precede all possible starting days; overlapping
precision bounds are valid. `ongoing` and `unknown` preserve different meanings
and neither supplies a fabricated ending date. A later layout must provide
its own explicit view/as-of policy, not get a clock-derived endpoint here.
