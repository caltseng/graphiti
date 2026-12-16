# Ordinal lineage model and browser

`graphiti/lineage` is separate from the proportional-time timeline and the radial
evidence network. It implements issue [#18](https://github.com/caltseng/graphiti/issues/18)
without importing ChurchTree code, D3 or any other visualization library.

## Pure contract

```ts
import { layoutLineage } from "graphiti/lineage";

const snapshot = {
  scope: "All families",
  lanes: [{ id: "coast", label: "Coastal programs" }],
  nodes: [
    { id: "origin", kind: "program", label: "Origin", laneId: "coast", ordinal: 1840 },
    { id: "family", kind: "program", label: "Watch programs", laneId: "coast",
      ordinal: 1970, activeToday: true, aggregate: { memberIds: ["a", "b"] } },
  ],
  edges: [{
    id: "context", kind: "ancestry", label: "Origin context",
    role: "collapsed-ancestry" as const, source: "origin", target: "family", hiddenHops: 3,
  }],
};
const result = layoutLineage(snapshot);
```

`LineageNode` and `LineageEdge` extend the generic graph records; custom kinds and
typed metadata survive through generic input/output records. `laneId` references
an explicit lane, in host-supplied top-to-bottom order. `ordinal` is an optional
finite number (for example first appearance year), sorted ascending; equal keys
retain input order. Unspecified keys follow specified keys, preserving input order.
The host can omit every key and supply its own complete ordering. No chronology
is inferred from ancestry and no elapsed-time scale is used: consecutive cards
always have equal horizontal pitch, including ties and backwards-directed edges.

All directed edges participate in DAG validation, including context edges.
Multiple roots, parents and parallel edges are supported; cycles, duplicate node
or edge IDs, absent endpoints, invalid lanes/labels/numbers/members/dimensions
return actionable diagnostics instead of partial geometry. A typed empty graph
is valid. Decode untyped external data before calling these APIs.

`role: "split"` means a direct parent-to-child split. `role: "collapsed-ancestry"`
requires positive integer `hiddenHops`, the number of hidden relationships
reported by the host. It is not a direct split. The model never collapses, creates
or infers an edge. Hosts preserve original ancestry and choose context explicitly.

An aggregate node supplies unique nonblank `aggregate.memberIds`; its positioned
card exposes their exact `memberCount`. IDs may name entries outside this
snapshot; the aggregate itself cannot be its own member. Group records, scope,
membership meaning and edge summaries belong to the host. No additive values
or inferred aggregation semantics are introduced.

The result contains positioned rectangular cards, lane bands, and orthogonal
routes with both `points` and SVG-ready `path`. Every node occupies a unique
column, even in different lanes. Vertical legs use column gutters, with separate
entry and exit tracks. Horizontal routes use stable edge-ID-ordered side channels
below all lanes. Thus routes meet endpoint boundaries without crossing any card
interior, including backwards and multi-parent connections. Edge-edge crossings
and shared vertical segments are allowed; focus and selection distinguish them.
This intentionally trades horizontal space and channel height for simple,
deterministic collision guarantees, not a minimum-area tree. No supported scale
or optimal route-length claim is made.

Defaults are 184 by 104 cards, 40-unit column gutters, 32-unit lane gaps and
14-unit channel pitch. Override via `LineageOptions`. Dimensions must be finite
and at least one unit; numerically unsupported bounds return diagnostics.
Input records and nested metadata remain readonly shared references; do not
mutate them during a model or mount's lifetime.

## Browser component

Load `graphiti/lineage.css` and import `mountLineage` from
`graphiti/lineage-browser`. It returns a `Result<LineageView, LineageProblem>`:

```ts
const mounted = mountLineage(host, snapshot, {
  name: "Program families",
  reducedMotion: true,
  onSelect(selection) { /* node or edge record, or null when cleared */ },
  onDrill(node) {
    // The host chooses ancestors, members and context edges in the new scope.
    const replacement = mounted.ok && mounted.value.update(scopedSnapshot(node.id));
    if (replacement && !replacement.ok) reportDiagnostics(replacement.diagnostics);
  },
});
```

The nonblank mount name labels the region and picker. SVG cards and edge groups
are focusable buttons (`tabindex=0`); labels include active-today, aggregate count,
direct/context distinction and hidden hops. Text uses DOM-safe `textContent`,
not HTML. Canvas font measurement wraps full labels, including long unbroken
words, into SVG lines; card height expands uniformly without dropping text.
Browser cards must be at least 80 units wide. A missing measurement context
returns a diagnostic before mounting.

- Enter/Space or click selects a card or edge; aggregate activation also calls
  `onDrill`. Picker selection only selects/reveals, so inspection does not drill.
- On a card, Right/Left goes to the first child/parent in stable edge-ID order.
  Down/Up enters its first/last incident connection. On a connection, Up/Down
  cycles connections incident to its source; Left/Right goes to parent/child.
  This makes every branch navigable without sacrificing direct edge access.
- Home/End focuses the first/last ordered card. On the background, arrows pan.
  Buttons and `+`/`-` zoom; Fit shows the full scene. Background or mark drags
  pan without activating; wheel zoom is anchored, and one-finger pan/rebased
  pinch/cancel reuse the existing network gesture primitive. Modified wheel
  shortcuts are left to the browser. The picker exposes every card/connection.

Initial and changed scopes start at a readable scale (at least 0.65); large
scenes may extend outside the viewport. Pan, focus navigation, picker reveal and
Fit provide access without page-width overflow at 360px. Resize keeps the logical
camera unless it needs to recenter or zoom out to keep a focused mark visible. Scope changes use a
replacement snapshot via `update`, not a remount. Invalid updates leave DOM,
selection, camera and focus unchanged. Valid replacements rebind selections to
fresh records by typed ID and notify `onSelect` when a previous selection exists.
Removed selections clear and are announced. A removed focused item transfers
focus to the first card, or the background when empty, including inside shadow
roots. Outside focus stays outside.
Clear restores focus to the selected item. Callback effects outside the mount
remain host-owned; synchronous `update` from `onDrill` is supported.

Camera and scope changes remain instant. Card selection runs the
[M2 trace](../spec/motion-requirements.md#m2-trace-behavior) by default. Edge `kind`
values `claim`, `claimed`, and `disputed` use the tentative dash independently
of `role`. Use `motion: { trace: false }` or `setMotion({ trace: false })` to
disable the effect. System reduced motion and `motion.level: "reduced"` keep
the selection emphasis without movement; `reducedMotion` remains supported.
Mounts have instance-local state and no generated IDs;
`destroy()` is idempotent and removes only owned DOM, gestures and observers.
Updates after destroy explicitly fail. There is no serialized camera/history
contract in this slice.

## Requirements and evidence map

| Requirement | Scenario and implementation evidence |
| --- | --- |
| LIN-01: typed pure API, diagnostics | LIN-A/C in `test/lineage.test.mjs`: order, ties, stable records, lanes, empty input, duplicates, endpoints, cycles and invalid values |
| LIN-02: cards and routes never cross card interiors | LIN-B: pairwise rectangle overlap and segment/interior intersections, including reverse chronology, multi-parent and parallel edges |
| LIN-03: explicit context and aggregate semantics | LIN-D: hidden-hop identity, exact membership/count and host-produced scopes |
| LIN-04: keyboard, selection, scope and lifecycle | LIN-E/F in `test/browser/lineage.mjs`: edge/card activation, active names, drill/up, mount identity, atomic updates, safe full labels, focus and independent cleanup |
| LIN-05: responsive input and visual evidence | LIN-G: 360px width, readable controls, drag/touch/pinch/cancel, resize, reduced motion and rendered screenshot; synthetic `demo/lineage-*` exhibit |

`npm run test:browser:lineage` runs in the existing **Graphiti network Chromium**
job. The installed-tarball
smoke test checks ESM, declarations and CSS. Automated Chromium and injected
touch do not establish physical-touch, screen-reader, cross-engine, WCAG,
supported-capacity or release-readiness claims.
