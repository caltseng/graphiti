# Fixed quantitative bars

`graphiti/bars` exports `createBarModel(input)`, returning the shared `Result`
union: `{ ok: true, value }` or `{ ok: false, diagnostics }`. Invalid inputs
never produce a partial model. Decode external data before using this typed API.

```ts
import { createBarModel } from "graphiti/bars";
import { mountBars } from "graphiti/bars-browser";
// Load graphiti/bars.css with the host's stylesheet pipeline.

const result = createBarModel({
  domain: [0, 100], // optional; never inferred from records
  orientation: "horizontal", // or "vertical"
  groups: [{ id: "north", label: "Northern stations" }],
  records: [
    { id: "a", groupId: "north", label: "Station A", value: 45,
      display: "45%", metadata: { source: "Synthetic log A" } },
    { id: "b", groupId: "north", label: "Station B",
      value: { kind: "unplotted", reason: "Below reporting threshold." },
      display: "<1%", metadata: { source: "Synthetic log B" } },
  ],
});
if (!result.ok) {
  console.error(result.diagnostics);
} else {
  const view = mountBars(document.querySelector<HTMLElement>("#chart")!, result.value, {
    caption: "Independent station measurements",
    axisLabel: (value) => `${value}%`,
    describeMetadata: (record) => record.metadata.source,
  });
  // view.update(nextValidatedModel); view.destroy();
}
```

The pure model records a fraction of the fixed maximum, never a sum or an
observed maximum. `fraction: null` means explicitly unplotted; zero remains zero.
Group definitions are copied; original record/metadata references are preserved.
Treat records and nested metadata as immutable throughout the model's lifetime.
Ungrouped rows render first; declared groups follow in declaration order, retaining
input order within each group. Empty groups are not rendered. Groups and records
have separate ID namespaces.

`mountBars` appends an instance-owned table without replacing host siblings.
`caption` is required. Optional `categoryHeader`, `valueHeader` and `detailsHeader`
localize its three columns. `axisLabel` formats both endpoints (default `String`,
so units are caller-owned). Horizontal tracks share a full-column scale;
vertical tracks each show their fixed endpoints, without changing row/table
semantics. The table remains the accessible representation in both orientations.
All marks are decorative; published display text, reasons and source descriptions
remain readable text. No buttons, animation, observers or global IDs are needed.

`describeMetadata(record)` returns plain text for host-owned source details;
no HTML is injected. Formatters may throw host errors; a failed preparation
leaves the previous table intact. `update(validatedModel)` replaces only this
instance's contents; `destroy()` is idempotent and later updates are ignored.
Pass `{ textOnly: true }` to omit graphics and axes, preserving the complete table.
Text-only rendering never calls `axisLabel`; long horizontal endpoint labels
wrap inside their scale column instead of widening the chart.
The DOM mount itself requires JavaScript: server/static hosts supply their own
table or text fallback. The gallery demonstrates a `noscript` text fallback.

The stylesheet uses currentColor borders and system colors in forced-colors
mode, wraps long text, and never animates, including under reduced motion.
Override the `--gb-ink`, `--gb-paper`, `--gb-mark`, and `--gb-track` variables for
host themes; `[data-theme="dark"]` has built-in colors.
No runtime dependency or relationship to pie/timeline arithmetic is introduced.
